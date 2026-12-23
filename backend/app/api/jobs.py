import asyncio
import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.models import ProcessingJob, User
from app.schemas.schemas import ProcessingJobResponse
from app.workers.pipeline import job_broker

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.get("", response_model=List[ProcessingJobResponse])
def list_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    jobs = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.user_id == current_user.id)
        .order_by(desc(ProcessingJob.created_at))
        .limit(30)
        .all()
    )
    return [ProcessingJobResponse.model_validate(j) for j in jobs]


@router.get("/{job_id}", response_model=ProcessingJobResponse)
def get_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.id == job_id, ProcessingJob.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=404, detail="Processing job not found.")
    return ProcessingJobResponse.model_validate(job)


@router.post("/{job_id}/cancel", response_model=ProcessingJobResponse)
def cancel_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.id == job_id, ProcessingJob.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=404, detail="Processing job not found.")
    if job.status in {"Completed", "Failed", "Cancelled"}:
        return ProcessingJobResponse.model_validate(job)

    job.cancelled = True
    job.status = "Cancelled"
    job.error_message = "Processing cancelled by user."
    db.commit()
    db.refresh(job)

    job_broker.publish(
        job.id,
        {
            "job_id": job.id,
            "video_id": job.video_id,
            "status": job.status,
            "progress": job.progress,
            "error_message": job.error_message,
            "cancelled": True,
        },
    )
    return ProcessingJobResponse.model_validate(job)


@router.get("/{job_id}/progress")
async def stream_job_progress(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.id == job_id, ProcessingJob.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=404, detail="Processing job not found.")

    initial_payload = {
        "job_id": job.id,
        "video_id": job.video_id,
        "status": job.status,
        "progress": job.progress,
        "error_message": job.error_message,
        "cancelled": job.cancelled,
    }

    async def event_generator():
        yield f"data: {json.dumps(initial_payload)}\n\n"
        if initial_payload["status"] in {"Completed", "Failed", "Cancelled"}:
            return

        queue = job_broker.subscribe(job_id)
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(event)}\n\n"
                    if event.get("status") in {"Completed", "Failed", "Cancelled"}:
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            job_broker.unsubscribe(job_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )
