"""Conversion history and user favorites CRUD routes."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.routes.convert import serialize_job
from app.core.security import get_current_user
from app.models.database import get_db
from app.models.entities import ConversionJob, FileRecord, UserFavorite
from app.schemas.conversions import FavoriteRequest, FavoriteResponse, JobResponse
from app.storage.manager import get_storage

router = APIRouter(tags=["history"])


@router.get("/history", response_model=List[JobResponse])
def list_history(
    status: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    query = db.query(ConversionJob).filter(
        ConversionJob.user_id == user["id"],
        ConversionJob.is_deleted == False,  # noqa: E712
    )
    if status and status != "all":
        query = query.filter(ConversionJob.status == status)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            (ConversionJob.source_filename.ilike(like))
            | (ConversionJob.target_format.ilike(like))
            | (ConversionJob.source_format.ilike(like))
        )
    jobs = query.order_by(ConversionJob.created_at.desc()).limit(limit).all()
    return [serialize_job(j) for j in jobs]


@router.delete("/history/{job_id}")
def delete_history_item(
    job_id: str,
    delete_files: bool = Query(default=True),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    job = db.query(ConversionJob).filter(ConversionJob.id == job_id, ConversionJob.user_id == user["id"]).first()
    if not job:
        raise HTTPException(status_code=404, detail="History record not found.")

    if delete_files:
        storage = get_storage()
        for fid in (job.source_file_id, job.output_file_id):
            if not fid:
                continue
            rec = db.query(FileRecord).filter(FileRecord.id == fid).first()
            if rec and not rec.is_deleted:
                storage.delete(rec.storage_key)
                rec.is_deleted = True

    job.is_deleted = True
    db.commit()
    return {"deleted": True, "job_id": job_id}


@router.delete("/history")
def clear_history(
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    storage = get_storage()
    jobs = db.query(ConversionJob).filter(ConversionJob.user_id == user["id"], ConversionJob.is_deleted == False).all()  # noqa: E712
    for job in jobs:
        for fid in (job.source_file_id, job.output_file_id):
            if not fid:
                continue
            rec = db.query(FileRecord).filter(FileRecord.id == fid).first()
            if rec and not rec.is_deleted:
                storage.delete(rec.storage_key)
                rec.is_deleted = True
        job.is_deleted = True
    db.commit()
    return {"cleared": len(jobs)}


@router.get("/favorites", response_model=List[FavoriteResponse])
def list_favorites(
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    favs = (
        db.query(UserFavorite)
        .filter(UserFavorite.user_id == user["id"])
        .order_by(UserFavorite.created_at.desc())
        .all()
    )
    return favs


@router.post("/favorites", response_model=FavoriteResponse)
def add_favorite(
    payload: FavoriteRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    existing = (
        db.query(UserFavorite)
        .filter(UserFavorite.user_id == user["id"], UserFavorite.favorite_key == payload.favorite_key)
        .first()
    )
    if existing:
        return existing
    fav = UserFavorite(
        user_id=user["id"],
        favorite_key=payload.favorite_key,
        label=payload.label,
        category=payload.category,
        source_format=payload.source_format,
        target_format=payload.target_format,
    )
    db.add(fav)
    db.commit()
    db.refresh(fav)
    return fav


@router.delete("/favorites/{favorite_key}")
def remove_favorite(
    favorite_key: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
):
    fav = (
        db.query(UserFavorite)
        .filter(UserFavorite.user_id == user["id"], UserFavorite.favorite_key == favorite_key)
        .first()
    )
    if fav:
        db.delete(fav)
        db.commit()
    return {"deleted": True, "favorite_key": favorite_key}
