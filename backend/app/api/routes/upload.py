"""Secure file upload routes supporting standard multipart uploads and chunked uploads for large files."""

import shutil
import uuid
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.core.capabilities import get_compatible_targets, get_extension
from app.core.config import get_settings
from app.core.file_validation import FileValidationError, sanitize_filename, validate_and_detect_file
from app.core.security import get_current_user, limiter
from app.models.database import get_db
from app.models.entities import FileRecord
from app.schemas.files import ChunkCompleteRequest, ChunkInitRequest, ChunkInitResponse, FileMetadataResponse
from app.services.malware_scanner import scan_file
from app.storage.manager import compute_sha256, generate_storage_key, get_storage, job_temp_dir

router = APIRouter(prefix="/upload", tags=["upload"])


def _to_response(rec: FileRecord) -> FileMetadataResponse:
    return FileMetadataResponse(
        id=rec.id,
        original_filename=rec.original_filename,
        detected_format=rec.detected_format,
        mime_type=rec.mime_type,
        category=rec.category,
        size_bytes=rec.size_bytes,
        detection_method=rec.detection_method,
        warning=rec.warning,
        compatible_targets=get_compatible_targets(rec.detected_format),
        preview_url=f"/api/preview/{rec.id}",
        download_url=f"/api/download/{rec.id}",
        created_at=rec.created_at,
        expires_at=rec.expires_at,
    )


def _ingest_validated_file(local_path: Path, original_filename: str, user_id: str, db: Session) -> FileRecord:
    safe_name = sanitize_filename(original_filename)
    try:
        detected = validate_and_detect_file(local_path, safe_name)
    except FileValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    is_safe, reason = scan_file(local_path, detected.format)
    if not is_safe:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)

    storage = get_storage()
    key = generate_storage_key(f"uploads/{user_id}", detected.format)
    storage.save_file(local_path, key, content_type=detected.mime_type)
    sha256 = compute_sha256(local_path)

    rec = FileRecord(
        user_id=user_id,
        original_filename=safe_name,
        storage_key=key,
        storage_backend=storage.name,
        detected_format=detected.format,
        mime_type=detected.mime_type,
        category=detected.category,
        size_bytes=detected.size_bytes,
        sha256=sha256,
        detection_method=detected.detection_method,
        warning=detected.warning,
        is_output=False,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


@router.post("", response_model=FileMetadataResponse)
@limiter.limit("60/minute")
async def upload_single_file(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    settings = get_settings()
    max_bytes = settings.max_file_size_bytes

    with job_temp_dir(prefix="upl_") as tmp:
        safe_name = sanitize_filename(file.filename or "upload")
        dest = tmp / safe_name
        written = 0
        with open(dest, "wb") as out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {settings.MAX_FILE_SIZE_MB} MB.",
                    )
                out.write(chunk)
        rec = _ingest_validated_file(dest, safe_name, user["id"], db)
    return _to_response(rec)


@router.post("/batch", response_model=List[FileMetadataResponse])
@limiter.limit("30/minute")
async def upload_multiple_files(
    request: Request,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    if len(files) > 25:
        raise HTTPException(status_code=400, detail="Maximum 25 files per batch upload.")
    results: List[FileMetadataResponse] = []
    settings = get_settings()
    for f in files:
        with job_temp_dir(prefix="upl_") as tmp:
            safe_name = sanitize_filename(f.filename or "upload")
            dest = tmp / safe_name
            written = 0
            with open(dest, "wb") as out:
                while True:
                    chunk = await f.read(1024 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > settings.max_file_size_bytes:
                        raise HTTPException(status_code=413, detail=f"{safe_name} exceeds size limit.")
                    out.write(chunk)
            rec = _ingest_validated_file(dest, safe_name, user["id"], db)
            results.append(_to_response(rec))
    return results


@router.post("/chunk/init", response_model=ChunkInitResponse)
async def init_chunked_upload(
    payload: ChunkInitRequest,
    user: dict = Depends(get_current_user),
):
    settings = get_settings()
    if payload.total_size > settings.max_file_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_FILE_SIZE_MB} MB.",
        )
    if payload.total_chunks <= 0 or payload.total_chunks > 200:
        raise HTTPException(status_code=400, detail="Invalid total_chunks value.")
    upload_id = uuid.uuid4().hex
    chunk_dir = Path(settings.TEMP_DIR) / f"chunks_{user['id']}_{upload_id}"
    chunk_dir.mkdir(parents=True, exist_ok=True)
    return ChunkInitResponse(
        upload_id=upload_id,
        chunk_size_bytes=settings.CHUNK_SIZE_MB * 1024 * 1024,
        total_chunks=payload.total_chunks,
    )


@router.post("/chunk/part")
async def upload_chunk_part(
    upload_id: str = Form(...),
    chunk_index: int = Form(...),
    chunk: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    settings = get_settings()
    safe_id = "".join(c for c in upload_id if c.isalnum())
    chunk_dir = Path(settings.TEMP_DIR) / f"chunks_{user['id']}_{safe_id}"
    if not chunk_dir.exists():
        raise HTTPException(status_code=404, detail="Chunk upload session not found or expired.")
    part_path = chunk_dir / f"{chunk_index:05d}.part"
    with open(part_path, "wb") as out:
        while True:
            data = await chunk.read(1024 * 1024)
            if not data:
                break
            out.write(data)
    return {"upload_id": safe_id, "chunk_index": chunk_index, "status": "received"}


@router.post("/chunk/complete", response_model=FileMetadataResponse)
async def complete_chunked_upload(
    payload: ChunkCompleteRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    settings = get_settings()
    safe_id = "".join(c for c in payload.upload_id if c.isalnum())
    chunk_dir = Path(settings.TEMP_DIR) / f"chunks_{user['id']}_{safe_id}"
    if not chunk_dir.exists():
        raise HTTPException(status_code=404, detail="Chunk upload session not found.")

    try:
        safe_name = sanitize_filename(payload.filename)
        assembled = chunk_dir / safe_name
        written = 0
        with open(assembled, "wb") as out:
            for idx in range(payload.total_chunks):
                part = chunk_dir / f"{idx:05d}.part"
                if not part.exists():
                    raise HTTPException(status_code=400, detail=f"Missing upload chunk #{idx}.")
                with open(part, "rb") as src:
                    while True:
                        buf = src.read(1024 * 1024)
                        if not buf:
                            break
                        written += len(buf)
                        if written > settings.max_file_size_bytes:
                            raise HTTPException(status_code=413, detail="Assembled file exceeds size limit.")
                        out.write(buf)
        rec = _ingest_validated_file(assembled, safe_name, user["id"], db)
        return _to_response(rec)
    finally:
        shutil.rmtree(chunk_dir, ignore_errors=True)


@router.delete("/files/{file_id}")
async def delete_file(
    file_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    rec = db.query(FileRecord).filter(FileRecord.id == file_id, FileRecord.user_id == user["id"]).first()
    if not rec:
        raise HTTPException(status_code=404, detail="File not found.")
    if not rec.is_deleted:
        get_storage().delete(rec.storage_key)
        rec.is_deleted = True
        db.commit()
    return {"deleted": True, "file_id": file_id}
