"""A stand-in for every outside service AutoFlow talks to, for end-to-end tests.

Nothing leaves the machine. Hosted APIs (Groq, OpenAI, Notion, Airtable, Slack, WhatsApp,
Google) are answered in-process; addresses a user types in (Discord and Slack webhooks, API
requests) point at a small local server. Every request is recorded so tests can check
what AutoFlow actually sent.
"""
import base64
import json
from contextlib import ExitStack
from unittest.mock import patch

import httpx
from aiohttp import web

# A Google token that is valid without refreshing, so no request goes to Google
FAKE_GOOGLE_TOKEN = json.dumps({
    "token": "fake-access-token",
    "refresh_token": "fake-refresh-token",
    "client_id": "fake-client.apps.googleusercontent.com",
    "client_secret": "fake-secret",
    "token_uri": "https://oauth2.googleapis.com/token",
    "expiry": "2099-01-01T00:00:00Z",
})

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

AI_REPLY = "vendor: Acme Ltd\ntotal: 120\nstatus: qualified\nsummary: The lead asked for a demo next week."


class FakeWorld:
    def __init__(self):
        self.calls = []  # (service, what, details)
        self.local_url = None
        self._runner = None
        self.fail_paths = {"/fail500"}

    # ── Local server for addresses a user types in ───────────────────────────
    async def start(self):
        app = web.Application()
        app.router.add_route("*", "/{tail:.*}", self._local)
        self._runner = web.AppRunner(app)
        await self._runner.setup()
        site = web.TCPSite(self._runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]
        self.local_url = f"http://127.0.0.1:{port}"

    async def stop(self):
        if self._runner:
            await self._runner.cleanup()

    async def _local(self, request):
        body = await request.text()
        try:
            body = json.loads(body) if body else None
        except ValueError:
            pass
        self.calls.append(("local", f"{request.method} {request.path}", body))
        if request.path in self.fail_paths:
            return web.Response(status=500, text="upstream exploded")
        return web.json_response({"ok": True, "received": True})

    # ── Hosted APIs, answered without a network ──────────────────────────────
    def _hosted(self, request: httpx.Request) -> httpx.Response:
        host, path, method = request.url.host, request.url.path, request.method
        try:
            body = json.loads(request.content) if request.content else None
        except ValueError:
            body = None

        def ok(data, status=200):
            self.calls.append((host, f"{method} {path}", body))
            return httpx.Response(status, json=data)

        reply = AI_REPLY
        if host in ("api.groq.com", "api.openai.com") and isinstance(body, dict) and body.get("messages"):
            prompt = body["messages"][0]["content"]
            if "Extract one invoice." in prompt:
                reply = json.dumps({"vendor": "Acme", "invoice_number": "77", "currency": "USD", "total": 300})
            if "Score the submitted lead" in prompt:
                reply = json.dumps({"score": 10, "reasoning": "Contact details only", "qualification": "Review"})
        if host == "generativelanguage.googleapis.com" and path.endswith(":generateContent"):
            if "flash-image:" in path:
                if request.headers.get("x-goog-api-key") != "fake-google-key":
                    return ok({}, 403)
                image = {"mimeType": "image/png", "data": base64.b64encode(PNG).decode()}
                return ok({"candidates": [{"content": {"parts": [{"inlineData": image}]}}]})
            return ok({"candidates": [{"content": {"parts": [{"text": AI_REPLY}]}}]})
        if host == "api.groq.com":
            if path.endswith("/models"):
                return ok({"data": [{"id": "openai/gpt-oss-120b"}, {"id": "qwen/qwen3.8-27b"}]})
            return ok({"choices": [{"message": {"content": reply}}]})
        if host == "api.openai.com" and "images" in path:
            return ok({"data": [{"url": "https://images.example.test/picture.png"}]})
        if host == "api.openai.com":
            return ok({"choices": [{"message": {"content": reply}}]})
        if host == "images.example.test":
            self.calls.append((host, f"{method} {path}", None))
            return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})
        if host == "api.cloudflare.com":
            if path.endswith("/models/search"):
                return ok({"success": True, "result": []})
            return ok({"success": True, "result": {"image": base64.b64encode(PNG).decode()}})
        if host == "api.stability.ai":
            return ok({"artifacts": [{"base64": base64.b64encode(PNG).decode()}]})
        if host == "api.notion.com":
            if method == "GET":
                return ok({"id": "db1", "properties": {"Name": {"type": "title"}}})
            if path == "/v1/search":
                return ok({"results": [{"object": "database", "id": "db1", "title": [{"plain_text": "AutoFlow"}]}]})
            return ok({"url": "https://www.notion.so/page-1"})
        if host == "api.airtable.com":
            if path == "/v0/meta/bases":
                return ok({"bases": [{"id": "app1", "name": "AutoFlow"}]})
            if path.endswith("/tables"):
                return ok({"tables": [{"name": "Leads"}]})
            return ok({"id": "rec1"})
        if host == "api.linkedin.com":
            return ok({"sub": "member1"} if path.endswith("/userinfo") else {"id": "post1"})
        if host == "slack.com":
            if "conversations.list" in path:
                return ok({"ok": True, "channels": [{"id": "C1", "name": "general"}]})
            return ok({"ok": True})
        if host == "graph.facebook.com":
            return ok({"messages": [{"id": "wamid.1"}]})
        self.calls.append((host, f"{method} {path}", body))
        return httpx.Response(404, json={"error": f"no fake for {host}"})

    # ── Google's client library ──────────────────────────────────────────────
    def google_build(self, api, version, credentials=None, **_):
        return _GoogleCall(self, api, ())

    def install(self):
        """Patch the network layers. Use as a context manager."""
        world = self
        real_init = httpx.AsyncClient.__init__

        class Transport(httpx.AsyncBaseTransport):
            def __init__(self):
                self.real = httpx.AsyncHTTPTransport()

            async def handle_async_request(self, request):
                if request.url.host in {"127.0.0.1", "localhost"}:
                    return await self.real.handle_async_request(request)
                return world._hosted(request)

            async def aclose(self):
                await self.real.aclose()

        def init(client, *args, **kwargs):
            kwargs["transport"] = Transport()
            real_init(client, *args, **kwargs)

        stack = ExitStack()
        stack.enter_context(patch.object(httpx.AsyncClient, "__init__", init))
        stack.enter_context(patch("googleapiclient.discovery.build", self.google_build))
        for module in ("services.googlesheets", "services.file_upload", "services.gmail_trigger"):
            stack.enter_context(patch(f"{module}.build", self.google_build))
        stack.enter_context(patch("services.social_media.tweepy", _FakeTweepy(self)))
        return stack

    def sent(self, service, what=None):
        return [c for c in self.calls if c[0] == service and (what is None or what in c[1])]


