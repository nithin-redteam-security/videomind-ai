from pathlib import Path
import threading
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.core.config import get_settings


class WhisperError(Exception):
    """User-friendly error for local Whisper transcription failures."""


_model_lock = threading.Lock()
_cached_model = None
_cached_model_key: Optional[Tuple[str, str, str]] = None


def get_whisper_model():
    global _cached_model, _cached_model_key
    settings = get_settings()
    key = (settings.WHISPER_MODEL_SIZE, settings.WHISPER_DEVICE, settings.WHISPER_COMPUTE_TYPE)

    with _model_lock:
        if _cached_model is not None and _cached_model_key == key:
            return _cached_model
        try:
            import os
            from faster_whisper import WhisperModel
            _cached_model = WhisperModel(
                settings.WHISPER_MODEL_SIZE,
                device=settings.WHISPER_DEVICE,
                compute_type=settings.WHISPER_COMPUTE_TYPE,
                cpu_threads=os.cpu_count() or 4,
            )
            _cached_model_key = key
            return _cached_model
        except Exception as exc:
            raise WhisperError(
                f"Failed to load local Whisper model '{settings.WHISPER_MODEL_SIZE}': {exc}"
            )


def transcribe_audio_chunks(
    chunk_paths: List[Path],
    chunk_seconds: int,
    on_progress: Optional[Callable[[int], None]] = None,
) -> Dict[str, Any]:
    """
    Transcribe WAV audio chunks locally using faster-whisper, returning
    detected language, full text, and timestamped segments.
    """
    if not chunk_paths:
        raise WhisperError("No audio chunks provided for transcription.")

    model = get_whisper_model()
    all_segments: List[Dict[str, Any]] = []
    text_parts: List[str] = []
    detected_language: Optional[str] = None

    total = len(chunk_paths)
    for idx, chunk_path in enumerate(chunk_paths):
        offset = float(idx * chunk_seconds)
        try:
            segments_iter, info = model.transcribe(
                str(chunk_path),
                beam_size=1,
                vad_filter=True,
            )
            if not detected_language and getattr(info, "language", None):
                detected_language = info.language

            for seg in segments_iter:
                seg_text = (seg.text or "").strip()
                if not seg_text:
                    continue
                all_segments.append(
                    {
                        "start": round(offset + float(seg.start), 2),
                        "end": round(offset + float(seg.end), 2),
                        "text": seg_text,
                    }
                )
                text_parts.append(seg_text)
        except Exception as exc:
            raise WhisperError(f"Transcription failed on audio chunk {idx + 1}/{total}: {exc}")

        if on_progress:
            pct = int(((idx + 1) / total) * 100)
            on_progress(pct)

    full_text = " ".join(text_parts).strip()
    if not full_text:
        raise WhisperError(
            "No speech was detected in the uploaded audio. Please check the audio track and try again."
        )

    return {
        "language": detected_language or "unknown",
        "transcript_text": full_text,
        "timestamp_data": all_segments,
    }
