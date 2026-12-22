"""Single source of truth for ConvertX supported formats, conversions, presets, and limitations.

Every conversion pair exposed by this module MUST have a real working backend implementation.
The mobile frontend fetches this matrix from GET /api/formats/capabilities so unsupported
combinations are never shown to users.
"""

from typing import Dict, List, Optional, Any

# Format metadata (category, mime types, display name, description)
FORMAT_INFO: Dict[str, Dict[str, Any]] = {
    # Documents
    "pdf": {"category": "document", "name": "PDF", "mime": "application/pdf", "ext": ".pdf"},
    "docx": {
        "category": "document",
        "name": "Word (DOCX)",
        "mime": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "ext": ".docx",
    },
    "doc": {"category": "document", "name": "Word (DOC)", "mime": "application/msword", "ext": ".doc"},
    "txt": {"category": "document", "name": "Plain Text", "mime": "text/plain", "ext": ".txt"},
    "html": {"category": "document", "name": "HTML", "mime": "text/html", "ext": ".html"},
    "rtf": {"category": "document", "name": "RTF", "mime": "application/rtf", "ext": ".rtf"},
    "odt": {
        "category": "document",
        "name": "OpenDocument",
        "mime": "application/vnd.oasis.opendocument.text",
        "ext": ".odt",
    },
    "pptx": {
        "category": "document",
        "name": "PowerPoint (PPTX)",
        "mime": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "ext": ".pptx",
    },
    "ppt": {
        "category": "document",
        "name": "PowerPoint (PPT)",
        "mime": "application/vnd.ms-powerpoint",
        "ext": ".ppt",
    },
    "xlsx": {
        "category": "document",
        "name": "Excel (XLSX)",
        "mime": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ext": ".xlsx",
    },
    "csv": {"category": "document", "name": "CSV", "mime": "text/csv", "ext": ".csv"},
    "epub": {"category": "document", "name": "EPUB", "mime": "application/epub+zip", "ext": ".epub"},
    "md": {"category": "other", "name": "Markdown", "mime": "text/markdown", "ext": ".md"},
    # Images
    "jpg": {"category": "image", "name": "JPEG", "mime": "image/jpeg", "ext": ".jpg"},
    "png": {"category": "image", "name": "PNG", "mime": "image/png", "ext": ".png"},
    "webp": {"category": "image", "name": "WebP", "mime": "image/webp", "ext": ".webp"},
    "avif": {"category": "image", "name": "AVIF", "mime": "image/avif", "ext": ".avif"},
    "bmp": {"category": "image", "name": "BMP", "mime": "image/bmp", "ext": ".bmp"},
    "ico": {"category": "image", "name": "ICO", "mime": "image/x-icon", "ext": ".ico"},
    "svg": {"category": "image", "name": "SVG", "mime": "image/svg+xml", "ext": ".svg"},
    "heic": {"category": "image", "name": "HEIC", "mime": "image/heic", "ext": ".heic"},
    "gif": {"category": "image", "name": "GIF", "mime": "image/gif", "ext": ".gif"},
    "tiff": {"category": "image", "name": "TIFF", "mime": "image/tiff", "ext": ".tiff"},
    # Video
    "mp4": {"category": "video", "name": "MP4", "mime": "video/mp4", "ext": ".mp4"},
    "mkv": {"category": "video", "name": "MKV", "mime": "video/x-matroska", "ext": ".mkv"},
    "avi": {"category": "video", "name": "AVI", "mime": "video/x-msvideo", "ext": ".avi"},
    "mov": {"category": "video", "name": "MOV", "mime": "video/quicktime", "ext": ".mov"},
    "webm": {"category": "video", "name": "WebM", "mime": "video/webm", "ext": ".webm"},
    # Audio
    "mp3": {"category": "audio", "name": "MP3", "mime": "audio/mpeg", "ext": ".mp3"},
    "wav": {"category": "audio", "name": "WAV", "mime": "audio/wav", "ext": ".wav"},
    "aac": {"category": "audio", "name": "AAC", "mime": "audio/aac", "ext": ".aac"},
    "flac": {"category": "audio", "name": "FLAC", "mime": "audio/flac", "ext": ".flac"},
    "ogg": {"category": "audio", "name": "OGG", "mime": "audio/ogg", "ext": ".ogg"},
    "m4a": {"category": "audio", "name": "M4A", "mime": "audio/mp4", "ext": ".m4a"},
    # Archives
    "zip": {"category": "archive", "name": "ZIP", "mime": "application/zip", "ext": ".zip"},
    "7z": {"category": "archive", "name": "7Z", "mime": "application/x-7z-compressed", "ext": ".7z"},
    "tar": {"category": "archive", "name": "TAR", "mime": "application/x-tar", "ext": ".tar"},
    "tar.gz": {"category": "archive", "name": "TAR.GZ", "mime": "application/gzip", "ext": ".tar.gz"},
    "rar": {"category": "archive", "name": "RAR", "mime": "application/vnd.rar", "ext": ".rar"},
    # Data / Other
    "json": {"category": "other", "name": "JSON", "mime": "application/json", "ext": ".json"},
    "xml": {"category": "other", "name": "XML", "mime": "application/xml", "ext": ".xml"},
}

