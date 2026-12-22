"""Format capability discovery routes (single source of truth for the mobile app)."""

from fastapi import APIRouter

from app.core.capabilities import (
    ASPECT_RATIOS,
    CATEGORIES,
    CONVERSION_LIMITATIONS,
    CONVERSION_MATRIX,
    FORMAT_INFO,
    OFFLINE_CAPABLE_PAIRS,
    POPULAR_CONVERSIONS,
    SMART_PRESETS,
    SPECIAL_TOOLS,
    VIDEO_RESOLUTIONS,
    get_compatible_targets,
)

router = APIRouter(prefix="/formats", tags=["formats"])


@router.get("/capabilities")
def get_capabilities():
    return {
        "formats": FORMAT_INFO,
        "matrix": CONVERSION_MATRIX,
        "categories": CATEGORIES,
        "popular": POPULAR_CONVERSIONS,
        "tools": SPECIAL_TOOLS,
        "presets": list(SMART_PRESETS.values()),
        "limitations": CONVERSION_LIMITATIONS,
        "offline_pairs": OFFLINE_CAPABLE_PAIRS,
        "video_resolutions": VIDEO_RESOLUTIONS,
        "aspect_ratios": ASPECT_RATIOS,
    }


@router.get("/{source_format}/targets")
def get_targets(source_format: str):
    return {
        "source_format": source_format.lower().lstrip("."),
        "compatible_targets": get_compatible_targets(source_format),
    }
