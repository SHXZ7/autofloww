# services/gpt.py

from dotenv import load_dotenv
import os
import httpx
import asyncio
import time
from typing import Optional

load_dotenv()

# Groq model mapping: maps node/model names to active Groq model IDs
GROQ_MODEL_MAP = {
    # GPT / Claude / Llama → use high-capacity openai/gpt-oss-120b on Groq
    "gpt": "openai/gpt-oss-120b",
    "gpt-4": "openai/gpt-oss-120b",
    "gpt-4o": "openai/gpt-oss-120b",
    "gpt-3.5": "openai/gpt-oss-20b",
    "claude": "openai/gpt-oss-120b",
    "llama": "openai/gpt-oss-120b",
    # Qwen / Gemini / Mistral
    "gemini": "qwen/qwen3.8-27b",
    "mistral": "qwen/qwen3.8-27b",
    "qwen": "qwen/qwen3.8-27b",
}

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models"
OPENAI_API_URL = "https://api.openai.com/v1/chat/completions"

# Groq models offered by the UI, usable without asking Groq which models exist
KNOWN_GROQ_MODELS = {
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
    "allam-2-7b",
}

# OpenAI models offered by the model picker, listed there as "openai/<id>"
OPENAI_MODELS = {"gpt-4o", "gpt-4o-mini", "o1-mini", "o1-preview", "gpt-4-turbo"}

_GROQ_CACHE_SECONDS = 600
_groq_model_cache = {"ids": set(), "fetched_at": None}


def openai_model_id(model: str) -> Optional[str]:
    """The OpenAI model name if `model` asks for an OpenAI-hosted model, else None."""
    prefix, _, name = str(model or "").partition("/")
    if prefix == "openai" and name in OPENAI_MODELS:
        return name
    return None


async def _live_groq_model_ids(api_key: str) -> set:
    """Model IDs Groq currently serves (cached; empty if Groq cannot be asked)."""
    fetched_at = _groq_model_cache["fetched_at"]
    if fetched_at is not None and time.monotonic() - fetched_at < _GROQ_CACHE_SECONDS:
        return _groq_model_cache["ids"]
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            res = await client.get(GROQ_MODELS_URL, headers={"Authorization": f"Bearer {api_key}"})
        if res.status_code == 200:
            _groq_model_cache["ids"] = {m.get("id") for m in res.json().get("data", [])}
            _groq_model_cache["fetched_at"] = time.monotonic()
    except Exception as e:
        print(f"Notice fetching Groq models: {e}")
    return _groq_model_cache["ids"]


def _resolve_groq_model(model: str) -> str:
    """Resolve a node model name to a Groq model ID."""
    model_lower = model.lower()

    # Already a valid Groq model ID
    if model in GROQ_MODEL_MAP.values():
        return model

    # Check direct match
    if model in GROQ_MODEL_MAP:
        return GROQ_MODEL_MAP[model]

    # Strip provider prefixes like "openai/", "meta-llama/", etc.
    base = model_lower.split("/")[-1]

    # Check keyword matches
    for keyword, groq_model in GROQ_MODEL_MAP.items():
        if keyword in base or keyword in model_lower:
            return groq_model

    # Default fallback
    return "openai/gpt-oss-120b"