# Extension aliases normalized to canonical format keys
EXTENSION_ALIASES: Dict[str, str] = {
    "jpeg": "jpg",
    "jpe": "jpg",
    "tif": "tiff",
    "heif": "heic",
    "htm": "html",
    "markdown": "md",
    "tgz": "tar.gz",
    "gz": "tar.gz",
    "text": "txt",
    "log": "txt",
    "wave": "wav",
    "mpga": "mp3",
}

# Supported source -> target format conversion matrix
CONVERSION_MATRIX: Dict[str, List[str]] = {
    # Documents
    "pdf": ["docx", "doc", "txt", "html", "pptx", "xlsx", "png", "jpg"],
    "docx": ["pdf", "txt", "html", "rtf", "odt"],
    "doc": ["pdf", "docx", "txt", "html", "rtf", "odt"],
    "pptx": ["pdf", "ppt", "jpg", "png"],
    "ppt": ["pdf", "pptx", "jpg"],
    "xlsx": ["pdf", "csv", "txt", "json"],
    "csv": ["xlsx", "json", "pdf", "txt"],
    "txt": ["pdf", "docx", "html"],
    "html": ["pdf", "docx", "txt"],
    "epub": ["pdf", "txt"],
    "md": ["pdf", "html", "docx", "txt"],
    # Images
    "jpg": ["png", "webp", "avif", "bmp", "ico", "tiff", "pdf"],
    "png": ["jpg", "webp", "avif", "bmp", "ico", "tiff", "pdf"],
    "webp": ["jpg", "png", "avif", "bmp", "pdf"],
    "avif": ["jpg", "png", "webp", "pdf"],
    "bmp": ["jpg", "png", "webp", "pdf"],
    "ico": ["png", "jpg", "webp"],
    "svg": ["png", "jpg", "webp", "pdf"],
    "heic": ["jpg", "png", "webp", "pdf"],
    "gif": ["png", "webp", "jpg", "mp4"],
    "tiff": ["jpg", "png", "webp", "pdf"],
    # Video
    "mp4": ["mkv", "avi", "mov", "webm", "gif", "mp3", "wav", "aac"],
    "mkv": ["mp4", "avi", "mov", "webm", "gif", "mp3", "wav", "aac"],
    "avi": ["mp4", "mkv", "mov", "webm", "gif", "mp3", "wav", "aac"],
    "mov": ["mp4", "mkv", "avi", "webm", "gif", "mp3", "wav", "aac"],
    "webm": ["mp4", "mkv", "avi", "mov", "gif", "mp3", "wav", "aac"],
    # Audio
    "mp3": ["wav", "aac", "flac", "ogg", "m4a", "mp4"],
    "wav": ["mp3", "aac", "flac", "ogg", "m4a", "mp4"],
    "aac": ["mp3", "wav", "flac", "ogg", "m4a", "mp4"],
    "flac": ["mp3", "wav", "aac", "ogg", "m4a", "mp4"],
    "ogg": ["mp3", "wav", "aac", "flac", "m4a", "mp4"],
    "m4a": ["mp3", "wav", "aac", "flac", "ogg", "mp4"],
    # Archives
    "zip": ["7z", "tar", "tar.gz"],
    "7z": ["zip", "tar", "tar.gz"],
    "tar": ["zip", "7z", "tar.gz"],
    "tar.gz": ["zip", "7z", "tar"],
    "rar": ["zip", "7z", "tar"],
    # Data
    "json": ["csv", "xml", "xlsx"],
    "xml": ["json", "csv"],
}

