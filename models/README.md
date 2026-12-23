# Local AI Models Directory

VideoMind AI runs **100% locally** using open-source models. No external paid AI APIs or cloud inference keys are used.

## 1. Local LLM (via Ollama)

Install Ollama from https://ollama.com/download and pull a lightweight multilingual model:

- **Recommended for 8–16 GB RAM (CPU/iGPU):**
  ```bash
  ollama pull qwen2.5:1.5b
  ```
- **Higher quality for 16+ GB RAM or GPU:**
  ```bash
  ollama pull qwen2.5:3b
  ```
- **Best multilingual quality for 32+ GB RAM / 8+ GB VRAM:**
  ```bash
  ollama pull qwen2.5:7b
  ```

`qwen2.5` has strong multilingual support for **English, Tamil, Tanglish, Hindi, Malayalam, Telugu, Kannada**, and many other languages.

## 2. Local Speech-to-Text (via faster-whisper)

`faster-whisper` automatically downloads CTranslate2 Whisper weights into the local HuggingFace/CTranslate2 cache on first run:

- `tiny` (~75 MB) — fastest on low-core CPUs
- `base` (~145 MB) — **default**, balanced speed and multilingual accuracy
- `small` (~480 MB) — higher accuracy for non-English languages
- `medium` (~1.5 GB) — recommended only with a dedicated GPU

You can change `WHISPER_MODEL_SIZE` in `.env`.
