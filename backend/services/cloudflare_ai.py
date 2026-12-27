"""Cloudflare Workers AI. Keep account and token together and out of workflow data."""
import base64
import re

import httpx

MODEL = "@cf/black-forest-labs/flux-1-schnell"


def valid_pair(account, token):
    return bool(isinstance(account, str) and isinstance(token, str) and re.fullmatch(r"[0-9a-fA-F]{32}", account) and token
                and token.isascii() and token.isprintable() and " " not in token)


async def request_ai(account, token, prompt=None):
    if not valid_pair(account, token):
        raise ValueError("Enter a Cloudflare API token and a 32-character hexadecimal account ID in Settings.")
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/ai"
    headers = {"Authorization": f"Bearer {token}"}
    try:
        async with httpx.AsyncClient(timeout=15 if prompt is None else 90) as client:
            if prompt is None:
                response = await client.get(url + "/models/search?per_page=1", headers=headers)
            else:
                response = await client.post(url + "/run/" + MODEL, headers=headers,
                                             json={"prompt": prompt, "steps": 4})
    except httpx.TimeoutException:
        raise ValueError("Cloudflare Workers AI timed out. Please try again.") from None
    except httpx.HTTPError:
        raise ValueError("Could not reach Cloudflare Workers AI.") from None
    if response.status_code in (401, 403, 404):
        raise ValueError("Check your Cloudflare account ID and token with Workers AI Read access.")
    if response.status_code in (402, 429):
        raise ValueError("Cloudflare Workers AI quota or rate limit reached. Check usage before retrying.")
    if response.status_code != 200:
        raise ValueError(f"Cloudflare Workers AI request failed ({response.status_code}).")
    try:
        data = response.json()
        if not data.get("success"):
            raise ValueError()
        if prompt is None:
            if not isinstance(data["result"], list):
                raise ValueError()
            return
        image = base64.b64decode(data["result"]["image"], validate=True)
        if image.startswith(b"\xff\xd8\xff") and image.endswith(b"\xff\xd9"):
            return image, "jpg"
        if image.startswith(b"\x89PNG\r\n\x1a\n"):
            return image, "png"
    except (ValueError, KeyError, TypeError, AttributeError):
        pass
    raise ValueError("Cloudflare returned an invalid response. Check the prompt and try again.")
