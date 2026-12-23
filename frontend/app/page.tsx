"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Cpu,
  FileAudio,
  Globe2,
  HelpCircle,
  Layers,
  ListChecks,
  Lock,
  MessageSquare,
  Sparkles,
  Upload,
  Youtube,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/AuthProvider";

const FEATURES = [
  {
    icon: Sparkles,
    title: "Smart Video Summary",
    desc: "Get a concise overview of long lectures, tutorials, and talks in seconds.",
  },
  {
    icon: BookOpen,
    title: "Topic-by-Topic Explanation",
    desc: "Complex concepts broken down cleanly with Beginner and Detailed Learning modes.",
  },
  {
    icon: Globe2,
    title: "Multilingual & Tanglish",
    desc: "Switch between Simple Tamil, Tanglish, English, Hindi, Malayalam, Telugu, and Kannada without re-transcribing.",
  },
  {
    icon: ListChecks,
    title: "Timestamped Notes & Chapters",
    desc: "Important points, key takeaways, and logical chapters linked directly to video timestamps.",
  },
  {
    icon: Brain,
    title: "Interactive Quiz Generator",
    desc: "Test your understanding with auto-generated multiple-choice questions and explanations.",
  },
  {
    icon: MessageSquare,
    title: "Transcript-Grounded AI Chat",
    desc: "Ask follow-up questions and get answers strictly grounded in what the video actually says.",
  },
];

const LANGUAGES = [
  { name: "Simple Tamil", sample: "தமிழ்" },
  { name: "Tanglish", sample: "Tamil + English" },
  { name: "Simple English", sample: "Beginner Friendly" },
  { name: "Detailed English", sample: "Technical Depth" },
  { name: "Hindi", sample: "हिन्दी" },
  { name: "Malayalam", sample: "മലയാളം" },
  { name: "Telugu", sample: "తెలుగు" },
  { name: "Kannada", sample: "ಕನ್ನಡ" },
];

const FAQS = [
  {
    q: "Does VideoMind AI send my videos or transcripts to OpenAI, Gemini, or cloud AI APIs?",
    a: "No. All speech recognition (faster-whisper), audio extraction (FFmpeg), and LLM reasoning (Ollama) run locally on your machine. Zero external AI API keys are required.",
  },
  {
    q: "How does YouTube URL processing work?",
    a: "VideoMind AI validates the URL, fetches public metadata, and checks for authorized captions. If captions are unavailable or restricted, it asks you to upload an authorized video/audio file or paste a transcript instead of bypassing YouTube protections.",
  },
  {
    q: "Can I change the explanation language after processing?",
    a: "Yes. Once a video is transcribed, you can switch to Simple Tamil, Tanglish, Hindi, or any supported language without re-processing the original audio.",
  },
  {
    q: "What hardware do I need?",
    a: "VideoMind AI automatically inspects your RAM and CPU and recommends lightweight open-source models like qwen2.5:1.5b with faster-whisper base (int8) so it runs smoothly even on standard laptops.",
  },
];

