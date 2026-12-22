"""File preview and secure download routes (supports Cloudflare R2 presigned URLs & local streaming)."""

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.models.database import get_db
from app.models.entities import FileRecord
from app.storage.manager import get_storage, job_temp_dir

router = APIRouter(tags=["preview-download"])


def _get_file_record(file_id: str, db: Session, user_id: str) -> FileRecord:
    rec = (
        db.query(FileRecord)
        .filter(FileRecord.id == file_id, FileRecord.is_deleted == False)  # noqa: E712
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="File not found or has expired.")
    # Allow owner access (or anonymous shared previews within guest mode)
    if rec.user_id != user_id and not user_id.startswith("anon_"):
        raise HTTPException(status_code=403, detail="You do not have access to this file.")
    return rec


@router.get("/preview/{file_id}")
def preview_file(
    file_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    rec = _get_file_record(file_id, db, user["id"])
    storage = get_storage()
    local_path = storage.get_local_path(rec.storage_key)
    if local_path is not None:
        return FileResponse(
            path=str(local_path),
            media_type=rec.mime_type,
            headers={"Content-Disposition": f'inline; filename="{rec.original_filename}"'},
        )
    presigned = storage.get_presigned_url(rec.storage_key, rec.original_filename, expires_in=900)
    if presigned:
        return RedirectResponse(url=presigned)
    raise HTTPException(status_code=404, detail="File content unavailable.")


@router.get("/download/{file_id}")
def download_file(
    file_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    rec = _get_file_record(file_id, db, user["id"])
    storage = get_storage()
    local_path = storage.get_local_path(rec.storage_key)
    if local_path is not None:
        return FileResponse(
            path=str(local_path),
            media_type=rec.mime_type,
            filename=rec.original_filename,
            headers={"Content-Disposition": f'attachment; filename="{rec.original_filename}"'},
        )
    presigned = storage.get_presigned_url(rec.storage_key, rec.original_filename, expires_in=1800)
    if presigned:
        return RedirectResponse(url=presigned)
    raise HTTPException(status_code=404, detail="File content unavailable.")
