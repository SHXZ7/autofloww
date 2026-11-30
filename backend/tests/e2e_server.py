"""End-to-end check of a running AutoFlow server, over HTTP, the way the app uses it.

Run it against a test server only (in-memory database, no real keys):

    FORCE_IN_MEMORY_DB=true APP_ENV=production ALLOW_PRIVATE_API_TARGETS=1 \\
        python -m uvicorn app:app --port 8001
    python backend/tests/e2e_server.py http://127.0.0.1:8001

A small local server stands in for the outside services a workflow posts to.
"""
import asyncio
import json
import sys
import time
import uuid

import httpx
from aiohttp import web

API = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001").rstrip("/")
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}{'' if ok else f'  ->  {detail}'}")


async def main():
    if "8000" in API:
        sys.exit("Refusing to run against port 8000, which may use the real database.")

    received = []

    async def sink(request):
        body = await request.text()
        received.append((request.path, body))
        status = 500 if request.path == "/fail" else 200
        return web.json_response({"ok": status == 200}, status=status)

    app = web.Application()
    app.router.add_route("*", "/{tail:.*}", sink)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    sink_url = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"

    async with httpx.AsyncClient(base_url=API, timeout=120) as http:
        # ── Accounts ─────────────────────────────────────────────────────────
        email = f"e2e-{uuid.uuid4().hex[:8]}@example.com"
        r = await http.post("/auth/signup", json={"name": "E2E Tester", "email": email, "password": "e2e-password-1"})
        check("sign up", r.status_code == 200 and r.json().get("token"), r.text[:200])
        r = await http.post("/auth/login", json={"email": email, "password": "wrong-password"})
        check("wrong password is refused", r.status_code in (400, 401) or "error" in r.json(), r.text[:200])
        r = await http.post("/auth/login", json={"email": email, "password": "e2e-password-1"})
        token = r.json().get("token")
        check("log in", bool(token), r.text[:200])
        auth = {"Authorization": f"Bearer {token}"}
        r = await http.get("/auth/me", headers=auth)
        check("who am I", r.status_code == 200 and r.json().get("email") == email, r.text[:200])
        r = await http.get("/workflows")
        check("workflows need a login", r.status_code in (401, 403), r.status_code)

        # Second user, to check that nobody sees anybody else's work
        other_email = f"e2e-other-{uuid.uuid4().hex[:8]}@example.com"
        r = await http.post("/auth/signup", json={"name": "Other", "email": other_email, "password": "e2e-password-2"})
        other = {"Authorization": f"Bearer {r.json().get('token')}"}

        # ── Profile and keys ─────────────────────────────────────────────────
        r = await http.put("/auth/profile", headers=auth, json={"name": "E2E Renamed", "timezone": "UTC+0 (GMT)"})
        check("update profile", r.status_code == 200 and r.json()["user"]["name"] == "E2E Renamed", r.text[:200])
        r = await http.put("/auth/password", headers=auth, json={"current_password": "e2e-password-1", "new_password": "e2e-password-3"})
        check("change password", r.status_code == 200, r.text[:200])
        r = await http.post("/auth/login", json={"email": email, "password": "e2e-password-3"})
        check("log in with the new password", bool(r.json().get("token")), r.text[:200])

        r = await http.get("/api/user/api-keys", headers=auth)
        keys = r.json()["apiKeys"]
        keys["discord"] = {"key": f"{sink_url}/discord", "isActive": True}
        keys["slack_token"] = {"key": f"{sink_url}/slack", "isActive": True}
        r = await http.put("/api/user/api-keys", headers=auth, json={"apiKeys": keys})
        check("save keys", r.status_code == 200 and r.json()["apiKeys"]["discord"]["isActive"], r.text[:200])
        r = await http.get("/api/user/api-keys", headers=auth)
        check("saved keys come back masked", r.json()["apiKeys"]["discord"]["key"] == "•" * 20, r.text[:120])
        r = await http.get("/api/user/api-keys", headers=other)
        check("another user does not see them", not r.json()["apiKeys"]["discord"]["isActive"], r.text[:120])

        r = await http.post("/api/google/oauth/start", headers=auth)
        check("Google sign-in can start", r.status_code == 200 and "accounts.google.com" in r.json().get("auth_url", ""), r.text[:200])

        # ── Saving, renaming, listing ────────────────────────────────────────
        flow = {
            "name": "E2E lead alerts",
            "nodes": [
                {"id": "hook", "type": "webhook", "data": {"label": "Lead form", "method": "POST"}, "position": {"x": 0, "y": 0}},
                {"id": "api", "type": "api_action", "data": {"label": "Forward", "url": f"{sink_url}/crm", "method": "POST", "body": {"lead": "{{upstream}}"}}, "position": {"x": 0, "y": 150}},
                {"id": "dc", "type": "discord", "data": {"label": "Alert", "message": "New lead"}, "position": {"x": 0, "y": 300}},
                {"id": "sl", "type": "slack", "data": {"label": "Tell Slack", "message": ""}, "position": {"x": 200, "y": 300}},
            ],
            "edges": [{"id": "e1", "source": "hook", "target": "api"}, {"id": "e2", "source": "api", "target": "dc"}, {"id": "e3", "source": "api", "target": "sl"}],
        }
        r = await http.post("/workflows/save", headers=auth, json=flow)
        workflow_id = r.json().get("workflow_id")
        check("save a workflow", bool(workflow_id), r.text[:200])
        r = await http.put(f"/workflows/{workflow_id}", headers=auth, json={**flow, "name": "E2E lead alerts v2"})
        check("rename and update it", r.status_code == 200 and "message" in r.json(), r.text[:200])
        r = await http.get("/workflows", headers=auth)
        listed = {w["_id"]: w for w in r.json()["workflows"]}
        check("it is listed with its new name", listed.get(workflow_id, {}).get("name") == "E2E lead alerts v2", r.text[:200])
        r = await http.put(f"/workflows/{workflow_id}", headers=other, json={**flow, "name": "Hijacked"})
        check("another user cannot change it", "error" in r.json(), r.text[:200])

        # ── A manual run of a webhook workflow ───────────────────────────────
        before = len(received)
        r = await http.post("/run", headers=auth, json={**flow, "workflow_id": workflow_id})
        body = r.json()
        steps = body.get("message", {})
        check("manual run succeeds", r.status_code == 200 and not any(str(v).startswith("Error") for v in steps.values()), json.dumps(body)[:400])
        check("the run did not call its own trigger", not any("/webhook/" in p for p, _ in received[before:]), received[before:])
        check("Discord and Slack were sent to", {p for p, _ in received[before:]} >= {"/crm", "/discord", "/slack"}, received[before:])
        key = body.get("webhooks", {}).get("hook")
        check("the run returns the secret webhook key", bool(key) and len(key) == 32, body.get("webhooks"))
        check("the workflow is now live", body.get("status") == "active", body.get("status"))
        r = await http.get(f"/workflows/{workflow_id}/status", headers=auth)
        check("its status says live", r.json().get("is_active") is True, r.text[:200])
        r = await http.post("/run", headers=auth, json={**flow, "workflow_id": workflow_id})
        check("a live workflow cannot be started twice", r.status_code == 409, r.status_code)

        # ── The webhook, called from outside with any JSON ───────────────────
        before = len(received)
        r = await http.post(f"/webhook/trigger/{key}", json={"name": "Ada", "email": "ada@example.com"})
        check("an outside service can trigger it", r.status_code == 200 and r.json().get("status") == "success", r.text[:300])
        crm = [b for p, b in received[before:] if p == "/crm"]
        check("the sent data reached the next step", crm and "ada@example.com" in crm[0], crm)
        r = await http.post(f"/webhook/trigger/{key}", data={"name": "Form user"})
        check("form posts work too", r.status_code == 200, r.text[:200])
        r = await http.post("/webhook/trigger/n1", json={})
        check("a guessed address is refused", r.status_code == 404, r.status_code)

        r = await http.get("/executions", headers=auth)
        runs = r.json()
        check("manual and webhook runs are in the history", len(runs) >= 3, len(runs))
        check("history has the workflow's name", runs and runs[0].get("workflow_name") == "E2E lead alerts v2", runs[0].get("workflow_name") if runs else None)
        r = await http.get("/executions", headers=other)
        check("another user's history is empty", r.json() == [], r.text[:200])

        # ── Stopping turns the address off ───────────────────────────────────
        r = await http.post(f"/workflows/{workflow_id}/cancel", headers=auth)
        check("stop the workflow", r.status_code == 200 and r.json().get("status") == "idle", r.text[:200])
        r = await http.post(f"/webhook/trigger/{key}", json={"x": 1})
        check("a stopped workflow's address no longer works", r.status_code == 404, r.status_code)

        # ── Failures are reported as failures ────────────────────────────────
        failing = {"name": "E2E failing", "nodes": [{"id": "api", "type": "api_action", "data": {"label": "Broken", "url": f"{sink_url}/fail", "method": "GET"}, "position": {"x": 0, "y": 0}}], "edges": []}
        r = await http.post("/run", headers=auth, json=failing)
        check("a failing step is reported as an error", str(r.json().get("message", {}).get("api", "")).startswith("Error"), r.text[:300])
        r = await http.get("/executions", headers=auth)
        check("and the run is marked failed", r.json()[0].get("status") == "failed", r.json()[0].get("status"))
        blocked = {"name": "E2E blocked", "nodes": [{"id": "ai", "type": "gpt", "data": {"label": "AI", "prompt": "Hi"}, "position": {"x": 0, "y": 0}}], "edges": []}
        r = await http.post("/run", headers=auth, json=blocked)
        check("an AI step without a key says so", "Missing user AI key" in str(r.json().get("message", {}).get("ai", "")), r.text[:300])

        # ── A schedule fires on its own and is recorded ──────────────────────
        scheduled = {"name": "E2E every minute", "nodes": [
            {"id": "s", "type": "schedule", "data": {"label": "Every minute", "cron": "* * * * *"}, "position": {"x": 0, "y": 0}},
            {"id": "api", "type": "api_action", "data": {"label": "Ping", "url": f"{sink_url}/tick", "method": "POST"}, "position": {"x": 0, "y": 150}},
        ], "edges": [{"id": "e", "source": "s", "target": "api"}]}
        r = await http.post("/workflows/save", headers=auth, json=scheduled)
        scheduled_id = r.json()["workflow_id"]
        r = await http.post("/run", headers=auth, json={**scheduled, "workflow_id": scheduled_id})
        check("a scheduled workflow goes live", r.json().get("status") == "active", r.text[:200])
        ticks_before = sum(1 for p, _ in received if p == "/tick")
        runs_before = len((await http.get("/executions", headers=auth)).json())
        print("      waiting for the schedule to fire on its own (up to 75 s)…")
        deadline = time.time() + 75
        while time.time() < deadline and sum(1 for p, _ in received if p == "/tick") <= ticks_before:
            await asyncio.sleep(2)
        check("the schedule ran by itself", sum(1 for p, _ in received if p == "/tick") > ticks_before, "no tick")
        await asyncio.sleep(2)
        runs_after = (await http.get("/executions", headers=auth)).json()
        check("the scheduled run is in the history", len(runs_after) > runs_before and runs_after[0]["workflow_name"] == "E2E every minute", [r.get("workflow_name") for r in runs_after[:3]])
        r = await http.post(f"/workflows/{scheduled_id}/cancel", headers=auth)
        check("stop the schedule", r.json().get("jobs_stopped", 0) >= 1, r.text[:200])

        # ── Deleting ─────────────────────────────────────────────────────────
        r = await http.delete(f"/workflows/{workflow_id}", headers=other)
        check("another user cannot delete it", "error" in r.json(), r.text[:200])
        r = await http.delete(f"/workflows/{workflow_id}", headers=auth)
        check("delete the workflow", r.status_code == 200 and "message" in r.json(), r.text[:200])
        r = await http.get("/workflows", headers=auth)
        check("it is gone from the list", workflow_id not in {w["_id"] for w in r.json()["workflows"]}, r.text[:200])

        # ── Uploads and models ───────────────────────────────────────────────
        r = await http.post("/upload", headers=auth, files={"file": ("notes.txt", b"Meeting at 10. Budget 4,000 USD.", "text/plain")})
        check("upload a file", r.status_code == 200 and r.json().get("file_path"), r.text[:200])
        r = await http.get("/api/models")
        check("models list", r.status_code == 200 and r.json().get("models"), r.text[:200])

    await runner.cleanup()
    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)} of {len(results)} checks passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
