# Deployment Guide — VideoMind AI

> **Important:** Deploying the Next.js frontend alone does **not** deploy the AI engine. VideoMind AI's speech recognition (`faster-whisper`), audio extraction (`FFmpeg`), and LLM inference (`Ollama`) require a backend host with suitable CPU/GPU and RAM.

---

## Mode A: Local Deployment (Recommended for Personal Use)

All components run on your own Windows/macOS/Linux machine:
- **Frontend:** Next.js on `http://localhost:3000`
- **Backend:** FastAPI on `http://localhost:8000`
- **AI Engine:** Ollama on `http://localhost:11434` + `faster-whisper` in Python
- **Database:** Local SQLite (`videomind.db`)

### Hardware Sizing
- **8–12 GB RAM (CPU only):** `qwen2.5:1.5b` + Whisper `base` (`int8`)
- **16 GB RAM:** `qwen2.5:3b` + Whisper `base` or `small`
- **24+ GB RAM / 8+ GB VRAM GPU:** `qwen2.5:7b` + Whisper `medium` (`float16`)

---

## Mode B: Self-Hosted Server Deployment

Run the full stack on a private server or VM using `docker-compose.yml`:

```bash
cp .env.example .env
# Edit SECRET_KEY and DATABASE_URL in .env
docker compose up -d --build
docker exec -it videomind-ollama ollama pull qwen2.5:1.5b
```

- **PostgreSQL** stores users, videos, transcripts, analyses, and chat history.
- **Ollama** runs inside the private Docker network (`http://ollama:11434`) or on an authorized private inference machine.
- **Zero paid external AI APIs** are ever contacted.
