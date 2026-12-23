"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, formatDuration } from "@/lib/api";
import type { VideoSummary } from "@/types";

export default function HistoryPage() {
  const [videos, setVideos] = useState<VideoSummary[]>([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (sourceFilter !== "all") params.set("source_type", sourceFilter);
    const qs = params.toString() ? `?${params.toString()}` : "";
    try {
      const list = await apiFetch<VideoSummary[]>(`/videos${qs}`);
      setVideos(list);
    } catch {
      setVideos([]);
    } finally {
      setLoading(false);
    }
  }, [search, sourceFilter]);

  useEffect(() => {
    const t = setTimeout(loadVideos, 200);
    return () => clearTimeout(t);
  }, [loadVideos]);

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/videos/${id}`, { method: "DELETE" });
      setVideos((prev) => prev.filter((v) => v.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Processing History</h1>
            <p className="mt-1 text-sm text-slate-400">
              Search, filter, reopen, or permanently delete your processed videos.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by video title..."
              className="w-full rounded-xl border border-white/10 bg-[#0c1018] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#0c1018] px-4 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All Sources</option>
            <option value="youtube">YouTube</option>
            <option value="upload">Uploaded Media</option>
            <option value="transcript">Transcript Text</option>
          </select>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading history...</div>
          ) : videos.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No matching videos found.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {videos.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/videos/${v.id}`}
                      className="text-sm font-semibold text-white hover:text-cyan-300 transition truncate block"
                    >
                      {v.title}
                    </Link>
                    <p className="mt-1 text-xs text-slate-400 flex flex-wrap gap-3">
                      <span className="uppercase">{v.source_type}</span>
                      <span>Duration: {formatDuration(v.duration)}</span>
                      <span>Status: {v.latest_job?.status || "Unknown"}</span>
                      {v.latest_analysis && (
                        <span className="text-cyan-400">{v.latest_analysis.target_language}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/videos/${v.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white hover:bg-white/[0.08] transition"
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      onClick={() => handleDelete(v.id)}
                      title="Delete video and data"
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/20 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
