from typing import Any, AsyncGenerator, Dict, List, Optional
import json

import httpx
import psutil

from app.core.config import get_settings


class OllamaError(Exception):
    """User-friendly error when interacting with local Ollama."""


def detect_hardware_profile() -> Dict[str, Any]:
    ram_bytes = psutil.virtual_memory().total
    ram_gb = round(ram_bytes / (1024 ** 3), 2)
    cpu_cores = psutil.cpu_count(logical=True) or 2

    if ram_gb < 14:
        recommended = "qwen2.5:1.5b"
    elif ram_gb < 24:
        recommended = "qwen2.5:3b"
    else:
        recommended = "qwen2.5:7b"

    return {
        "ram_gb": ram_gb,
        "cpu_cores": cpu_cores,
        "recommended_model": recommended,
    }


async def check_ollama_status() -> Dict[str, Any]:
    settings = get_settings()
    hardware = detect_hardware_profile()
    base_url = settings.OLLAMA_BASE_URL.rstrip("/")

    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=False) as client:
            resp = await client.get(f"{base_url}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            models = [m.get("name") for m in data.get("models", []) if m.get("name")]
            return {
                "connected": True,
                "base_url": base_url,
                "models": models,
                "default_model": settings.DEFAULT_OLLAMA_MODEL,
                "recommended_model": hardware["recommended_model"],
                "hardware": hardware,
                "install_instructions": None,
            }
    except Exception as exc:
        return {
            "connected": False,
            "base_url": base_url,
            "models": [],
            "default_model": settings.DEFAULT_OLLAMA_MODEL,
            "recommended_model": hardware["recommended_model"],
            "hardware": hardware,
            "error": f"Local Ollama service is not reachable at {base_url}.",
            "install_instructions": (
                "1. Download and install Ollama from https://ollama.com/download\n"
                "2. Start Ollama (or run `ollama serve` in a terminal)\n"
                f"3. Pull the recommended lightweight multilingual model: `ollama pull {hardware['recommended_model']}`"
            ),
            "detail": str(exc),
        }


async def ensure_model_ready(model_name: Optional[str] = None) -> str:
    settings = get_settings()
    target_model = model_name or settings.DEFAULT_OLLAMA_MODEL
    status_info = await check_ollama_status()

    if not status_info["connected"]:
        raise OllamaError(
            f"Ollama is not running at {status_info['base_url']}. "
            f"Please start Ollama and run `ollama pull {target_model}`."
        )

    available = status_info["models"]
    if target_model not in available:
        # Also match tagless prefix e.g. 'qwen2.5:1.5b' vs 'qwen2.5:latest'
        if not any(m.split(":")[0] == target_model and ":" not in target_model for m in available):
            raise OllamaError(
                f"Model '{target_model}' is not installed in Ollama. "
                f"Run `ollama pull {target_model}` in your terminal, or select an installed model in Settings."
            )
    return target_model


async def generate_completion(
    prompt: str,
    system_prompt: str = "",
    model_name: Optional[str] = None,
    temperature: Optional[float] = None,
    num_ctx: Optional[int] = None,
    num_predict: Optional[int] = None,
    format_json: bool = False,
) -> str:
    settings = get_settings()
    target_model = await ensure_model_ready(model_name)
    base_url = settings.OLLAMA_BASE_URL.rstrip("/")

    options: Dict[str, Any] = {
        "temperature": temperature if temperature is not None else settings.OLLAMA_TEMPERATURE,
        "num_ctx": num_ctx if num_ctx is not None else settings.OLLAMA_NUM_CTX,
    }
    if num_predict is not None:
        options["num_predict"] = num_predict

    payload: Dict[str, Any] = {
        "model": target_model,
        "prompt": prompt,
        "system": system_prompt,
        "stream": False,
        "keep_alive": "30m",
        "options": options,
    }
    if format_json:
        payload["format"] = "json"

    try:
        async with httpx.AsyncClient(timeout=float(settings.OLLAMA_TIMEOUT_SECONDS), trust_env=False) as client:
            resp = await client.post(f"{base_url}/api/generate", json=payload)
            if resp.status_code != 200:
                raise OllamaError(
                    f"Ollama returned status {resp.status_code}: {resp.text[:300]}"
                )
            data = resp.json()
            return data.get("response", "").strip()
    except OllamaError:
        raise
    except httpx.TimeoutException:
        raise OllamaError(
            "Local AI generation timed out. Try a shorter transcript or a smaller model like qwen2.5:1.5b."
        )
    except Exception as exc:
        raise OllamaError(f"Failed to communicate with local Ollama: {exc}")


async def stream_chat_completion(
    messages: List[Dict[str, str]],
    model_name: Optional[str] = None,
    temperature: Optional[float] = None,
    num_ctx: Optional[int] = None,
    num_predict: Optional[int] = 280,
) -> AsyncGenerator[str, None]:
    settings = get_settings()
    target_model = await ensure_model_ready(model_name)
    base_url = settings.OLLAMA_BASE_URL.rstrip("/")

    options: Dict[str, Any] = {
        "temperature": temperature if temperature is not None else settings.OLLAMA_TEMPERATURE,
        "num_ctx": num_ctx if num_ctx is not None else settings.OLLAMA_NUM_CTX,
    }
    if num_predict is not None:
        options["num_predict"] = num_predict

    payload: Dict[str, Any] = {
        "model": target_model,
        "messages": messages,
        "stream": True,
        "keep_alive": "30m",
        "options": options,
    }

    try:
        async with httpx.AsyncClient(timeout=float(settings.OLLAMA_TIMEOUT_SECONDS), trust_env=False) as client:
            async with client.stream("POST", f"{base_url}/api/chat", json=payload) as resp:
                if resp.status_code != 200:
                    body = await resp.aread()
                    raise OllamaError(
                        f"Ollama chat failed ({resp.status_code}): {body.decode('utf-8', 'ignore')[:300]}"
                    )
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    content = chunk.get("message", {}).get("content", "")
                    if content:
                        yield content
                    if chunk.get("done"):
                        break
    except OllamaError:
        raise
    except Exception as exc:
        raise OllamaError(f"Local AI streaming error: {exc}")
