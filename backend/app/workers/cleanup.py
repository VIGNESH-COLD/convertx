"""Expired file and orphaned temporary directory cleanup utility."""

import shutil
import time
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import get_settings
from app.models.database import SessionLocal
from app.models.entities import FileRecord
from app.storage.manager import get_storage


def cleanup_expired_files() -> dict:
    """Delete expired uploaded and converted files from storage and mark DB records deleted."""
    now = datetime.now(timezone.utc)
    storage = get_storage()
    deleted_files = 0
    cleaned_tmp_dirs = 0

    db = SessionLocal()
    try:
        expired = (
            db.query(FileRecord)
            .filter(FileRecord.is_deleted == False, FileRecord.expires_at <= now)  # noqa: E712
            .all()
        )
        for rec in expired:
            try:
                storage.delete(rec.storage_key)
            except Exception:
                pass
            rec.is_deleted = True
            deleted_files += 1
        if expired:
            db.commit()
    finally:
        db.close()

    # Reap orphaned temp directories older than 2 hours
    temp_root = Path(get_settings().TEMP_DIR)
    if temp_root.exists():
        cutoff = time.time() - 7200
        for child in temp_root.iterdir():
            try:
                if child.stat().st_mtime < cutoff:
                    if child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
                    else:
                        child.unlink(missing_ok=True)
                    cleaned_tmp_dirs += 1
            except OSError:
                pass

    return {"deleted_files": deleted_files, "cleaned_tmp_dirs": cleaned_tmp_dirs}
