"""Conversion job, batch conversion, specialized tools, cancellation, and WebSocket progress routes."""

import asyncio
import json
import uuid
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session

from app.core.capabilities import (
    get_limitation_notice,
    is_conversion_supported,
    normalize_format,
)
from app.core.progress import progress_tracker
from app.core.security import get_current_user, limiter
from app.models.database import SessionLocal, get_db
from app.models.entities import ConversionBatch, ConversionJob, FileRecord
from app.schemas.conversions import (
    BatchConversionRequest,
    BatchResponse,
    ConversionRequest,
    EstimateRequest,
    EstimateResponse,
    JobResponse,
    ToolJobRequest,
)
from app.utils.size_estimator import estimate_output_size
from app.workers.conversion_worker import enqueue_job

router = APIRouter(tags=["convert"])


def serialize_job(job: ConversionJob) -> JobResponse:
    live = progress_tracker.get(job.id)
    progress = job.progress
    message = job.message
    eta = job.eta_seconds
    status_val = job.status
    if live and job.status in {"queued", "processing"}:
        progress = max(progress, float(live.get("progress", progress)))
        message = live.get("message", message)
        eta = live.get("eta_seconds", eta)
        if live.get("status") in {"completed", "failed", "cancelled"}:
            status_val = live["status"]

    return JobResponse(
        id=job.id,
        batch_id=job.batch_id,
        operation=job.operation,
        source_file_id=job.source_file_id,
        source_filename=job.source_filename,
        source_format=job.source_format,
        target_format=job.target_format,
        output_file_id=job.output_file_id,
        output_filename=job.output_filename,
        output_size_bytes=job.output_size_bytes,
        preset=job.preset,
        status=status_val,
        progress=round(float(progress), 1),
        message=message,
        eta_seconds=eta,
        error_message=job.error_message,
        limitation_notice=job.limitation_notice,
        preview_url=f"/api/preview/{job.output_file_id}" if job.output_file_id else None,
        download_url=f"/api/download/{job.output_file_id}" if job.output_file_id else None,
        created_at=job.created_at,
        started_at=job.started_at,
        completed_at=job.completed_at,
    )


