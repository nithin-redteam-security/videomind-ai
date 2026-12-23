from datetime import datetime
from typing import Any, List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- Auth & User Schemas ---

class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserSettingsUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    default_language: Optional[str] = Field(None, max_length=64)
    preferred_mode: Optional[str] = Field(None, max_length=64)
    preferred_model: Optional[str] = Field(None, max_length=120)
    privacy_auto_delete_media: Optional[bool] = None


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    default_language: str
    preferred_mode: str
    preferred_model: str
    privacy_auto_delete_media: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# --- Video & Processing Schemas ---

class YouTubeAnalyzeRequest(BaseModel):
    url: str = Field(..., min_length=10, max_length=500)
    target_language: str = Field(default="English", max_length=64)
    explanation_mode: str = Field(default="Beginner Mode", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)


class TranscriptAnalyzeRequest(BaseModel):
    title: str = Field(default="Custom Transcript", min_length=1, max_length=500)
    transcript_text: str = Field(..., min_length=20, max_length=500000)
    target_language: str = Field(default="English", max_length=64)
    explanation_mode: str = Field(default="Beginner Mode", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)


class TranscriptSegment(BaseModel):
    start: float
    end: float
    text: str


class TranscriptResponse(BaseModel):
    id: int
    video_id: int
    transcript_text: str
    timestamp_data: List[Any]
    language: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}


class AnalysisResponse(BaseModel):
    id: int
    video_id: int
    target_language: str
    explanation_mode: str
    summary: str
    detailed_explanation: str
    key_points: List[Any]
    chapters: List[Any]
    glossary: List[Any]
    quiz_data: List[Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class ProcessingJobResponse(BaseModel):
    id: int
    user_id: int
    video_id: int
    status: str
    progress: int
    error_message: Optional[str]
    cancelled: bool
    created_at: datetime
    completed_at: Optional[datetime]

    model_config = {"from_attributes": True}


class VideoSummaryResponse(BaseModel):
    id: int
    title: str
    source_type: str
    source_reference: str
    detected_language: Optional[str]
    duration: Optional[float]
    created_at: datetime
    latest_job: Optional[ProcessingJobResponse] = None
    latest_analysis: Optional[AnalysisResponse] = None

    model_config = {"from_attributes": True}


class VideoDetailResponse(BaseModel):
    id: int
    user_id: int
    title: str
    source_type: str
    source_reference: str
    detected_language: Optional[str]
    duration: Optional[float]
    created_at: datetime
    transcript: Optional[TranscriptResponse] = None
    analyses: List[AnalysisResponse] = []
    jobs: List[ProcessingJobResponse] = []

    model_config = {"from_attributes": True}


class VideoAnalyzeStartResponse(BaseModel):
    video: VideoSummaryResponse
    job: ProcessingJobResponse


# --- AI Action Schemas ---

class AISummarizeRequest(BaseModel):
    video_id: int
    target_language: str = Field(default="English", max_length=64)
    explanation_mode: str = Field(default="Beginner Mode", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=1.5)


class AIExplainRequest(BaseModel):
    video_id: int
    target_language: str = Field(default="English", max_length=64)
    explanation_mode: str = Field(default="Beginner Mode", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=1.5)


class AITranslateRequest(BaseModel):
    video_id: int
    target_language: str = Field(..., min_length=2, max_length=64)
    explanation_mode: str = Field(default="Beginner Mode", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)


class AIChatRequest(BaseModel):
    video_id: int
    message: str = Field(..., min_length=1, max_length=4000)
    target_language: str = Field(default="English", max_length=64)
    model_name: Optional[str] = Field(default=None, max_length=120)
    stream: bool = False


class ChatMessageResponse(BaseModel):
    id: int
    video_id: int
    role: str
    message: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AIQuizRequest(BaseModel):
    video_id: int
    target_language: str = Field(default="English", max_length=64)
    num_questions: int = Field(default=5, ge=3, le=15)
    model_name: Optional[str] = Field(default=None, max_length=120)
