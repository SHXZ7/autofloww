"""Every kind of step, and every template, run through the real workflow engine.

Outside services are replaced by tests/fake_world.py, so nothing is sent anywhere, and the
database is the in-memory one. The test user has their own keys saved, the way a real user
would, and server keys are switched off (as in production).
"""
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import main  # noqa: E402  (sets up the app the way the server does)
from app.core import runner  # noqa: E402
from app.database import connection  # noqa: E402
from app.database.user_operations import create_user, update_user  # noqa: E402
from app.models.workflow import Edge, Node  # noqa: E402
from app.utils.encryption import encrypt_api_key  # noqa: E402
from tests.fake_world import AI_REPLY, FAKE_GOOGLE_TOKEN, FakeWorld  # noqa: E402

TEMPLATES = json.load(open(os.path.join(os.path.dirname(__file__), "templates_fixture.json"), encoding="utf-8"))

# Results that sound fine but mean nothing happened
HOLLOW = ("prepared", "drafted", "not implemented", "no url provided", "timeout")


def nodes_and_edges(steps, links):
    nodes = [Node(id=i, type=t, data={"label": i, **d}) for i, t, d in steps]
    edges = [Edge(id=f"e{n}", source=a, target=b) for n, (a, b) in enumerate(links)]
    return nodes, edges


