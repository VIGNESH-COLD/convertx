"""Archive conversion, extraction, and creation service with zip-bomb and path traversal defenses."""

import shutil
import tarfile
import zipfile
from pathlib import Path
from typing import Callable, List, Optional

import py7zr

from app.core.config import get_settings
from app.core.file_validation import FileValidationError, sanitize_filename
from app.utils.subprocess_runner import run_command

try:
    import rarfile

    HAS_RARFILE = True
except Exception:
    HAS_RARFILE = False


def _safe_extract_path(extract_dir: Path, member_name: str) -> Path:
    if member_name.startswith("/") or member_name.startswith("\\"):
        raise FileValidationError(f"Unsafe absolute archive path rejected: {member_name}")
    parts = Path(member_name).parts
    if ".." in parts:
        raise FileValidationError(f"Unsafe path traversal entry rejected: {member_name}")
    target = (extract_dir / member_name).resolve()
    if not str(target).startswith(str(extract_dir.resolve())):
        raise FileValidationError("Archive entry escapes extraction directory.")
    return target


def extract_archive(
    input_path: Path,
    extract_dir: Path,
    source_format: str,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Safely unpack ZIP, 7Z, TAR, TAR.GZ, or RAR into extract_dir."""
    settings = get_settings()
    max_total = settings.max_archive_uncompressed_bytes
    max_files = settings.MAX_ARCHIVE_FILES
    src = source_format.lower()
    extract_dir.mkdir(parents=True, exist_ok=True)

    if on_progress:
        on_progress(15, f"Inspecting and extracting {src.upper()} archive")

    total_written = 0
    count = 0

    if src == "zip":
        with zipfile.ZipFile(input_path, "r") as zf:
            infos = zf.infolist()
            if len(infos) > max_files:
                raise FileValidationError(f"Archive has too many files (max {max_files}).")
            for info in infos:
                if is_cancelled and is_cancelled():
                    raise RuntimeError("Conversion cancelled by user.")
                target = _safe_extract_path(extract_dir, info.filename)
                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                count += 1
                total_written += info.file_size
                if total_written > max_total:
                    raise FileValidationError("Archive extraction aborted: uncompressed limit exceeded.")
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src_f, open(target, "wb") as dst_f:
                    shutil.copyfileobj(src_f, dst_f)

    elif src in {"tar", "tar.gz"}:
        mode = "r:gz" if src == "tar.gz" else "r:"
        with tarfile.open(input_path, mode) as tf:
            members = tf.getmembers()
            if len(members) > max_files:
                raise FileValidationError(f"Archive has too many files (max {max_files}).")
            for member in members:
                if is_cancelled and is_cancelled():
                    raise RuntimeError("Conversion cancelled by user.")
                if member.issym() or member.islnk() or member.isdev():
                    raise FileValidationError("Archive contains unsafe symlink/device entries.")
                target = _safe_extract_path(extract_dir, member.name)
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                count += 1
                total_written += member.size
                if total_written > max_total:
                    raise FileValidationError("Archive extraction aborted: uncompressed limit exceeded.")
                target.parent.mkdir(parents=True, exist_ok=True)
                extracted = tf.extractfile(member)
                if extracted is not None:
                    with extracted, open(target, "wb") as dst_f:
                        shutil.copyfileobj(extracted, dst_f)

    elif src == "7z":
        with py7zr.SevenZipFile(input_path, mode="r") as archive:
            names = archive.getnames()
            if len(names) > max_files:
                raise FileValidationError(f"Archive has too many files (max {max_files}).")
            for name in names:
                _safe_extract_path(extract_dir, name)
            archive.extractall(path=extract_dir)
            # Post-extraction size guard
            for p in extract_dir.rglob("*"):
                if p.is_file():
                    total_written += p.stat().st_size
                    if total_written > max_total:
                        raise FileValidationError("Archive extraction aborted: uncompressed limit exceeded.")

    elif src == "rar":
        # Prefer rarfile if unrar tool is available, else fallback to 7z/unrar-free
        extracted_ok = False
        if HAS_RARFILE:
            try:
                with rarfile.RarFile(input_path) as rf:
                    infos = rf.infolist()
                    if len(infos) > max_files:
                        raise FileValidationError(f"Archive has too many files (max {max_files}).")
                    for info in infos:
                        _safe_extract_path(extract_dir, info.filename)
                        total_written += info.file_size
                        if total_written > max_total:
                            raise FileValidationError("Archive extraction aborted: uncompressed limit exceeded.")
                    rf.extractall(path=str(extract_dir))
                    extracted_ok = True
            except FileValidationError:
                raise
            except Exception:
                extracted_ok = False

        if not extracted_ok:
            if shutil.which("7z"):
                run_command(["7z", "x", "-y", f"-o{extract_dir}", str(input_path)], timeout=settings.CONVERSION_TIMEOUT_SECONDS, is_cancelled=is_cancelled)
            elif shutil.which("unrar-free"):
                run_command(["unrar-free", "-x", str(input_path), str(extract_dir)], timeout=settings.CONVERSION_TIMEOUT_SECONDS, is_cancelled=is_cancelled)
            else:
                raise RuntimeError("RAR extraction tool is not installed on this server.")
    else:
        raise ValueError(f"Unsupported archive format: {src}")

    if on_progress:
        on_progress(50, "Archive extracted safely")
    return extract_dir


def create_archive_from_dir(
    source_dir: Path,
    output_path: Path,
    target_format: str,
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Pack a directory into ZIP, 7Z, TAR, or TAR.GZ."""
    tgt = target_format.lower()
    if on_progress:
        on_progress(65, f"Creating {tgt.upper()} archive")

    files = [p for p in source_dir.rglob("*") if p.is_file()]
    if not files:
        raise ValueError("Archive contains no files to pack.")

    if tgt == "zip":
        with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for p in files:
                zf.write(p, arcname=p.relative_to(source_dir))
    elif tgt == "7z":
        with py7zr.SevenZipFile(output_path, "w") as archive:
            for p in files:
                archive.write(p, arcname=str(p.relative_to(source_dir)))
    elif tgt == "tar":
        with tarfile.open(output_path, "w") as tf:
            for p in files:
                tf.add(p, arcname=str(p.relative_to(source_dir)))
    elif tgt == "tar.gz":
        with tarfile.open(output_path, "w:gz") as tf:
            for p in files:
                tf.add(p, arcname=str(p.relative_to(source_dir)))
    else:
        raise ValueError(f"Unsupported target archive format: {tgt}")

    if on_progress:
        on_progress(95, f"{tgt.upper()} archive ready")
    return output_path


def convert_archive(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Convert an archive from one format to another safely."""
    tgt = target_format.lower()
    stem = input_path.name
    if stem.lower().endswith(".tar.gz"):
        stem = stem[:-7]
    else:
        stem = input_path.stem

    extract_dir = output_dir / "_extracted"
    extract_archive(input_path, extract_dir, source_format, on_progress=on_progress, is_cancelled=is_cancelled)
    output_path = output_dir / f"{stem}.{tgt}"
    return create_archive_from_dir(extract_dir, output_path, tgt, on_progress=on_progress)


def create_archive_from_files(
    files: List[tuple[Path, str]],
    output_dir: Path,
    target_format: str = "zip",
    archive_name: str = "convertx_bundle",
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Bundle multiple uploaded files into a single archive."""
    stage = output_dir / "_bundle"
    stage.mkdir(parents=True, exist_ok=True)
    used_names: set[str] = set()
    for path, display_name in files:
        safe = sanitize_filename(display_name)
        candidate = safe
        idx = 1
        while candidate in used_names:
            candidate = f"{Path(safe).stem}_{idx}{Path(safe).suffix}"
            idx += 1
        used_names.add(candidate)
        shutil.copy2(path, stage / candidate)

    tgt = target_format.lower()
    output_path = output_dir / f"{sanitize_filename(archive_name)}.{tgt}"
    return create_archive_from_dir(stage, output_path, tgt, on_progress=on_progress)
