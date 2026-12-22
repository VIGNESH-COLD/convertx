"""Image conversion service using Pillow, pillow-heif, pillow-avif-plugin, CairoSVG, and ImageMagick."""

import io
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from PIL import Image, ImageOps

from app.core.capabilities import SMART_PRESETS
from app.core.config import get_settings
from app.utils.subprocess_runner import run_command

# Register optional modern codecs safely
try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    HAS_HEIF = True
except Exception:
    HAS_HEIF = False

try:
    import pillow_avif  # noqa: F401

    HAS_AVIF = True
except Exception:
    HAS_AVIF = False

try:
    import cairosvg

    HAS_CAIROSVG = True
except Exception:
    HAS_CAIROSVG = False


def _flatten_alpha(img: Image.Image, bg_color=(255, 255, 255)) -> Image.Image:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        background = Image.new("RGB", rgba.size, bg_color)
        background.paste(rgba, mask=rgba.split()[3])
        return background
    return img.convert("RGB")


def _load_image(
    input_path: Path,
    source_format: str,
    timeout: int,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Image.Image:
    src = source_format.lower()
    if src == "svg":
        if HAS_CAIROSVG:
            png_bytes = cairosvg.svg2png(url=str(input_path))
            return Image.open(io.BytesIO(png_bytes))
        tmp_png = input_path.with_suffix(".svg_render.png")
        run_command(["convert", "-background", "none", str(input_path), str(tmp_png)], timeout=timeout, is_cancelled=is_cancelled)
        return Image.open(tmp_png)

    if src == "heic" and not HAS_HEIF:
        tmp_png = input_path.with_suffix(".heic_decoded.png")
        run_command(["heif-convert", str(input_path), str(tmp_png)], timeout=timeout, is_cancelled=is_cancelled)
        return Image.open(tmp_png)

    try:
        img = Image.open(input_path)
        img.load()
        return ImageOps.exif_transpose(img)
    except Exception:
        # Fallback to ImageMagick for exotic variants
        tmp_png = input_path.with_suffix(".im_decoded.png")
        run_command(["convert", f"{input_path}[0]", str(tmp_png)], timeout=timeout, is_cancelled=is_cancelled)
        return Image.open(tmp_png)


def _apply_resize(img: Image.Image, options: Dict[str, Any]) -> Image.Image:
    width = options.get("width")
    height = options.get("height")
    scale = options.get("scale")
    maintain_aspect = options.get("maintain_aspect", True)

    orig_w, orig_h = img.size
    if scale:
        try:
            factor = float(scale)
            if 0.05 <= factor <= 4.0:
                return img.resize((max(1, int(orig_w * factor)), max(1, int(orig_h * factor))), Image.Resampling.LANCZOS)
        except (TypeError, ValueError):
            pass

    if not width and not height:
        return img

    try:
        w = int(width) if width else None
        h = int(height) if height else None
    except (TypeError, ValueError):
        return img

    if w and w > 8192:
        w = 8192
    if h and h > 8192:
        h = 8192

    if maintain_aspect:
        if w and h:
            copy = img.copy()
            copy.thumbnail((w, h), Image.Resampling.LANCZOS)
            return copy
        if w:
            h = max(1, int(orig_h * (w / orig_w)))
        elif h:
            w = max(1, int(orig_w * (h / orig_h)))
    else:
        w = w or orig_w
        h = h or orig_h

    return img.resize((max(1, int(w)), max(1, int(h))), Image.Resampling.LANCZOS)


def _apply_bg_removal(img: Image.Image) -> Image.Image:
    """Optional background removal using rembg if enabled and installed."""
    settings = get_settings()
    if settings.ENABLE_BG_REMOVAL:
        try:
            from rembg import remove  # type: ignore

            buf = io.BytesIO()
            img.save(buf, format="PNG")
            out_bytes = remove(buf.getvalue())
            return Image.open(io.BytesIO(out_bytes)).convert("RGBA")
        except Exception as exc:
            raise RuntimeError(
                "AI background removal requires optional dependencies (`pip install rembg onnxruntime`) and ENABLE_BG_REMOVAL=true."
            ) from exc
    raise RuntimeError(
        "Background removal is disabled on this server. Set ENABLE_BG_REMOVAL=true and install `rembg` to enable it."
    )


def convert_image(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Convert, compress, resize, and optimize an image."""
    opts = dict(options or {})
    preset_cfg = SMART_PRESETS.get(preset, SMART_PRESETS["balanced"])["image"]
    quality = int(opts.get("quality", preset_cfg["quality"]))
    quality = max(10, min(100, quality))
    compress = bool(opts.get("compress", preset_cfg["compress"]))
    remove_bg = bool(opts.get("remove_background", False))
    tgt = target_format.lower()
    src = source_format.lower()
    timeout = get_settings().CONVERSION_TIMEOUT_SECONDS

    if on_progress:
        on_progress(15, f"Decoding {src.upper()} image")

    # SVG -> PDF directly via CairoSVG for crisp vector preservation
    if src == "svg" and tgt == "pdf" and HAS_CAIROSVG and not opts.get("width") and not opts.get("height"):
        output_path = output_dir / f"{input_path.stem}.pdf"
        cairosvg.svg2pdf(url=str(input_path), write_to=str(output_path))
        if on_progress:
            on_progress(95, "Vector PDF generated")
        return output_path

    # GIF -> MP4 animated conversion via FFmpeg
    if src == "gif" and tgt == "mp4":
        output_path = output_dir / f"{input_path.stem}.mp4"
        if on_progress:
            on_progress(35, "Encoding animated GIF to MP4")
        run_command(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(input_path),
                "-movflags",
                "faststart",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2",
                str(output_path),
            ],
            timeout=timeout,
            is_cancelled=is_cancelled,
        )
        return output_path

    img = _load_image(input_path, src, timeout, is_cancelled=is_cancelled)

    if on_progress:
        on_progress(40, "Applying image transformations")

    if remove_bg:
        img = _apply_bg_removal(img)

    img = _apply_resize(img, opts)
    output_path = output_dir / f"{input_path.stem}.{tgt}"

    if on_progress:
        on_progress(70, f"Encoding {tgt.upper()} (quality {quality}%)")

    if tgt == "jpg":
        out_img = _flatten_alpha(img)
        out_img.save(output_path, format="JPEG", quality=quality, optimize=True, progressive=True)
    elif tgt == "png":
        if compress:
            compress_level = 9 if quality <= 70 else 6
            img.save(output_path, format="PNG", optimize=True, compress_level=compress_level)
        else:
            img.save(output_path, format="PNG")
    elif tgt == "webp":
        lossless = quality >= 98 and not compress
        img.save(output_path, format="WEBP", quality=quality, method=4, lossless=lossless)
    elif tgt == "avif":
        if HAS_AVIF:
            img.save(output_path, format="AVIF", quality=quality)
        else:
            tmp_png = output_dir / f"{input_path.stem}_avif_src.png"
            img.save(tmp_png, format="PNG")
            run_command(
                ["convert", str(tmp_png), "-quality", str(quality), str(output_path)],
                timeout=timeout,
                is_cancelled=is_cancelled,
            )
    elif tgt == "bmp":
        _flatten_alpha(img).save(output_path, format="BMP")
    elif tgt == "ico":
        size = int(opts.get("ico_size", 256))
        size = min(256, max(16, size))
        sizes = [(s, s) for s in (16, 32, 48, 64, 128, 256) if s <= size]
        ico_img = img.convert("RGBA")
        ico_img.thumbnail((size, size), Image.Resampling.LANCZOS)
        ico_img.save(output_path, format="ICO", sizes=sizes or [(32, 32)])
    elif tgt == "tiff":
        img.save(output_path, format="TIFF", compression="tiff_lzw" if compress else None)
    elif tgt == "pdf":
        _flatten_alpha(img).save(output_path, format="PDF", resolution=150.0)
    else:
        raise ValueError(f"Unsupported image target format: {tgt}")

    if on_progress:
        on_progress(95, "Finalizing image output")
    return output_path


def images_to_pdf(
    input_paths: List[Path],
    output_dir: Path,
    output_name: str = "combined_images.pdf",
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Combine one or more images into a single multi-page PDF."""
    if not input_paths:
        raise ValueError("No images provided to combine into PDF.")

    timeout = get_settings().CONVERSION_TIMEOUT_SECONDS
    pages: List[Image.Image] = []
    total = len(input_paths)
    for idx, p in enumerate(input_paths):
        if is_cancelled and is_cancelled():
            raise RuntimeError("Conversion cancelled by user.")
        ext = p.suffix.lower().lstrip(".") or "jpg"
        img = _load_image(p, ext, timeout, is_cancelled=is_cancelled)
        pages.append(_flatten_alpha(img))
        if on_progress:
            on_progress(15 + (idx + 1) / total * 65, f"Added image {idx + 1}/{total}")

    output_path = output_dir / output_name
    pages[0].save(
        output_path,
        format="PDF",
        save_all=True,
        append_images=pages[1:],
        resolution=150.0,
    )
    if on_progress:
        on_progress(95, "Multi-image PDF saved")
    return output_path
