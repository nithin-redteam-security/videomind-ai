import math
from pathlib import Path
import struct
from unittest.mock import AsyncMock, MagicMock, patch
import wave

from app.ai.ffmpeg_service import extract_and_chunk_audio, get_media_duration
from app.ai.whisper_service import transcribe_audio_chunks
from app.core.security import extract_youtube_video_id, hash_password, verify_password
from app.database.session import SessionLocal
from app.models.models import Transcript, Video


def _register_and_login(client, email: str, name: str = "Test User", password: str = "StrongPass123!"):
    resp = client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, resp.json()["user"]


def test_health_endpoint(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_password_hashing():
    hashed = hash_password("MySecret99!")
    assert hashed != "MySecret99!"
    assert verify_password("MySecret99!", hashed) is True
    assert verify_password("WrongPass", hashed) is False


def test_auth_register_login_me_logout(client):
    headers, user = _register_and_login(client, "alice@example.com", "Alice")
    assert user["email"] == "alice@example.com"

    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["name"] == "Alice"

    login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "StrongPass123!"},
    )
    assert login.status_code == 200
    assert "access_token" in login.json()

    bad_login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    logout = client.post("/auth/logout")
    assert logout.status_code == 200


def test_youtube_url_validation_and_ssrf():
    assert extract_youtube_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_youtube_video_id("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_youtube_video_id("https://www.youtube.com/shorts/dQw4w9WgXcQ") == "dQw4w9WgXcQ"

    for bad_url in [
        "http://127.0.0.1:8000/watch?v=dQw4w9WgXcQ",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
        "https://evil.com/watch?v=dQw4w9WgXcQ",
        "https://www.youtube.com/watch?v=invalid",
    ]:
        try:
            extract_youtube_video_id(bad_url)
            assert False, f"Expected ValueError for {bad_url}"
        except ValueError:
            pass


def test_ffmpeg_audio_extraction_and_chunking(tmp_path: Path):
    # Create a real 2-second 16kHz mono WAV file
    wav_path = tmp_path / "sample.wav"
    sample_rate = 16000
    duration_sec = 2
    with wave.open(str(wav_path), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(sample_rate * duration_sec):
            val = int(16000 * math.sin(2 * math.pi * 440 * i / sample_rate))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))

    dur = get_media_duration(wav_path)
    assert dur is not None and dur >= 1.5

    chunks = extract_and_chunk_audio(wav_path, tmp_path / "chunks", chunk_seconds=1)
    assert len(chunks) >= 2
    assert all(c.exists() for c in chunks)


def test_whisper_transcribe_chunks_mocked(tmp_path: Path):
    chunk1 = tmp_path / "chunk_0000.wav"
    chunk2 = tmp_path / "chunk_0001.wav"
    chunk1.write_bytes(b"RIFF")
    chunk2.write_bytes(b"RIFF")

    seg1 = MagicMock(start=0.0, end=2.5, text="Hello world.")
    seg2 = MagicMock(start=1.0, end=3.0, text="Second chunk.")
    info = MagicMock(language="en")

    mock_model = MagicMock()
    mock_model.transcribe.side_effect = [
        ([seg1], info),
        ([seg2], info),
    ]

    with patch("app.ai.whisper_service.get_whisper_model", return_value=mock_model):
        res = transcribe_audio_chunks([chunk1, chunk2], chunk_seconds=300)

    assert res["language"] == "en"
    assert "Hello world." in res["transcript_text"]
    assert "Second chunk." in res["transcript_text"]
    assert res["timestamp_data"][1]["start"] == 301.0