class EveryStepTests(unittest.IsolatedAsyncioTestCase):
    """One small workflow per kind of step, each checked for what it really did."""

    async def asyncSetUp(self):
        for attribute in ("client", "database", "in_memory_mode"):
            patcher = patch.object(connection.db, attribute, getattr(connection.db, attribute))
            patcher.start()
            self.addCleanup(patcher.stop)
        await connection.use_in_memory_mode()

        env = patch.dict(os.environ, {"APP_ENV": "production", "ALLOW_PRIVATE_API_TARGETS": "1"})
        env.start()
        self.addCleanup(env.stop)
        for name in ("ALLOW_SERVER_KEY_FALLBACK", "SOCIAL_MEDIA_TEST_WEBHOOK", "OPENAI_API_KEY", "STABILITY_API_KEY"):
            os.environ.pop(name, None)
        runner.PROCESSED_GMAIL_MESSAGE_IDS.clear()

        self.world = FakeWorld()
        await self.world.start()
        self.addAsyncCleanup(self.world.stop)
        stack = self.world.install()
        self.addCleanup(stack.close)

        user = await create_user({"name": "Test Owner", "email": "owner@example.test", "password": "test-password-1"})
        self.user_id = str(user["_id"])
        keys = {
            "cloudflare_api_token": "fake-cf-token", "cloudflare_account_id": "a" * 32,
            "groq": "gsk_test", "gemini": "fake-google-key", "openai": "sk-test", "stability": "sk-stability-test",
            "google_token_json": FAKE_GOOGLE_TOKEN, "gmail_token_json": FAKE_GOOGLE_TOKEN,
            "discord": f"{self.world.local_url}/discord-saved",
            "slack_token": f"{self.world.local_url}/slack-saved",
            "whatsapp_token": "EAAG-test", "whatsapp_phone_number_id": "1234567890",
            "linkedin_token": "test-linkedin", "notion_token": "secret_test", "airtable_token": "pat_test",
            "twitter_api_key": "k", "twitter_api_secret": "s", "twitter_access_token": "t", "twitter_access_secret": "ts",
        }
        await update_user(self.user_id, {"api_keys": {name: encrypt_api_key(value) for name, value in keys.items()}})

    async def run_flow(self, steps, links=()):
        nodes, edges = nodes_and_edges(steps, links)
        return await runner.run_workflow_engine(nodes, edges, self.user_id)

    def assertWorked(self, results, *ids):
        self.assertNotIn("error", results, results)
        for step_id in ids or results.keys():
            text = str(results[step_id])
            self.assertFalse(text.lower().startswith("error"), f"{step_id}: {text}")
            self.assertFalse(any(word in text.lower() for word in HOLLOW), f"{step_id} did nothing: {text}")

    # ── Triggers ─────────────────────────────────────────────────────────────

    async def test_schedule_feeds_ai_then_email(self):
        results = await self.run_flow(
            [("s", "schedule", {"cron": "0 9 * * *"}), ("ai", "gpt", {"prompt": "Write a short news summary", "model": "openai/gpt-oss-120b"}), ("mail", "email", {"to": "team@example.test", "subject": "Daily"})],
            [("s", "ai"), ("ai", "mail")],
        )
        self.assertWorked(results)
        self.assertEqual(results["ai"], AI_REPLY)
        groq = self.world.sent("api.groq.com", "chat/completions")[0][2]
        self.assertIn("Write a short news summary", groq["messages"][0]["content"])
        self.assertEqual(len(self.world.sent("google-gmail", "send")), 1)

    async def test_gmail_trigger_reads_the_latest_email_and_passes_it_on(self):
        results = await self.run_flow(
            [("g", "gmail_trigger", {"query": "subject:invoice", "label_filter": "INBOX", "poll_interval": 1}), ("ai", "gpt", {"prompt": "Extract vendor and total"})],
            [("g", "ai")],
        )
        self.assertWorked(results)
        self.assertIn("Invoice 42", results["g"])
        prompt = self.world.sent("api.groq.com", "chat/completions")[0][2]["messages"][0]["content"]
        self.assertIn("Total due: 120", prompt)

    async def test_gmail_trigger_skips_an_email_it_already_handled(self):
        flow = [("g", "gmail_trigger", {"query": "", "label_filter": "INBOX"}), ("ai", "gpt", {"prompt": "Summarise"})]
        await self.run_flow(flow, [("g", "ai")])
        again = await self.run_flow(flow, [("g", "ai")])
        self.assertTrue(str(again["ai"]).startswith("Skipped"), again)

    async def test_two_gmail_workflows_each_get_the_same_new_email(self):
        first = await self.run_flow([("g1", "gmail_trigger", {"query": "subject:invoice"}), ("a", "gpt", {"prompt": "x"})], [("g1", "a")])
        second = await self.run_flow([("g2", "gmail_trigger", {"query": "from:acme"}), ("b", "gpt", {"prompt": "y"})], [("g2", "b")])
        self.assertWorked(first)
        self.assertWorked(second)

    async def test_sheet_preserves_original_lead_fields_from_the_webhook(self):
        lead = {
            "name": "Alex Taylor", "email": "alex@example.test",
            "company": "Example Co", "interest": "Team demo",
        }
        ai_result = "**Lead Score:** 81 / 100**\n\n**Reasoning**\nGood fit.\n\n**Qualification Status:** Qualified"
        with (
            patch.object(runner.AINodeExecutor, "execute", new=AsyncMock(return_value=runner.ExecutionResult(True, ai_result))),
            patch.object(runner, "write_to_sheet", return_value="Google Sheets updated successfully") as write,
        ):
            result = await self.run_flow(
                [("hook", "webhook", {"method": "POST", "webhook_payload": lead}),
                 ("ai", "gpt", {"prompt": "Score the lead"}), ("sh", "google_sheets", {"range": ""})],
                [("hook", "ai"), ("ai", "sh")],
            )
        self.assertWorked(result, "sh")
        self.assertTrue(write.call_args.kwargs["lead_log"])
        self.assertEqual(write.call_args.kwargs["values"], [
            ["Name", "Email", "Company", "Interest", "Score", "Reasoning"],
            ["Alex Taylor", "alex@example.test", "Example Co", "Team demo", 81, "Good fit."],
        ])

    async def test_webhook_payload_reaches_the_next_steps(self):
        results = await self.run_flow(
            [("hook", "webhook", {"method": "POST", "webhook_payload": {"name": "Ada", "email": "ada@example.test"}}), ("ai", "gpt", {"prompt": "Score this lead"})],
            [("hook", "ai")],
        )
        self.assertWorked(results)
        self.assertIn("ada@example.test", results["hook"])
        self.assertIn("ada@example.test", self.world.sent("api.groq.com", "chat/completions")[0][2]["messages"][0]["content"])

    async def test_running_a_webhook_workflow_does_not_call_its_own_trigger(self):
        trigger = f"{self.world.local_url}/webhook/trigger/n1"
        results = await self.run_flow([("hook", "webhook", {"method": "POST", "webhook_url": trigger})])
        self.assertFalse(str(results["hook"]).lower().startswith("error"), results)
        self.assertEqual(self.world.sent("local", "/webhook/trigger"), [])

    # ── AI and images ───────────────────────────────────────────────────────

    async def test_ai_step_uses_openai_for_an_openai_model(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "Hello", "model": "openai/gpt-4o"})])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("api.openai.com", "chat/completions")), 1)

    async def test_image_is_generated_with_the_users_own_key(self):
        results = await self.run_flow([("img", "image_generation", {"prompt": "A cream product photo", "provider": "openai", "size": "1024x1024", "quality": "standard"})])
        self.assertWorked(results)
        self.assertTrue(results["img"].startswith("Image generated: "))
        self.assertNotIn("OPENAI_API_KEY", os.environ, "a user's key must not be left in the server's environment")

    async def test_stability_credit_failure_skips_drive(self):
        import httpx
        response = httpx.Response(429, json={"name": "insufficient_balance", "message": "private billing details"})
        with patch.object(httpx.AsyncClient, "post", AsyncMock(return_value=response)) as post:
            results = await self.run_flow(
                [("img", "image_generation", {"prompt": "A logo", "provider": "stability"}),
                 ("up", "file_upload", {"name": "", "path": ""})], [("img", "up")])
        self.assertIn("insufficient credits", results["img"])
        self.assertNotIn("private billing", results["img"])
        self.assertTrue(results["up"].startswith("Skipped"))
        post.assert_awaited_once()

    async def test_stability_rate_limit(self):
        import httpx
        response = httpx.Response(429, json={"name": "rate_limit_exceeded"})
        with patch.object(httpx.AsyncClient, "post", AsyncMock(return_value=response)):
            results = await self.run_flow([("img", "image_generation", {"prompt": "A logo"})])
        self.assertIn("rate limit reached", results["img"])

    async def test_image_with_stability(self):
        results = await self.run_flow([("img", "image_generation", {"prompt": "A logo", "provider": "stability", "size": "1024x1024"})])
        self.assertWorked(results)
        self.assertNotIn("STABILITY_API_KEY", os.environ)

    async def test_agent_asks_only_for_workflow_fields(self):
        draft = {
            "nodes": [{"id": "n1", "type": "email", "position": {"x": 0, "y": 0}, "data": {"to": ""}}],
            "edges": [],
            "required_inputs": [
                {"node_id": "n1", "fields": [{"key": "to"}, {"key": "api_key"}, {"key": "webhook_url"}]},
                {"nodeId": "gone", "fields": [{"key": "subject"}]},
            ],
        }
        with patch.object(main, "run_gpt_node", AsyncMock(return_value=json.dumps(draft))):
            _, inputs = await main._generate_valid_workflow_with_retries("Send an email", "test", 1)
        self.assertEqual(len(inputs), 1)
        self.assertEqual(inputs[0]["nodeId"], "n1")
        self.assertEqual(inputs[0]["fields"], [{"key": "to"}])

    async def test_agent_image_connection_status(self):
        status = await main.get_user_api_keys(self.user_id)
        self.assertEqual(status["imageProviders"], {"stability": True, "gemini": True, "cloudflare": True})
        self.assertNotIn("sk-stability-test", str(status))
        self.assertNotIn("fake-google-key", str(status))
        await update_user(self.user_id, {"api_keys": {}})
        status = await main.get_user_api_keys(self.user_id)
        self.assertEqual(status["imageProviders"], {"stability": False, "gemini": False, "cloudflare": False})

    async def test_cloudflare_image_and_credentials(self):
        values = {"cloudflare_account_id": "b" * 32, "cloudflare_api_token": "new-test-token"}
        saved = await main.update_user_api_keys({"apiKeys": {k: {"key": v} for k, v in values.items()}}, self.user_id)
        self.assertNotIn("new-test-token", str(saved))
        self.assertNotIn("new-test-token", str(await main.get_user_api_keys(self.user_id)))
        self.assertTrue((await main.test_cloudflare_connection({}, self.user_id))["connected"])
        results = await self.run_flow([("img", "image_generation", {"prompt": "A boat", "provider": "cloudflare"})])
        self.assertWorked(results)
        calls = self.world.sent("api.cloudflare.com", "/ai/run/")
        self.assertEqual(len(calls), 1)
        self.assertIn("b" * 32 + "/ai/run/@cf/black-forest-labs/flux-1-schnell", calls[0][1])
        self.assertEqual(calls[0][2], {"prompt": "A boat", "steps": 4})

    async def test_cloudflare_missing_pair_and_quota(self):
        import httpx
        response = httpx.Response(429, text="private details")
        with patch.object(httpx.AsyncClient, "post", AsyncMock(return_value=response)) as post:
            steps = [("img", "image_generation", {"prompt": "A boat", "provider": "cloudflare"})]
            results = await self.run_flow(steps)
            self.assertIn("quota", results["img"])
            self.assertNotIn("private details", str(results))
            await update_user(self.user_id, {"api_keys": {"cloudflare_api_token": encrypt_api_key("only-token")}})
            with patch.dict(os.environ, {"ALLOW_SERVER_KEY_FALLBACK": "true", "CLOUDFLARE_ACCOUNT_ID": "c" * 32}):
                results = await self.run_flow(steps)
                self.assertIn("account ID", results["img"])
            post.assert_awaited_once()

    async def test_image_default_is_stability(self):
        results = await self.run_flow([("img", "image_generation", {"prompt": "A logo"})])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("api.stability.ai")), 1)

    async def test_image_with_gemini(self):
        results = await self.run_flow([("img", "image_generation", {
            "prompt": "A landscape", "provider": "gemini", "size": "1792x1024",
        })])
        self.assertWorked(results)
        self.assertIn("gemini_", results["img"])
        calls = self.world.sent("generativelanguage.googleapis.com", "gemini-3.1-flash-image:generateContent")
        config = calls[0][2]["generationConfig"]
        self.assertEqual(config["responseModalities"], ["IMAGE"])
        self.assertEqual(config["imageConfig"]["aspectRatio"], "16:9")

    async def test_image_then_drive_upload(self):
        results = await self.run_flow(
            [("img", "image_generation", {"prompt": "A logo", "provider": "openai"}), ("up", "file_upload", {"name": "", "path": ""})],
            [("img", "up")],
        )
        self.assertWorked(results)
        self.assertIn("drive.google.com", results["up"])

    # ── Messages ────────────────────────────────────────────────────────────

    async def test_email_without_recipient_goes_to_the_owner(self):
        results = await self.run_flow([("mail", "email", {"to": "", "subject": "", "body": "Hi"})])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("google-gmail", "send")), 1)

    async def test_discord_uses_the_address_typed_into_the_step(self):
        results = await self.run_flow([("d", "discord", {"message": "New lead", "webhook_url": f"{self.world.local_url}/discord-step", "username": "Bot"})])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("local", "/discord-step")), 1)

    async def test_discord_falls_back_to_the_saved_address(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("d", "discord", {"message": "", "webhook_url": ""})], [("ai", "d")])
        self.assertWorked(results)
        sent = self.world.sent("local", "/discord-saved")
        self.assertEqual(len(sent), 1)
        self.assertIn("Acme", json.dumps(sent[0][2]))

    async def test_slack_webhook(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("s", "slack", {"message": ""})], [("ai", "s")])
        self.assertWorked(results)
        self.assertIn("Acme", json.dumps(self.world.sent("local", "/slack-saved")[0][2]))

    async def test_whatsapp(self):
        results = await self.run_flow([("w", "whatsapp", {"to": "+919876543210", "message": "Hello"})])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("graph.facebook.com")), 1)

    async def test_social_post(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("p", "social_media", {"platform": "twitter", "content": ""})], [("ai", "p")])
        self.assertWorked(results)

    # ── Data and files ──────────────────────────────────────────────────────

    async def test_sheets_creates_a_sheet_and_appends_ai_fields(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("sh", "google_sheets", {"spreadsheet_id": "", "range": "Sheet1!A1", "values": []})], [("ai", "sh")])
        self.assertWorked(results)
        appended = self.world.sent("google-sheets", "values.append")
        self.assertEqual(len(appended), 1)
        self.assertIn("Acme Ltd", json.dumps(appended[0][2]))

    async def test_notion(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("n", "notion", {"database_id": "", "title": ""})], [("ai", "n")])
        self.assertWorked(results)
        self.assertIn("notion.so", results["n"])

    async def test_airtable(self):
        results = await self.run_flow([("ai", "gpt", {"prompt": "x"}), ("a", "airtable", {"base_id": "", "table_name": ""})], [("ai", "a")])
        self.assertWorked(results)

    async def test_document_parser_reads_a_text_file_for_the_ai(self):
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as handle:
            handle.write("Contract value: 4,000 USD. Renewal on 1 March.")
        self.addCleanup(os.remove, handle.name)
        results = await self.run_flow(
            [("doc", "document_parser", {"file_path": handle.name, "filename": "contract.txt"}), ("ai", "gpt", {"prompt": "Summarise"})],
            [("doc", "ai")],
        )
        self.assertWorked(results)
        self.assertIn("4,000 USD", self.world.sent("api.groq.com", "chat/completions")[0][2]["messages"][0]["content"])

    async def test_document_then_report_then_drive(self):
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as handle:
            handle.write("name,amount\nAcme,120\n")
        self.addCleanup(os.remove, handle.name)
        results = await self.run_flow(
            [("doc", "document_parser", {"file_path": handle.name}), ("rep", "report_generator", {"title": "Weekly", "content": "", "format": "pdf"}), ("up", "file_upload", {})],
            [("doc", "rep"), ("rep", "up")],
        )
        self.assertWorked(results)
        self.assertTrue(results["rep"].startswith("Report generated: "), results["rep"])

    async def test_api_request_sends_upstream_text(self):
        results = await self.run_flow(
            [("ai", "gpt", {"prompt": "x"}), ("api", "api_action", {"url": f"{self.world.local_url}/items", "method": "POST", "body": {"text": "{{upstream}}"}})],
            [("ai", "api")],
        )
        self.assertWorked(results)
        self.assertIn("Acme", self.world.sent("local", "/items")[0][2]["text"])

    async def test_api_request_that_fails_is_reported_as_an_error(self):
        results = await self.run_flow([("api", "api_action", {"url": f"{self.world.local_url}/fail500", "method": "GET"})])
        self.assertTrue(results["api"].startswith("Error"), results)

    async def test_delay(self):
        results = await self.run_flow([("w", "delay", {"duration": 1, "unit": "seconds"}), ("ai", "gpt", {"prompt": "x"})], [("w", "ai")])
        self.assertWorked(results)

    # ── Missing settings must fail loudly, not look done ────────────────────

    async def test_steps_without_their_service_connected_report_an_error(self):
        await update_user(self.user_id, {"api_keys": {"groq": encrypt_api_key("gsk_test")}})
        results = await self.run_flow([
            ("n", "notion", {}), ("a", "airtable", {}), ("s", "slack", {"message": "x"}),
            ("d", "discord", {"message": "x"}), ("m", "email", {"to": "a@example.test"}),
            ("w", "whatsapp", {"to": "+911234567890", "message": "x"}), ("api", "api_action", {"url": ""}),
        ])
        for step_id, text in results.items():
            self.assertTrue(str(text).startswith("Error"), f"{step_id}: {text}")


    async def test_legacy_node_types_and_gemini_execute(self):
        steps = [(key, key, {"model": "openai/gpt-oss-120b", "prompt": "Summarize"})
                 for key in ("claude", "llama", "mistral")]
        steps += [("gemini", "gemini", {"prompt": "Summarize"}),
                  ("integration", "integration", {"url": self.world.local_url + "/legacy"})]
        results = await self.run_flow(steps, [("gemini", "integration")])
        self.assertWorked(results)
        self.assertEqual(len(self.world.sent("api.groq.com", "chat/completions")), 3)
        self.assertEqual(len(self.world.sent("generativelanguage.googleapis.com", "generateContent")), 1)
        self.assertEqual(self.world.sent("local", "/legacy")[0][2]["payload"], AI_REPLY)

    async def test_schedule_cannot_be_uploaded_instead_of_a_file(self):
        for path in ("", "missing-autoflow-file.pdf"):
            result = await self.run_flow(
                [("schedule", "schedule", {}), ("drive", "file_upload", {"path": path}),
                 ("alert", "discord", {"message": "Uploaded"})],
                [("schedule", "drive"), ("drive", "alert")])
            self.assertTrue(result["drive"].startswith("Error:"), result)
            self.assertIsInstance(result["alert"], runner.SkipSignal)
        self.assertFalse(self.world.sent("google-drive", "files.create"))
        self.assertFalse(self.world.sent("local", "/discord-saved"))


