import io
import os
import sys
import unittest
import wave
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app import main
from services import gpt, gemini


class GeminiTests(unittest.IsolatedAsyncioTestCase):
    async def test_optional_providers_require_opt_in(self):
        manager = AsyncMock()
        manager.get_openai_key.return_value = "o"
        manager.get_anthropic_key.return_value = "a"
        user = {}
        with (patch.object(main, "get_user_by_id", AsyncMock(return_value=user)),
              patch.object(main, "get_user_api_manager", AsyncMock(return_value=manager)),
              patch.object(main, "fetch_live_models", AsyncMock()) as fetch):
            await main.user_models("u")
            self.assertIsNone(fetch.await_args.kwargs["user_openai_key"])
            self.assertIsNone(fetch.await_args.kwargs["anthropic_key"])
            user["model_preferences"] = {"anthropic": True, "openai": True}
            await main.user_models("u")
            self.assertEqual(fetch.await_args.kwargs["user_openai_key"], "o")
            self.assertEqual(fetch.await_args.kwargs["anthropic_key"], "a")

    async def test_claude_routes_to_anthropic(self):
        response = httpx.Response(200, json={"content": [{"type": "text", "text": "ok"}]})
        with patch.object(httpx.AsyncClient, "post", AsyncMock(return_value=response)) as send:
            result = await gpt.run_gpt_node("hi", "anthropic/claude-test", anthropic_api_key="test")
            self.assertEqual(result, "ok")
            self.assertEqual(send.await_args.args[0], "https://api.anthropic.com/v1/messages")
            self.assertEqual(send.await_args.kwargs["json"]["model"], "claude-test")

    async def test_gemini_never_falls_through_to_groq(self):
        result = await gpt.run_gpt_node("hi", "google/gemini-pro", groq_api_key="unused", allow_server_keys=False)
        self.assertIn("Gemini API key", result)

    async def test_text_and_voice_route_to_google(self):
        response = httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "Hello"}]}}]})
        with patch.object(httpx.AsyncClient, "post", AsyncMock(return_value=response)) as send:
            text = await gpt.run_gpt_node("test", "google/gemini-2.5-flash", gemini_api_key="test")
            self.assertEqual(text, "Hello")
            self.assertEqual(send.await_args.args[0], gemini.BASE + "/gemini-2.5-flash:generateContent")
            self.assertEqual(send.await_args.kwargs["headers"]["x-goog-api-key"], "test")
            await gemini.transcribe("test", b"audio")
            parts = send.await_args.kwargs["json"]["contents"][0]["parts"]
            self.assertEqual(parts[1]["inlineData"]["mimeType"], "audio/wav")

    async def test_catalog(self):
        async def catalog(url, **kwargs):
            data = {"data": [{"id": "whisper-large-v3"}, {"id": "allam-2-7b", "active": False},
                             {"id": "openai/gpt-oss-20b"}],
                    "models": [{"name": "models/gemini-" + name, "supportedGenerationMethods": ["generateContent"]}
                               for name in ["2.5-flash", "2.5-flash-preview-tts", "3-pro-image"]]}
            return httpx.Response(200, request=httpx.Request("GET", url), json=data)
        with patch.object(httpx.AsyncClient, "get", AsyncMock(side_effect=catalog)):
            result = await gpt.fetch_live_models(gemini_key="test", groq_key="test")
            self.assertEqual({m["id"] for m in result["models"]}, {"google/gemini-2.5-flash", "openai/gpt-oss-20b"})

    async def test_voice_endpoint(self):
        audio = io.BytesIO()
        with wave.open(audio, "wb") as clip:
            clip.setparams((1, 2, 16000, 0, "NONE", "NONE"))
            clip.writeframes(bytes(3200))
        async def request(data):
            async def receive():
                return {"type": "http.request", "body": data}
            req = main.Request({"type": "http", "headers": [(b"content-type", b"audio/wav")]}, receive)
            return await main.transcribe_voice(req, "test")
        with patch.object(main, "_gemini_key", AsyncMock(return_value="test")), patch.object(
            gemini, "transcribe", AsyncMock(return_value="Send email")
        ) as send:
            for payload, status in [(b"invalid", 400), (bytes(2000001), 413)]:
                with self.assertRaises(HTTPException) as error:
                    await request(payload)
                self.assertEqual(error.exception.status_code, status)
            send.assert_not_awaited()
            self.assertEqual(await request(audio.getvalue()), {"text": "Send email"})
            send.return_value = "[SILENCE]"
            with self.assertRaises(HTTPException) as error:
                await request(audio.getvalue())
            self.assertEqual(error.exception.status_code, 422)
