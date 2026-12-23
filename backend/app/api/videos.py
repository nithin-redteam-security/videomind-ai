import asyncio
from pathlib import Path
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import extract_youtube_video_id, sanitize_filename, validate_media_extension
from app.database.session import get_db
from app.models.models import Analysis, ProcessingJob, User, Video
from app.schemas.schemas import (
    AnalysisResponse,
    ProcessingJobResponse,
    TranscriptAnalyzeRequest,
    VideoAnalyzeStartResponse,
    VideoDetailResponse,
    VideoSummaryResponse,
    YouTubeAnalyzeRequest,
)
from app.workers.pipeline import run_video_processing_job

router = APIRouter(prefix="/videos", tags=["Videos"])


def _to_video_summary(video: Video, db: Session) -> VideoSummaryResponse:
    latest_job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.video_id == video.id)
        .order_by(desc(ProcessingJob.created_at))
        .first()
    )
    latest_analysis = (
        db.query(Analysis)
        .filter(Analysis.video_id == video.id)
        .order_by(desc(Analysis.created_at))
        .first()
    )
    return VideoSummaryResponse(
        id=video.id,
        title=video.title,
        source_type=video.source_type,
        source_reference=video.source_reference,
        detected_language=video.detected_language,
        duration=video.duration,
        created_at=video.created_at,
        latest_job=ProcessingJobResponse.model_validate(latest_job) if latest_job else None,
        latest_analysis=AnalysisResponse.model_validate(latest_analysis) if latest_analysis else None,
    )


@router.post("/analyze-url", response_model=VideoAnalyzeStartResponse, status_code=status.HTTP_202_ACCEPTED)
async def analyze_youtube_url(
    payload: YouTubeAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    try:
        video_id_str = extract_youtube_video_id(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    canonical_url = f"https://www.youtube.com/watch?v={video_id_str}"
    video = Video(
        user_id=current_user.id,
        title=f"YouTube Video ({video_id_str})",
        source_type="youtube",
        source_reference=canonical_url,
    )
    db.add(video)
    db.commit()
    db.refresh(video)

    job = ProcessingJob(
        user_id=current_user.id,
        video_id=video.id,
        status="Waiting",
        progress=0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    asyncio.create_task(
        run_video_processing_job(
            job_id=job.id,
            video_id=video.id,
            target_language=payload.target_language or current_user.default_language,
            explanation_mode=payload.explanation_mode or current_user.preferred_mode,
            model_name=payload.model_name or current_user.preferred_model,
        )
    )

    return VideoAnalyzeStartResponse(
        video=_to_video_summary(video, db),
        job=ProcessingJobResponse.model_validate(job),
    )


@router.post("/upload", response_model=VideoAnalyzeStartResponse, status_code=status.HTTP_202_ACCEPTED)
async def upload_media_file(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    target_language: str = Form(default="English"),
    explanation_mode: str = Form(default="Beginner Mode"),
    model_name: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    settings = get_settings()
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")

    try:
        ext = validate_media_extension(file.filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    safe_name = sanitize_filename(file.filename)
    unique_name = f"{current_user.id}_{uuid.uuid4().hex[:12]}_{safe_name}"
    dest_path = Path(settings.UPLOAD_DIR) / unique_name
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    total_written = 0
    try:
        with open(dest_path, "wb") as out_file:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_written += len(chunk)
                if total_written > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
                    )
                out_file.write(chunk)
    except HTTPException:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Failed to save uploaded file: {exc}")

    if total_written == 0:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    display_title = (title or Path(file.filename).stem).strip()[:500] or f"Uploaded Media ({ext})"
    video = Video(
        user_id=current_user.id,
        title=display_title,
        source_type="upload",
        source_reference=safe_name,
        file_path=str(dest_path),
    )
    db.add(video)
    db.commit()
    db.refresh(video)

    job = ProcessingJob(
        user_id=current_user.id,
        video_id=video.id,
        status="Waiting",
        progress=0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    asyncio.create_task(
        run_video_processing_job(
            job_id=job.id,
            video_id=video.id,
            target_language=target_language or current_user.default_language,
            explanation_mode=explanation_mode or current_user.preferred_mode,
            model_name=model_name or current_user.preferred_model,
        )
    )

    return VideoAnalyzeStartResponse(
        video=_to_video_summary(video, db),
        job=ProcessingJobResponse.model_validate(job),
    )


@router.post("/transcript", response_model=VideoAnalyzeStartResponse, status_code=status.HTTP_202_ACCEPTED)
async def analyze_transcript_text(
    payload: TranscriptAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    video = Video(
        user_id=current_user.id,
        title=payload.title.strip(),
        source_type="transcript",
        source_reference="direct-transcript",
    )
    db.add(video)
    db.commit()
    db.refresh(video)

    job = ProcessingJob(
        user_id=current_user.id,
        video_id=video.id,
        status="Waiting",
        progress=0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    asyncio.create_task(
        run_video_processing_job(
            job_id=job.id,
            video_id=video.id,
            target_language=payload.target_language or current_user.default_language,
            explanation_mode=payload.explanation_mode or current_user.preferred_mode,
            model_name=payload.model_name or current_user.preferred_model,
            raw_transcript_text=payload.transcript_text,
        )
    )

    return VideoAnalyzeStartResponse(
        video=_to_video_summary(video, db),
        job=ProcessingJobResponse.model_validate(job),
    )


@router.get("", response_model=List[VideoSummaryResponse])
def list_videos(
    search: Optional[str] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Video).filter(Video.user_id == current_user.id)
    if source_type and source_type != "all":
        query = query.filter(Video.source_type == source_type)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(Video.title.ilike(term))

    videos = query.order_by(desc(Video.created_at)).all()
    return [_to_video_summary(v, db) for v in videos]


@router.get("/{video_id}", response_model=VideoDetailResponse)
def get_video_detail(
    video_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    video = (
        db.query(Video)
        .filter(Video.id == video_id, Video.user_id == current_user.id)
        .first()
    )
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    return VideoDetailResponse.model_validate(video)


@router.delete("/{video_id}")
def delete_video(
    video_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    video = (
        db.query(Video)
        .filter(Video.id == video_id, Video.user_id == current_user.id)
        .first()
    )
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")

    if video.file_path:
        Path(video.file_path).unlink(missing_ok=True)

    db.delete(video)
    db.commit()
    return {"message": "Video and all associated transcripts and analyses deleted."}
