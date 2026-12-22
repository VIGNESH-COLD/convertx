"""Estimate converted output file size based on format, preset, bitrate, and quality."""

from typing import Any, Dict, Optional


def estimate_output_size(
    source_size_bytes: int,
    source_format: str,
    target_format: str,
    preset: Optional[str] = "balanced",
    options: Optional[Dict[str, Any]] = None,
) -> Optional[int]:
    """Return a realistic rough estimate (in bytes) for UI display before conversion."""
    opts = options or {}
    src = source_format.lower()
    tgt = target_format.lower()

    preset_factor = {
        "high_quality": 1.15,
        "balanced": 0.78,
        "small_size": 0.45,
    }.get(preset or "balanced", 0.78)

    # Images
    if tgt in {"jpg", "jpeg", "webp", "avif"}:
        q = float(opts.get("quality", 82))
        ratio = max(0.08, min(1.8, (q / 85.0) * (0.45 if tgt == "avif" else 0.65 if tgt == "webp" else 0.85)))
        if src == "png":
            ratio *= 0.45
        elif src == "bmp":
            ratio *= 0.12
        return max(1024, int(source_size_bytes * ratio))
    if tgt == "png":
        return max(1024, int(source_size_bytes * (2.2 if src in {"jpg", "webp"} else 0.9)))
    if tgt == "bmp":
        return max(2048, int(source_size_bytes * 5.0))
    if tgt == "ico":
        return max(2048, min(256 * 1024, int(source_size_bytes * 0.2)))

    # Audio
    audio_multipliers = {"flac": 2.8, "wav": 6.5, "mp3": 0.85, "aac": 0.75, "ogg": 0.72, "m4a": 0.8}
    if tgt in audio_multipliers and src in audio_multipliers:
        rel = (audio_multipliers[tgt] / audio_multipliers[src]) * preset_factor
        return max(4096, int(source_size_bytes * rel))
    if tgt in {"mp3", "wav", "aac"} and src in {"mp4", "mkv", "avi", "mov", "webm"}:
        return max(8192, int(source_size_bytes * (0.28 if tgt == "wav" else 0.08)))

    # Video
    if tgt in {"mp4", "mkv", "avi", "mov", "webm"} and src in {"mp4", "mkv", "avi", "mov", "webm"}:
        res_factor = {
            "360p": 0.35,
            "480p": 0.55,
            "720p": 0.8,
            "1080p": 1.0,
            "1440p": 1.5,
            "4k": 2.6,
        }.get(str(opts.get("resolution", "original")).lower(), 1.0)
        return max(16384, int(source_size_bytes * preset_factor * res_factor))
    if tgt == "gif":
        return max(16384, int(source_size_bytes * 0.65))

    # Archives
    if tgt in {"7z", "tar.gz"}:
        return max(512, int(source_size_bytes * (0.78 if tgt == "7z" else 0.92)))
    if tgt in {"zip", "tar"}:
        return max(512, int(source_size_bytes * (1.02 if tgt == "zip" else 1.15)))

    # Documents & data
    if tgt == "pdf":
        return max(2048, int(source_size_bytes * (0.65 if src == "pdf" and preset == "small_size" else 1.1)))
    if tgt in {"txt", "csv"}:
        return max(128, int(source_size_bytes * 0.25))
    if tgt in {"docx", "pptx", "xlsx"}:
        return max(4096, int(source_size_bytes * 1.15))

    return max(512, int(source_size_bytes * 0.95))
