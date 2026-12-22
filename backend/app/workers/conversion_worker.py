"""Background conversion worker supporting both Celery+Redis and bounded ThreadPool fallback."""

import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from app.core.capabilities import get_category, get_extension, get_mime_type, normalize_format
from app.core.config import get_settings
from app.core.file_validation import sanitize_filename
from app.core.progress import progress_tracker
from app.models.database import SessionLocal
from app.models.entities import ConversionBatch, ConversionJob, FileRecord
from app.services.dispatcher import execute_conversion, execute_tool
from app.storage.manager import compute_sha256, generate_storage_key, get_storage, job_temp_dir
from app.utils.subprocess_runner import ConversionCancelledError
from app.workers.celery_app import celery_app
from app.workers.cleanup import cleanup_expired_files

logger = logging.getLogger("convertx.worker")

_executor: Optional[ThreadPoolExecutor] = None


def _get_executor() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(max_workers=get_settings().MAX_CONCURRENT_WORKERS)
    return _executor


def _update_batch_rollup(db, batch_id: Optional[str]) -> None:
    if not batch_id:
        return
    batch = db.query(ConversionBatch).filter(ConversionBatch.id == batch_id).first()
    if not batch:
        return
    jobs = db.query(ConversionJob).filter(ConversionJob.batch_id == batch_id).all()
    batch.total_jobs = len(jobs)
    batch.completed_jobs = sum(1 for j in jobs if j.status == "completed")
    batch.failed_jobs = sum(1 for j in jobs if j.status in {"failed", "cancelled"})
    if batch.completed_jobs + batch.failed_jobs >= batch.total_jobs:
        if batch.failed_jobs == 0:
            batch.status = "completed"
        elif batch.completed_jobs == 0:
            batch.status = "failed"
        else:
            batch.status = "partial"
    else:
        batch.status = "processing"
    db.commit()


