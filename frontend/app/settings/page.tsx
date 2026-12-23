"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Loader2, Save, Shield, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, apiFetch } from "@/lib/api";
import {
  EXPLANATION_MODES,
  SUPPORTED_LANGUAGES,
  type AIStatusResponse,
  type User,
} from "@/types";

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [defaultLanguage, setDefaultLanguage] = useState(user?.default_language || "English");
  const [preferredMode, setPreferredMode] = useState(user?.preferred_mode || "Beginner Mode");
  const [preferredModel, setPreferredModel] = useState(user?.preferred_model || "qwen2.5:1.5b");
  const [autoDelete, setAutoDelete] = useState(user?.privacy_auto_delete_media ?? true);

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      setName(user.name);
      setDefaultLanguage(user.default_language);
      setPreferredMode(user.preferred_mode);
      setPreferredModel(user.preferred_model);
      setAutoDelete(user.privacy_auto_delete_media);
    }
  }, [user]);

  useEffect(() => {
    apiFetch<AIStatusResponse>("/system/ai-status")
      .then(setAiStatus)
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      await apiFetch<User>("/auth/me", {
        method: "PUT",
        body: JSON.stringify({
          name,
          default_language: defaultLanguage,
          preferred_mode: preferredMode,
          preferred_model: preferredModel,
          privacy_auto_delete_media: autoDelete,
        }),
      });
      await refreshUser();
      setSavedMsg("Settings saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Settings &amp; Local AI</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure your profile, default language, local Ollama model, and privacy controls.
          </p>
        </div>

        {/* Local AI Connection Status */}
        {aiStatus && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6 space-y-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Cpu className="h-5 w-5 text-cyan-400" />
              Local AI Engine Status
            </h2>

            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <div className="rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 text-xs">Ollama Server</span>
                  {aiStatus.ollama.connected ? (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-red-400">
                      <XCircle className="h-3.5 w-3.5" /> Offline
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-300 font-mono">{aiStatus.ollama.base_url}</p>
                <p className="mt-2 text-xs text-slate-400">
                  Hardware: {aiStatus.ollama.hardware.ram_gb} GB RAM ·{" "}
                  {aiStatus.ollama.hardware.cpu_cores} CPU threads
                </p>
              </div>

              <div className="rounded-xl bg-[#06080d] border border-white/[0.06] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 text-xs">FFmpeg &amp; Whisper</span>
                  <span className="text-xs text-emerald-400">
                    {aiStatus.ffmpeg.available ? "Ready" : "Missing FFmpeg"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Whisper: {aiStatus.whisper.model_size} ({aiStatus.whisper.compute_type} on{" "}
                  {aiStatus.whisper.device})
                </p>
                <p className="mt-2 text-xs text-slate-400">
                  Recommended LLM: {aiStatus.ollama.recommended_model}
                </p>
              </div>
            </div>

            {!aiStatus.ollama.connected && aiStatus.ollama.install_instructions && (
              <pre className="rounded-xl bg-[#06080d] border border-amber-500/25 p-4 text-xs text-amber-200 whitespace-pre-wrap">
                {aiStatus.ollama.install_instructions}
              </pre>
            )}
          </div>
        )}

        {/* Preferences Form */}
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-white/[0.08] bg-[#0c1018] p-6 space-y-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Explanation Language
              </label>
              <select
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Preferred Explanation Mode
              </label>
              <select
                value={preferredMode}
                onChange={(e) => setPreferredMode(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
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
                Preferred Local AI Model
              </label>
              <select
                value={preferredModel}
                onChange={(e) => setPreferredModel(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06080d] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {(aiStatus?.ollama.models.length
                  ? aiStatus.ollama.models
                  : ["qwen2.5:1.5b", "qwen2.5:3b", "qwen2.5:7b"]
                ).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#06080d] p-4 flex items-start gap-3">
            <Shield className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-white">
                    Auto-delete uploaded media after transcription
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Removes raw video/audio files once Whisper completes, keeping only your
                    transcript and analysis.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoDelete}
                  onChange={(e) => setAutoDelete(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            </div>
          </div>

          {savedMsg && <p className="text-xs text-emerald-400">{savedMsg}</p>}
          {error && <p className="text-xs text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Settings
          </button>
        </form>
      </div>
    </AppShell>
  );
}