async def fetch_live_models(user_openai_key: str = None) -> dict:
    """Fetch live available models from Groq and OpenAI APIs."""
    models_list = []
    groq_api_key = os.getenv("GROQ_API_KEY")

    # 1. Fetch live models from Groq
    if groq_api_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(
                    "https://api.groq.com/openai/v1/models",
                    headers={"Authorization": f"Bearer {groq_api_key}"}
                )
                if res.status_code == 200:
                    data = res.json().get("data", [])
                    for m in data:
                        m_id = m.get("id", "")
                        # Filter out audio whisper and safety guard models
                        if any(skip in m_id.lower() for skip in ["whisper", "prompt-guard", "safeguard"]):
                            continue
                        
                        # Generate clean friendly display name
                        clean_name = m_id
                        if m_id == "openai/gpt-oss-120b":
                            clean_name = "GPT-OSS 120B (High Capacity)"
                        elif m_id == "openai/gpt-oss-20b":
                            clean_name = "GPT-OSS 20B (Fast)"
                        elif m_id == "qwen/qwen3.8-27b":
                            clean_name = "Qwen 3.8 27B (Multilingual)"
                        elif m_id == "allam-2-7b":
                            clean_name = "Allam 2 7B"
                        elif "/" in m_id:
                            clean_name = m_id.split("/")[-1].replace("-", " ").title()

                        ctx = m.get("context_window", 131072)
                        ctx_label = f"{round(ctx / 1024)}k ctx" if ctx else "128k ctx"

                        models_list.append({
                            "id": m_id,
                            "name": clean_name,
                            "provider": "Groq",
                            "context_window": ctx,
                            "context_label": ctx_label,
                            "is_default": m_id == "openai/gpt-oss-120b"
                        })
        except Exception as e:
            print(f"Notice fetching Groq models: {e}")

    # 2. Fetch live models from OpenAI if user has key configured
    openai_key = user_openai_key or os.getenv("OPENAI_API_KEY")
    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(
                    "https://api.openai.com/v1/models",
                    headers={"Authorization": f"Bearer {openai_key}"}
                )
                if res.status_code == 200:
                    data = res.json().get("data", [])
                    allowed_openai = {"gpt-4o", "gpt-4o-mini", "o1-mini", "o1-preview", "gpt-4-turbo"}
                    for m in data:
                        m_id = m.get("id", "")
                        if m_id in allowed_openai:
                            models_list.append({
                                "id": f"openai/{m_id}",
                                "name": m_id,
                                "provider": "OpenAI",
                                "context_window": 128000,
                                "context_label": "128k ctx",
                                "is_default": False
                            })
        except Exception as e:
            print(f"Notice fetching OpenAI models: {e}")

    # Fallback to verified active models if provider query failed or returned empty
    if not models_list:
        models_list = [
            {
                "id": "openai/gpt-oss-120b",
                "name": "GPT-OSS 120B (High Capacity)",
                "provider": "Groq",
                "context_window": 131072,
                "context_label": "128k ctx",
                "is_default": True
            },
            {
                "id": "openai/gpt-oss-20b",
                "name": "GPT-OSS 20B (Fast)",
                "provider": "Groq",
                "context_window": 131072,
                "context_label": "128k ctx",
                "is_default": False
            },
            {
                "id": "qwen/qwen3.8-27b",
                "name": "Qwen 3.8 27B (Multilingual)",
                "provider": "Groq",
                "context_window": 131072,
                "context_label": "128k ctx",
                "is_default": False
            },
            {
                "id": "allam-2-7b",
                "name": "Allam 2 7B",
                "provider": "Groq",
                "context_window": 4096,
                "context_label": "4k ctx",
                "is_default": False
            }
        ]

    # Sort so default / top models appear first
    models_list.sort(key=lambda x: (not x.get("is_default", False), x.get("provider", ""), x.get("name", "")))

    current_default = models_list[0]["id"] if models_list else "openai/gpt-oss-120b"
    return {
        "current_model": current_default,
        "models": models_list
    }


async def run_gpt_node(
    prompt: str,
    model: str = "openai/gpt-oss-120b",
    max_tokens: int = 3500,
    temperature: float = 0.2,
    groq_api_key: Optional[str] = None,
    openai_api_key: Optional[str] = None,
    allow_server_keys: bool = True,
) -> str:
    """Run an AI node on the requested model.

    OpenAI models run on OpenAI when an OpenAI key is available. Everything else
    runs on Groq: the requested model if Groq serves it, otherwise the closest
    match in GROQ_MODEL_MAP. Keys passed in take priority over server keys,
    which are used only when `allow_server_keys` is true.
    """
    try:
        if allow_server_keys:
            groq_api_key = groq_api_key or os.getenv("GROQ_API_KEY")
            openai_api_key = openai_api_key or os.getenv("OPENAI_API_KEY")

        openai_model = openai_model_id(model)
        if openai_model and openai_api_key:
            provider, api_url, api_key = "OpenAI", OPENAI_API_URL, openai_api_key
            actual_model = openai_model
        else:
            provider, api_url, api_key = "Groq", GROQ_API_URL, groq_api_key
            if not api_key:
                return "Error: Groq API key not configured"
            if model in KNOWN_GROQ_MODELS:
                actual_model = model
            elif model not in GROQ_MODEL_MAP and model in await _live_groq_model_ids(api_key):
                actual_model = model
            else:
                actual_model = _resolve_groq_model(model)
            if actual_model != model:
                print(f"[AI] '{model}' is not available here, using {actual_model} instead")

        print(f"[AI] Running {actual_model} via {provider} with prompt: {prompt[:100]}...")

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        payload = {
            "model": actual_model,
            "messages": [
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            "max_tokens": max_tokens,
            "temperature": temperature
        }

        if provider == "OpenAI":
            payload["max_completion_tokens"] = payload.pop("max_tokens")
            # o1 models reject a custom temperature
            if actual_model.startswith("o1"):
                payload.pop("temperature")

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                api_url,
                headers=headers,
                json=payload
            )

            if response.status_code == 200:
                result = response.json()

                if "choices" in result and len(result["choices"]) > 0:
                    content = result["choices"][0]["message"]["content"]
                    print(f"[OK] {actual_model} response: {content[:100]}...")
                    return content
                else:
                    return f"Error: No response from {actual_model}"
            else:
                error_text = response.text
                print(f"[ERROR] {provider} API Error ({response.status_code}): {error_text}")
                return f"Error: API request failed ({response.status_code}): {error_text}"

    except asyncio.TimeoutError:
        return f"Error: Request timeout for {model}"
    except Exception as e:
        error_msg = f"Error running {model}: {str(e)}"
        print(f"[ERROR] {error_msg}")
        return error_msg
