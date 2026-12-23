"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Globe2,
  HelpCircle,
  Layers,
  ListChecks,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ApiError, apiFetch, formatDuration } from "@/lib/api";
import {
  EXPLANATION_MODES,
  SUPPORTED_LANGUAGES,
  type Analysis,
  type ChatMessage,
  type VideoDetail,
} from "@/types";

type ResultTab =
  | "overview"
  | "summary"
  | "explanation"
  | "transcript"
  | "points"
  | "chapters"
  | "glossary"
  | "quiz"
  | "ask";

const TABS: { id: ResultTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "summary", label: "Summary" },
  { id: "explanation", label: "Detailed Explanation" },
  { id: "transcript", label: "Transcript" },
  { id: "points", label: "Important Points" },
  { id: "chapters", label: "Chapters" },
  { id: "glossary", label: "Glossary" },
  { id: "quiz", label: "Quiz" },
  { id: "ask", label: "Ask AI" },
];

export default function VideoResultsPage() {
  const params = useParams();
  const videoId = Number(params.id);

  const [video, setVideo] = useState<VideoDetail | null>(null);
  const [selectedAnalysisIdx, setSelectedAnalysisIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<ResultTab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Language switcher (re-explain without re-transcribing)
  const [newLang, setNewLang] = useState("Simple Tamil");
  const [newMode, setNewMode] = useState("Beginner Mode");
  const [translating, setTranslating] = useState(false);

  // Transcript search
  const [transcriptQuery, setTranscriptQuery] = useState("");

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // Inline Ask AI state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);

  useEffect(() => {
    if (!videoId) return;
    Promise.all([
      apiFetch<VideoDetail>(`/videos/${videoId}`),
      apiFetch<ChatMessage[]>(`/ai/chat/${videoId}`).catch(() => []),
    ])
      .then(([v, msgs]) => {
        setVideo(v);
        setChatMessages(msgs);
        if (v.analyses.length > 0) {
          setSelectedAnalysisIdx(v.analyses.length - 1);
          setNewLang(v.analyses[v.analyses.length - 1].target_language);
          setNewMode(v.analyses[v.analyses.length - 1].explanation_mode);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Failed to load video.");
      })
      .finally(() => setLoading(false));
  }, [videoId]);

  const analysis: Analysis | null = useMemo(() => {
    if (!video || video.analyses.length === 0) return null;
    return video.analyses[selectedAnalysisIdx] || video.analyses[video.analyses.length - 1];
  }, [video, selectedAnalysisIdx]);

  const filteredSegments = useMemo(() => {
    const segs = video?.transcript?.timestamp_data || [];
    if (!transcriptQuery.trim()) return segs;
    const q = transcriptQuery.toLowerCase();
    return segs.filter((s) => s.text.toLowerCase().includes(q));
  }, [video, transcriptQuery]);

  const handleTranslateAnalysis = async () => {
    if (!video) return;
    setTranslating(true);
    setError("");
    try {
      const generated = await apiFetch<Analysis>("/ai/translate", {
        method: "POST",
        body: JSON.stringify({
          video_id: video.id,
          target_language: newLang,
          explanation_mode: newMode,
        }),
      });
      setVideo((prev) => {
        if (!prev) return prev;
        const existsIdx = prev.analyses.findIndex((a) => a.id === generated.id);
        if (existsIdx >= 0) {
          setSelectedAnalysisIdx(existsIdx);
          return prev;
        }
        const nextAnalyses = [...prev.analyses, generated];
        setSelectedAnalysisIdx(nextAnalyses.length - 1);
        return { ...prev, analyses: nextAnalyses };
      });
      setQuizAnswers({});
      setQuizSubmitted(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Translation failed.");
    } finally {
      setTranslating(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !video) return;
    const question = chatInput.trim();
    setChatInput("");
    setChatSending(true);
    try {
      const reply = await apiFetch<ChatMessage>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          video_id: video.id,
          message: question,
          target_language: analysis?.target_language || "English",
          stream: false,
        }),
      });
      const updated = await apiFetch<ChatMessage[]>(`/ai/chat/${video.id}`);
      setChatMessages(updated.length ? updated : [...chatMessages, reply]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send message.");
    } finally {
      setChatSending(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="py-20 text-center text-slate-400 text-sm">Loading analysis results...</div>
      </AppShell>
    );
  }

  if (!video) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
          {error || "Video not found."}
        </div>
      </AppShell>
    );
  }

  const quizScore = analysis
    ? analysis.quiz_data.reduce(
        (acc, q, idx) => (quizAnswers[idx] === q.correct_index ? acc + 1 : acc),
        0
      )
    : 0;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-cyan-400 uppercase tracking-wider">
              <span>{video.source_type}</span>
              <span>&middot;</span>
              <span>Detected: {video.detected_language || "unknown"}</span>
              <span>&middot;</span>
              <span>Duration: {formatDuration(video.duration)}</span>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-white">{video.title}</h1>
          </div>

          {/* Language Switcher without re-transcribing */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0c1018] p-2">
            <Globe2 className="h-4 w-4 text-cyan-400 ml-2" />
            <select
              value={newLang}
              onChange={(e) => setNewLang(e.target.value)}
              className="rounded-lg bg-[#06080d] border border-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={newMode}
              onChange={(e) => setNewMode(e.target.value)}
              className="rounded-lg bg-[#06080d] border border-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {EXPLANATION_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button
              onClick={handleTranslateAnalysis}
              disabled={translating || !video.transcript}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition cursor-pointer"
            >
              {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Explain in Language
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Saved Language Versions */}
        {video.analyses.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Generated versions:</span>
            {video.analyses.map((a, i) => (
              <button
                key={a.id}
                onClick={() => setSelectedAnalysisIdx(i)}
                className={`rounded-full px-3 py-1 border transition cursor-pointer ${
                  i === selectedAnalysisIdx
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-300"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                }`}
              >
                {a.target_language} ({a.explanation_mode})
              </button>
            ))}
          </div>
        )}

        {/* 9 Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.08] pb-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                activeTab === t.id
                  ? "bg-blue-600/20 text-cyan-300 border border-blue-500/30"
                  : "text-slate-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Panels */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6">
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                  <p className="text-xs text-slate-400">Target Language</p>
                  <p className="mt-1 font-semibold text-white">
                    {analysis?.target_language || "Pending"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                  <p className="text-xs text-slate-400">Learning Mode</p>
                  <p className="mt-1 font-semibold text-white">
                    {analysis?.explanation_mode || "Pending"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                  <p className="text-xs text-slate-400">Key Points &amp; Chapters</p>
                  <p className="mt-1 font-semibold text-white">
                    {analysis?.key_points.length || 0} points · {analysis?.chapters.length || 0} chapters
                  </p>
                </div>
              </div>
              <div>
                <h2 className="text-base font-semibold text-white mb-2">Quick Summary</h2>
                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {analysis?.summary || "No summary generated yet."}
                </p>
              </div>
            </div>
          )}

          {activeTab === "summary" && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-cyan-400" />
                Smart Video Summary
              </h2>
              <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                {analysis?.summary || "No summary available."}
              </p>
            </div>
          )}

          {activeTab === "explanation" && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-blue-400" />
                Detailed Explanation ({analysis?.explanation_mode})
              </h2>
              <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                {analysis?.detailed_explanation || "No detailed explanation available."}
              </div>
            </div>
          )}

          {activeTab === "transcript" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">Timestamped Transcript</h2>
                <div className="relative w-full sm:w-72">
                  <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    placeholder="Search transcript..."
                    className="w-full rounded-xl border border-white/10 bg-[#06080d] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              {filteredSegments.length > 0 ? (
                <div className="space-y-2 max-h-[520px] overflow-y-auto pr-2">
                  {filteredSegments.map((seg, idx) => (
                    <div
                      key={idx}
                      className="flex gap-3 rounded-xl bg-[#06080d] border border-white/[0.05] p-3 text-sm"
                    >
                      <span className="font-mono text-xs text-cyan-400 shrink-0 pt-0.5">
                        {formatDuration(seg.start)}
                      </span>
                      <p className="text-slate-200">{seg.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-300 whitespace-pre-wrap">
                  {video.transcript?.transcript_text || "No transcript available."}
                </p>
              )}
            </div>
          )}

          {activeTab === "points" && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <ListChecks className="h-5 w-5 text-cyan-400" />
                Important Points &amp; Key Takeaways
              </h2>
              {analysis?.key_points.length ? (
                <div className="space-y-3">
                  {analysis.key_points.map((pt, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/[0.07] bg-[#06080d] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-white text-sm">{pt.title}</h3>
                        {pt.timestamp && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/15 px-2 py-0.5 text-xs font-mono text-cyan-300">
                            <Clock className="h-3 w-3" />
                            {pt.timestamp}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm text-slate-300">{pt.detail}</p>
                      {pt.takeaway && (
                        <p className="mt-2 text-xs text-emerald-300">
                          Key takeaway: {pt.takeaway}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No key points extracted.</p>
              )}
            </div>
          )}

          {activeTab === "chapters" && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Layers className="h-5 w-5 text-blue-400" />
                Video Chapters
              </h2>
              {analysis?.chapters.length ? (
                <div className="space-y-3">
                  {analysis.chapters.map((ch, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/[0.07] bg-[#06080d] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-white text-sm">
                          {idx + 1}. {ch.title}
                        </h3>
                        <span className="text-xs font-mono text-cyan-400">
                          {ch.start_time} – {ch.end_time}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-300">{ch.summary}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No chapters generated.</p>
              )}
            </div>
          )}

          {activeTab === "glossary" && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">Glossary of Terms</h2>
              {analysis?.glossary.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {analysis.glossary.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/[0.07] bg-[#06080d] p-4"
                    >
                      <h3 className="font-semibold text-cyan-300 text-sm">{item.term}</h3>
                      <p className="mt-1 text-sm text-slate-300">{item.definition}</p>
                      {item.simple_example && (
                        <p className="mt-2 text-xs text-slate-400">
                          Example: {item.simple_example}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No glossary terms generated.</p>
              )}
            </div>
          )}

          {activeTab === "quiz" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-cyan-400" />
                  Comprehension Quiz
                </h2>
                {quizSubmitted && analysis?.quiz_data.length ? (
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                    Score: {quizScore} / {analysis.quiz_data.length}
                  </span>
                ) : null}
              </div>

              {analysis?.quiz_data.length ? (
                <div className="space-y-5">
                  {analysis.quiz_data.map((q, qIdx) => (
                    <div
                      key={qIdx}
                      className="rounded-xl border border-white/[0.07] bg-[#06080d] p-4 space-y-3"
                    >
                      <p className="text-sm font-medium text-white">
                        {qIdx + 1}. {q.question}
                      </p>
                      <div className="space-y-2">
                        {q.options.map((opt, oIdx) => {
                          const selected = quizAnswers[qIdx] === oIdx;
                          const isCorrect = q.correct_index === oIdx;
                          let style = "border-white/10 bg-white/[0.02] text-slate-300";
                          if (quizSubmitted) {
                            if (isCorrect) style = "border-emerald-500/50 bg-emerald-500/15 text-emerald-200";
                            else if (selected) style = "border-red-500/50 bg-red-500/15 text-red-200";
                          } else if (selected) {
                            style = "border-blue-500 bg-blue-500/15 text-white";
                          }

                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() =>
                                setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                              }
                              className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-sm flex items-center justify-between transition cursor-pointer ${style}`}
                            >
                              <span>{opt}</span>
                              {quizSubmitted && isCorrect && (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                              )}
                              {quizSubmitted && selected && !isCorrect && (
                                <XCircle className="h-4 w-4 text-red-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {quizSubmitted && q.explanation && (
                        <p className="text-xs text-slate-400 pt-1">
                          Explanation: {q.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                  {!quizSubmitted ? (
                    <button
                      onClick={() => setQuizSubmitted(true)}
                      className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition cursor-pointer"
                    >
                      Check Answers
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setQuizAnswers({});
                        setQuizSubmitted(false);
                      }}
                      className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300 hover:text-white transition cursor-pointer"
                    >
                      Retry Quiz
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No quiz questions generated.</p>
              )}
            </div>
          )}

          {activeTab === "ask" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-cyan-400" />
                  Ask AI About This Video
                </h2>
                <Link
                  href={`/chat?videoId=${video.id}`}
                  className="text-xs text-cyan-400 hover:underline"
                >
                  Open Full Chat View &rarr;
                </Link>
              </div>

              <div className="space-y-3 max-h-96 overflow-y-auto rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Ask any question about this video. Answers are strictly grounded in the transcript.
                  </p>
                ) : (
                  chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                          m.role === "user"
                            ? "bg-blue-600 text-white"
                            : "bg-[#111722] border border-white/10 text-slate-200"
                        }`}
                      >
                        {m.message}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendChat} className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a question based on this video..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#06080d] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
                >
                  {chatSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Ask
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