export default function LandingPage() {
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const router = useRouter();
  const { user } = useAuth();

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = youtubeUrl.trim()
      ? `/process?url=${encodeURIComponent(youtubeUrl.trim())}`
      : "/process";
    if (user) {
      router.push(target);
    } else {
      router.push(`/register?next=${encodeURIComponent(target)}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#06080d] text-slate-100">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.14),transparent_60%)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-medium text-cyan-300">
              <Cpu className="h-3.5 w-3.5" />
              Powered by Local Ollama, faster-whisper &amp; FFmpeg
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Understand Any Video.{" "}
              <span className="text-cyan-400">In Your Language.</span>
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed">
              Turn lectures, tutorials, and uploaded media into clear summaries,
              timestamped notes, interactive quizzes, and AI Q&amp;A in Tamil,
              Tanglish, English, Hindi, and more — running 100% locally on your
              device.
            </p>

            {/* Quick Input Box */}
            <form
              onSubmit={handleAnalyzeSubmit}
              className="mt-9 flex flex-col sm:flex-row gap-3 rounded-2xl border border-white/10 bg-[#0c1018] p-2.5 shadow-2xl"
            >
              <div className="flex flex-1 items-center gap-2.5 px-3">
                <Youtube className="h-5 w-5 text-blue-400 shrink-0" />
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="Paste a YouTube video URL (with captions)..."
                  className="w-full bg-transparent py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 transition cursor-pointer"
              >
                Analyze Video
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-sm text-slate-400">
              <Link
                href={user ? "/process?tab=upload" : "/register?next=%2Fprocess%3Ftab%3Dupload"}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-slate-200 hover:bg-white/[0.07] transition"
              >
                <Upload className="h-4 w-4 text-cyan-400" />
                Upload Video or Audio File
              </Link>
              <Link
                href={user ? "/process?tab=transcript" : "/register?next=%2Fprocess%3Ftab%3Dtranscript"}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-slate-200 hover:bg-white/[0.07] transition"
              >
                <Layers className="h-4 w-4 text-blue-400" />
                Paste Transcript Text
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-bold text-white">How VideoMind AI Works</h2>
          <p className="mt-3 text-slate-400 text-sm sm:text-base">
            A transparent, local-first pipeline from raw media to structured understanding.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: "01",
              title: "Provide Input",
              desc: "Enter a captioned YouTube URL, upload a video/audio file, or paste a transcript.",
            },
            {
              step: "02",
              title: "Local Transcription",
              desc: "FFmpeg extracts audio chunks and faster-whisper transcribes speech with timestamps.",
            },
            {
              step: "03",
              title: "Local LLM Reasoning",
              desc: "Ollama runs open-source multilingual models (like Qwen 2.5) on your hardware.",
            },
            {
              step: "04",
              title: "Learn Your Way",
              desc: "Explore summaries, chapters, glossary, quizzes, and transcript-grounded AI chat.",
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6"
            >
              <span className="text-xs font-semibold text-cyan-400 tracking-wider">
                STEP {item.step}
              </span>
              <h3 className="mt-2 text-lg font-semibold text-white">{item.title}</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Main Features */}
      <section id="features" className="border-t border-white/[0.06] bg-[#090d14]">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Built for Deep Comprehension
            </h2>
            <p className="mt-3 text-slate-400 text-sm sm:text-base">
              Every tool students and self-learners need to master video content faster.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6 hover:border-blue-500/30 transition"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 border border-blue-500/20 text-cyan-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Supported Languages */}
      <section id="languages" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            Multilingual Learning Modes
          </h2>
          <p className="mt-3 text-slate-400 text-sm sm:text-base">
            Translate explanations after transcription without re-processing the original audio.
          </p>
        </div>

        <div className="mt-10 grid gap-4 grid-cols-2 sm:grid-cols-4">
          {LANGUAGES.map((lang) => (
            <div
              key={lang.name}
              className="rounded-xl border border-white/[0.08] bg-[#0c1018] p-4 text-center"
            >
              <p className="font-semibold text-white text-sm">{lang.name}</p>
              <p className="mt-1 text-xs text-cyan-400">{lang.sample}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy Section */}
      <section id="privacy" className="border-t border-white/[0.06] bg-[#090d14]">
        <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-emerald-500/20 bg-[#0c1018] p-8 sm:p-10 flex flex-col md:flex-row gap-8 items-start md:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
              <Lock className="h-7 w-7" />
            </div>
            <div className="space-y-3">
              <h2 className="text-2xl font-bold text-white">
                Local AI Privacy by Architecture
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                VideoMind AI never sends your uploaded audio, video, or transcripts to OpenAI,
                Gemini, Claude, or any paid cloud AI API. Speech-to-text runs locally via{" "}
                <code className="text-cyan-300">faster-whisper</code> and explanations are generated
                locally via <code className="text-cyan-300">Ollama</code>. Only when you submit a
                YouTube URL does the backend fetch public metadata and authorized captions from YouTube.
              </p>
              <div className="flex flex-wrap gap-4 pt-1 text-xs text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> Auto-cleanup of temporary media
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> One-click deletion of history
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileAudio className="h-4 w-4" /> Zero external AI API keys
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            Frequently Asked Questions
          </h2>
        </div>
        <div className="mt-10 space-y-4">
          {FAQS.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6"
            >
              <h3 className="flex items-start gap-2.5 font-semibold text-white">
                <HelpCircle className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
                {item.q}
              </h3>
              <p className="mt-2.5 pl-7 text-sm text-slate-400 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.07] bg-[#06080d] py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Logo />
          <p className="text-xs text-slate-500">
            VideoMind AI — Local-first multilingual video understanding. Powered by Ollama,
            faster-whisper, and FFmpeg.
          </p>
        </div>
      </footer>
    </div>
  );
}
