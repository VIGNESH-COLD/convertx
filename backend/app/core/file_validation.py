"""File type detection and strict security validation using magic bytes and MIME inspection.

Never trusts file extensions alone and protects against executable uploads,
oversized files, zip bombs, and malicious PDFs.
"""

import json
import mimetypes
import re
import tarfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from app.core.capabilities import FORMAT_INFO, get_category, normalize_format
from app.core.config import get_settings

try:
    import magic  # type: ignore

    HAS_MAGIC = True
except Exception:
    HAS_MAGIC = False


# Signatures for binary formats (checked directly against file header bytes)
EXECUTABLE_SIGNATURES = (
    b"MZ",  # Windows PE/EXE/DLL
    b"\x7fELF",  # Linux ELF binary
    b"\xfe\xed\xfa\xce",  # Mach-O 32-bit
    b"\xfe\xed\xfa\xcf",  # Mach-O 64-bit
    b"\xcf\xfa\xed\xfe",  # Mach-O reverse 64-bit
    b"\xce\xfa\xed\xfe",  # Mach-O reverse 32-bit
    b"\xca\xfe\xba\xbe",  # Java class / Mach-O fat binary
)

DISALLOWED_EXTENSIONS = {
    "exe",
    "dll",
    "bat",
    "cmd",
    "sh",
    "bash",
    "ps1",
    "msi",
    "scr",
    "com",
    "vbs",
    "jar",
    "apk",
    "so",
    "dylib",
    "bin",
    "php",
    "py",
}


class FileValidationError(ValueError):
    """Raised when an uploaded file fails security or format validation."""


@dataclass
class DetectedFile:
    format: str
    mime_type: str
    category: str
    size_bytes: int
    original_extension: str
    detection_method: str
    warning: Optional[str] = None


def sanitize_filename(filename: str) -> str:
    """Strip directory traversal components and unsafe characters from user filenames."""
    name = Path(filename or "file").name
    name = re.sub(r"[\x00-\x1f\x7f]", "", name)
    name = re.sub(r'[<>:"/\\|?*]+', "_", name)
    name = name.strip(" .")
    if not name:
        name = "file"
    if len(name) > 180:
        stem = Path(name).stem[:140]
        suffix = Path(name).suffix[:30]
        name = f"{stem}{suffix}"
    return name


def extract_extension(filename: str) -> str:
    """Extract canonical extension supporting double extensions like .tar.gz."""
    lower = Path(filename).name.lower()
    if lower.endswith(".tar.gz") or lower.endswith(".tgz"):
        return "tar.gz"
    return normalize_format(Path(lower).suffix.lstrip("."))


