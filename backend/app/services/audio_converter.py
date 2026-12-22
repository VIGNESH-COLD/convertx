"""Audio conversion service using FFmpeg and Pydub, including Audio -> MP4 waveform video generation."""

import math
import re
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from PIL import Image, ImageDraw, ImageFont

from app.core.capabilities import SMART_PRESETS
from app.core.config import get_settings
from app.utils.subprocess_runner import run_command


def _probe_duration(file_path: Path) -> Optional[float]:
    try:
        res = run_command(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(file_path),
            ],
            timeout=30,
        )
        val = res.stdout.strip()
        return float(val) if val and val != "N/A" else None
    except Exception:
        return None


def _generate_audio_cover_image(title: str, output_png: Path) -> Path:
    """Create a sleek ConvertX branded gradient cover with stylized waveform bars for Audio -> MP4."""
    width, height = 1280, 720
    img = Image.new("RGB", (width, height), (17, 24, 39))
    draw = ImageDraw.Draw(img)

    # Smooth vertical gradient from deep indigo to dark slate
    for y in range(height):
        t = y / height
        r = int(17 + (40 - 17) * t)
        g = int(24 + (32 - 24) * t)
        b = int(39 + (84 - 39) * t)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Subtle accent rings
    draw.ellipse((width // 2 - 220, height // 2 - 220, width // 2 + 220, height // 2 + 220), outline=(108, 99, 255), width=3)
    draw.ellipse((width // 2 - 170, height // 2 - 170, width // 2 + 170, height // 2 + 170), outline=(0, 194, 168), width=2)

    # Stylized waveform bars
    bar_count = 48
    bar_width = 14
    gap = 8
    total_w = bar_count * bar_width + (bar_count - 1) * gap
    start_x = (width - total_w) // 2
    center_y = height // 2
    for i in range(bar_count):
        amp = 28 + int(115 * abs(math.sin(i * 0.42)) * (0.55 + 0.45 * math.cos(i * 0.17)))
        x0 = start_x + i * (bar_width + gap)
        t = i / max(1, bar_count - 1)
        color = (
            int(108 + (0 - 108) * t),
            int(99 + (194 - 99) * t),
            int(255 + (168 - 255) * t),
        )
        draw.rounded_rectangle([x0, center_y - amp, x0 + bar_width, center_y + amp], radius=7, fill=color)

    # Title text
    display_title = (title[:44] + "...") if len(title) > 47 else title
    try:
        font_lg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 36)
        font_sm = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 22)
    except Exception:
        font_lg = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    bbox = draw.textbbox((0, 0), display_title, font=font_lg)
    tw = bbox[2] - bbox[0]
    draw.text(((width - tw) // 2, height - 135), display_title, fill=(247, 248, 252), font=font_lg)

    brand = "Converted with ConvertX"
    sbbox = draw.textbbox((0, 0), brand, font=font_sm)
    sw = sbbox[2] - sbbox[0]
    draw.text(((width - sw) // 2, height - 82), brand, fill=(165, 180, 252), font=font_sm)

    img.save(output_png, format="PNG")
    return output_png


def convert_audio(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Convert audio formats using FFmpeg with configurable bitrate, sample rate, and channels."""
    opts = dict(options or {})
    preset_cfg = SMART_PRESETS.get(preset, SMART_PRESETS["balanced"])["audio"]
    tgt = target_format.lower()
    timeout = get_settings().CONVERSION_TIMEOUT_SECONDS
    bitrate = str(opts.get("bitrate", preset_cfg["bitrate"]))
    if not bitrate.endswith(("k", "K")):
        bitrate = f"{bitrate}k"
    sample_rate = opts.get("sample_rate", preset_cfg["sample_rate"])
    channels = opts.get("channels")  # 1 = mono, 2 = stereo

    duration = _probe_duration(input_path)
    output_path = output_dir / f"{input_path.stem}.{tgt}"

    if on_progress:
        on_progress(10, f"Preparing audio conversion to {tgt.upper()}")

    if tgt == "mp4":
        cover_png = output_dir / f"{input_path.stem}_cover.png"
        _generate_audio_cover_image(input_path.stem.replace("_", " "), cover_png)
        cmd = [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(cover_png),
            "-i",
            str(input_path),
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-c:a",
            "aac",
            "-b:a",
            bitrate,
            "-pix_fmt",
            "yuv420p",
            "-shortest",
            "-movflags",
            "+faststart",
            "-progress",
            "pipe:1",
            "-nostats",
            str(output_path),
        ]
    else:
        cmd = ["ffmpeg", "-y", "-i", str(input_path), "-vn"]
        if sample_rate:
            cmd += ["-ar", str(int(sample_rate))]
        if channels in (1, 2, "1", "2"):
            cmd += ["-ac", str(int(channels))]

        if tgt == "mp3":
            cmd += ["-c:a", "libmp3lame", "-b:a", bitrate]
        elif tgt == "wav":
            cmd += ["-c:a", "pcm_s16le"]
        elif tgt == "aac":
            cmd += ["-c:a", "aac", "-b:a", bitrate]
        elif tgt == "m4a":
            cmd += ["-c:a", "aac", "-b:a", bitrate, "-f", "mp4"]
        elif tgt == "flac":
            comp = int(opts.get("compression_level", 5))
            cmd += ["-c:a", "flac", "-compression_level", str(max(0, min(12, comp)))]
        elif tgt == "ogg":
            cmd += ["-c:a", "libvorbis", "-b:a", bitrate]
        else:
            raise ValueError(f"Unsupported audio target format: {tgt}")

        cmd += ["-progress", "pipe:1", "-nostats", str(output_path)]

    def _on_line(line: str) -> None:
        if not on_progress or not duration or duration <= 0:
            return
        if line.startswith("out_time_us="):
            try:
                us = int(line.split("=", 1)[1].strip())
                pct = 15 + min(80.0, (us / 1_000_000.0) / duration * 80.0)
                on_progress(pct, f"Encoding {tgt.upper()} audio ({int(pct)}%)")
            except ValueError:
                pass
        elif line.startswith("out_time_ms="):
            try:
                ms = int(line.split("=", 1)[1].strip())
                pct = 15 + min(80.0, (ms / 1_000_000.0) / duration * 80.0)
                on_progress(pct, f"Encoding {tgt.upper()} audio ({int(pct)}%)")
            except ValueError:
                pass

    run_command(cmd, timeout=timeout, on_line=_on_line, is_cancelled=is_cancelled)

    if on_progress:
        on_progress(95, "Audio conversion complete")
    return output_path
