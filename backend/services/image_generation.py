import os
import tempfile
import uuid
import base64
import httpx
import asyncio
from services.cloudflare_ai import request_ai
from services.gemini import BASE as GEMINI_BASE
from typing import Dict, Any

BASE_DIR = tempfile.gettempdir()
IMAGES_DIR = os.path.join(BASE_DIR, "generated_images")

# Create directory if it doesn't exist
os.makedirs(IMAGES_DIR, exist_ok=True)

async def generate_openai_image(prompt: str, size: str = "1024x1024", quality: str = "standard", api_key: str = None) -> str:
    """Generate image using OpenAI DALL-E. The key is passed in, never read from the environment."""
    try:
        if not api_key:
            return "Error: OpenAI API key not configured"

        print(f"🎨 Generating OpenAI image with prompt: {prompt[:100]}...")

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }

        payload = {
            "model": "dall-e-3",
            "prompt": prompt,
            "n": 1,
            "size": size,
            "quality": quality,
            "response_format": "url"
        }

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/images/generations",
                headers=headers,
                json=payload
            )

            if response.status_code == 200:
                result = response.json()
                if "data" in result and len(result["data"]) > 0:
                    image_url = result["data"][0]["url"]

                    # Download and save the image
                    image_response = await client.get(image_url)
                    if image_response.status_code == 200:
                        filename = f"openai_{uuid.uuid4().hex[:8]}.png"
                        file_path = os.path.join(IMAGES_DIR, filename)

                        with open(file_path, "wb") as f:
                            f.write(image_response.content)

                        print(f"✅ OpenAI image saved: {file_path}")
                        return file_path
                    else:
                        return "Error: Failed to download generated image"
                else:
                    return "Error: No image data in OpenAI response"
            else:
                error_text = response.text
                print(f"❌ OpenAI API Error ({response.status_code}): {error_text}")
                return f"Error: OpenAI API request failed ({response.status_code})"

    except asyncio.TimeoutError:
        return "Error: OpenAI image generation timeout"
    except Exception as e:
        error_msg = f"Error generating OpenAI image: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg

async def generate_stability_image(prompt: str, width: int = 1024, height: int = 1024, api_key: str = None) -> str:
    """Generate image using Stability AI. The key is passed in, never read from the environment."""
    try:
        if not api_key:
            return "Error: Stability AI API key not configured"

        print(f"🎨 Generating Stability AI image with prompt: {prompt[:100]}...")

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json"
        }

        payload = {
            "text_prompts": [
                {
                    "text": prompt,
                    "weight": 1
                }
            ],
            "cfg_scale": 7,
            "height": height,
            "width": width,
            "samples": 1,
            "steps": 30
        }

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                "https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image",
                headers=headers,
                json=payload
            )

            if response.status_code == 200:
                result = response.json()
                if "artifacts" in result and len(result["artifacts"]) > 0:
                    # Get base64 image data
                    image_data = result["artifacts"][0]["base64"]

                    # Decode and save the image
                    image_bytes = base64.b64decode(image_data)
                    filename = f"stability_{uuid.uuid4().hex[:8]}.png"
                    file_path = os.path.join(IMAGES_DIR, filename)

                    with open(file_path, "wb") as f:
                        f.write(image_bytes)

                    print(f"✅ Stability AI image saved: {file_path}")
                    return file_path
                else:
                    return "Error: No image data in Stability AI response"
            else:
                try:
                    detail = response.json()
                except ValueError:
                    detail = {}
                reason = detail.get("name") if isinstance(detail, dict) else None
                if reason == "insufficient_balance" or response.status_code == 402:
                    return "Error: Stability AI has insufficient credits. Add credits or switch the Image step to Gemini before running again."
                if response.status_code == 429:
                    if reason in {"rate_limit_exceeded", "rate_limit", "too_many_requests"}:
                        return "Error: Stability AI rate limit reached (429). Wait before trying again."
                    return "Error: Stability AI rejected the request (429). Check your credit balance and rate limits."
                return f"Error: Stability AI API request failed ({response.status_code})"

    except asyncio.TimeoutError:
        return "Error: Stability AI image generation timeout"
    except Exception as e:
        error_msg = f"Error generating Stability AI image: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg


async def generate_gemini_image(prompt: str, size: str, api_key: str = None) -> str:
    if not api_key:
        return "Error: Add a Gemini API key in Settings > API keys."
    ratio = {"1792x1024": "16:9", "1024x1792": "9:16"}.get(size, "1:1")
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["IMAGE"],
            "imageConfig": {"aspectRatio": ratio},
        },
    }
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(
                f"{GEMINI_BASE}/gemini-3.1-flash-image:generateContent",
                headers={"x-goog-api-key": api_key}, json=payload,
            )
        if response.status_code != 200:
            return f"Error: Gemini image request failed ({response.status_code}). Check model access and quota."
        for candidate in response.json().get("candidates") or []:
            for part in candidate.get("content", {}).get("parts", []):
                if part.get("thought"):
                    continue
                image = part.get("inlineData") or {}
                extension = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}.get(image.get("mimeType"))
                if extension and image.get("data"):
                    data = base64.b64decode(image["data"], validate=True)
                    path = os.path.join(IMAGES_DIR, f"gemini_{uuid.uuid4().hex}.{extension}")
                    with open(path, "wb") as output:
                        output.write(data)
                    return path
        return "Error: Gemini returned no image. Try a different prompt."
    except httpx.TimeoutException:
        return "Error: Gemini image generation timed out."
    except (httpx.HTTPError, ValueError, TypeError, AttributeError, OSError):
        return "Error: Could not retrieve or save the Gemini image."


