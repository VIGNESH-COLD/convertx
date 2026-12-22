"""Persistent database entities for files, conversion jobs, batches, and user favorites."""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from app.core.config import get_settings
from app.models.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _default_expiry() -> datetime:
    return _utcnow() + timedelta(hours=get_settings().FILE_EXPIRATION_HOURS)


class FileRecord(Base):
    __tablename__ = "files"

    id = Column(String(64), primary_key=True, default=lambda: uuid.uuid4().hex)
    user_id = Column(String(128), index=True, nullable=False)
    original_filename = Column(String(255), nullable=False)
    storage_key = Column(String(512), nullable=False, unique=True)
    storage_backend = Column(String(32), nullable=False, default="local")
    detected_format = Column(String(32), nullable=False, index=True)
    mime_type = Column(String(128), nullable=False)
    category = Column(String(32), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    sha256 = Column(String(64), nullable=True)
    detection_method = Column(String(32), nullable=True)
    warning = Column(Text, nullable=True)
    is_output = Column(Boolean, default=False, nullable=False)
    is_deleted = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    expires_at = Column(DateTime(timezone=True), default=_default_expiry, nullable=False, index=True)


class ConversionBatch(Base):
    __tablename__ = "conversion_batches"

    id = Column(String(64), primary_key=True, default=lambda: uuid.uuid4().hex)
    user_id = Column(String(128), index=True, nullable=False)
    label = Column(String(255), nullable=True)
    total_jobs = Column(Integer, default=0, nullable=False)
    completed_jobs = Column(Integer, default=0, nullable=False)
    failed_jobs = Column(Integer, default=0, nullable=False)
    status = Column(String(32), default="queued", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    jobs = relationship("ConversionJob", back_populates="batch", cascade="all, delete-orphan")


class ConversionJob(Base):
    __tablename__ = "conversion_jobs"

    id = Column(String(64), primary_key=True, default=lambda: uuid.uuid4().hex)
    user_id = Column(String(128), index=True, nullable=False)
    batch_id = Column(String(64), ForeignKey("conversion_batches.id"), nullable=True, index=True)
    source_file_id = Column(String(64), ForeignKey("files.id"), nullable=True)
    extra_source_file_ids = Column(JSON, nullable=True)  # For merge / multi-image / archive creation
    output_file_id = Column(String(64), ForeignKey("files.id"), nullable=True)

    operation = Column(String(64), default="convert", nullable=False)  # convert, pdf_merge, pdf_split, etc.
    source_filename = Column(String(255), nullable=False)
    source_format = Column(String(32), nullable=False)
    target_format = Column(String(32), nullable=False)
    output_filename = Column(String(255), nullable=True)
    output_size_bytes = Column(Integer, nullable=True)
    preset = Column(String(32), nullable=True)
    options = Column(JSON, nullable=True)

    status = Column(String(32), default="queued", nullable=False, index=True)
    # queued | processing | completed | failed | cancelled
    progress = Column(Float, default=0.0, nullable=False)
    message = Column(Text, default="Queued for processing", nullable=True)
    eta_seconds = Column(Float, nullable=True)
    error_message = Column(Text, nullable=True)
    limitation_notice = Column(Text, nullable=True)
    celery_task_id = Column(String(128), nullable=True)

    is_deleted = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    source_file = relationship("FileRecord", foreign_keys=[source_file_id])
    output_file = relationship("FileRecord", foreign_keys=[output_file_id])
    batch = relationship("ConversionBatch", back_populates="jobs")


class UserFavorite(Base):
    __tablename__ = "user_favorites"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(128), index=True, nullable=False)
    favorite_key = Column(String(64), nullable=False)  # e.g. "pdf-docx" or "pdf_merge"
    label = Column(String(128), nullable=False)
    category = Column(String(32), nullable=False)
    source_format = Column(String(32), nullable=True)
    target_format = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