@router.post("/convert/estimate", response_model=EstimateResponse)
def estimate_conversion(
    payload: EstimateRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    src = db.query(FileRecord).filter(FileRecord.id == payload.source_file_id, FileRecord.is_deleted == False).first()  # noqa: E712
    if not src:
        raise HTTPException(status_code=404, detail="Source file not found.")
    tgt = normalize_format(payload.target_format)
    supported = is_conversion_supported(src.detected_format, tgt)
    est = (
        estimate_output_size(src.size_bytes, src.detected_format, tgt, payload.preset, payload.options)
        if supported
        else None
    )
    return EstimateResponse(
        source_size_bytes=src.size_bytes,
        estimated_output_bytes=est,
        limitation_notice=get_limitation_notice(src.detected_format, tgt),
        supported=supported,
    )


@router.post("/convert", response_model=JobResponse, status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("60/minute")
def start_conversion(
    request: Request,
    payload: ConversionRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    src = (
        db.query(FileRecord)
        .filter(FileRecord.id == payload.source_file_id, FileRecord.is_deleted == False)  # noqa: E712
        .first()
    )
    if not src:
        raise HTTPException(status_code=404, detail="Source file not found or expired.")

    tgt = normalize_format(payload.target_format)
    if not is_conversion_supported(src.detected_format, tgt):
        raise HTTPException(
            status_code=400,
            detail=f"Conversion from {src.detected_format.upper()} to {tgt.upper()} is not supported.",
        )

    job = ConversionJob(
        id=uuid.uuid4().hex,
        user_id=user["id"],
        source_file_id=src.id,
        operation="convert",
        source_filename=src.original_filename,
        source_format=src.detected_format,
        target_format=tgt,
        preset=payload.preset or "balanced",
        options=payload.options,
        status="queued",
        progress=0.0,
        message="Queued for conversion",
        limitation_notice=get_limitation_notice(src.detected_format, tgt),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    progress_tracker.publish(job.id, "queued", 0.0, "Queued for conversion")
    task_id = enqueue_job(job.id)
    if task_id:
        job.celery_task_id = task_id
        db.commit()
    return serialize_job(job)


@router.post("/convert/batch", response_model=BatchResponse, status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("20/minute")
def start_batch_conversion(
    request: Request,
    payload: BatchConversionRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Batch conversion requires at least one file.")
    if len(payload.items) > 25:
        raise HTTPException(status_code=400, detail="Maximum 25 files per batch.")

    batch = ConversionBatch(
        id=uuid.uuid4().hex,
        user_id=user["id"],
        label=payload.label or f"Batch ({len(payload.items)} files)",
        total_jobs=len(payload.items),
        status="queued",
    )
    db.add(batch)
    db.flush()

    created_jobs: List[ConversionJob] = []
    for item in payload.items:
        src = (
            db.query(FileRecord)
            .filter(FileRecord.id == item.source_file_id, FileRecord.is_deleted == False)  # noqa: E712
            .first()
        )
        if not src:
            raise HTTPException(status_code=404, detail=f"File {item.source_file_id} not found.")
        tgt = normalize_format(item.target_format)
        if not is_conversion_supported(src.detected_format, tgt):
            raise HTTPException(
                status_code=400,
                detail=f"Conversion {src.detected_format.upper()} -> {tgt.upper()} is not supported.",
            )
        job = ConversionJob(
            id=uuid.uuid4().hex,
            user_id=user["id"],
            batch_id=batch.id,
            source_file_id=src.id,
            operation="convert",
            source_filename=src.original_filename,
            source_format=src.detected_format,
            target_format=tgt,
            preset=payload.preset or "balanced",
            options=item.options,
            status="queued",
            progress=0.0,
            message="Queued in batch",
            limitation_notice=get_limitation_notice(src.detected_format, tgt),
        )
        db.add(job)
        created_jobs.append(job)

    db.commit()
    for job in created_jobs:
        progress_tracker.publish(job.id, "queued", 0.0, "Queued in batch")
        enqueue_job(job.id)
        db.refresh(job)
    db.refresh(batch)

    return BatchResponse(
        id=batch.id,
        label=batch.label,
        status=batch.status,
        total_jobs=batch.total_jobs,
        completed_jobs=batch.completed_jobs,
        failed_jobs=batch.failed_jobs,
        jobs=[serialize_job(j) for j in created_jobs],
        created_at=batch.created_at,
    )


@router.post("/tools/run", response_model=JobResponse, status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("40/minute")
def run_special_tool(
    request: Request,
    payload: ToolJobRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    allowed_tools = {
        "pdf_merge",
        "pdf_split",
        "pdf_compress",
        "pdf_protect",
        "pdf_unlock",
        "pdf_to_images",
        "images_to_pdf",
        "archive_extract",
        "archive_create",
        "qr_generate",
        "video_compress",
        "image_compress",
    }
    if payload.tool_id not in allowed_tools:
        raise HTTPException(status_code=400, detail=f"Unknown tool: {payload.tool_id}")

    if payload.tool_id != "qr_generate" and not payload.file_ids:
        raise HTTPException(status_code=400, detail="This tool requires at least one uploaded file.")

    primary_id = payload.file_ids[0] if payload.file_ids else None
    extra_ids = payload.file_ids[1:] if len(payload.file_ids) > 1 else None

    src_name = "QR Code"
    src_fmt = "text"
    if primary_id:
        src = db.query(FileRecord).filter(FileRecord.id == primary_id, FileRecord.is_deleted == False).first()  # noqa: E712
        if not src:
            raise HTTPException(status_code=404, detail="Input file not found.")
        src_name = src.original_filename if len(payload.file_ids) == 1 else f"{src.original_filename} +{len(payload.file_ids)-1} more"
        src_fmt = src.detected_format

    default_targets = {
        "pdf_merge": "pdf",
        "pdf_split": "pdf" if payload.options.get("page_range") else "zip",
        "pdf_compress": "pdf",
        "pdf_protect": "pdf",
        "pdf_unlock": "pdf",
        "pdf_to_images": "zip",
        "images_to_pdf": "pdf",
        "archive_extract": "zip",
        "archive_create": str(payload.options.get("target_format", "zip")).lower(),
        "qr_generate": str(payload.options.get("target_format", "png")).lower(),
        "video_compress": "mp4",
        "image_compress": src_fmt,
    }

    job = ConversionJob(
        id=uuid.uuid4().hex,
        user_id=user["id"],
        source_file_id=primary_id,
        extra_source_file_ids=extra_ids,
        operation=payload.tool_id,
        source_filename=src_name,
        source_format=src_fmt,
        target_format=default_targets[payload.tool_id],
        preset=payload.preset or "balanced",
        options=payload.options,
        status="queued",
        progress=0.0,
        message="Queued tool job",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    progress_tracker.publish(job.id, "queued", 0.0, "Queued tool job")
    enqueue_job(job.id)
    return serialize_job(job)


@router.get("/jobs/{job_id}", response_model=JobResponse)
def get_job_status(
    job_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Conversion job not found.")
    return serialize_job(job)


@router.get("/batches/{batch_id}", response_model=BatchResponse)
def get_batch_status(
    batch_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    batch = db.query(ConversionBatch).filter(ConversionBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")
    jobs = db.query(ConversionJob).filter(ConversionJob.batch_id == batch_id).all()
    return BatchResponse(
        id=batch.id,
        label=batch.label,
        status=batch.status,
        total_jobs=len(jobs),
        completed_jobs=sum(1 for j in jobs if j.status == "completed"),
        failed_jobs=sum(1 for j in jobs if j.status in {"failed", "cancelled"}),
        jobs=[serialize_job(j) for j in jobs],
        created_at=batch.created_at,
    )


@router.post("/jobs/{job_id}/cancel", response_model=JobResponse)
def cancel_job(
    job_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Conversion job not found.")
    if job.status in {"completed", "failed", "cancelled"}:
        return serialize_job(job)

    progress_tracker.request_cancel(job_id)
    job.status = "cancelled"
    job.message = "Cancellation requested"
    db.commit()
    progress_tracker.publish(job_id, "cancelled", job.progress, "Cancellation requested")
    return serialize_job(job)


@router.websocket("/ws/jobs/{job_id}")
async def job_progress_websocket(websocket: WebSocket, job_id: str):
    """Stream real-time conversion progress updates over WebSocket."""
    await websocket.accept()
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue()

    def _on_update(payload: dict) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, payload)

    progress_tracker.subscribe(job_id, _on_update)
    try:
        # Send immediate snapshot from DB / progress tracker
        db = SessionLocal()
        try:
            job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
            if job:
                snap = serialize_job(job).model_dump(mode="json")
                await websocket.send_text(json.dumps(snap))
                if job.status in {"completed", "failed", "cancelled"}:
                    return
        finally:
            db.close()

        while True:
            try:
                payload = await asyncio.wait_for(queue.get(), timeout=1.5)
                await websocket.send_text(json.dumps(payload))
                if payload.get("status") in {"completed", "failed", "cancelled"}:
                    return
            except asyncio.TimeoutError:
                # Heartbeat poll against DB for multi-worker Celery deployments
                db = SessionLocal()
                try:
                    job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
                    if job:
                        snap = serialize_job(job).model_dump(mode="json")
                        await websocket.send_text(json.dumps(snap))
                        if job.status in {"completed", "failed", "cancelled"}:
                            return
                finally:
                    db.close()
    except WebSocketDisconnect:
        return
    finally:
        progress_tracker.unsubscribe(job_id, _on_update)