def process_conversion_job(job_id: str) -> None:
    """Execute a conversion or tool job end-to-end with real progress updates and strict cleanup."""
    db = SessionLocal()
    storage = get_storage()
    try:
        job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
        if not job:
            return

        if progress_tracker.is_cancelled(job_id) or job.status == "cancelled":
            job.status = "cancelled"
            job.message = "Cancelled before processing started"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            progress_tracker.publish(job_id, "cancelled", job.progress, job.message)
            _update_batch_rollup(db, job.batch_id)
            return

        job.status = "processing"
        job.progress = 5.0
        job.message = "Preparing source file"
        job.started_at = datetime.now(timezone.utc)
        db.commit()
        progress_tracker.publish(job_id, "processing", 5.0, job.message)
        _update_batch_rollup(db, job.batch_id)

        last_db_progress = 5.0

        def _report(pct: float, msg: str, eta: Optional[float] = None) -> None:
            nonlocal last_db_progress
            progress_tracker.publish(job_id, "processing", pct, msg, eta_seconds=eta)
            if pct - last_db_progress >= 8.0 or pct >= 95.0:
                last_db_progress = pct
                job.progress = round(pct, 1)
                job.message = msg
                job.eta_seconds = round(eta, 1) if eta is not None else None
                db.commit()

        def _cancelled() -> bool:
            return progress_tracker.is_cancelled(job_id)

        with job_temp_dir(prefix=f"cx_{job_id[:8]}_") as tmp_dir:
            input_dir = tmp_dir / "in"
            output_dir = tmp_dir / "out"
            input_dir.mkdir(parents=True, exist_ok=True)
            output_dir.mkdir(parents=True, exist_ok=True)

            if job.operation == "convert":
                src_rec = db.query(FileRecord).filter(FileRecord.id == job.source_file_id).first()
                if not src_rec or src_rec.is_deleted:
                    raise FileNotFoundError("Source file is missing or expired.")
                ext = get_extension(src_rec.detected_format)
                stem = Path(sanitize_filename(src_rec.original_filename)).stem
                if src_rec.detected_format == "tar.gz" and stem.lower().endswith(".tar"):
                    stem = stem[:-4]
                local_input = input_dir / f"{stem}{ext}"
                storage.download_to(src_rec.storage_key, local_input)

                out_path = execute_conversion(
                    input_path=local_input,
                    output_dir=output_dir,
                    source_format=src_rec.detected_format,
                    target_format=job.target_format,
                    preset=job.preset or "balanced",
                    options=job.options or {},
                    on_progress=_report,
                    is_cancelled=_cancelled,
                )
                out_fmt = normalize_format(job.target_format)
                display_out_name = sanitize_filename(f"{stem}{get_extension(out_fmt)}")
            else:
                file_ids: List[str] = []
                if job.source_file_id:
                    file_ids.append(job.source_file_id)
                if job.extra_source_file_ids:
                    for fid in job.extra_source_file_ids:
                        if fid not in file_ids:
                            file_ids.append(fid)

                input_files: List[tuple[Path, str]] = []
                for idx, fid in enumerate(file_ids):
                    rec = db.query(FileRecord).filter(FileRecord.id == fid).first()
                    if not rec or rec.is_deleted:
                        raise FileNotFoundError("One of the input files is missing or expired.")
                    ext = get_extension(rec.detected_format)
                    safe_name = sanitize_filename(rec.original_filename)
                    local_in = input_dir / f"{idx}_{Path(safe_name).stem}{ext}"
                    storage.download_to(rec.storage_key, local_in)
                    input_files.append((local_in, safe_name))

                out_path, out_fmt = execute_tool(
                    tool_id=job.operation,
                    input_files=input_files,
                    output_dir=output_dir,
                    preset=job.preset or "balanced",
                    options=job.options or {},
                    on_progress=_report,
                    is_cancelled=_cancelled,
                )
                display_out_name = sanitize_filename(out_path.name)

            if _cancelled():
                raise ConversionCancelledError("Conversion cancelled by user.")

            # Persist output to storage (R2 or local)
            out_key = generate_storage_key(f"outputs/{job.user_id}", out_fmt)
            out_mime = get_mime_type(out_fmt)
            out_size = out_path.stat().st_size
            out_sha = compute_sha256(out_path)
            storage.save_file(out_path, out_key, content_type=out_mime)

            out_record = FileRecord(
                user_id=job.user_id,
                original_filename=display_out_name,
                storage_key=out_key,
                storage_backend=storage.name,
                detected_format=out_fmt,
                mime_type=out_mime,
                category=get_category(out_fmt),
                size_bytes=out_size,
                sha256=out_sha,
                detection_method="generated",
                is_output=True,
            )
            db.add(out_record)
            db.flush()

            job.output_file_id = out_record.id
            job.output_filename = display_out_name
            job.output_size_bytes = out_size
            job.target_format = out_fmt
            job.status = "completed"
            job.progress = 100.0
            job.message = "Conversion completed successfully"
            job.eta_seconds = 0.0
            job.completed_at = datetime.now(timezone.utc)
            db.commit()

            progress_tracker.publish(
                job_id,
                "completed",
                100.0,
                job.message,
                eta_seconds=0.0,
                extra={
                    "output_file_id": out_record.id,
                    "output_filename": display_out_name,
                    "output_size_bytes": out_size,
                    "target_format": out_fmt,
                },
            )
            _update_batch_rollup(db, job.batch_id)

    except ConversionCancelledError:
        db.rollback()
        job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
        if job:
            job.status = "cancelled"
            job.message = "Conversion cancelled by user"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            _update_batch_rollup(db, job.batch_id)
        progress_tracker.publish(job_id, "cancelled", 0.0, "Conversion cancelled by user")

    except Exception as exc:
        logger.exception("Conversion job %s failed: %s", job_id, exc)
        db.rollback()
        job = db.query(ConversionJob).filter(ConversionJob.id == job_id).first()
        err_msg = str(exc)[:600] or "Unexpected error during file conversion."
        if job:
            job.status = "failed"
            job.error_message = err_msg
            job.message = err_msg
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            _update_batch_rollup(db, job.batch_id)
        progress_tracker.publish(job_id, "failed", 0.0, err_msg, extra={"error_message": err_msg})

    finally:
        progress_tracker.clear_cancel(job_id)
        db.close()


@celery_app.task(name="app.workers.conversion_worker.run_conversion_task")
def run_conversion_task(job_id: str) -> None:
    process_conversion_job(job_id)


@celery_app.task(name="app.workers.conversion_worker.cleanup_expired_files_task")
def cleanup_expired_files_task() -> dict:
    return cleanup_expired_files()


def enqueue_job(job_id: str) -> Optional[str]:
    """Dispatch job to Celery+Redis when enabled, else run asynchronously in bounded ThreadPool."""
    settings = get_settings()
    if settings.USE_CELERY:
        try:
            task = run_conversion_task.delay(job_id)
            return task.id
        except Exception as exc:
            logger.warning("Celery dispatch failed (%s); falling back to local thread pool.", exc)
    _get_executor().submit(process_conversion_job, job_id)
    return None