class EveryTemplateTests(EveryStepTests):
    """Each template, exactly as the Templates page loads it, with only its blanks filled in."""

    def fill(self, template):
        nodes = []
        for raw in template["nodes"]:
            data = dict(raw["data"])
            if raw["type"] == "document_parser" and not data.get("file_path"):
                path = os.path.join(tempfile.gettempdir(), "autoflow-template-doc.txt")
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write("Invoice 77 from Acme. Total 300 USD. Due 1 Jan.")
                data["file_path"] = path
            if raw["type"] == "file_upload" and template["id"] == 8:
                with tempfile.NamedTemporaryFile("wb", delete=False, suffix=".txt") as file:
                    file.write(b"Quarterly archive")
                data["path"] = file.name
                self.addCleanup(os.remove, file.name)
            if raw["type"] == "google_sheets" and data.get("operation") == "read":
                data["spreadsheet_id"] = "source-sheet"
            if raw["type"] == "whatsapp" and not data.get("to"):
                data["to"] = "+919876543210"
            if raw["type"] == "api_action" and not data.get("url"):
                data["url"] = self.world.local_url + "/template-api"
            if raw["type"] == "social_media" and data.get("platform") == "linkedin":
                data["content"] = "Approved announcement"
            if raw["type"] == "webhook":
                data["webhook_payload"] = {"event": "test", "email": "lead@example.test"}
                if template["id"] == 13:
                    data["webhook_payload"].update(name="Ada", company="North", interest="Demo")
            nodes.append(Node(id=raw["id"], type=raw["type"], data=data))
        edges = [Edge(id=e["id"], source=e["source"], target=e["target"]) for e in template["edges"]]
        return nodes, edges

    async def test_every_template_runs_every_step(self):
        # Delay steps really wait; the template test does not need to
        sleep = patch.object(runner.asyncio, "sleep", AsyncMock())
        sleep.start()
        self.addCleanup(sleep.stop)
        failures = []
        for template in TEMPLATES:
            runner.PROCESSED_GMAIL_MESSAGE_IDS.clear()
            self.world.calls.clear()
            nodes, edges = self.fill(template)
            results = await runner.run_workflow_engine(nodes, edges, self.user_id)
            if "error" in results:
                failures.append(f"{template['title']}: {results['error']}")
                continue
            self.assertEqual(set(results), {node.id for node in nodes}, template["title"])
            for node in nodes:
                self.assertTrue(str(results[node.id] or "").strip(), (template["title"], node.id))
                self.assertNotIsInstance(results[node.id], runner.SkipSignal, template["title"])
                text = str(results.get(node.id))
                if text.lower().startswith(("error", "skipped")) or any(word in text.lower() for word in HOLLOW):
                    failures.append(f"{template['title']} / {node.data.get('label')} ({node.type}): {text[:160]}")
            self.check_deliveries(template, nodes)
        self.assertEqual(failures, [], "\n" + "\n".join(failures))


    def check_deliveries(self, template, nodes):
        destinations = {
            "google_sheets": ("google-sheets", "values.append"),
            "email": ("google-gmail", "messages.send"),
            "file_upload": ("google-drive", "files.create"),
            "discord": ("local", "/discord-saved"),
            "whatsapp": ("graph.facebook.com", "/messages"),
            "slack": ("local", "/slack-saved"),
            "notion": ("api.notion.com", "POST /v1/pages"),
            "airtable": ("api.airtable.com", "POST /v0/"),
            "api_action": ("local", "/template-api"),
        }
        for kind, destination in destinations.items():
            expected = sum(n.type == kind and n.data.get("operation") != "read" for n in nodes)
            deliveries = self.world.sent(*destination)
            if kind == "file_upload":
                # Drive creates both spreadsheets and uploaded files.
                deliveries = [call for call in deliveries if "media_body" in call[2]]
            self.assertEqual(len(deliveries), expected, (template["title"], kind))
        for platform, destination in (("twitter", ("x", "create_tweet")), ("linkedin", ("api.linkedin.com", "POST /v2/ugcPosts"))):
            expected = sum(n.type == "social_media" and n.data["platform"] == platform for n in nodes)
            self.assertEqual(len(self.world.sent(*destination)), expected, (template["title"], platform))
        if template["id"] == 23:
            fields = self.world.sent("api.airtable.com", "POST /v0/")[0][2]["fields"]
            self.assertEqual(fields["email"], "lead@example.test")
        if template["id"] == 25:
            payload = self.world.sent("local", "POST /template-api")[0][2]["payload"]
            self.assertIn("lead@example.test", payload)
        if template["id"] == 8:
            media = self.world.sent("google-drive", "files.create")[0][2]["media_body"]
            self.assertEqual(media.getbytes(0, media.size()), b"Quarterly archive")
        if template["id"] in (7, 18, 29):
            prompts = self.world.sent("api.groq.com", "chat/completions") + self.world.sent("api.openai.com", "chat/completions")
            self.assertIn("Revenue", prompts[0][2]["messages"][0]["content"])
        if template["id"] in (13, 15):
            rows = self.world.sent("google-sheets", "values.append")[0][2]["body"]["values"]
            if template["id"] == 13:
                self.assertEqual(rows[-1][:4], ["Ada", "lead@example.test", "North", "Demo"])
                alert = self.world.sent("local", "/discord-saved")[0][2]["embeds"][0]
                self.assertIn("North", alert["title"])
                self.assertIn("10/100", alert["description"])
            else:
                headings = self.world.sent("google-sheets", "values.update")[0][2]["body"]["values"][0]
                invoice = dict(zip(headings, rows[0]))
                self.assertEqual((invoice["Invoice Number"], invoice["Total"], invoice["Currency"]), ("77", 300, "USD"))
        if template["id"] == 16:
            post = self.world.sent("x", "create_tweet")[0][2]
            self.assertEqual(post["text"], AI_REPLY)
            self.assertEqual(post["media_ids"], [42])


# The template class inherits the per-step tests; run them only once
for _name in [n for n in vars(EveryStepTests) if n.startswith("test_")]:
    setattr(EveryTemplateTests, _name, None)


if __name__ == "__main__":
    unittest.main()
