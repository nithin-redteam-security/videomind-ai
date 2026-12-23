"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, MessageSquare, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { SUPPORTED_LANGUAGES, type ChatMessage, type VideoSummary } from "@/types";

function ChatContent() {
  const searchParams = useSearchParams();
  const initialVideoId = Number(searchParams.get("videoId") || 0);

  const [videos, setVideos] = useState<VideoSummary[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<number>(initialVideoId);
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<VideoSummary[]>("/videos")
      .then((list) => {
        const ready = list.filter((v) => v.latest_job?.status === "Completed");
        setVideos(ready);
        if (!selectedVideoId && ready.length > 0) {
          setSelectedVideoId(ready[0].id);
        }
      })
      .catch(() => {});
  }, [selectedVideoId]);

  useEffect(() => {
    if (!selectedVideoId) {
      setMessages([]);
      return;
    }
    apiFetch<ChatMessage[]>(`/ai/chat/${selectedVideoId}`)
      .then(setMessages)
      .catch(() => setMessages([]));
  }, [selectedVideoId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !selectedVideoId) return;

    const question = input.trim();
    setInput("");
    setError("");
    setSending(true);
    setStreamingText("");

    const optimisticUserMsg: ChatMessage = {
      id: Date.now(),
      video_id: selectedVideoId,
      role: "user",
      message: question,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE_URL}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          video_id: selectedVideoId,
          message: question,
          target_language: targetLanguage,
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        throw new ApiError("Failed to get AI response.", res.status);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let collected = "";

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
            if (evt.error) {
              setError(evt.error);
              break;
            }
            if (evt.token) {
              collected += evt.token;
              setStreamingText(collected);
            }
            if (evt.done) {
              const refreshed = await apiFetch<ChatMessage[]>(`/ai/chat/${selectedVideoId}`);
              setMessages(refreshed);
              setStreamingText("");
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col h-[calc(100vh-5rem)] max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-cyan-400" />
              Video AI Chat
            </h1>
            <p className="text-xs text-slate-400">
              Answers are grounded strictly in the selected video&apos;s transcript.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={selectedVideoId}
              onChange={(e) => setSelectedVideoId(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2 text-xs text-white max-w-xs focus:outline-none"
            >
              {videos.length === 0 ? (
                <option value={0}>No completed videos yet</option>
              ) : (
                videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))
              )}
            </select>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2 text-xs text-white focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {messages.length === 0 && !streamingText ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400 text-center px-6">
              {selectedVideoId
                ? "Ask anything about this video — concepts, examples, timestamps, or clarifications."
                : "Process a video first to start asking questions."}
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                      m.role === "user"
                        ? "bg-blue-600 text-white"
                        : "bg-[#0c1018] border border-white/[0.08] text-slate-200"
                    }`}
                  >
                    {m.message}
                  </div>
                </div>
              ))}
              {streamingText && (
                <div className="flex justify-start">
                  <div className="max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed bg-[#0c1018] border border-cyan-500/30 text-slate-200">
                    {streamingText}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSend} className="pt-3 border-t border-white/[0.08] flex gap-2">
          <input
            type="text"
            value={input}
            disabled={!selectedVideoId || sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about the video..."
            className="flex-1 rounded-xl border border-white/10 bg-[#0c1018] px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!selectedVideoId || sending || !input.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </button>
        </form>
      </div>
    </AppShell>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#06080d]" />}>
      <ChatContent />
    </Suspense>
  );
}
