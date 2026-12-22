"""Pydantic schemas for file upload, detection, and metadata responses."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict


class FileMetadataResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    original_filename: str
    detected_format: str
    mime_type: str
    category: str
    size_bytes: int
    detection_method: Optional[str] = None
    warning: Optional[str] = None
    compatible_targets: List[str] = []
    preview_url: str
    download_url: str
    created_at: datetime
    expires_at: datetime


class ChunkInitRequest(BaseModel):
    filename: str
    total_size: int
    total_chunks: int


class ChunkInitResponse(BaseModel):
    upload_id: str
    chunk_size_bytes: int
    total_chunks: int


class ChunkCompleteRequest(BaseModel):
    upload_id: str
    filename: str
    total_chunks: int