GOOGLE_RESPONSES = {
    ("gmail", "users.messages.send"): {"id": "sent-1"},
    ("gmail", "users.messages.list"): {"messages": [{"id": "msg-1", "threadId": "t-1"}]},
    ("gmail", "users.messages.get"): {
        "id": "msg-1",
        "threadId": "t-1",
        "labelIds": ["INBOX", "UNREAD"],
        "snippet": "Invoice 42 from Acme, total 120",
        "payload": {
            "mimeType": "text/plain",
            "headers": [
                {"name": "Subject", "value": "Invoice 42"},
                {"name": "From", "value": "billing@acme.example"},
                {"name": "Date", "value": "Mon, 30 Nov 2026 09:00:00 +0000"},
            ],
            "body": {"data": base64.urlsafe_b64encode(b"Invoice 42. Total due: 120 USD.").decode()},
        },
    },
    ("drive", "files.list"): {"files": []},
    ("drive", "files.create"): {"id": "file-1", "name": "upload", "webViewLink": "https://drive.google.com/file/d/file-1/view"},
    ("drive", "files.get"): {"id": "file-1", "name": "upload.txt", "mimeType": "text/plain", "size": "10"},
    ("drive", "permissions.create"): {"id": "perm-1"},
    ("sheets", "spreadsheets.create"): {"spreadsheetId": "sheet-1", "spreadsheetUrl": "https://docs.google.com/spreadsheets/d/sheet-1"},
    ("sheets", "spreadsheets.get"): {"spreadsheetId": "sheet-1", "sheets": [{"properties": {"title": "Sheet1", "sheetId": 0}}]},
    ("sheets", "spreadsheets.values.append"): {"updates": {"updatedRows": 2, "updatedRange": "Sheet1!A1:C2"}},
    ("sheets", "spreadsheets.values.update"): {"updatedRows": 2, "updatedRange": "Sheet1!A1:C2"},
    ("sheets", "spreadsheets.values.get"): {"values": []},
    ("sheets", "spreadsheets.batchUpdate"): {"replies": []},
}


class _GoogleCall:
    """Answers any chain such as service.users().messages().send(...).execute()."""

    def __init__(self, world, api, path):
        self._world, self._api, self._path = world, api, path

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return lambda *args, **kwargs: _GoogleCall(self._world, self._api, self._path + ((name, kwargs),))

    def execute(self, *args, **kwargs):
        what = ".".join(name for name, _ in self._path)
        self._world.calls.append((f"google-{self._api}", what, self._path[-1][1] if self._path else {}))
        if self._api == "sheets" and what == "spreadsheets.values.get" and self._path[-1][1]["range"].endswith(("!A:Z", "A1:Z100")):
            return {"values": [["Month", "Revenue"], ["May", 250]]}
        return GOOGLE_RESPONSES.get((self._api, what), {})


class _FakeTweepy:
    """Stands in for the tweepy library, which talks to X through its own HTTP client."""

    def __init__(self, world):
        world_ref = world

        class Client:
            def __init__(self, **credentials):
                self.credentials = credentials

            def create_tweet(self, text, media_ids=None):
                world_ref.calls.append(("x", "create_tweet", {"text": text, "media_ids": media_ids, "keys": sorted(self.credentials)}))
                return type("Response", (), {"data": {"id": "1850000000000000000"}})()

        class API:
            def __init__(self, auth):
                pass

            def media_upload(self, path):
                world_ref.calls.append(("x", "media_upload", {"path": path}))
                return type("Media", (), {"media_id": 42})()

        self.Client = Client
        self.API = API
        self.OAuth1UserHandler = lambda *args: None
