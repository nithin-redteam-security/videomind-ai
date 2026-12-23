from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from typing import Optional
from urllib.parse import parse_qs, urlparse

import bcrypt
import jwt

from app.core.config import get_settings

ALGORITHM = "HS256"

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mkv", ".webm", ".mov", ".avi"}
ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"}
ALLOWED_MEDIA_EXTENSIONS = ALLOWED_VIDEO_EXTENSIONS | ALLOWED_AUDIO_EXTENSIONS

ALLOWED_YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
}

YOUTUBE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def create_access_token(subject: str, expires_delta: Optional[timedelta] = None) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload = {"sub": subject, "exp": expire}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> Optional[dict]:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None


def extract_youtube_video_id(url: str) -> str:
    """
    Validate a YouTube URL with strict SSRF protection and return the 11-char video ID.
    Raises ValueError if invalid or disallowed.
    """
    if not url or not isinstance(url, str):
        raise ValueError("Please enter a valid YouTube URL.")

    cleaned = url.strip()
    parsed = urlparse(cleaned)

    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http and https YouTube URLs are supported.")

    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_YOUTUBE_HOSTS:
        raise ValueError(
            "URL must be from an official YouTube domain (youtube.com or youtu.be)."
        )

    video_id: Optional[str] = None
    if host == "youtu.be":
        path_parts = [p for p in parsed.path.split("/") if p]
        if path_parts:
            video_id = path_parts[0]
    else:
        path = parsed.path or ""
        if path == "/watch":
            qs = parse_qs(parsed.query)
            video_id = qs.get("v", [None])[0]
        elif path.startswith("/shorts/") or path.startswith("/embed/") or path.startswith("/live/"):
            parts = [p for p in path.split("/") if p]
            if len(parts) >= 2:
                video_id = parts[1]

    if not video_id or not YOUTUBE_ID_PATTERN.match(video_id):
        raise ValueError("Could not extract a valid 11-character YouTube video ID from this URL.")

    return video_id


def sanitize_filename(filename: str) -> str:
    name = Path(filename).name
    sanitized = re.sub(r"[^A-Za-z0-9._-]", "_", name)
    return sanitized[:120] or "upload"


def validate_media_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_MEDIA_EXTENSIONS:
        raise ValueError(
            f"Unsupported file format '{ext or 'unknown'}'. "
            f"Supported formats: {', '.join(sorted(ALLOWED_MEDIA_EXTENSIONS))}"
        )
    return ext
