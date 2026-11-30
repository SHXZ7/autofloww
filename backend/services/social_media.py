"""Posting to social networks from a workflow step.

Credentials come from the user's own saved keys (passed in as `credentials`), so one
user's account is never used for another user's workflow.
"""
import asyncio
import base64
import os
from datetime import datetime
from typing import Any, Dict, Optional

import aiohttp
import httpx

try:
    import tweepy
    TWEEPY_AVAILABLE = True
except ImportError:
    TWEEPY_AVAILABLE = False

X_LIMIT = 280
LINKEDIN_LIMIT = 3000


class SocialMediaPoster:
    def __init__(self, credentials: Optional[Dict[str, Any]] = None):
        self.credentials = {key: value for key, value in (credentials or {}).items() if value}

    def _x_keys(self):
        names = ("twitter_api_key", "twitter_api_secret", "twitter_access_token", "twitter_access_secret")
        values = [self.credentials.get(name) for name in names]
        return values if all(values) else None

    async def post_to_twitter(self, content: str, image_path: Optional[str] = None) -> Dict[str, Any]:
        """Post to X. tweepy is blocking, so it runs off the event loop."""
        if not TWEEPY_AVAILABLE:
            return {"success": False, "error": "The tweepy library is not installed on the server"}
        keys = self._x_keys()
        if not keys:
            return {"success": False, "error": "X is not connected. Add all four X keys in Settings > API Keys."}
        api_key, api_secret, access_token, access_secret = keys
        text = content if len(content) <= X_LIMIT else content[: X_LIMIT - 1] + "…"

        def post():
            client = tweepy.Client(
                consumer_key=api_key,
                consumer_secret=api_secret,
                access_token=access_token,
                access_token_secret=access_secret,
            )
            media_ids = None
            note = None
            if image_path and os.path.exists(image_path):
                try:
                    api_v1 = tweepy.API(tweepy.OAuth1UserHandler(api_key, api_secret, access_token, access_secret))
                    media_ids = [api_v1.media_upload(image_path).media_id]
                except Exception as e:  # the text still goes out
                    note = f"image not attached: {e}"
            response = client.create_tweet(text=text, media_ids=media_ids)
            return response.data["id"], note

        try:
            post_id, note = await asyncio.to_thread(post)
        except Exception as e:
            return {"success": False, "error": f"X refused the post: {e}"}
        return {"success": True, "post_id": post_id, "url": f"https://x.com/i/web/status/{post_id}", "note": note}

    async def post_to_linkedin(self, content: str, image_path: Optional[str] = None) -> Dict[str, Any]:
        """Post text to the member's own LinkedIn feed (needs openid, profile and w_member_social)."""
        token = self.credentials.get("linkedin_token")
        if not token:
            return {"success": False, "error": "LinkedIn is not connected. Add your LinkedIn access token in Settings > API Keys."}
        headers = {"Authorization": f"Bearer {token}"}
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                me = await client.get("https://api.linkedin.com/v2/userinfo", headers=headers)
                if me.status_code != 200:
                    return {"success": False, "error": f"LinkedIn did not accept the token ({me.status_code})"}
                author = f"urn:li:person:{me.json().get('sub')}"
                post = await client.post(
                    "https://api.linkedin.com/v2/ugcPosts",
                    headers={**headers, "X-Restli-Protocol-Version": "2.0.0"},
                    json={
                        "author": author,
                        "lifecycleState": "PUBLISHED",
                        "specificContent": {
                            "com.linkedin.ugc.ShareContent": {
                                "shareCommentary": {"text": content[:LINKEDIN_LIMIT]},
                                "shareMediaCategory": "NONE",
                            }
                        },
                        "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"},
                    },
                )
            if post.status_code not in (200, 201):
                return {"success": False, "error": f"LinkedIn refused the post ({post.status_code}): {post.text[:200]}"}
            post_id = post.headers.get("x-restli-id") or post.json().get("id", "")
            note = "image not attached: LinkedIn posts are text only for now" if image_path else None
            return {"success": True, "post_id": post_id, "url": f"https://www.linkedin.com/feed/update/{post_id}", "note": note}
        except Exception as e:
            return {"success": False, "error": f"LinkedIn posting failed: {e}"}

    async def post_to_instagram(self, content: str, image_path: Optional[str] = None) -> Dict[str, Any]:
        # Instagram's API only publishes images from a public web address, through a Business
        # account, so a file made on this server cannot be posted.
        return {"success": False, "error": "Posting to Instagram is not supported yet"}

    async def post_via_webhook(self, webhook_url: str, content: str, platform: str, image_path: Optional[str] = None) -> Dict[str, Any]:
        """Hand the post to another service (such as Zapier) at an address the caller has checked."""
        payload = {"platform": platform, "content": content, "timestamp": datetime.utcnow().isoformat(), "source": "AutoFlow"}
        if image_path and os.path.exists(image_path):
            with open(image_path, "rb") as image_file:
                payload["image"] = {
                    "data": base64.b64encode(image_file.read()).decode("utf-8"),
                    "filename": os.path.basename(image_path),
                    "mime_type": "image/png",
                }
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as session:
                async with session.post(webhook_url, json=payload) as response:
                    if 200 <= response.status < 300:
                        return {"success": True}
                    return {"success": False, "error": f"The webhook answered {response.status}"}
        except Exception as e:
            return {"success": False, "error": f"Webhook posting failed: {e}"}


async def run_social_media_node(node_data: Dict[str, Any]) -> str:
    """Post the step's content (or an earlier step's text) to the chosen network."""
    try:
        platform = str(node_data.get("platform") or "twitter").lower()
        content = str(node_data.get("content") or "").strip()
        image_path = node_data.get("image_path") or None
        webhook_url = node_data.get("webhook_url") or ""

        if not content:
            return "Error: There is nothing to post. Write the post, or connect a step that produces text."
        if image_path and not os.path.exists(image_path):
            image_path = None

        poster = SocialMediaPoster(node_data.get("credentials"))
        if platform in {"twitter", "x"}:
            platform, result = "X", await poster.post_to_twitter(content, image_path)
        elif platform == "linkedin":
            platform, result = "LinkedIn", await poster.post_to_linkedin(content, image_path)
        elif platform == "instagram":
            platform, result = "Instagram", await poster.post_to_instagram(content, image_path)
        elif webhook_url:
            result = await poster.post_via_webhook(webhook_url, content, platform, image_path)
        else:
            return f"Error: Posting to '{platform}' is not supported. Choose X or LinkedIn."

        if not result.get("success"):
            return f"Error: {result.get('error', 'The post failed')}"
        message = f"Posted to {platform}"
        if result.get("url"):
            message += f": {result['url']}"
        if result.get("note"):
            message += f" ({result['note']})"
        return message
    except Exception as e:
        return f"Error: Social media posting failed: {e}"
