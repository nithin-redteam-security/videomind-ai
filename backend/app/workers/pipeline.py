import asyncio
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import shutil
from typing import Any, Dict, List, Optional, Set

from app.ai.analysis_service import (
    generate_points_chapters_glossary,
    generate_quiz_questions,
    generate_summary_and_explanation,
)
from app.ai.ffmpeg_service import FFmpegError, extract_and_chunk_audio, get_media_duration
from app.ai.ollama_client import OllamaError
from app.ai.whisper_service import WhisperError, transcribe_audio_chunks
from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models.models import Analysis, ProcessingJob, Transcript, User, Video
from app.services.youtube_service import YouTubeAccessError, process_youtube_url


class JobCancelledError(Exception):
    pass


class JobEventBroker:
    def __init__(self) -> None:
        self._subscribers: Dict[int, Set[asyncio.Queue]] = defaultdict(set)

    def subscribe(self, job_id: int) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers[job_id].add(q)
        return q

    def unsubscribe(self, job_id: int, q: asyncio.Queue) -> None:
        if job_id in self._subscribers:
            self._subscribers[job_id].discard(q)
            if not self._subscribers[job_id]:
                del self._subscribers[job_id]

    def publish(self, job_id: int, payload: Dict[str, Any]) -> None:
        for q in list(self._subscribers.get(job_id, set())):
            q.put_nowait(payload)


job_broker = JobEventBroker()
_job_semaphore: Optional[asyncio.Semaphore] = None


def get_job_semaphore() -> asyncio.Semaphore:
    global _job_semaphore
    if _job_semaphore is None:
        settings = get_settings()
        _job_semaphore = asyncio.Semaphore(max(1, settings.MAX_CONCURRENT_JOBS))
    return _job_semaphore


def _update_job(
    job_id: int,
    status: str,
    progress: int,
    error_message: Optional[str] = None,
    completed: bool = False,
) -> bool:
    db = SessionLocal()
    try:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if not job:
            return False
        if job.cancelled and status != "Cancelled":
            return False
        job.status = status
        job.progress = max(0, min(100, progress))
        if error_message is not None:
            job.error_message = error_message
        if completed:
            job.completed_at = datetime.now(timezone.utc)
        db.commit()
        job_broker.publish(
            job_id,
            {
                "job_id": job.id,
                "video_id": job.video_id,
                "status": job.status,
                "progress": job.progress,
                "error_message": job.error_message,
                "cancelled": job.cancelled,
            },
        )
        return True
    finally:
        db.close()


def _check_not_cancelled(job_id: int) -> None:
    db = SessionLocal()
    try:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if not job or job.cancelled:
            raise JobCancelledError("Processing was cancelled by the user.")
    finally:
        db.close()


