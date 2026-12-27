from datetime import datetime, timezone
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from app import main
from app.core.runner import SkipSignal


class GmailActivityTests(unittest.IsolatedAsyncioTestCase):
    user = "test-user"
    nodes = [
        {"id": "gmail", "type": "gmail_trigger", "data": {"query": "subject:invoice"}},
        {"id": "sheet", "type": "google_sheets", "data": {}},
        {"id": "discord", "type": "discord", "data": {}},
    ]
    edges = [
        {"id": "e1", "source": "gmail", "target": "sheet"},
        {"id": "e2", "source": "sheet", "target": "discord"},
    ]
    event = {"message_id": "invoice-1", "is_unread": True, "subject": "Invoice QA"}

    async def asyncSetUp(self):
        self.activity = {}
        self.jobs = {}
        self.gmail = AsyncMock()
        self.engine = AsyncMock()
        self.history = AsyncMock()
        manager = MagicMock()
        manager.get_gmail_token_json = AsyncMock(return_value="test-token")
        mocks = patch.multiple(
            main, active_workflow_runs=self.activity, trigger_workflows=self.jobs,
            gmail_trigger_state={}, scheduler=MagicMock(), fetch_latest_email_event=self.gmail,
            get_user_api_manager=AsyncMock(return_value=manager), run_workflow_engine=self.engine,
            _record_run=self.history,
        )
        mocks.start()
        self.addCleanup(mocks.stop)

    async def test_restore_listener_status_without_delivery(self):
        key = "a" * 32
        database = MagicMock()
        database.webhook_triggers.find.return_value.__aiter__.return_value = [
            {"_id": key, "user_id": self.user, "workflow_id": "saved", "node_id": "hook",
             "flow": {"nodes": [], "edges": []}},
        ]
        with patch.object(main, "get_database", return_value=database), patch.object(main, "webhook_triggers", {}):
            self.assertEqual(await main._restore_saved_webhooks(), 1)
            self.assertTrue((await main.get_workflow_status("saved", self.user))["is_active"])
            self.assertFalse((await main.get_workflow_status("saved", "another"))["is_active"])
            self.engine.assert_not_awaited()

    async def test_webhook_and_schedule_publish_destinations(self):
        flow = main.Workflow(nodes=self.nodes, edges=self.edges, workflow_id="saved")
        key = main._active_run_key(self.user, "saved")
        self.activity[key] = {"is_active": True, "status": "active"}
        for source, nodes in [("webhook", flow.nodes), ("schedule", None)]:
            self.engine.return_value = {"sheet": "Google Sheets updated successfully. Appended 1 row(s) to spreadsheet: https://docs.google.com/spreadsheets/d/example"}
            await main._run_automatically(self.user, flow, nodes)
            status = await main.get_workflow_status("saved", self.user)
            self.assertEqual(status["last_run"]["source"], source)
            self.assertEqual(status["last_run"]["results"], self.engine.return_value)

    async def test_background_run_is_visible_and_empty_poll_preserves_it(self):
        workflow_id = "current_canvas"
        key = main._active_run_key(self.user, workflow_id)
        job = main._job_id("gmail", self.user, workflow_id, "gmail")
        self.activity[key] = {"is_active": True, "status": "active"}
        self.jobs[job] = main._validate_workflow_payload({"nodes": self.nodes, "edges": self.edges})
        self.gmail.side_effect = [self.event, self.event, RuntimeError("Google unavailable")]
        self.engine.return_value = {
            "gmail": "Gmail trigger fired.",
            "sheet": "Google Sheets updated successfully. Appended 1 row(s)",
            "discord": "Discord message sent successfully",
        }

        await main._run_gmail_listener_once(job, "gmail", self.user)
        data = await main.get_workflow_status(workflow_id, self.user)
        self.assertEqual(data["gmail_check"]["status"], "found")
        self.assertEqual(data["last_run"]["subject"], "Invoice QA")
        self.assertEqual(data["last_run"]["source"], "gmail")
        self.assertEqual(data["last_run"]["results"], self.engine.return_value)
        for expected in ("no_new", "error"):
            await main._run_gmail_listener_once(job, "gmail", self.user)
            fresh = await main.get_workflow_status(workflow_id, self.user)
            self.assertEqual(fresh["gmail_check"]["status"], expected)
            self.assertGreaterEqual(fresh["gmail_check"]["at"], data["gmail_check"]["at"])
            self.assertEqual(fresh["last_run"], data["last_run"])
        self.engine.assert_awaited_once()
        self.history.assert_awaited_once()
        other = await main.get_workflow_status(workflow_id, "other-user")
        self.assertIsNone(other["last_run"])

    async def test_restarting_and_checking_duplicate_does_not_replace_previous_run(self):
        previous = {"at": 123, "results": {"sheet": "Appended 1 row"}, "source": "gmail"}
        key = main._active_run_key(self.user, None)
        self.activity[key] = {"is_active": False, "last_run": previous, "canvas_activity_id": "canvas"}
        self.gmail.return_value = self.event
        self.engine.return_value = {node["id"]: SkipSignal("Skipped: no new mail") for node in self.nodes}
        response = await main.run_workflow({"nodes": self.nodes, "edges": self.edges, "canvas_activity_id": "canvas"}, self.user)
        self.assertIsNone(response["last_run"])
        self.assertEqual(response["gmail_check"]["status"], "no_new")
        self.assertEqual(self.activity[key]["last_run"], previous)
        self.history.assert_not_awaited()

    async def test_first_check_after_server_restart_restores_past_invoice(self):
        self.gmail.return_value = self.event
        self.engine.return_value = {node["id"]: SkipSignal("Skipped: no new mail") for node in self.nodes}
        results = {
            "gmail": "Gmail trigger fired.\nFrom: test@example.test\nSubject: Invoice QA\nMessage ID: invoice-1",
            "sheet": "Appended 1 row",
        }
        record = {"workflow_id": None, "nodes": self.nodes, "edges": self.edges, "result": results,
                  "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc)}
        with patch.object(main, "get_execution_history", new=AsyncMock(return_value=[record])):
            response = await main.run_workflow({"nodes": self.nodes, "edges": self.edges, "canvas_activity_id": "canvas"}, self.user)
        self.assertIsNone(response["last_run"])
        self.assertNotIn("trigger_payload", self.engine.await_args.args[0][0].data)
        self.assertEqual(response["gmail_check"]["status"], "no_new")
        state = await main.get_workflow_status("current_canvas", self.user)
        self.assertEqual(state["last_run"]["results"], results)
        self.assertEqual(state["last_run"]["subject"], "Invoice QA")
        self.history.assert_not_awaited()
