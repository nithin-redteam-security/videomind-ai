import json
import re
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.ai.ollama_client import generate_completion, stream_chat_completion


LANGUAGE_INSTRUCTIONS: Dict[str, str] = {
    "Tamil": "Write the output in clear, natural Tamil script (தமிழ்). Use simple, easy-to-understand Tamil words.",
    "Simple Tamil": "Write the output in very simple, everyday Tamil script (தமிழ்) suitable for beginners and students.",
    "Tanglish": (
        "IMPORTANT: Every value you write MUST be in Tanglish (spoken Tamil written ONLY in English letters). "
        "Do NOT write pure English sentences. Example style: "
        "'Indha video-la Python function eppadi create panradhu nu simple-a sollirukanga. "
        "def keyword use panni function define pannalam.' Keep keys in English, values in Tanglish."
    ),
    "English": "Write the output in clear, natural English.",
    "Simple English": "Write the output in very simple, everyday English with short sentences and clear examples.",
    "Detailed English": "Write the output in thorough, well-structured, technically accurate English.",
    "Hindi": "Write the output in clear, natural Hindi (हिन्दी).",
    "Malayalam": "Write the output in clear, natural Malayalam (മലയാളം).",
    "Telugu": "Write the output in clear, natural Telugu (తెలుగు).",
    "Kannada": "Write the output in clear, natural Kannada (ಕನ್ನಡ).",
}


def get_language_instruction(target_language: str) -> str:
    if target_language in LANGUAGE_INSTRUCTIONS:
        return LANGUAGE_INSTRUCTIONS[target_language]
    return f"Write the entire output in {target_language}."


def get_mode_instruction(explanation_mode: str) -> str:
    if "detailed" in explanation_mode.lower():
        return (
            "Use Detailed Learning Mode: provide in-depth technical explanations, "
            "reasoning, step-by-step breakdowns, and important nuances."
        )
    return (
        "Use Beginner Mode: explain every concept in simple words with relatable analogies "
        "and easy examples so a student or newcomer can understand effortlessly."
    )


