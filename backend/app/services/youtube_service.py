from typing import Any, Dict, List, Optional
import httpx

from app.core.security import extract_youtube_video_id


class YouTubeAccessError(Exception):
    """Raised when a YouTube URL is invalid, unavailable, or lacks accessible captions."""


async def fetch_youtube_metadata(video_id: str) -> Dict[str, Any]:
    """
    Fetch permitted public metadata via YouTube's official oEmbed endpoint.
    """
    watch_url = f"https://www.youtube.com/watch?v={video_id}"
    oembed_url = "https://www.youtube.com/oembed"
    try:
        async with httpx.AsyncClient(timeout=10.0, trust_env=False) as client:
            resp = await client.get(oembed_url, params={"url": watch_url, "format": "json"})
            if resp.status_code == 200:
                data = resp.json()
                return {
                    "title": data.get("title") or f"YouTube Video ({video_id})",
                    "author": data.get("author_name") or "",
                }
            if resp.status_code in (401, 403, 404):
                raise YouTubeAccessError(
                    "This YouTube video is private, unavailable, or restricted. "
                    "Please upload an authorized video/audio file or paste a transcript instead."
                )
    except YouTubeAccessError:
        raise
    except Exception:
        pass
    return {"title": f"YouTube Video ({video_id})", "author": ""}


def fetch_youtube_captions(video_id: str) -> Dict[str, Any]:
    """
    Retrieve authorized captions/subtitles for a YouTube video without downloading media.
    Never bypasses authentication or access restrictions.
    """
    try:
        try:
            import truststore
            truststore.inject_into_ssl()
        except Exception:
            pass
        import requests
        from youtube_transcript_api import YouTubeTranscriptApi
    except ImportError:
        raise YouTubeAccessError(
            "youtube-transcript-api is not installed in the backend environment."
        )

    try:
        # Support both youtube-transcript-api >= 1.0 instance API and 0.6.x classmethod API
        if hasattr(YouTubeTranscriptApi, "list_transcripts"):
            transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)
            transcript = next(iter(transcript_list), None)
            if transcript is None:
                raise YouTubeAccessError("No captions found for this video.")
            raw_items = transcript.fetch()
            lang_code = getattr(transcript, "language_code", "unknown")
        else:
            session = requests.Session()
            session.trust_env = False
            api = YouTubeTranscriptApi(http_client=session)
            transcript_list = api.list(video_id)
            transcript = next(iter(transcript_list), None)
            if transcript is None:
                raise YouTubeAccessError("No captions found for this video.")
            fetched = transcript.fetch()
            raw_items = fetched.to_raw_data() if hasattr(fetched, "to_raw_data") else list(fetched)
            lang_code = getattr(transcript, "language_code", "unknown")
    except YouTubeAccessError:
        raise
    except Exception as exc:
        msg = str(exc).lower()
        if "disabled" in msg or "no transcript" in msg or "could not retrieve" in msg:
            raise YouTubeAccessError(
                "Captions are not available for this YouTube video. "
                "VideoMind AI does not bypass YouTube restrictions or download restricted streams. "
                "Please upload an authorized video/audio file or paste the transcript text directly."
            )
        raise YouTubeAccessError(
            "Could not access captions for this YouTube video. "
            "Please upload an authorized video/audio file or provide the transcript text."
        )

    segments: List[Dict[str, Any]] = []
    text_parts: List[str] = []
    max_end = 0.0

    for item in raw_items:
        text = (item.get("text") if isinstance(item, dict) else getattr(item, "text", "")).strip()
        if not text:
            continue
        start = float(item.get("start") if isinstance(item, dict) else getattr(item, "start", 0.0))
        dur = float(item.get("duration") if isinstance(item, dict) else getattr(item, "duration", 0.0))
        end = round(start + dur, 2)
        max_end = max(max_end, end)
        segments.append({"start": round(start, 2), "end": end, "text": text})
        text_parts.append(text)

    if not text_parts:
        raise YouTubeAccessError(
            "Captions were empty for this YouTube video. "
            "Please upload an authorized video/audio file or provide a transcript."
        )

    return {
        "language": lang_code,
        "duration": round(max_end, 2) if max_end > 0 else None,
        "transcript_text": " ".join(text_parts),
        "timestamp_data": segments,
    }


async def process_youtube_url(url: str) -> Dict[str, Any]:
    video_id = extract_youtube_video_id(url)
    metadata = await fetch_youtube_metadata(video_id)
    captions = fetch_youtube_captions(video_id)
    return {
        "video_id": video_id,
        "title": metadata["title"],
        "author": metadata["author"],
        **captions,
    }