# Explicit, honest conversion limitation notices surfaced to the user before converting
CONVERSION_LIMITATIONS: Dict[str, str] = {
    "pdf->docx": "Complex multi-column layouts, custom fonts, or scanned PDFs may require minor formatting adjustments after conversion.",
    "pdf->doc": "Converted via DOCX intermediary using LibreOffice. Complex layouts may shift slightly.",
    "pdf->pptx": "Each PDF page is converted into an editable slide layout or slide image to preserve visual fidelity.",
    "pdf->xlsx": "Tabular data is extracted automatically; merged cells and non-standard borders may need manual review.",
    "pdf->html": "Absolute positioning and embedded fonts may differ across browsers.",
    "rar->zip": "Extraction requires an unrar-compatible binary installed on the host. Password-protected or RAR5 archives may have limited support with unrar-free.",
    "pptx->ppt": "Legacy PPT binary format may simplify newer PowerPoint animations, gradients, or SmartArt.",
    "audio->mp4": "Generates a static waveform card video track paired with your audio for easy sharing on video platforms.",
    "svg->jpg": "Transparent SVG backgrounds are flattened onto a white canvas in JPEG output.",
}

# Smart presets for UI & backend option resolution
SMART_PRESETS: Dict[str, Dict[str, Any]] = {
    "high_quality": {
        "id": "high_quality",
        "label": "High Quality",
        "description": "Best fidelity, larger file size",
        "image": {"quality": 95, "compress": False},
        "video": {"crf": 18, "video_bitrate": "8000k", "audio_bitrate": "256k", "preset": "slow"},
        "audio": {"bitrate": "320k", "sample_rate": 48000, "quality": 0},
        "pdf": {"compression_level": "low"},
    },
    "balanced": {
        "id": "balanced",
        "label": "Balanced",
        "description": "Recommended quality & speed",
        "image": {"quality": 82, "compress": True},
        "video": {"crf": 23, "video_bitrate": "3500k", "audio_bitrate": "128k", "preset": "medium"},
        "audio": {"bitrate": "192k", "sample_rate": 44100, "quality": 2},
        "pdf": {"compression_level": "medium"},
    },
    "small_size": {
        "id": "small_size",
        "label": "Small File Size",
        "description": "Smallest download for sharing",
        "image": {"quality": 62, "compress": True},
        "video": {"crf": 30, "video_bitrate": "1200k", "audio_bitrate": "96k", "preset": "fast"},
        "audio": {"bitrate": "128k", "sample_rate": 44100, "quality": 5},
        "pdf": {"compression_level": "high"},
    },
}

# Category definitions for Mobile Home Screen
CATEGORIES: List[Dict[str, Any]] = [
    {
        "id": "document",
        "title": "Documents",
        "subtitle": "PDF, DOCX, PPTX, XLSX, EPUB",
        "icon": "file-text",
        "color": "#6C63FF",
        "formats": ["pdf", "docx", "doc", "txt", "html", "rtf", "odt", "pptx", "ppt", "xlsx", "csv", "epub"],
    },
    {
        "id": "image",
        "title": "Images",
        "subtitle": "JPG, PNG, WEBP, AVIF, HEIC, SVG",
        "icon": "image",
        "color": "#00C2A8",
        "formats": ["jpg", "png", "webp", "avif", "bmp", "ico", "svg", "heic", "gif", "tiff"],
    },
    {
        "id": "video",
        "title": "Videos",
        "subtitle": "MP4, MKV, AVI, MOV, WEBM, GIF",
        "icon": "film",
        "color": "#F59E0B",
        "formats": ["mp4", "mkv", "avi", "mov", "webm"],
    },
    {
        "id": "audio",
        "title": "Audio",
        "subtitle": "MP3, WAV, AAC, FLAC, OGG, M4A",
        "icon": "music",
        "color": "#EC4899",
        "formats": ["mp3", "wav", "aac", "flac", "ogg", "m4a"],
    },
    {
        "id": "archive",
        "title": "Archives",
        "subtitle": "ZIP, 7Z, TAR, TAR.GZ, RAR",
        "icon": "archive",
        "color": "#3B82F6",
        "formats": ["zip", "7z", "tar", "tar.gz", "rar"],
    },
    {
        "id": "other",
        "title": "Other Tools",
        "subtitle": "PDF Tools, QR, JSON, XML, MD",
        "icon": "tool",
        "color": "#8B5CF6",
        "formats": ["json", "xml", "md", "csv", "pdf"],
    },
]