async def generate_huggingface_image(prompt: str, size: str = "1024x1024") -> str:
    """Generate image using Hugging Face Inference API."""
    try:
        api_key = os.getenv("HF_API_TOKEN") or os.getenv("HUGGINGFACE_API_KEY")
        if not api_key:
            return "Error: Hugging Face API key not configured"

        # Default model can be overridden from environment.
        # Use SDXL base as a safer default for hf-inference compatibility.
        primary_model = os.getenv("HF_IMAGE_MODEL", "stabilityai/stable-diffusion-xl-base-1.0")
        fallback_env = os.getenv("HF_IMAGE_FALLBACK_MODELS", "")
        fallback_models = [m.strip() for m in fallback_env.split(",") if m.strip()]
        fallback_models.extend([
            "stabilityai/stable-diffusion-xl-base-1.0",
            "stabilityai/stable-diffusion-2-1",
            "runwayml/stable-diffusion-v1-5",
        ])

        models_to_try = []
        for model in [primary_model, *fallback_models]:
            if model and model not in models_to_try:
                models_to_try.append(model)

        if "x" in size:
            width, height = map(int, size.split("x"))
        else:
            width = height = 1024

        print(f"🎨 Generating Hugging Face image with prompt: {prompt[:100]}...")

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        payload = {
            "inputs": prompt,
            "options": {"wait_for_model": True},
            "parameters": {
                "width": width,
                "height": height,
            },
        }

        async with httpx.AsyncClient(timeout=120.0) as client:
            last_status = None
            last_error = ""
            for model_id in models_to_try:
                endpoint = f"https://router.huggingface.co/hf-inference/models/{model_id}"
                print(f"   Model: {model_id}")

                response = await client.post(endpoint, headers=headers, json=payload)

                if response.status_code == 200:
                    # HF image endpoints return raw bytes for successful inference.
                    content_type = response.headers.get("content-type", "")
                    if "image" not in content_type and response.content.startswith(b"{"):
                        last_status = response.status_code
                        last_error = response.text[:200]
                        continue

                    filename = f"hf_{uuid.uuid4().hex[:8]}.png"
                    file_path = os.path.join(IMAGES_DIR, filename)
                    with open(file_path, "wb") as f:
                        f.write(response.content)

                    print(f"✅ Hugging Face image saved: {file_path}")
                    return file_path

                # Model deprecated on current provider - try fallback model.
                if response.status_code == 410:
                    print(f"⚠️ Hugging Face model deprecated on hf-inference: {model_id}. Trying fallback...")
                    last_status = response.status_code
                    last_error = response.text
                    continue

                # If model is not available/loading, continue through fallbacks.
                if response.status_code in {404, 503}:
                    print(f"⚠️ Hugging Face model unavailable: {model_id} ({response.status_code}). Trying fallback...")
                    last_status = response.status_code
                    last_error = response.text
                    continue

                # Any other error: preserve and stop trying.
                last_status = response.status_code
                last_error = response.text
                break

            if last_status == 410:
                return "Error: Hugging Face model is deprecated on hf-inference. Set HF_IMAGE_MODEL to a supported model."

            print(f"❌ Hugging Face API Error ({last_status}): {last_error}")
            return f"Error: Hugging Face API request failed ({last_status})"

    except asyncio.TimeoutError:
        return "Error: Hugging Face image generation timeout"
    except Exception as e:
        error_msg = f"Error generating Hugging Face image: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg

async def run_image_generation_node(node_data: Dict[str, Any]) -> str:
    """Main function for image generation node"""
    try:
        prompt = node_data.get("prompt", "")
        provider = node_data.get("provider") or "stability"
        size = node_data.get("size", "1024x1024")
        quality = node_data.get("quality", "standard")

        if not prompt:
            return "Error: Image prompt is required"

        print(f"🎨 Image generation request:")
        print(f"   Provider: {provider}")
        print(f"   Prompt: {prompt[:100]}...")
        print(f"   Size: {size}")

        if provider == "openai":
            result = await generate_openai_image(prompt, size, quality, node_data.get("api_key"))
        elif provider == "cloudflare":
            try:
                image, extension = await request_ai(node_data.get("account_id"), node_data.get("api_key"), prompt)
            except ValueError as error:
                return f"Error: {error}"
            result = os.path.join(IMAGES_DIR, f"cloudflare_{uuid.uuid4().hex}.{extension}")
            with open(result, "wb") as output:
                output.write(image)
        elif provider == "gemini":
            result = await generate_gemini_image(prompt, size, node_data.get("api_key"))
        elif provider == "stability":
            # SDXL only accepts certain sizes; use the nearest one for wide and tall
            width, height = {"1792x1024": (1344, 768), "1024x1792": (768, 1344)}.get(size, (1024, 1024))
            result = await generate_stability_image(prompt, width, height, node_data.get("api_key"))
        elif provider in {"huggingface", "hf"}:
            result = await generate_huggingface_image(prompt, size)
        else:
            return f"Error: Unsupported image provider: {provider}"

        # Check if result is a file path (success) or error message
        if result.startswith("Error:"):
            return result
        else:
            # Return success message with file path
            file_size = os.path.getsize(result) / 1024  # Size in KB
            print(f"📁 Generated image: {os.path.basename(result)} ({file_size:.1f} KB)")
            return f"Image generated: {result}"

    except Exception as e:
        error_msg = f"Error: Image generation failed: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg
