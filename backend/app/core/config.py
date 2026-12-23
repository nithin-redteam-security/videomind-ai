from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(ROOT_DIR / ".env"), ".env"],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "VideoMind AI"
    APP_ENV: str = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "dev-secret-key-change-in-production-min-32-chars"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days

    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"

    DATABASE_URL: str = "sqlite:///./videomind.db"

    # Local AI Engine (Ollama)
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    DEFAULT_OLLAMA_MODEL: str = "qwen2.5:1.5b"
    OLLAMA_TIMEOUT_SECONDS: int = 300
    OLLAMA_TEMPERATURE: float = 0.25
    OLLAMA_NUM_CTX: int = 2048

    # Local Speech Recognition (faster-whisper)
    WHISPER_MODEL_SIZE: str = "base"
    WHISPER_DEVICE: str = "cpu"
    WHISPER_COMPUTE_TYPE: str = "int8"
    WHISPER_CHUNK_SECONDS: int = 300

    # Media Processing & Limits
    MAX_UPLOAD_SIZE_MB: int = 500
    UPLOAD_DIR: str = str(ROOT_DIR / "backend" / "data" / "uploads")
    TEMP_DIR: str = str(ROOT_DIR / "backend" / "data" / "temp")
    FFMPEG_PATH: str = ""

    # Worker Concurrency & Rate Limiting
    MAX_CONCURRENT_JOBS: int = 2
    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 60


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    Path(settings.TEMP_DIR).mkdir(parents=True, exist_ok=True)
    return settings