def format_timestamp(seconds: float) -> str:
    total = max(0, int(seconds))
    mins, secs = divmod(total, 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def build_timestamped_transcript_excerpt(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    max_chars: int = 5500,
) -> str:
    if timestamp_data:
        lines = [
            f"[{format_timestamp(float(seg.get('start', 0)))}] {seg.get('text', '').strip()}"
            for seg in timestamp_data
            if seg.get("text")
        ]
        joined = "\n".join(lines)
        if len(joined) <= max_chars:
            return joined
        # Sample evenly if transcript is very long so beginning, middle, and end are covered
        half = max_chars // 2 - 40
        return joined[:half] + "\n...\n" + joined[-half:]

    if len(transcript_text) <= max_chars:
        return transcript_text
    half = max_chars // 2 - 40
    return transcript_text[:half] + "\n...\n" + transcript_text[-half:]


def _extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    if not raw:
        return None
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

    # Recover complete array entries if a small local model hit token limit mid-JSON
    recovered: Dict[str, Any] = {}
    for key in ("key_points", "chapters", "glossary", "questions"):
        m = re.search(rf'"{key}"\s*:\s*\[', cleaned)
        if not m:
            continue
        arr_text = cleaned[m.end():]
        items: List[Any] = []
        depth = 0
        obj_start = None
        in_str = False
        esc = False
        for i, ch in enumerate(arr_text):
            if esc:
                esc = False
                continue
            if ch == "\\" and in_str:
                esc = True
                continue
            if ch == '"':
                in_str = not in_str
                continue
            if in_str:
                continue
            if ch == "{":
                if depth == 0:
                    obj_start = i
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0 and obj_start is not None:
                    try:
                        items.append(json.loads(arr_text[obj_start : i + 1]))
                    except json.JSONDecodeError:
                        pass
                    obj_start = None
            elif ch == "]" and depth == 0:
                break
        if items:
            recovered[key] = items
    return recovered if recovered else None


async def generate_summary_and_explanation(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    target_language: str,
    explanation_mode: str,
    model_name: Optional[str] = None,
    temperature: Optional[float] = None,
) -> Dict[str, str]:
    excerpt = build_timestamped_transcript_excerpt(transcript_text, timestamp_data)
    lang_inst = get_language_instruction(target_language)
    mode_inst = get_mode_instruction(explanation_mode)

    system_prompt = (
        "You are VideoMind AI, an educational video tutor. "
        "Base your response strictly on the provided transcript. Do not invent facts. "
        f"{lang_inst} {mode_inst}"
    )

    prompt = (
        f"LANGUAGE RULE: {lang_inst}\n"
        "Analyze the transcript and return compact JSON with exactly two keys:\n"
        '1. "summary": A concise 2-3 sentence summary.\n'
        '2. "detailed_explanation": Short topic-by-topic bullet explanation in markdown (under 120 words).\n\n'
        f"TRANSCRIPT:\n{excerpt}"
    )

    raw = await generate_completion(
        prompt=prompt,
        system_prompt=system_prompt,
        model_name=model_name,
        temperature=temperature,
        num_predict=450,
        format_json=True,
    )
    parsed = _extract_json_object(raw)
    if parsed and parsed.get("summary"):
        return {
            "summary": str(parsed.get("summary", "")).strip(),
            "detailed_explanation": str(parsed.get("detailed_explanation", "")).strip()
            or str(parsed.get("summary", "")).strip(),
        }

    # Graceful fallback if model returned plain text
    return {
        "summary": raw[:1000].strip(),
        "detailed_explanation": raw.strip(),
    }


async def generate_points_chapters_glossary(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    target_language: str,
    explanation_mode: str,
    model_name: Optional[str] = None,
) -> Dict[str, List[Dict[str, Any]]]:
    excerpt = build_timestamped_transcript_excerpt(transcript_text, timestamp_data)
    lang_inst = get_language_instruction(target_language)
    mode_inst = get_mode_instruction(explanation_mode)

    system_prompt = (
        "You are VideoMind AI. Extract structured study notes strictly from the transcript. "
        f"{lang_inst} {mode_inst}"
    )

    prompt = (
        "Extract short study notes from the transcript as compact JSON matching this exact schema "
        "(keep every string under 12 words; 3 key_points, 2 chapters, 3 glossary items):\n"
        '{"key_points":[{"title":"","detail":"","timestamp":"00:00","takeaway":""}],'
        '"chapters":[{"title":"","start_time":"00:00","end_time":"00:15","summary":""}],'
        '"glossary":[{"term":"","definition":"","simple_example":""}]}\n\n'
        f"TRANSCRIPT:\n{excerpt}"
    )

    raw = await generate_completion(
        prompt=prompt,
        system_prompt=system_prompt,
        model_name=model_name,
        num_predict=700,
        format_json=True,
    )
    parsed = _extract_json_object(raw) or {}

    key_points = parsed.get("key_points") if isinstance(parsed.get("key_points"), list) else []
    chapters = parsed.get("chapters") if isinstance(parsed.get("chapters"), list) else []
    glossary = parsed.get("glossary") if isinstance(parsed.get("glossary"), list) else []

    return {
        "key_points": key_points,
        "chapters": chapters,
        "glossary": glossary,
    }


async def generate_quiz_questions(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    target_language: str,
    num_questions: int = 5,
    model_name: Optional[str] = None,
) -> List[Dict[str, Any]]:
    excerpt = build_timestamped_transcript_excerpt(transcript_text, timestamp_data)
    lang_inst = get_language_instruction(target_language)

    system_prompt = (
        "You are VideoMind AI. Create accurate multiple-choice quiz questions strictly from the transcript. "
        f"{lang_inst}"
    )

    prompt = (
        f"Create {num_questions} short multiple-choice questions based ONLY on the transcript.\n"
        'Return compact JSON with one key "questions":\n'
        '[{"question": str, "options": [4 short strings], "correct_index": 0, "explanation": str}]\n\n'
        f"TRANSCRIPT:\n{excerpt}"
    )

    raw = await generate_completion(
        prompt=prompt,
        system_prompt=system_prompt,
        model_name=model_name,
        num_predict=420,
        format_json=True,
    )
    parsed = _extract_json_object(raw) or {}
    questions = parsed.get("questions")
    if not isinstance(questions, list):
        return []

    sanitized: List[Dict[str, Any]] = []
    for q in questions:
        if not isinstance(q, dict):
            continue
        options = q.get("options")
        if not isinstance(options, list) or len(options) < 2:
            continue
        idx = q.get("correct_index", 0)
        if not isinstance(idx, int) or idx < 0 or idx >= len(options):
            idx = 0
        sanitized.append(
            {
                "question": str(q.get("question", "")).strip(),
                "options": [str(o) for o in options[:4]],
                "correct_index": idx,
                "explanation": str(q.get("explanation", "")).strip(),
            }
        )
    return sanitized


async def generate_full_analysis(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    target_language: str,
    explanation_mode: str,
    model_name: Optional[str] = None,
) -> Dict[str, Any]:
    core = await generate_summary_and_explanation(
        transcript_text=transcript_text,
        timestamp_data=timestamp_data,
        target_language=target_language,
        explanation_mode=explanation_mode,
        model_name=model_name,
    )
    notes = await generate_points_chapters_glossary(
        transcript_text=transcript_text,
        timestamp_data=timestamp_data,
        target_language=target_language,
        explanation_mode=explanation_mode,
        model_name=model_name,
    )
    quiz = await generate_quiz_questions(
        transcript_text=transcript_text,
        timestamp_data=timestamp_data,
        target_language=target_language,
        num_questions=5,
        model_name=model_name,
    )
    return {
        "summary": core["summary"],
        "detailed_explanation": core["detailed_explanation"],
        "key_points": notes["key_points"],
        "chapters": notes["chapters"],
        "glossary": notes["glossary"],
        "quiz_data": quiz,
    }


def _build_chat_messages(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    history: List[Dict[str, str]],
    question: str,
    target_language: str,
) -> List[Dict[str, str]]:
    excerpt = build_timestamped_transcript_excerpt(transcript_text, timestamp_data, max_chars=4500)
    lang_inst = get_language_instruction(target_language)

    system_prompt = (
        "You are VideoMind AI, answering questions strictly about a processed video.\n"
        "RULES:\n"
        "1. Answer ONLY using facts present in the provided video transcript.\n"
        "2. Do NOT invent or assume information that is not supported by the transcript.\n"
        "3. If the transcript does not contain the answer, clearly state that it is not mentioned in the video.\n"
        "4. Cite relevant timestamps like [MM:SS] when helpful.\n"
        f"5. {lang_inst}\n\n"
        f"VIDEO TRANSCRIPT:\n{excerpt}"
    )

    messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for msg in history[-8:]:
        messages.append({"role": msg["role"], "content": msg["message"]})
    messages.append({"role": "user", "content": question})
    return messages


async def answer_video_question(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    history: List[Dict[str, str]],
    question: str,
    target_language: str,
    model_name: Optional[str] = None,
) -> str:
    messages = _build_chat_messages(
        transcript_text=transcript_text,
        timestamp_data=timestamp_data,
        history=history,
        question=question,
        target_language=target_language,
    )
    chunks: List[str] = []
    async for token in stream_chat_completion(messages=messages, model_name=model_name):
        chunks.append(token)
    return "".join(chunks).strip()


async def stream_video_question(
    transcript_text: str,
    timestamp_data: List[Dict[str, Any]],
    history: List[Dict[str, str]],
    question: str,
    target_language: str,
    model_name: Optional[str] = None,
) -> AsyncGenerator[str, None]:
    messages = _build_chat_messages(
        transcript_text=transcript_text,
        timestamp_data=timestamp_data,
        history=history,
        question=question,
        target_language=target_language,
    )
    async for token in stream_chat_completion(messages=messages, model_name=model_name):
        yield token
