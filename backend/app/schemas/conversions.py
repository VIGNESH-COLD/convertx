"""Pydantic schemas for conversion jobs, batches, tools, estimates, and favorites."""

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class ConversionRequest(BaseModel):
    source_file_id: str
    target_format: str
    preset: Optional[str] = "balanced"
    options: Dict[str, Any] = Field(default_factory=dict)


class BatchConversionItem(BaseModel):
    source_file_id: str
    target_format: str
    options: Dict[str, Any] = Field(default_factory=dict)


class BatchConversionRequest(BaseModel):
    items: List[BatchConversionItem]
    preset: Optional[str] = "balanced"
    label: Optional[str] = None


class ToolJobRequest(BaseModel):
    tool_id: str  # pdf_merge, pdf_split, pdf_compress, pdf_protect, pdf_unlock, pdf_to_images, images_to_pdf, archive_extract, archive_create, qr_generate
    file_ids: List[str] = Field(default_factory=list)
    options: Dict[str, Any] = Field(default_factory=dict)
    preset: Optional[str] = "balanced"


class EstimateRequest(BaseModel):
    source_file_id: str
    target_format: str
    preset: Optional[str] = "balanced"
    options: Dict[str, Any] = Field(default_factory=dict)


class EstimateResponse(BaseModel):
    source_size_bytes: int
    estimated_output_bytes: Optional[int]
    limitation_notice: Optional[str] = None
    supported: bool = True


class JobResponse(BaseModel):
    id: str
    batch_id: Optional[str] = None
    operation: str
    source_file_id: Optional[str] = None
    source_filename: str
    source_format: str
    target_format: str
    output_file_id: Optional[str] = None
    output_filename: Optional[str] = None
    output_size_bytes: Optional[int] = None
    preset: Optional[str] = None
    status: str
    progress: float
    message: Optional[str] = None
    eta_seconds: Optional[float] = None
    error_message: Optional[str] = None
    limitation_notice: Optional[str] = None
    preview_url: Optional[str] = None
    download_url: Optional[str] = None
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class BatchResponse(BaseModel):
    id: str
    label: Optional[str] = None
    status: str
    total_jobs: int
    completed_jobs: int
    failed_jobs: int
    jobs: List[JobResponse]
    created_at: datetime


class FavoriteRequest(BaseModel):
    favorite_key: str
    label: str
    category: str
    source_format: Optional[str] = None
    target_format: Optional[str] = None


class FavoriteResponse(BaseModel):
    favorite_key: str
    label: str
    category: str
    source_format: Optional[str] = None
    target_format: Optional[str] = None
    created_at: datetime
