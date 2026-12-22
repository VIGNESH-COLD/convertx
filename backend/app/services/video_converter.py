"""Video conversion and compression service powered by FFmpeg with real-time progress reporting."""

import json
import time
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from app.core.capabilities import SMART_PRESETS
from app.core.config import get_settings
from app.utils.subprocess_runner import run_command

RESOLUTION_MAP = {
    "360p": (640, 360),
    "480p": (854, 480),
    "720p": (1280, 720),
    "1080p": (1920, 1080),
    "1440p": (2560, 1440),
    "4k": (3840, 2160),
}

ASPECT_MAP = {
    "16:9": (16, 9),
    "9:16": (9, 16),
    "4:3": (4, 3),
    "1:1": (1, 1),
    "21:9": (21, 9),
}


def probe_video_info(file_path: Path) -> Dict[str, Any]:
    """Extract duration, width, height, and codec metadata using ffprobe."""
    try:
        res = run_command(
            [
                "ffprobe",
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(file_path),
            ],
            timeout=30,
        )
        data = json.loads(res.stdout or "{}")
        duration = float(data.get("format", {}).get("duration", 0) or 0)
        video_stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
        return {
            "duration": duration,
            "width": video_stream.get("width"),
            "height": video_stream.get("height"),
            "codec": video_stream.get("codec_name"),
        }
    except Exception:
        return {"duration": 0.0, "width": None, "height": None, "codec": None}


def _build_video_filter(options: Dict[str, Any]) -> Optional[str]:
    filters = []
    res_key = str(options.get("resolution", "original")).lower()
    aspect_key = str(options.get("aspect_ratio", "original")).lower()

    target_size = RESOLUTION_MAP.get(res_key)
    if target_size:
        w, h = target_size
        if aspect_key in ASPECT_MAP:
            aw, ah = ASPECT_MAP[aspect_key]
            # Fit inside target box while matching chosen aspect ratio
            filters.append(f"scale={w}:{h}:force_original_aspect_ratio=decrease")
            filters.append(f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2")
        else:
            filters.append(f"scale=-2:{h}")
    elif aspect_key in ASPECT_MAP:
        aw, ah = ASPECT_MAP[aspect_key]
        filters.append(f"crop='min(iw,ih*{aw}/{ah})':'min(ih,iw*{ah}/{aw})'")

    # Ensure even dimensions for H.264/VP9 compatibility
    filters.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
    return ",".join(filters) if filters else None


def convert_video(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str, Optional[float]], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Convert, compress, or extract audio/GIF from video using FFmpeg."""
    opts = dict(options or {})
    preset_cfg = SMART_PRESETS.get(preset, SMART_PRESETS["balanced"])["video"]
    tgt = target_format.lower()
    timeout = get_settings().CONVERSION_TIMEOUT_SECONDS
    info = probe_video_info(input_path)
    duration = float(info.get("duration") or 0.0)
    output_path = output_dir / f"{input_path.stem}.{tgt}"

    if on_progress:
        on_progress(5, f"Analyzing {source_format.upper()} stream", None)

    cmd = ["ffmpeg", "-y", "-i", str(input_path)]

    # Video -> Audio extraction
    if tgt in {"mp3", "wav", "aac"}:
        audio_bitrate = str(opts.get("audio_bitrate", preset_cfg["audio_bitrate"]))
        if not audio_bitrate.endswith(("k", "K")):
            audio_bitrate = f"{audio_bitrate}k"
        cmd += ["-vn"]
        if tgt == "mp3":
            cmd += ["-c:a", "libmp3lame", "-b:a", audio_bitrate]
        elif tgt == "wav":
            cmd += ["-c:a", "pcm_s16le"]
        elif tgt == "aac":
            cmd += ["-c:a", "aac", "-b:a", audio_bitrate]

    # Video -> Animated GIF (palette-optimized for clean color)
    elif tgt == "gif":
        fps = max(5, min(30, int(opts.get("fps", 12))))
        res_key = str(opts.get("resolution", "480p")).lower()
        max_w = RESOLUTION_MAP.get(res_key, (640, 360))[0]
        max_w = min(max_w, 960)
        vf = f"fps={fps},scale={max_w}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse"
        cmd += ["-vf", vf, "-loop", "0"]

    # Video -> Video container/transcode
    else:
        crf = int(opts.get("crf", preset_cfg["crf"]))
        crf = max(14, min(42, crf))
        video_bitrate = opts.get("video_bitrate")
        audio_bitrate = str(opts.get("audio_bitrate", preset_cfg["audio_bitrate"]))
        if not audio_bitrate.endswith(("k", "K")):
            audio_bitrate = f"{audio_bitrate}k"
        ff_preset = str(opts.get("ff_preset", preset_cfg["preset"]))
        if ff_preset not in {"ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow"}:
            ff_preset = "medium"

        vf = _build_video_filter(opts)
        if vf:
            cmd += ["-vf", vf]

        fps = opts.get("fps")
        if fps:
            try:
                fps_val = max(10, min(120, int(fps)))
                cmd += ["-r", str(fps_val)]
            except (TypeError, ValueError):
                pass

        if tgt == "webm":
            cmd += ["-c:v", "libvpx-vp9", "-crf", str(crf), "-b:v", str(video_bitrate) if video_bitrate else "0"]
            cmd += ["-c:a", "libopus", "-b:a", audio_bitrate]
        elif tgt == "avi":
            cmd += ["-c:v", "mpeg4", "-q:v", str(max(2, min(18, crf // 2)))]
            cmd += ["-c:a", "libmp3lame", "-b:a", audio_bitrate]
        else:
            cmd += ["-c:v", "libx264", "-preset", ff_preset, "-pix_fmt", "yuv420p"]
            if video_bitrate:
                vb = str(video_bitrate)
                if not vb.endswith(("k", "K", "m", "M")):
                    vb = f"{vb}k"
                cmd += ["-b:v", vb]
            else:
                cmd += ["-crf", str(crf)]
            cmd += ["-c:a", "aac", "-b:a", audio_bitrate]
            if tgt in {"mp4", "mov"}:
                cmd += ["-movflags", "+faststart"]

    cmd += ["-progress", "pipe:1", "-nostats", str(output_path)]

    start_ts = time.monotonic()

    def _on_line(line: str) -> None:
        if not on_progress or duration <= 0:
            return
        if line.startswith(("out_time_us=", "out_time_ms=")):
            try:
                raw_val = int(line.split("=", 1)[1].strip())
                processed_sec = raw_val / 1_000_000.0
                ratio = max(0.0, min(0.99, processed_sec / duration))
                pct = 10.0 + ratio * 85.0
                elapsed = time.monotonic() - start_ts
                eta = (elapsed / ratio - elapsed) if ratio > 0.05 else None
                on_progress(pct, f"Encoding {tgt.upper()} ({int(pct)}%)", eta)
            except ValueError:
                pass

    run_command(cmd, timeout=timeout, on_line=_on_line, is_cancelled=is_cancelled)

    if on_progress:
        on_progress(96, "Validating converted media stream", 0.0)
    return output_path
