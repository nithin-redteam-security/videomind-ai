# VideoMind AI

**Understand Any Video. In Your Language.**

- Source: https://github.com/nithin-redteam-security/videomind-ai
- Portfolio: https://nithin-redteam-security.github.io/
- Run it locally: see Quick Start below. VideoMind AI is local-first by design (Ollama + faster-whisper on your own machine), so there is no hosted cloud version and no paid AI API key is needed.

VideoMind AI is a complete, local-first full-stack AI web application that processes YouTube videos (via authorized captions), uploaded video/audio files, and transcripts to generate simple, structured explanations in **Tamil, Tanglish, English, Hindi, Malayalam, Telugu, Kannada**, and other languages supported by your local models.

## Zero Paid External AI APIs

- **Local LLM Inference:** [Ollama](https://ollama.com) (`qwen2.5:1.5b` default for 8–16 GB RAM, configurable)
- **Local Speech-to-Text:** `faster-whisper` (`base` / `int8` on CPU, chunked processing)
- **Local Audio Extraction:** `FFmpeg` (system FFmpeg or bundled `imageio-ffmpeg`)
- **Database:** SQLite for local development, PostgreSQL-ready for production (SQLAlchemy + Alembic)

No OpenAI, Gemini, Claude, or third-party AI API keys are required or used.

## Features

1. **Smart Video Summary** — Concise overview of the full transcript
2. **Detailed Explanation** — Topic-by-topic breakdown in your chosen language
3. **Language Translation** — Switch languages after transcription without re-processing audio
4. **Beginner Mode & Detailed Learning Mode** — Adjust depth for students or technical learners
5. **Important Points & Key Takeaways** — Highlighted lessons with timestamps
6. **Timestamped Notes & Searchable Transcript** — Navigate exact moments
7. **Chapter Generator** — Logical video sections with time ranges
8. **Glossary** — Simple definitions and examples for technical terms
9. **Interactive Quiz Generator** — Multiple-choice questions with instant grading
10. **Transcript-Grounded AI Chat** — Streaming Q&A strictly based on the video transcript
11. **Real-Time SSE Progress** — Live job status, chunk progress, and cancellation
12. **Privacy Controls** — Auto-delete uploaded media after transcription & one-click history deletion

## Quick Start (Windows)

1. Run `setup.bat` to create the Python virtual environment, run Alembic migrations, install frontend dependencies, and pull `qwen2.5:1.5b` (if Ollama is installed).
2. Run `start.bat` to launch FastAPI (`http://localhost:8000`) and Next.js (`http://localhost:3000`).
3. Run `stop.bat` to stop all services.

## Project Structure

```
videomind-ai/
├── frontend/          # Next.js 15, React 19, TypeScript, Tailwind CSS, Framer Motion
├── backend/           # FastAPI, SQLAlchemy, Alembic, faster-whisper, Ollama client
├── models/            # Local model documentation & hardware recommendations
├── docs/              # Deployment guide (Local & Self-Hosted modes)
├── setup.bat          # Windows one-click setup
├── start.bat          # Windows launcher
├── stop.bat           # Windows stopper
└── docker-compose.yml # Self-hosted container stack
```

## Running Tests

- **Backend (Pytest):**
  ```powershell
  cd backend
  .venv\Scripts\python.exe -m pytest -v
  ```
- **Frontend (TypeScript & Build):**
  ```powershell
  cd frontend
  npm.cmd run build
  ```
- **End-to-End (Playwright):**
  ```powershell
  cd frontend
  npx.cmd playwright test
  ```

## Deployment Modes

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for **Mode A (Local Deployment)** and **Mode B (Self-Hosted Deployment)**.
