from fastapi import APIRouter

from app.ai.ffmpeg_service import FFmpegError, resolve_ffmpeg_path
from app.ai.ollama_client import check_ollama_status, detect_hardware_profile
from app.core.config import get_settings

router = APIRouter(tags=["System"])


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.APP_ENV,
    }


@router.get("/system/ai-status")
async def get_ai_status():
    settings = get_settings()
    ollama_status = await check_ollama_status()
    try:
        ffmpeg_path = resolve_ffmpeg_path()
        ffmpeg_ok = True
        ffmpeg_error = None
    except FFmpegError as exc:
        ffmpeg_path = None
        ffmpeg_ok = False
        ffmpeg_error = str(exc)

    return {
        "ollama": ollama_status,
        "ffmpeg": {
            "available": ffmpeg_ok,
            "path": ffmpeg_path,
            "error": ffmpeg_error,
        },
        "whisper": {
            "model_size": settings.WHISPER_MODEL_SIZE,
            "device": settings.WHISPER_DEVICE,
            "compute_type": settings.WHISPER_COMPUTE_TYPE,
            "chunk_seconds": settings.WHISPER_CHUNK_SECONDS,
        },
        "privacy": {
            "local_only_ai": True,
            "external_ai_apis": False,
        },
    }


@router.get("/system/models")
async def get_models():
    ollama_status = await check_ollama_status()
    hardware = detect_hardware_profile()
    suggested = [
        {
            "name": "qwen2.5:1.5b",
            "label": "Qwen 2.5 1.5B (Lightweight Multilingual)",
            "min_ram_gb": 8,
            "languages": "English, Tamil, Tanglish, Hindi, Malayalam, Telugu, Kannada, 29+ languages",
        },
        {
            "name": "qwen2.5:3b",
            "label": "Qwen 2.5 3B (Balanced Multilingual)",
            "min_ram_gb": 12,
            "languages": "English, Tamil, Tanglish, Hindi, Malayalam, Telugu, Kannada, 29+ languages",
        },
        {
            "name": "qwen2.5:7b",
            "label": "Qwen 2.5 7B (High Quality Multilingual)",
            "min_ram_gb": 24,
            "languages": "English, Tamil, Tanglish, Hindi, Malayalam, Telugu, Kannada, 29+ languages",
        },
        {
            "name": "llama3.2:3b",
            "label": "Llama 3.2 3B (Fast General)",
            "min_ram_gb": 12,
            "languages": "English and major European/Asian languages",
        },
    ]
    return {
        "connected": ollama_status["connected"],
        "installed_models": ollama_status["models"],
        "recommended_model": hardware["recommended_model"],
        "hardware": hardware,
        "suggested_models": suggested,
    }
