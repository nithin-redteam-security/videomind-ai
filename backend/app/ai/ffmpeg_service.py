from pathlib import Path
import re
import shutil
import subprocess
from typing import List, Optional

from app.core.config import get_settings


class FFmpegError(Exception):
    """User-friendly error for FFmpeg audio extraction failures."""


def resolve_ffmpeg_path() -> str:
    settings = get_settings()
    if settings.FFMPEG_PATH and Path(settings.FFMPEG_PATH).exists():
        return settings.FFMPEG_PATH

    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg

    try:
        import imageio_ffmpeg
        bundled = imageio_ffmpeg.get_ffmpeg_exe()
        if bundled and Path(bundled).exists():
            return bundled
    except Exception:
        pass

    raise FFmpegError(
        "FFmpeg is not installed or not found on PATH. "
        "Please install FFmpeg (e.g. `winget install Gyan.FFmpeg`) or run setup.bat."
    )


def get_media_duration(input_path: Path) -> Optional[float]:
    ffmpeg_exe = resolve_ffmpeg_path()
    try:
        proc = subprocess.run(
            [ffmpeg_exe, "-i", str(input_path)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr or "")
        if match:
            hours, minutes, seconds = match.groups()
            return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    except Exception:
        return None
    return None


def extract_and_chunk_audio(
    input_path: Path,
    work_dir: Path,
    chunk_seconds: Optional[int] = None,
) -> List[Path]:
    """
    Extract mono 16kHz WAV audio using FFmpeg and split into manageable chunks
    for local Whisper transcription.
    """
    settings = get_settings()
    ffmpeg_exe = resolve_ffmpeg_path()
    segment_time = chunk_seconds or settings.WHISPER_CHUNK_SECONDS

    work_dir.mkdir(parents=True, exist_ok=True)
    chunk_pattern = work_dir / "chunk_%04d.wav"

    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(input_path),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-f",
        "segment",
        "-segment_time",
        str(segment_time),
        "-reset_timestamps",
        "1",
        str(chunk_pattern),
    ]

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=600,
        )
    except subprocess.TimeoutExpired:
        raise FFmpegError("Audio extraction timed out. The media file may be too large.")
    except Exception as exc:
        raise FFmpegError(f"Failed to run FFmpeg: {exc}")

    if proc.returncode != 0:
        stderr_tail = (proc.stderr or "")[-400:]
        raise FFmpegError(
            "Could not extract audio from this file. The file may be corrupted or contain no audio stream. "
            f"Details: {stderr_tail}"
        )

    chunks = sorted(work_dir.glob("chunk_*.wav"))
    if not chunks:
        raise FFmpegError("FFmpeg produced no audio chunks. Please check that the file has an audio track.")
    return chunks
