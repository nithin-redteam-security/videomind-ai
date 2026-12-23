"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Film,
  MessageSquare,
  PlusCircle,
  Upload,
  Youtube,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { apiFetch, formatDuration } from "@/lib/api";
import type { AIStatusResponse, ProcessingJob, VideoSummary } from "@/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const [videos, setVideos] = useState<VideoSummary[]>([]);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<VideoSummary[]>("/videos").catch(() => []),
      apiFetch<ProcessingJob[]>("/jobs").catch(() => []),
      apiFetch<AIStatusResponse>("/system/ai-status").catch(() => null),
    ]).then(([v, j, s]) => {
      setVideos(v);
      setJobs(j);
      setAiStatus(s);
      setLoading(false);
    });
  }, []);

  const completedCount = videos.filter((v) => v.latest_job?.status === "Completed").length;
  const activeJobs = jobs.filter(
    (j) => !["Completed", "Failed", "Cancelled"].includes(j.status)
  );

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">
              Welcome back, {user?.name}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Default language: <span className="text-cyan-400">{user?.default_language}</span> ·
              Mode: <span className="text-slate-200">{user?.preferred_mode}</span>
            </p>
          </div>
          <Link
            href="/process"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition"
          >
            <PlusCircle className="h-4 w-4" />
            New Video Analysis
          </Link>
        </div>

        {/* Local AI Status Banner */}
        {aiStatus && (
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              aiStatus.ollama.connected
                ? "border-emerald-500/25 bg-emerald-500/[0.06]"
                : "border-amber-500/30 bg-amber-500/[0.08]"
            }`}
          >
            <div className="flex items-start gap-3">
              {aiStatus.ollama.connected ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-medium text-white">
                  {aiStatus.ollama.connected
                    ? `Local AI Connected (${aiStatus.ollama.models.length} model${
                        aiStatus.ollama.models.length === 1 ? "" : "s"
                      } installed)`
                    : "Local Ollama Not Detected"}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  {aiStatus.ollama.connected
                    ? `Hardware: ${aiStatus.ollama.hardware.ram_gb} GB RAM, ${aiStatus.ollama.hardware.cpu_cores} cores · Recommended: ${aiStatus.ollama.recommended_model} · FFmpeg: ${
                        aiStatus.ffmpeg.available ? "Ready" : "Missing"
                      }`
                    : aiStatus.ollama.error || "Start Ollama locally to generate AI explanations."}
                </p>
              </div>
            </div>
            <Link
              href="/settings"
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              Configure AI &rarr;
            </Link>
          </div>
        )}

        {/* Usage Stats */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Total Videos</span>
              <Film className="h-4 w-4 text-blue-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{videos.length}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Completed Analyses</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{completedCount}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Active Jobs</span>
              <Cpu className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{activeJobs.length}</p>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/process?tab=youtube"
            className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5 hover:border-blue-500/40 transition group"
          >
            <Youtube className="h-6 w-6 text-blue-400" />
            <h3 className="mt-3 font-semibold text-white text-sm">YouTube URL</h3>
            <p className="mt-1 text-xs text-slate-400">Analyze captioned YouTube videos</p>
          </Link>
          <Link
            href="/process?tab=upload"
            className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5 hover:border-cyan-500/40 transition group"
          >
            <Upload className="h-6 w-6 text-cyan-400" />
            <h3 className="mt-3 font-semibold text-white text-sm">Upload Media</h3>
            <p className="mt-1 text-xs text-slate-400">Transcribe MP4, MKV, MP3, WAV locally</p>
          </Link>
          <Link
            href="/process?tab=transcript"
            className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5 hover:border-blue-500/40 transition group"
          >
            <FileText className="h-6 w-6 text-indigo-400" />
            <h3 className="mt-3 font-semibold text-white text-sm">Paste Transcript</h3>
            <p className="mt-1 text-xs text-slate-400">Summarize &amp; translate any text</p>
          </Link>
          <Link
            href="/chat"
            className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-5 hover:border-cyan-500/40 transition group"
          >
            <MessageSquare className="h-6 w-6 text-emerald-400" />
            <h3 className="mt-3 font-semibold text-white text-sm">AI Study Chat</h3>
            <p className="mt-1 text-xs text-slate-400">Ask questions about your videos</p>
          </Link>
        </div>

        {/* Recent Videos */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.07]">
            <h2 className="text-base font-semibold text-white">Recent Videos</h2>
            <Link href="/history" className="text-xs text-cyan-400 hover:underline">
              View all &rarr;
            </Link>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading your videos...</div>
          ) : videos.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-400">You haven&apos;t processed any videos yet.</p>
              <Link
                href="/process"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition"
              >
                Analyze your first video
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {videos.slice(0, 6).map((v) => (
                <Link
                  key={v.id}
                  href={`/videos/${v.id}`}
                  className="flex items-center justify-between px-6 py-4 hover:bg-white/[0.02] transition"
                >
                  <div className="min-w-0 pr-4">
                    <p className="text-sm font-medium text-white truncate">{v.title}</p>
                    <p className="mt-1 text-xs text-slate-400 flex items-center gap-3">
                      <span className="uppercase">{v.source_type}</span>
                      <span>Duration: {formatDuration(v.duration)}</span>
                      {v.latest_analysis && (
                        <span className="text-cyan-400">{v.latest_analysis.target_language}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                        v.latest_job?.status === "Completed"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : v.latest_job?.status === "Failed"
                          ? "bg-red-500/15 text-red-300"
                          : "bg-blue-500/15 text-blue-300"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {v.latest_job?.status || "Ready"}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-500" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