async def run_video_processing_job(
    job_id: int,
    video_id: int,
    target_language: str,
    explanation_mode: str,
    model_name: Optional[str] = None,
    raw_transcript_text: Optional[str] = None,
) -> None:
    settings = get_settings()
    sem = get_job_semaphore()
    temp_work_dir = Path(settings.TEMP_DIR) / f"job_{job_id}"

    async with sem:
        db = SessionLocal()
        try:
            video = db.query(Video).filter(Video.id == video_id).first()
            user = db.query(User).filter(User.id == video.user_id).first() if video else None
            if not video:
                _update_job(job_id, "Failed", 0, "Video record not found.", completed=True)
                return

            source_type = video.source_type
            source_ref = video.source_reference
            file_path = video.file_path
            auto_delete = user.privacy_auto_delete_media if user else True
        finally:
            db.close()

        try:
            _check_not_cancelled(job_id)
            _update_job(job_id, "Validating input", 10)

            transcript_text = ""
            timestamp_data: List[Dict[str, Any]] = []
            detected_language = "unknown"
            duration: Optional[float] = None
            resolved_title: Optional[str] = None

            if source_type == "youtube":
                _check_not_cancelled(job_id)
                _update_job(job_id, "Extracting audio", 25)
                yt_result = await process_youtube_url(source_ref)
                transcript_text = yt_result["transcript_text"]
                timestamp_data = yt_result["timestamp_data"]
                detected_language = yt_result["language"]
                duration = yt_result.get("duration")
                resolved_title = yt_result.get("title")
                _update_job(job_id, "Detecting language", 65)

            elif source_type == "upload":
                if not file_path or not Path(file_path).exists():
                    raise FileNotFoundError("Uploaded media file is missing from storage.")

                _check_not_cancelled(job_id)
                _update_job(job_id, "Extracting audio", 25)
                media_path = Path(file_path)
                duration = await asyncio.to_thread(get_media_duration, media_path)
                chunks = await asyncio.to_thread(
                    extract_and_chunk_audio,
                    media_path,
                    temp_work_dir,
                    settings.WHISPER_CHUNK_SECONDS,
                )

                _check_not_cancelled(job_id)
                _update_job(job_id, "Transcribing", 35)

                def on_whisper_progress(pct: int) -> None:
                    scaled = 35 + int((pct / 100) * 25)
                    _update_job(job_id, "Transcribing", scaled)

                whisper_res = await asyncio.to_thread(
                    transcribe_audio_chunks,
                    chunks,
                    settings.WHISPER_CHUNK_SECONDS,
                    on_whisper_progress,
                )
                transcript_text = whisper_res["transcript_text"]
                timestamp_data = whisper_res["timestamp_data"]
                detected_language = whisper_res["language"]

                _check_not_cancelled(job_id)
                _update_job(job_id, "Detecting language", 65)

                if auto_delete and media_path.exists():
                    try:
                        media_path.unlink()
                    except Exception:
                        pass

            elif source_type == "transcript":
                _update_job(job_id, "Detecting language", 65)
                transcript_text = (raw_transcript_text or "").strip()
                if not transcript_text:
                    raise ValueError("Transcript text cannot be empty.")
                # Split into pseudo-timed sentences if plain text was provided
                sentences = [s.strip() for s in transcript_text.splitlines() if s.strip()]
                if len(sentences) <= 1:
                    sentences = [s.strip() for s in transcript_text.split(". ") if s.strip()]
                timestamp_data = [
                    {"start": float(i * 15), "end": float((i + 1) * 15), "text": s}
                    for i, s in enumerate(sentences)
                ]
                detected_language = "text"
            else:
                raise ValueError(f"Unsupported source type: {source_type}")

            # Persist transcript & updated video metadata
            db = SessionLocal()
            try:
                video = db.query(Video).filter(Video.id == video_id).first()
                if video:
                    if resolved_title:
                        video.title = resolved_title
                    video.detected_language = detected_language
                    if duration is not None:
                        video.duration = duration
                    if auto_delete and source_type == "upload":
                        video.file_path = None

                existing_tr = db.query(Transcript).filter(Transcript.video_id == video_id).first()
                if existing_tr:
                    existing_tr.transcript_text = transcript_text
                    existing_tr.timestamp_data = timestamp_data
                    existing_tr.language = detected_language
                else:
                    db.add(
                        Transcript(
                            video_id=video_id,
                            transcript_text=transcript_text,
                            timestamp_data=timestamp_data,
                            language=detected_language,
                        )
                    )
                db.commit()
            finally:
                db.close()

            _check_not_cancelled(job_id)
            _update_job(job_id, "Generating explanation", 75)

            core = await generate_summary_and_explanation(
                transcript_text=transcript_text,
                timestamp_data=timestamp_data,
                target_language=target_language,
                explanation_mode=explanation_mode,
                model_name=model_name,
            )

            _check_not_cancelled(job_id)
            _update_job(job_id, "Generating explanation", 85)

            notes = await generate_points_chapters_glossary(
                transcript_text=transcript_text,
                timestamp_data=timestamp_data,
                target_language=target_language,
                explanation_mode=explanation_mode,
                model_name=model_name,
            )

            _check_not_cancelled(job_id)
            _update_job(job_id, "Preparing results", 92)

            quiz = await generate_quiz_questions(
                transcript_text=transcript_text,
                timestamp_data=timestamp_data,
                target_language=target_language,
                num_questions=3,
                model_name=model_name,
            )

            db = SessionLocal()
            try:
                db.add(
                    Analysis(
                        video_id=video_id,
                        target_language=target_language,
                        explanation_mode=explanation_mode,
                        summary=core["summary"],
                        detailed_explanation=core["detailed_explanation"],
                        key_points=notes["key_points"],
                        chapters=notes["chapters"],
                        glossary=notes["glossary"],
                        quiz_data=quiz,
                    )
                )
                db.commit()
            finally:
                db.close()

            _update_job(job_id, "Completed", 100, completed=True)

        except JobCancelledError:
            _update_job(job_id, "Cancelled", 0, "Processing cancelled by user.", completed=True)
        except (YouTubeAccessError, FFmpegError, WhisperError, OllamaError, ValueError, FileNotFoundError) as exc:
            _update_job(job_id, "Failed", 0, str(exc), completed=True)
        except Exception as exc:
            _update_job(
                job_id,
                "Failed",
                0,
                f"Unexpected processing error: {exc}",
                completed=True,
            )
        finally:
            if temp_work_dir.exists():
                shutil.rmtree(temp_work_dir, ignore_errors=True)