# Popular conversion shortcuts surfaced on the Home screen
POPULAR_CONVERSIONS: List[Dict[str, str]] = [
    {"id": "pdf-docx", "source": "pdf", "target": "docx", "label": "PDF to Word", "category": "document"},
    {"id": "docx-pdf", "source": "docx", "target": "pdf", "label": "Word to PDF", "category": "document"},
    {"id": "jpg-png", "source": "jpg", "target": "png", "label": "JPG to PNG", "category": "image"},
    {"id": "heic-jpg", "source": "heic", "target": "jpg", "label": "HEIC to JPG", "category": "image"},
    {"id": "png-webp", "source": "png", "target": "webp", "label": "PNG to WebP", "category": "image"},
    {"id": "mp4-mp3", "source": "mp4", "target": "mp3", "label": "MP4 to MP3", "category": "video"},
    {"id": "mov-mp4", "source": "mov", "target": "mp4", "label": "MOV to MP4", "category": "video"},
    {"id": "mp4-gif", "source": "mp4", "target": "gif", "label": "Video to GIF", "category": "video"},
    {"id": "wav-mp3", "source": "wav", "target": "mp3", "label": "WAV to MP3", "category": "audio"},
    {"id": "zip-7z", "source": "zip", "target": "7z", "label": "ZIP to 7Z", "category": "archive"},
    {"id": "json-csv", "source": "json", "target": "csv", "label": "JSON to CSV", "category": "other"},
    {"id": "md-pdf", "source": "md", "target": "pdf", "label": "Markdown to PDF", "category": "other"},
]

# Specialized tools exposed in Tools Hub
SPECIAL_TOOLS: List[Dict[str, Any]] = [
    {
        "id": "pdf_merge",
        "title": "Merge PDFs",
        "description": "Combine multiple PDF files into one document",
        "category": "pdf",
        "multiple": True,
        "accepted": ["pdf"],
        "output": "pdf",
        "icon": "layers",
    },
    {
        "id": "pdf_split",
        "title": "Split PDF",
        "description": "Extract selected pages or split every page into a ZIP",
        "category": "pdf",
        "multiple": False,
        "accepted": ["pdf"],
        "output": "pdf",
        "icon": "scissors",
    },
    {
        "id": "pdf_compress",
        "title": "Compress PDF",
        "description": "Reduce PDF file size using Ghostscript optimization",
        "category": "pdf",
        "multiple": False,
        "accepted": ["pdf"],
        "output": "pdf",
        "icon": "minimize-2",
    },
    {
        "id": "pdf_protect",
        "title": "Protect PDF",
        "description": "Add AES-256 password encryption to a PDF",
        "category": "pdf",
        "multiple": False,
        "accepted": ["pdf"],
        "output": "pdf",
        "icon": "lock",
    },
    {
        "id": "pdf_unlock",
        "title": "Unlock PDF",
        "description": "Remove password protection using your password",
        "category": "pdf",
        "multiple": False,
        "accepted": ["pdf"],
        "output": "pdf",
        "icon": "unlock",
    },
    {
        "id": "pdf_to_images",
        "title": "PDF to Images",
        "description": "Export every PDF page as crisp PNG or JPG images",
        "category": "pdf",
        "multiple": False,
        "accepted": ["pdf"],
        "output": "zip",
        "icon": "image",
    },
    {
        "id": "images_to_pdf",
        "title": "Images to PDF",
        "description": "Combine multiple images into a single PDF document",
        "category": "pdf",
        "multiple": True,
        "accepted": ["jpg", "png", "webp", "bmp", "tiff", "heic"],
        "output": "pdf",
        "icon": "file-plus",
    },
    {
        "id": "archive_extract",
        "title": "Extract Archive",
        "description": "Safely inspect and unpack ZIP, 7Z, TAR, or RAR archives",
        "category": "archive",
        "multiple": False,
        "accepted": ["zip", "7z", "tar", "tar.gz", "rar"],
        "output": "zip",
        "icon": "folder-open",
    },
    {
        "id": "archive_create",
        "title": "Create Archive",
        "description": "Bundle multiple files into a ZIP, 7Z, or TAR.GZ archive",
        "category": "archive",
        "multiple": True,
        "accepted": ["*"],
        "output": "zip",
        "icon": "package",
    },
    {
        "id": "qr_generate",
        "title": "QR Code Generator",
        "description": "Generate high-resolution PNG, JPG, or SVG QR codes",
        "category": "utility",
        "multiple": False,
        "accepted": [],
        "output": "png",
        "icon": "grid",
    },
    {
        "id": "video_compress",
        "title": "Compress Video",
        "description": "Shrink video size while preserving crisp playback quality",
        "category": "video",
        "multiple": False,
        "accepted": ["mp4", "mkv", "avi", "mov", "webm"],
        "output": "mp4",
        "icon": "minimize",
    },
    {
        "id": "image_compress",
        "title": "Compress Image",
        "description": "Optimize JPG, PNG, WebP, or AVIF images with custom quality",
        "category": "image",
        "multiple": True,
        "accepted": ["jpg", "png", "webp", "avif"],
        "output": "same",
        "icon": "zap",
    },
]