def test_upload_validation_and_authorization(client):
    headers_a, _ = _register_and_login(client, "usera@example.com", "User A")
    headers_b, _ = _register_and_login(client, "userb@example.com", "User B")

    # Reject disallowed extension
    bad_upload = client.post(
        "/videos/upload",
        headers=headers_a,
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert bad_upload.status_code == 400

    # Create a video & transcript for User A directly in DB to test AI endpoints & auth isolation
    db = SessionLocal()
    try:
        from app.models.models import User
        user_a = db.query(User).filter(User.email == "usera@example.com").first()
        video = Video(
            user_id=user_a.id,
            title="Python Basics",
            source_type="transcript",
            source_reference="direct-transcript",
            detected_language="en",
            duration=120.0,
        )
        db.add(video)
        db.commit()
        db.refresh(video)

        tr = Transcript(
            video_id=video.id,
            transcript_text="Python uses indentation for blocks. Variables store values.",
            timestamp_data=[
                {"start": 0.0, "end": 10.0, "text": "Python uses indentation for blocks."},
                {"start": 10.0, "end": 20.0, "text": "Variables store values."},
            ],
            language="en",
        )
        db.add(tr)
        db.commit()
        video_id = video.id
    finally:
        db.close()

    # User B must NOT access or delete User A's video
    assert client.get(f"/videos/{video_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/videos/{video_id}", headers=headers_b).status_code == 404

    # Mock Ollama completion for summarize, translate, quiz, and chat
    mock_summary_json = (
        '{"summary": "This video introduces Python indentation and variables.", '
        '"detailed_explanation": "## Python Basics\\nPython uses indentation."}'
    )
    mock_notes_json = (
        '{"key_points": [{"title": "Indentation", "detail": "Defines code blocks", '
        '"timestamp": "00:00", "takeaway": "Keep indentation consistent"}], '
        '"chapters": [{"title": "Intro", "start_time": "00:00", "end_time": "00:20", "summary": "Basics"}], '
        '"glossary": [{"term": "Variable", "definition": "Named storage", "simple_example": "x = 5"}]}'
    )
    mock_quiz_json = (
        '{"questions": [{"question": "What defines blocks in Python?", '
        '"options": ["Indentation", "Semicolons", "Braces", "Tags"], '
        '"correct_index": 0, "explanation": "Python uses indentation."}]}'
    )

    with patch(
        "app.ai.analysis_service.generate_completion",
        new=AsyncMock(side_effect=[mock_summary_json, mock_summary_json, mock_notes_json, mock_quiz_json, mock_quiz_json]),
    ):
        sum_resp = client.post(
            "/ai/summarize",
            headers=headers_a,
            json={"video_id": video_id, "target_language": "Simple English", "explanation_mode": "Beginner Mode"},
        )
        assert sum_resp.status_code == 200
        assert "indentation" in sum_resp.json()["summary"].lower()

        trans_resp = client.post(
            "/ai/translate",
            headers=headers_a,
            json={"video_id": video_id, "target_language": "Tanglish", "explanation_mode": "Beginner Mode"},
        )
        assert trans_resp.status_code == 200
        assert trans_resp.json()["target_language"] == "Tanglish"

        quiz_resp = client.post(
            "/ai/generate-quiz",
            headers=headers_a,
            json={"video_id": video_id, "target_language": "English", "num_questions": 3},
        )
        assert quiz_resp.status_code == 200
        assert len(quiz_resp.json()["quiz_data"]) == 1

    async def fake_stream(*args, **kwargs):
        yield "Python uses indentation [00:00]."

    with patch("app.ai.analysis_service.stream_chat_completion", side_effect=fake_stream):
        chat_resp = client.post(
            "/ai/chat",
            headers=headers_a,
            json={"video_id": video_id, "message": "How does Python define blocks?", "stream": False},
        )
        assert chat_resp.status_code == 200
        assert "indentation" in chat_resp.json()["message"].lower()

    # User A can delete their video
    del_resp = client.delete(f"/videos/{video_id}", headers=headers_a)
    assert del_resp.status_code == 200
    assert client.get(f"/videos/{video_id}", headers=headers_a).status_code == 404


def test_system_ai_status_endpoint(client):
    resp = client.get("/system/ai-status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["privacy"]["local_only_ai"] is True
    assert data["privacy"]["external_ai_apis"] is False
    assert "hardware" in data["ollama"]
