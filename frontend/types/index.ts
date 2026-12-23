export interface User {
  id: number;
  name: string;
  email: string;
  default_language: string;
  preferred_mode: string;
  preferred_model: string;
  privacy_auto_delete_media: boolean;
  created_at: string;
}

export interface ProcessingJob {
  id: number;
  user_id: number;
  video_id: number;
  status: string;
  progress: number;
  error_message: string | null;
  cancelled: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface Transcript {
  id: number;
  video_id: number;
  transcript_text: string;
  timestamp_data: TranscriptSegment[];
  language: string | null;
  created_at: string;
}

export interface KeyPointItem {
  title: string;
  detail: string;
  timestamp?: string;
  takeaway?: string;
}

export interface ChapterItem {
  title: string;
  start_time: string;
  end_time: string;
  summary: string;
}

export interface GlossaryItem {
  term: string;
  definition: string;
  simple_example?: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface Analysis {
  id: number;
  video_id: number;
  target_language: string;
  explanation_mode: string;
  summary: string;
  detailed_explanation: string;
  key_points: KeyPointItem[];
  chapters: ChapterItem[];
  glossary: GlossaryItem[];
  quiz_data: QuizQuestion[];
  created_at: string;
}

export interface VideoSummary {
  id: number;
  title: string;
  source_type: "youtube" | "upload" | "transcript";
  source_reference: string;
  detected_language: string | null;
  duration: number | null;
  created_at: string;
  latest_job: ProcessingJob | null;
  latest_analysis: Analysis | null;
}

export interface VideoAnalyzeStartResponse {
  video: VideoSummary;
  job: ProcessingJob;
}

export interface VideoDetail {
  id: number;
  user_id: number;
  title: string;
  source_type: "youtube" | "upload" | "transcript";
  source_reference: string;
  detected_language: string | null;
  duration: number | null;
  created_at: string;
  transcript: Transcript | null;
  analyses: Analysis[];
  jobs: ProcessingJob[];
}

export interface ChatMessage {
  id: number;
  video_id: number;
  role: "user" | "assistant";
  message: string;
  created_at: string;
}

export interface AIStatusResponse {
  ollama: {
    connected: boolean;
    base_url: string;
    models: string[];
    default_model: string;
    recommended_model: string;
    hardware: {
      ram_gb: number;
      cpu_cores: number;
      recommended_model: string;
    };
    error?: string;
    install_instructions?: string | null;
  };
  ffmpeg: {
    available: boolean;
    path: string | null;
    error: string | null;
  };
  whisper: {
    model_size: string;
    device: string;
    compute_type: string;
    chunk_seconds: number;
  };
  privacy: {
    local_only_ai: boolean;
    external_ai_apis: boolean;
  };
}

export const SUPPORTED_LANGUAGES = [
  "Simple English",
  "Detailed English",
  "English",
  "Simple Tamil",
  "Tamil",
  "Tanglish",
  "Hindi",
  "Malayalam",
  "Telugu",
  "Kannada",
] as const;

export const EXPLANATION_MODES = [
  "Beginner Mode",
  "Detailed Learning Mode",
] as const;