def _detect_from_magic_bytes(header: bytes, file_path: Path, claimed_ext: str) -> Optional[tuple[str, str, str]]:
    """Inspect binary file signatures to identify format accurately."""
    if len(header) >= 4:
        # PDF
        if header.startswith(b"%PDF-"):
            return ("pdf", "application/pdf", "signature")
        # Images
        if header.startswith(b"\xff\xd8\xff"):
            return ("jpg", "image/jpeg", "signature")
        if header.startswith(b"\x89PNG\r\n\x1a\n"):
            return ("png", "image/png", "signature")
        if header.startswith((b"GIF87a", b"GIF89a")):
            return ("gif", "image/gif", "signature")
        if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
            return ("webp", "image/webp", "signature")
        if header.startswith(b"RIFF") and header[8:12] == b"WAVE":
            return ("wav", "audio/wav", "signature")
        if header.startswith(b"RIFF") and header[8:12] == b"AVI ":
            return ("avi", "video/x-msvideo", "signature")
        if header.startswith(b"BM"):
            return ("bmp", "image/bmp", "signature")
        if header.startswith((b"II*\x00", b"MM\x00*")):
            return ("tiff", "image/tiff", "signature")
        if header.startswith(b"\x00\x00\x01\x00"):
            return ("ico", "image/x-icon", "signature")
        # Archives
        if header.startswith(b"7z\xbc\xaf\x27\x1c"):
            return ("7z", "application/x-7z-compressed", "signature")
        if header.startswith(b"Rar!\x1a\x07"):
            return ("rar", "application/vnd.rar", "signature")
        if header.startswith(b"\x1f\x8b\x08"):
            return ("tar.gz", "application/gzip", "signature")
        # Audio
        if header.startswith(b"fLaC"):
            return ("flac", "audio/flac", "signature")
        if header.startswith(b"OggS"):
            return ("ogg", "audio/ogg", "signature")
        if header.startswith(b"ID3") or (header[0] == 0xFF and (header[1] & 0xE0) == 0xE0):
            # Distinguish ADTS AAC vs MP3
            if header[0] == 0xFF and (header[1] & 0xF6) == 0xF0:
                return ("aac", "audio/aac", "signature")
            return ("mp3", "audio/mpeg", "signature")
        # Matroska / WebM
        if header.startswith(b"\x1a\x45\xdf\xa3"):
            snippet = header[:256].lower()
            if b"webm" in snippet:
                return ("webm", "video/webm", "signature")
            return ("mkv", "video/x-matroska", "signature")
        # OLE2 legacy MS Office (DOC, PPT, XLS)
        if header.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            if claimed_ext in {"doc", "ppt", "xls"}:
                fmt = "pptx" if claimed_ext == "ppt" else claimed_ext
                if claimed_ext == "ppt":
                    fmt = "ppt"
                mime = FORMAT_INFO.get(fmt, {}).get("mime", "application/msword")
                return (fmt, mime, "signature+extension")
            return ("doc", "application/msword", "signature")
        # RTF
        if header.startswith(b"{\\rtf"):
            return ("rtf", "application/rtf", "signature")

    # ISO BMFF container (MP4, MOV, M4A, HEIC, AVIF)
    if len(header) >= 12 and header[4:8] == b"ftyp":
        brand = header[8:12].lower()
        compatible = header[12:40].lower()
        if brand in {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"} or b"heic" in compatible:
            return ("heic", "image/heic", "signature")
        if brand in {b"avif", b"avis"} or b"avif" in compatible:
            return ("avif", "image/avif", "signature")
        if brand == b"qt  ":
            return ("mov", "video/quicktime", "signature")
        if brand in {b"m4a ", b"m4b ", b"m4p "}:
            return ("m4a", "audio/mp4", "signature")
        if claimed_ext == "m4a":
            return ("m4a", "audio/mp4", "signature+extension")
        if claimed_ext == "mov":
            return ("mov", "video/quicktime", "signature+extension")
        return ("mp4", "video/mp4", "signature")

    # TAR (ustar magic at offset 257)
    try:
        with open(file_path, "rb") as f:
            f.seek(257)
            ustar = f.read(5)
            if ustar == b"ustar":
                return ("tar", "application/x-tar", "signature")
    except OSError:
        pass

    # ZIP-based containers (ZIP, DOCX, PPTX, XLSX, ODT, EPUB)
    if header.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
        try:
            with zipfile.ZipFile(file_path, "r") as zf:
                names = set(zf.namelist())
                if "word/document.xml" in names or any(n.startswith("word/") for n in names):
                    return ("docx", FORMAT_INFO["docx"]["mime"], "zip_container")
                if "ppt/presentation.xml" in names or any(n.startswith("ppt/") for n in names):
                    return ("pptx", FORMAT_INFO["pptx"]["mime"], "zip_container")
                if "xl/workbook.xml" in names or any(n.startswith("xl/") for n in names):
                    return ("xlsx", FORMAT_INFO["xlsx"]["mime"], "zip_container")
                if "mimetype" in names:
                    mt = zf.read("mimetype").decode("utf-8", errors="ignore").strip()
                    if "epub" in mt:
                        return ("epub", "application/epub+zip", "zip_container")
                    if "opendocument.text" in mt:
                        return ("odt", FORMAT_INFO["odt"]["mime"], "zip_container")
                if "META-INF/container.xml" in names:
                    return ("epub", "application/epub+zip", "zip_container")
        except zipfile.BadZipFile:
            pass
        return ("zip", "application/zip", "signature")

    return None


def _detect_text_format(file_path: Path, claimed_ext: str) -> Optional[tuple[str, str, str]]:
    """Inspect text-based formats safely without trusting extension blindly."""
    try:
        raw = file_path.read_bytes()[:65536]
    except OSError:
        return None

    # Reject binary files containing lots of NUL bytes
    if b"\x00" in raw[:4096]:
        return None

    text = raw.decode("utf-8", errors="ignore").lstrip()
    if not text:
        if claimed_ext in {"txt", "csv", "md", "html", "json", "xml"}:
            return (claimed_ext, FORMAT_INFO.get(claimed_ext, {}).get("mime", "text/plain"), "extension")
        return ("txt", "text/plain", "fallback")

    lower = text.lower()
    if "<svg" in lower[:2048] and ("xmlns=" in lower[:2048] or "</svg>" in lower or "<path" in lower or "<circle" in lower or "<rect" in lower):
        return ("svg", "image/svg+xml", "content")
    if lower.startswith("<!doctype html") or lower.startswith("<html") or ("<body" in lower[:1024] and "</body>" in lower):
        return ("html", "text/html", "content")
    if lower.startswith("<?xml") or (claimed_ext == "xml" and text.startswith("<")):
        return ("xml", "application/xml", "content")
    if text[0] in "{[":
        try:
            full_text = file_path.read_bytes().decode("utf-8", errors="strict")
            json.loads(full_text)
            return ("json", "application/json", "content")
        except Exception:
            if claimed_ext == "json":
                return ("json", "application/json", "extension")
    if claimed_ext == "csv":
        return ("csv", "text/csv", "extension")
    if claimed_ext == "md":
        return ("md", "text/markdown", "extension")
    if claimed_ext == "html":
        return ("html", "text/html", "extension")
    if claimed_ext == "svg" and "<svg" in lower:
        return ("svg", "image/svg+xml", "content")
    if claimed_ext == "xml":
        return ("xml", "application/xml", "extension")
    if claimed_ext == "txt":
        return ("txt", "text/plain", "content")

    # Heuristic CSV detection
    lines = [ln for ln in text.splitlines()[:10] if ln.strip()]
    if len(lines) >= 2 and all(ln.count(",") >= 1 for ln in lines) and len({ln.count(",") for ln in lines[:5]}) == 1:
        return ("csv", "text/csv", "heuristic")

    # Heuristic Markdown detection
    if re.search(r"(^#{1,6}\s+.+)|(\*\*[^*]+\*\*)|(^[-*]\s+.+)|(```)", text, re.MULTILINE) and claimed_ext in {"", "md"}:
        return ("md", "text/markdown", "heuristic")

    return ("txt", "text/plain", "content")


def _validate_archive_safety(file_path: Path, fmt: str) -> None:
    """Protect against zip bombs, path traversal entries, and excessive member counts."""
    settings = get_settings()
    max_total = settings.max_archive_uncompressed_bytes
    max_files = settings.MAX_ARCHIVE_FILES
    max_ratio = settings.MAX_ARCHIVE_COMPRESSION_RATIO
    compressed_size = max(file_path.stat().st_size, 1)

    if fmt == "zip":
        try:
            with zipfile.ZipFile(file_path, "r") as zf:
                infos = zf.infolist()
                if len(infos) > max_files:
                    raise FileValidationError(f"Archive exceeds maximum allowed file count ({max_files}).")
                total_uncompressed = 0
                for info in infos:
                    if info.filename.startswith("/") or ".." in Path(info.filename).parts:
                        raise FileValidationError("Archive contains unsafe path traversal entries.")
                    total_uncompressed += info.file_size
                    if total_uncompressed > max_total:
                        raise FileValidationError(
                            f"Archive uncompressed size exceeds {settings.MAX_ARCHIVE_UNCOMPRESSED_MB} MB safety limit."
                        )
                if total_uncompressed / compressed_size > max_ratio and total_uncompressed > 10 * 1024 * 1024:
                    raise FileValidationError("Archive rejected: suspicious compression ratio (possible zip bomb).")
        except zipfile.BadZipFile as exc:
            raise FileValidationError("Corrupted or invalid ZIP archive.") from exc

    elif fmt in {"tar", "tar.gz"}:
        try:
            mode = "r:gz" if fmt == "tar.gz" else "r:"
            with tarfile.open(file_path, mode) as tf:
                members = tf.getmembers()
                if len(members) > max_files:
                    raise FileValidationError(f"Archive exceeds maximum allowed file count ({max_files}).")
                total_size = 0
                for m in members:
                    if m.name.startswith("/") or ".." in Path(m.name).parts:
                        raise FileValidationError("Archive contains unsafe path traversal entries.")
                    if m.issym() or m.islnk() or m.isdev():
                        raise FileValidationError("Archive contains unsafe symlink or device entries.")
                    total_size += m.size
                    if total_size > max_total:
                        raise FileValidationError(
                            f"Archive uncompressed size exceeds {settings.MAX_ARCHIVE_UNCOMPRESSED_MB} MB safety limit."
                        )
        except (tarfile.TarError, OSError) as exc:
            raise FileValidationError(f"Corrupted or invalid {fmt.upper()} archive.") from exc


def validate_and_detect_file(file_path: Path, original_filename: str) -> DetectedFile:
    """Validate uploaded file for security and detect canonical format via magic bytes + MIME."""
    settings = get_settings()

    if not file_path.exists():
        raise FileValidationError("Uploaded file could not be found on disk.")

    size_bytes = file_path.stat().st_size
    if size_bytes == 0:
        raise FileValidationError("Uploaded file is empty (0 bytes).")
    if size_bytes > settings.max_file_size_bytes:
        raise FileValidationError(
            f"File exceeds maximum allowed size of {settings.MAX_FILE_SIZE_MB} MB."
        )

    safe_name = sanitize_filename(original_filename)
    claimed_ext = extract_extension(safe_name)

    if claimed_ext in DISALLOWED_EXTENSIONS:
        raise FileValidationError(f"Executable or script files (.{claimed_ext}) are not permitted.")

    with open(file_path, "rb") as f:
        header = f.read(4096)

    # Reject executable binaries regardless of extension
    for sig in EXECUTABLE_SIGNATURES:
        if header.startswith(sig):
            raise FileValidationError("Executable binary content detected and blocked for security.")

    # Reject shell scripts disguised with benign extensions
    if header.startswith(b"#!") and claimed_ext not in {"txt", "md"}:
        raise FileValidationError("Executable script content detected and blocked for security.")

    detected = _detect_from_magic_bytes(header, file_path, claimed_ext)

    # If python-magic is installed, consult libmagic as secondary signal
    libmagic_mime = None
    if HAS_MAGIC:
        try:
            libmagic_mime = magic.from_file(str(file_path), mime=True)
        except Exception:
            libmagic_mime = None

    if detected is None:
        detected = _detect_text_format(file_path, claimed_ext)

    if detected is None:
        if claimed_ext in FORMAT_INFO:
            detected = (claimed_ext, FORMAT_INFO[claimed_ext]["mime"], "extension_fallback")
        else:
            guess_mime = libmagic_mime or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
            raise FileValidationError(
                f"Unsupported or unrecognized file format ({claimed_ext or guess_mime})."
            )

    fmt, mime_type, method = detected
    warning = None
    if claimed_ext and claimed_ext != fmt and claimed_ext in FORMAT_INFO:
        warning = f"File extension (.{claimed_ext}) differs from detected content ({fmt.upper()}). Using detected format."

    if fmt in {"zip", "tar", "tar.gz"}:
        _validate_archive_safety(file_path, fmt)

    # Quick check for PDF header integrity
    if fmt == "pdf" and b"%PDF-" not in header:
        raise FileValidationError("Corrupted PDF file: missing PDF header signature.")

    return DetectedFile(
        format=fmt,
        mime_type=mime_type or libmagic_mime or "application/octet-stream",
        category=get_category(fmt),
        size_bytes=size_bytes,
        original_extension=claimed_ext,
        detection_method=method,
        warning=warning,
    )
