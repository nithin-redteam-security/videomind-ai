import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import asc
from sqlalchemy.orm import Session

from app.ai.analysis_service import (
    answer_video_question,
    generate_points_chapters_glossary,
    generate_quiz_questions,
    generate_summary_and_explanation,
    stream_video_question,
)
from app.ai.ollama_client import OllamaError
from app.api.deps import get_current_user
from app.core.rate_limit import enforce_rate_limit
from app.database.session import get_db
from app.models.models import Analysis, ChatMessage, Transcript, User, Video
from app.schemas.schemas import (
    AIChatRequest,
    AIExplainRequest,
    AIQuizRequest,
    AISummarizeRequest,
    AITranslateRequest,
    AnalysisResponse,
    ChatMessageResponse,
)

router = APIRouter(prefix="/ai", tags=["AI"])


def _get_user_video_and_transcript(video_id: int, user: User, db: Session):
    video = db.query(Video).filter(Video.id == video_id, Video.user_id == user.id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
    if not transcript:
        raise HTTPException(
            status_code=400,
            detail="Transcript is not ready yet. Please wait for processing to finish.",
        )
    return video, transcript


@router.post("/summarize", response_model=AnalysisResponse)
async def ai_summarize(
    payload: AISummarizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    video, transcript = _get_user_video_and_transcript(payload.video_id, current_user, db)
    try:
        core = await generate_summary_and_explanation(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            explanation_mode=payload.explanation_mode,
            model_name=payload.model_name or current_user.preferred_model,
            temperature=payload.temperature,
        )
    except OllamaError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    analysis = Analysis(
        video_id=video.id,
        target_language=payload.target_language,
        explanation_mode=payload.explanation_mode,
        summary=core["summary"],
        detailed_explanation=core["detailed_explanation"],
        key_points=[],
        chapters=[],
        glossary=[],
        quiz_data=[],
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return AnalysisResponse.model_validate(analysis)


@router.post("/explain", response_model=AnalysisResponse)
async def ai_explain(
    payload: AIExplainRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    video, transcript = _get_user_video_and_transcript(payload.video_id, current_user, db)
    model_name = payload.model_name or current_user.preferred_model
    try:
        core = await generate_summary_and_explanation(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            explanation_mode=payload.explanation_mode,
            model_name=model_name,
            temperature=payload.temperature,
        )
        notes = await generate_points_chapters_glossary(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            explanation_mode=payload.explanation_mode,
            model_name=model_name,
        )
    except OllamaError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    analysis = Analysis(
        video_id=video.id,
        target_language=payload.target_language,
        explanation_mode=payload.explanation_mode,
        summary=core["summary"],
        detailed_explanation=core["detailed_explanation"],
        key_points=notes["key_points"],
        chapters=notes["chapters"],
        glossary=notes["glossary"],
        quiz_data=[],
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return AnalysisResponse.model_validate(analysis)


@router.post("/translate", response_model=AnalysisResponse)
async def ai_translate(
    payload: AITranslateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    """
    Re-generate explanation in a different target language & mode using the cached transcript,
    without re-processing the original audio.
    """
    video, transcript = _get_user_video_and_transcript(payload.video_id, current_user, db)

    # Return cached analysis if already generated for the same language + mode
    cached = (
        db.query(Analysis)
        .filter(
            Analysis.video_id == video.id,
            Analysis.target_language == payload.target_language,
            Analysis.explanation_mode == payload.explanation_mode,
        )
        .first()
    )
    if cached:
        return AnalysisResponse.model_validate(cached)

    model_name = payload.model_name or current_user.preferred_model
    try:
        core = await generate_summary_and_explanation(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            explanation_mode=payload.explanation_mode,
            model_name=model_name,
        )
        notes = await generate_points_chapters_glossary(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            explanation_mode=payload.explanation_mode,
            model_name=model_name,
        )
    except OllamaError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    analysis = Analysis(
        video_id=video.id,
        target_language=payload.target_language,
        explanation_mode=payload.explanation_mode,
        summary=core["summary"],
        detailed_explanation=core["detailed_explanation"],
        key_points=notes["key_points"],
        chapters=notes["chapters"],
        glossary=notes["glossary"],
        quiz_data=[],
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return AnalysisResponse.model_validate(analysis)


@router.post("/generate-quiz", response_model=AnalysisResponse)
async def ai_generate_quiz(
    payload: AIQuizRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    video, transcript = _get_user_video_and_transcript(payload.video_id, current_user, db)
    model_name = payload.model_name or current_user.preferred_model
    try:
        quiz = await generate_quiz_questions(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            target_language=payload.target_language,
            num_questions=payload.num_questions,
            model_name=model_name,
        )
    except OllamaError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    latest_analysis = (
        db.query(Analysis)
        .filter(Analysis.video_id == video.id)
        .order_by(Analysis.id.desc())
        .first()
    )
    if latest_analysis:
        latest_analysis.quiz_data = quiz
        db.commit()
        db.refresh(latest_analysis)
        return AnalysisResponse.model_validate(latest_analysis)

    analysis = Analysis(
        video_id=video.id,
        target_language=payload.target_language,
        explanation_mode=current_user.preferred_mode,
        summary="",
        detailed_explanation="",
        key_points=[],
        chapters=[],
        glossary=[],
        quiz_data=quiz,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return AnalysisResponse.model_validate(analysis)


@router.get("/chat/{video_id}", response_model=List[ChatMessageResponse])
def get_chat_history(
    video_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    video = db.query(Video).filter(Video.id == video_id, Video.user_id == current_user.id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    messages = (
        db.query(ChatMessage)
        .filter(ChatMessage.video_id == video.id, ChatMessage.user_id == current_user.id)
        .order_by(asc(ChatMessage.created_at), asc(ChatMessage.id))
        .all()
    )
    return [ChatMessageResponse.model_validate(m) for m in messages]


@router.post("/chat")
async def ai_chat(
    payload: AIChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(enforce_rate_limit),
):
    video, transcript = _get_user_video_and_transcript(payload.video_id, current_user, db)
    history_rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.video_id == video.id, ChatMessage.user_id == current_user.id)
        .order_by(asc(ChatMessage.created_at), asc(ChatMessage.id))
        .all()
    )
    history = [{"role": r.role, "message": r.message} for r in history_rows]

    user_msg = ChatMessage(
        video_id=video.id,
        user_id=current_user.id,
        role="user",
        message=payload.message.strip(),
    )
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    model_name = payload.model_name or current_user.preferred_model

    if payload.stream:
        async def sse_stream():
            collected: List[str] = []
            try:
                async for token in stream_video_question(
                    transcript_text=transcript.transcript_text,
                    timestamp_data=transcript.timestamp_data or [],
                    history=history,
                    question=payload.message.strip(),
                    target_language=payload.target_language,
                    model_name=model_name,
                ):
                    collected.append(token)
                    yield f"data: {json.dumps({'token': token})}\n\n"

                full_reply = "".join(collected).strip()
                assistant_msg = ChatMessage(
                    video_id=video.id,
                    user_id=current_user.id,
                    role="assistant",
                    message=full_reply,
                )
                db.add(assistant_msg)
                db.commit()
                db.refresh(assistant_msg)
                yield f"data: {json.dumps({'done': True, 'message_id': assistant_msg.id})}\n\n"
            except OllamaError as exc:
                yield f"data: {json.dumps({'error': str(exc)})}\n\n"

        return StreamingResponse(sse_stream(), media_type="text/event-stream")

    try:
        reply = await answer_video_question(
            transcript_text=transcript.transcript_text,
            timestamp_data=transcript.timestamp_data or [],
            history=history,
            question=payload.message.strip(),
            target_language=payload.target_language,
            model_name=model_name,
        )
    except OllamaError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    assistant_msg = ChatMessage(
        video_id=video.id,
        user_id=current_user.id,
        role="assistant",
        message=reply,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)

    return ChatMessageResponse.model_validate(assistant_msg)
