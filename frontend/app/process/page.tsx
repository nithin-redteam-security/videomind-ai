"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  XCircle,
  Youtube,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { API_BASE_URL, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import {
  EXPLANATION_MODES,
  SUPPORTED_LANGUAGES,
  type ProcessingJob,
  type VideoAnalyzeStartResponse,
} from "@/types";

type InputTab = "youtube" | "upload" | "transcript";

function ProcessContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTab = (searchParams.get("tab") as InputTab) || "youtube";
  const initialUrl = searchParams.get("url") || "";

  const [tab, setTab] = useState<InputTab>(initialTab);
  const [youtubeUrl, setYoutubeUrl] = useState(initialUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [transcriptText, setTranscriptText] = useState("");

  const [targetLanguage, setTargetLanguage] = useState(user?.default_language || "Simple English");
  const [explanationMode, setExplanationMode] = useState(user?.preferred_mode || "Beginner Mode");
  const [modelName, setModelName] = useState(user?.preferred_model || "qwen2.5:1.5b");
  const [availableModels, setAvailableModels] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [activeJob, setActiveJob] = useState<ProcessingJob | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<{ installed_models: string[]; recommended_model: string }>("/system/models")
      .then((res) => {
        if (res.installed_models.length > 0) {
          setAvailableModels(res.installed_models);
        }
      })
      .catch(() => {});
  }, []);

  const listenToJobProgress = async (jobId: number, videoId: number) => {
    const token = getStoredToken();
    try {
      const response = await fetch(`${API_BASE_URL}/jobs/${jobId}/progress`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!response.body) return;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const evt = JSON.parse(line.slice(6));
            setActiveJob((prev) =>
              prev
                ? {
                    ...prev,
                    status: evt.status,
                    progress: evt.progress,
                    error_message: evt.error_message,
                    cancelled: evt.cancelled,
                  }
                : prev
            );
            if (evt.status === "Completed") {
              setTimeout(() => router.push(`/videos/${videoId}`), 600);
              return;
            }
            if (evt.status === "Failed" || evt.status === "Cancelled") {
              if (evt.error_message) setError(evt.error_message);
              return;
            }
          } catch {
            // ignore parse errors on keepalive
          }
        }
      }
    } catch {
      // Fallback polling if SSE stream drops
      const interval = setInterval(async () => {
        try {
          const job = await apiFetch<ProcessingJob>(`/jobs/${jobId}`);
          setActiveJob(job);
          if (job.status === "Completed") {
            clearInterval(interval);
            router.push(`/videos/${videoId}`);
          } else if (job.status === "Failed" || job.status === "Cancelled") {
            clearInterval(interval);
            if (job.error_message) setError(job.error_message);
          }
        } catch {
          clearInterval(interval);
        }
      }, 1500);
    }
  };

  const handleStartProcessing = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    setActiveJob(null);

    try {
      let result: VideoAnalyzeStartResponse;

      if (tab === "youtube") {
        result = await apiFetch<VideoAnalyzeStartResponse>("/videos/analyze-url", {
          method: "POST",
          body: JSON.stringify({
            url: youtubeUrl,
            target_language: targetLanguage,
            explanation_mode: explanationMode,
            model_name: modelName,
          }),
        });
      } else if (tab === "upload") {
        if (!selectedFile) {
          throw new Error("Please select a video or audio file to upload.");
        }
        const formData = new FormData();
        formData.append("file", selectedFile);
        if (customTitle.trim()) formData.append("title", customTitle.trim());
        formData.append("target_language", targetLanguage);
        formData.append("explanation_mode", explanationMode);
        formData.append("model_name", modelName);

        result = await apiFetch<VideoAnalyzeStartResponse>("/videos/upload", {
          method: "POST",
          body: formData,
        });
      } else {
        result = await apiFetch<VideoAnalyzeStartResponse>("/videos/transcript", {
          method: "POST",
          body: JSON.stringify({
            title: customTitle.trim() || "Custom Transcript",
            transcript_text: transcriptText,
            target_language: targetLanguage,
            explanation_mode: explanationMode,
            model_name: modelName,
          }),
        });
      }

      setActiveJob(result.job);
      setActiveVideoId(result.video.id);
      listenToJobProgress(result.job.id, result.video.id);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Could not start processing."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    try {
      const updated = await apiFetch<ProcessingJob>(`/jobs/${activeJob.id}/cancel`, {
        method: "POST",
      });
      setActiveJob(updated);
    } catch {
      // ignore
    }
  };

  const isRunning =
    activeJob && !["Completed", "Failed", "Cancelled"].includes(activeJob.status);

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">New Video Analysis</h1>
          <p className="mt-1 text-sm text-slate-400">
            Process a captioned YouTube URL, upload a local video/audio file, or paste a transcript.
          </p>
        </div>

        {/* Source Tabs */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.08] bg-[#0c1018] p-1.5">
          {[
            { id: "youtube", label: "YouTube URL", icon: Youtube },
            { id: "upload", label: "Upload Media", icon: Upload },
            { id: "transcript", label: "Transcript Text", icon: FileText },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id as InputTab);
                  setError("");
                }}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium transition cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white hover:bg-white/[0.03]"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleStartProcessing}
          className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6 space-y-5"
        >
          {tab === "youtube" && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                YouTube Video URL
              </label>
              <input
                type="url"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <p className="mt-2 text-xs text-slate-400">
                VideoMind AI checks for authorized YouTube captions. If captions are unavailable,
                use the Upload Media or Transcript Text tab.
              </p>
            </div>
          )}

          {tab === "upload" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Video or Audio File (MP4, MKV, WEBM, MOV, MP3, WAV, M4A)
                </label>
                <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-[#06080d] p-8 text-center cursor-pointer hover:border-cyan-400/50 transition">
                  <Upload className="h-8 w-8 text-cyan-400 mb-2" />
                  <span className="text-sm font-medium text-white">
                    {selectedFile ? selectedFile.name : "Click to select a media file"}
                  </span>
                  <span className="text-xs text-slate-400 mt-1">
                    {selectedFile
                      ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                      : "Transcribed 100% locally via FFmpeg + faster-whisper"}
                  </span>
                  <input
                    type="file"
                    accept=".mp4,.mkv,.webm,.mov,.avi,.mp3,.wav,.m4a,.ogg,.flac,.aac"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Title (optional)
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Data Structures Lecture 1"
                  className="w-full rounded-xl border border-white/10 bg-[#06080d] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {tab === "transcript" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">Title</label>
                <input
                  type="text"
                  required
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Operating Systems Notes"
                  className="w-full rounded-xl border border-white/10 bg-[#06080d] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Transcript Text
                </label>
                <textarea
                  required
                  minLength={20}
                  rows={7}
                  value={transcriptText}
                  onChange={(e) => setTranscriptText(e.target.value)}
                  placeholder="Paste the video transcript or lecture notes here..."
                  className="w-full rounded-xl border border-white/10 bg-[#06080d] px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Language, Mode, Model */}
          <div className="grid gap-4 sm:grid-cols-3 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Target Language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Explanation Mode
              </label>
              <select
                value={explanationMode}
                onChange={(e) => setExplanationMode(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {EXPLANATION_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Local Ollama Model
              </label>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {(availableModels.length > 0
                  ? availableModels
                  : ["qwen2.5:1.5b", "qwen2.5:3b", "qwen2.5:7b"]
                ).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-sm text-red-200">
              <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Processing Error</p>
                <p className="text-xs text-red-300 mt-1">{error}</p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || Boolean(isRunning)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition cursor-pointer"
          >
            {submitting || isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {isRunning ? "Processing Locally..." : "Start Processing"}
          </button>
        </form>

        {/* Real-time Job Status */}
        {activeJob && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {activeJob.status === "Completed" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                ) : activeJob.status === "Failed" || activeJob.status === "Cancelled" ? (
                  <XCircle className="h-5 w-5 text-red-400" />
                ) : (
                  <Loader2 className="h-5 w-5 text-cyan-400 animate-spin" />
                )}
                <div>
                  <p className="text-sm font-semibold text-white">{activeJob.status}</p>
                  <p className="text-xs text-slate-400">Job #{activeJob.id}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-mono text-cyan-400">{activeJob.progress}%</span>
                {isRunning && (
                  <button
                    type="button"
                    onClick={handleCancelJob}
                    className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                {activeJob.status === "Completed" && activeVideoId && (
                  <button
                    type="button"
                    onClick={() => router.push(`/videos/${activeVideoId}`)}
                    className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition cursor-pointer"
                  >
                    Open Results &rarr;
                  </button>
                )}
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${activeJob.progress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function ProcessPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#06080d]" />}>
      <ProcessContent />
    </Suspense>
  );
}
