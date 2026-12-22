"""Central conversion dispatcher with post-conversion output validation."""

from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from app.core.capabilities import get_category, get_extension, normalize_format
from app.services.archive_converter import convert_archive, create_archive_from_files
from app.services.audio_converter import convert_audio
from app.services.document_converter import convert_document
from app.services.image_converter import convert_image, images_to_pdf
from app.services.tools_converter import (
    compress_pdf,
    convert_data_format,
    generate_qr_code,
    merge_pdfs,
    pdf_to_images_zip,
    protect_pdf,
    split_pdf,
    unlock_pdf,
)
from app.services.video_converter import convert_video


def validate_output_file(output_path: Path, expected_format: str) -> None:
    """Never report success until output file exists, is non-empty, and has valid basic integrity."""
    if not output_path or not output_path.exists():
        raise RuntimeError(f"Conversion finished but no .{expected_format} output file was created.")
    size = output_path.stat().st_size
    if size == 0:
        raise RuntimeError("Conversion produced an empty (0 byte) output file.")

    fmt = normalize_format(expected_format)
    with open(output_path, "rb") as f:
        header = f.read(32)

    if fmt == "pdf" and not header.startswith(b"%PDF-"):
        raise RuntimeError("Output validation failed: generated PDF is missing a valid PDF header.")
    if fmt == "png" and not header.startswith(b"\x89PNG"):
        raise RuntimeError("Output validation failed: generated PNG has invalid signature.")
    if fmt == "jpg" and not header.startswith(b"\xff\xd8\xff"):
        raise RuntimeError("Output validation failed: generated JPEG has invalid signature.")
    if fmt == "zip" and not header.startswith((b"PK\x03\x04", b"PK\x05\x06")):
        raise RuntimeError("Output validation failed: generated ZIP has invalid signature.")


def execute_conversion(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str, Optional[float]], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Route a standard format conversion to its dedicated service module."""
    src = normalize_format(source_format)
    tgt = normalize_format(target_format)
    src_cat = get_category(src)
    tgt_cat = get_category(tgt)
    opts = dict(options or {})

    def _p(pct: float, msg: str) -> None:
        if on_progress:
            on_progress(pct, msg, None)

    if src in {"json", "xml"} and tgt in {"csv", "xml", "json", "xlsx"}:
        out = convert_data_format(input_path, output_dir, src, tgt, on_progress=_p)
    elif src_cat == "image":
        out = convert_image(input_path, output_dir, src, tgt, preset=preset, options=opts, on_progress=_p, is_cancelled=is_cancelled)
    elif src_cat == "video":
        out = convert_video(input_path, output_dir, src, tgt, preset=preset, options=opts, on_progress=on_progress, is_cancelled=is_cancelled)
    elif src_cat == "audio":
        out = convert_audio(input_path, output_dir, src, tgt, preset=preset, options=opts, on_progress=_p, is_cancelled=is_cancelled)
    elif src_cat == "archive":
        out = convert_archive(input_path, output_dir, src, tgt, on_progress=_p, is_cancelled=is_cancelled)
    elif src_cat == "document" or src == "md":
        out = convert_document(input_path, output_dir, src, tgt, preset=preset, options=opts, on_progress=_p, is_cancelled=is_cancelled)
    else:
        raise ValueError(f"No converter available for {src} -> {tgt} ({src_cat} -> {tgt_cat}).")

    validate_output_file(out, tgt)
    return out


def execute_tool(
    tool_id: str,
    input_files: List[tuple[Path, str]],
    output_dir: Path,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str, Optional[float]], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> tuple[Path, str]:
    """Execute a specialized tool operation. Returns (output_path, output_format)."""
    opts = dict(options or {})

    def _p(pct: float, msg: str) -> None:
        if on_progress:
            on_progress(pct, msg, None)

    paths = [p for p, _ in input_files]

    if tool_id == "pdf_merge":
        out = merge_pdfs(paths, output_dir, output_name="merged_document.pdf", on_progress=_p)
        fmt = "pdf"
    elif tool_id == "pdf_split":
        out = split_pdf(paths[0], output_dir, page_range=opts.get("page_range"), on_progress=_p)
        fmt = "pdf" if out.suffix.lower() == ".pdf" else "zip"
    elif tool_id == "pdf_compress":
        out = compress_pdf(paths[0], output_dir, preset=preset, options=opts, on_progress=_p, is_cancelled=is_cancelled)
        fmt = "pdf"
    elif tool_id == "pdf_protect":
        out = protect_pdf(paths[0], output_dir, password=str(opts.get("password", "")))
        fmt = "pdf"
    elif tool_id == "pdf_unlock":
        out = unlock_pdf(paths[0], output_dir, password=str(opts.get("password", "")))
        fmt = "pdf"
    elif tool_id == "pdf_to_images":
        img_fmt = str(opts.get("image_format", "png")).lower()
        dpi = int(opts.get("dpi", 150))
        out = pdf_to_images_zip(paths[0], output_dir, image_format=img_fmt, dpi=dpi, on_progress=_p)
        fmt = "zip"
    elif tool_id == "images_to_pdf":
        out = images_to_pdf(paths, output_dir, output_name="images_combined.pdf", on_progress=_p, is_cancelled=is_cancelled)
        fmt = "pdf"
    elif tool_id == "archive_extract":
        src_fmt = str(opts.get("source_format", paths[0].suffix.lstrip(".") or "zip")).lower()
        out = convert_archive(paths[0], output_dir, src_fmt, "zip", on_progress=_p, is_cancelled=is_cancelled)
        fmt = "zip"
    elif tool_id == "archive_create":
        tgt_fmt = str(opts.get("target_format", "zip")).lower()
        name = str(opts.get("archive_name", "convertx_bundle"))
        out = create_archive_from_files(input_files, output_dir, target_format=tgt_fmt, archive_name=name, on_progress=_p)
        fmt = tgt_fmt
    elif tool_id == "qr_generate":
        tgt_fmt = str(opts.get("target_format", "png")).lower()
        out = generate_qr_code(str(opts.get("content", "")), output_dir, target_format=tgt_fmt, options=opts)
        fmt = tgt_fmt
    elif tool_id == "video_compress":
        opts.setdefault("resolution", "720p")
        out = convert_video(paths[0], output_dir, paths[0].suffix.lstrip(".") or "mp4", "mp4", preset="small_size", options=opts, on_progress=on_progress, is_cancelled=is_cancelled)
        fmt = "mp4"
    elif tool_id == "image_compress":
        src_fmt = normalize_format(paths[0].suffix.lstrip(".") or "jpg")
        opts["compress"] = True
        opts.setdefault("quality", 65)
        out = convert_image(paths[0], output_dir, src_fmt, src_fmt, preset="small_size", options=opts, on_progress=_p, is_cancelled=is_cancelled)
        fmt = src_fmt
    else:
        raise ValueError(f"Unknown tool ID: {tool_id}")

    validate_output_file(out, fmt)
    return out, fmt