# Formats that can also run offline directly on the mobile device
OFFLINE_CAPABLE_PAIRS: List[Dict[str, str]] = [
    {"source": "json", "target": "csv"},
    {"source": "csv", "target": "json"},
    {"source": "xml", "target": "json"},
    {"source": "json", "target": "xml"},
    {"source": "md", "target": "html"},
    {"source": "txt", "target": "html"},
]

VIDEO_RESOLUTIONS: List[Dict[str, Any]] = [
    {"id": "original", "label": "Original", "width": None, "height": None},
    {"id": "360p", "label": "360p", "width": 640, "height": 360},
    {"id": "480p", "label": "480p", "width": 854, "height": 480},
    {"id": "720p", "label": "720p HD", "width": 1280, "height": 720},
    {"id": "1080p", "label": "1080p Full HD", "width": 1920, "height": 1080},
    {"id": "1440p", "label": "1440p 2K", "width": 2560, "height": 1440},
    {"id": "4k", "label": "4K UHD", "width": 3840, "height": 2160},
]

ASPECT_RATIOS: List[str] = ["original", "16:9", "9:16", "4:3", "1:1", "21:9"]


def normalize_format(fmt: str) -> str:
    """Normalize an extension or format string to a canonical format key."""
    cleaned = fmt.strip().lower().lstrip(".")
    if cleaned.endswith(".gz") and cleaned.count(".") >= 1:
        return "tar.gz"
    return EXTENSION_ALIASES.get(cleaned, cleaned)


def get_compatible_targets(source_format: str) -> List[str]:
    """Return strictly supported output formats for a source format."""
    src = normalize_format(source_format)
    return list(CONVERSION_MATRIX.get(src, []))


def is_conversion_supported(source_format: str, target_format: str) -> bool:
    """Verify whether source -> target conversion is supported."""
    src = normalize_format(source_format)
    tgt = normalize_format(target_format)
    return tgt in CONVERSION_MATRIX.get(src, [])


def get_limitation_notice(source_format: str, target_format: str) -> Optional[str]:
    """Return honest limitation note if applicable."""
    src = normalize_format(source_format)
    tgt = normalize_format(target_format)
    if f"{src}->{tgt}" in CONVERSION_LIMITATIONS:
        return CONVERSION_LIMITATIONS[f"{src}->{tgt}"]
    if src in {"mp3", "wav", "aac", "flac", "ogg", "m4a"} and tgt == "mp4":
        return CONVERSION_LIMITATIONS["audio->mp4"]
    return None


def get_category(fmt: str) -> str:
    """Return category string for a canonical format."""
    info = FORMAT_INFO.get(normalize_format(fmt))
    return info["category"] if info else "other"


def get_mime_type(fmt: str) -> str:
    """Return MIME type for a canonical format."""
    info = FORMAT_INFO.get(normalize_format(fmt))
    return info["mime"] if info else "application/octet-stream"


def get_extension(fmt: str) -> str:
    """Return dotted extension for a canonical format."""
    norm = normalize_format(fmt)
    info = FORMAT_INFO.get(norm)
    return info["ext"] if info else f".{norm}"
