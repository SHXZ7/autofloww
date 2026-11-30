"""Regression tests for result handling, skipping, model routing, schedules and access control.

Nothing here talks to a real service or database.
"""
import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from bson import ObjectId

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import main
from app.core import runner
from app.database import connection, workflow_operations
from app.models.workflow import Edge, Node
from services import gpt


def make_context(node_type, data=None, input_data=None, user_id=None):
    node = Node(id="n_test", type=node_type, data={"label": "Test", **(data or {})})
    return runner.NodeExecutionContext(node, input_data or {}, None, user_id)


class ResultHandlingTests(unittest.IsolatedAsyncioTestCase):

    async def test_failed_node_result_starts_with_error(self):
        failure = runner.ExecutionResult(False, None, "Notion API error (401): unauthorized")
        with patch.object(runner.NotionNodeExecutor, "execute", AsyncMock(return_value=failure)):
            result = await runner.WorkflowEngine()._execute_single_node(make_context("notion"))
        self.assertEqual(result, "Error: Notion API error (401): unauthorized")

    async def test_email_recipient_defaults_to_account_email(self):
        user = AsyncMock(return_value={"email": "owner@example.com"})
        with patch.object(runner, "get_user_by_id", user):
            data = await runner.EmailNodeExecutor()._build_email_data(
                make_context("email", user_id="u1")
            )
        self.assertEqual(data["to"], "owner@example.com")


class SkipTests(unittest.IsolatedAsyncioTestCase):

    async def run_two_nodes(self, first_result):
        engine = runner.WorkflowEngine()
        nodes = [Node(id="a", type="gpt", data={}), Node(id="b", type="gpt", data={})]
        graph = engine._build_graph(nodes, [Edge(id="e", source="a", target="b")])
        with patch.object(engine, "_execute_single_node", AsyncMock(side_effect=[first_result, "ran"])):
            return await engine._execute_nodes(graph, ["a", "b"], None, None)

    async def test_ordinary_text_does_not_skip_the_next_node(self):
        for text in ("Your payment was already processed.", "There is no new email policy.", "Skipped: lunch"):
            results = await self.run_two_nodes(text)
            self.assertEqual(results["b"], "ran", text)

    async def test_idle_gmail_trigger_skips_downstream_nodes(self):
        idle = await runner.WorkflowEngine()._execute_gmail_trigger_node(make_context("gmail_trigger"))
        results = await self.run_two_nodes(idle)
        self.assertIsInstance(results["b"], runner.SkipSignal)


class AccessTests(unittest.IsolatedAsyncioTestCase):

    async def test_server_keys_are_withheld_when_user_keys_are_required(self):
        with patch.dict(os.environ, {"ALLOW_SERVER_KEY_FALLBACK": "false", "NOTION_API_KEY": "server"}):
            self.assertIsNone(runner._server_key("NOTION_API_KEY"))
        with patch.dict(os.environ, {"ALLOW_SERVER_KEY_FALLBACK": "true", "NOTION_API_KEY": "server"}):
            self.assertEqual(runner._server_key("NOTION_API_KEY"), "server")

    async def test_internal_addresses_are_blocked(self):
        with patch.dict(os.environ, {"ALLOW_PRIVATE_API_TARGETS": "false"}):
            for url in (
                "http://127.0.0.1:8000/x", "http://localhost/x", "http://10.0.0.5/x",
                "http://169.254.169.254/latest/meta-data", "http://[::1]/x", "file:///etc/passwd",
            ):
                result = await runner.ApiActionNodeExecutor().execute(
                    make_context("api_action", {"url": url, "method": "GET"})
                )
                self.assertFalse(result.success, url)
            self.assertIsNone(await runner._blocked_url_reason("https://8.8.8.8/"))

    async def test_upstream_text_with_quotes_and_newlines_is_substituted(self):
        body = {"a": "{{upstream}}", "b": [{"c": "got: {{upstream}}"}]}
        filled = runner._fill_upstream(body, 'line "one"\nline two')
        self.assertEqual(filled["b"][0]["c"], 'got: line "one"\nline two')

    def test_database_password_is_not_logged(self):
        text = connection._redact("failed: mongodb+srv://name:secret@host.example.net/db")
        self.assertEqual(text, "failed: mongodb+srv://***@host.example.net/db")


class ModelRoutingTests(unittest.IsolatedAsyncioTestCase):

    async def call(self, model, **keys):
        sent = {}

        async def fake_post(client, url, headers=None, json=None):
            sent.update(url=url, model=json["model"], key=headers["Authorization"])
            return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

        with patch.object(httpx.AsyncClient, "post", fake_post), \
             patch.object(gpt, "_live_groq_model_ids", AsyncMock(return_value={"vendor/new-model"})):
            await gpt.run_gpt_node("hi", model, allow_server_keys=False, **keys)
        return sent

    async def test_openai_model_runs_on_openai_when_a_key_exists(self):
        sent = await self.call("openai/gpt-4o", groq_api_key="g", openai_api_key="o")
        self.assertEqual((sent["url"], sent["model"], sent["key"]), (gpt.OPENAI_API_URL, "gpt-4o", "Bearer o"))

    async def test_openai_model_falls_back_to_groq_without_a_key(self):
        sent = await self.call("openai/gpt-4o", groq_api_key="g")
        self.assertEqual((sent["url"], sent["model"]), (gpt.GROQ_API_URL, "openai/gpt-oss-120b"))

    async def test_selected_groq_models_are_used_as_is(self):
        for model in ("allam-2-7b", "openai/gpt-oss-20b", "vendor/new-model"):
            self.assertEqual((await self.call(model, groq_api_key="g"))["model"], model)

    async def test_retired_model_names_are_mapped(self):
        sent = await self.call("llama-3.3-70b-versatile", groq_api_key="g")
        self.assertEqual(sent["model"], "openai/gpt-oss-120b")

    async def test_user_key_is_not_written_to_the_environment(self):
        manager = AsyncMock()
        manager.get_groq_key.return_value = "user-key"
        context = make_context("gpt", {"prompt": "hi"})
        context.api_manager = manager
        with patch.dict(os.environ, {}, clear=False), \
             patch.object(runner, "run_gpt_node", AsyncMock(return_value="ok")) as call:
            os.environ.pop("GROQ_API_KEY", None)
            await runner.AINodeExecutor().execute(context)
            self.assertNotIn("GROQ_API_KEY", os.environ)
        self.assertEqual(call.await_args.kwargs["groq_api_key"], "user-key")


class OwnershipTests(unittest.IsolatedAsyncioTestCase):
    OWNER = "user-a"
    OTHER = "user-b"
    CHANGE = {"nodes": [{"id": "new", "type": "gpt", "data": {}}], "edges": []}

    async def asyncSetUp(self):
        for attribute in ("client", "database", "in_memory_mode"):
            patcher = patch.object(connection.db, attribute, getattr(connection.db, attribute))
            patcher.start()
            self.addCleanup(patcher.stop)
        await connection.use_in_memory_mode()
        self.database = connection.get_database()
        await self.database.workflows.insert_one(
            {"_id": "wf1", "user_id": self.OWNER, "nodes": [], "edges": [], "is_active": True}
        )
        for run_id, user_id in (("run-a", self.OWNER), ("run-b", self.OTHER)):
            await self.database.workflow_executions.insert_one(
                {"_id": run_id, "user_id": user_id, "workflow_id": "wf1"}
            )

    async def stored(self):
        return await self.database.workflows.find_one({"_id": "wf1"})

    async def history(self):
        return sorted(self.database.workflow_executions.data)

    async def test_another_user_cannot_overwrite_a_workflow(self):
        response = await main.update_user_workflow("wf1", self.CHANGE, self.OTHER)
        self.assertIn("error", response)
        self.assertEqual((await self.stored())["nodes"], [])

    async def test_owner_can_update_a_workflow(self):
        response = await main.update_user_workflow("wf1", self.CHANGE, self.OWNER)
        self.assertIn("message", response)
        self.assertEqual((await self.stored())["nodes"][0]["id"], "new")

    async def test_update_renames_only_when_a_name_is_sent(self):
        await main.update_user_workflow("wf1", {**self.CHANGE, "name": "Renamed"}, self.OWNER)
        self.assertEqual((await self.stored())["name"], "Renamed")
        await main.update_user_workflow("wf1", self.CHANGE, self.OWNER)
        self.assertEqual((await self.stored())["name"], "Renamed")

    async def test_another_user_cannot_rename_a_workflow(self):
        await main.update_user_workflow("wf1", {**self.CHANGE, "name": "Taken"}, self.OTHER)
        self.assertNotIn("name", await self.stored())

    async def test_another_user_cannot_delete_a_workflow_or_its_history(self):
        for delete in (main.delete_user_workflow, main.permanently_delete_workflow):
            self.assertIn("error", await delete("wf1", self.OTHER))
        self.assertTrue((await self.stored())["is_active"])
        self.assertEqual(await self.history(), ["run-a", "run-b"])

    async def test_permanent_delete_removes_only_the_owners_records(self):
        self.assertIn("message", await main.permanently_delete_workflow("wf1", self.OWNER))
        self.assertIsNone(await self.stored())
        self.assertEqual(await self.history(), ["run-b"])

    async def test_mongodb_update_is_filtered_by_owner(self):
        workflow_id, user_id = "a" * 24, "b" * 24
        database = AsyncMock()
        database.workflows.update_one.return_value.modified_count = 1
        with patch.object(connection.db, "in_memory_mode", False), \
             patch.object(workflow_operations, "get_database", return_value=database):
            await workflow_operations.update_workflow(workflow_id, user_id, [], [])
        query = database.workflows.update_one.await_args.args[0]
        self.assertEqual(query, {"_id": ObjectId(workflow_id), "user_id": ObjectId(user_id)})


class ScheduleTests(unittest.IsolatedAsyncioTestCase):
    USER_A = "user-a"
    USER_B = "user-b"
    YEARLY = "0 0 1 1 *"

    async def asyncSetUp(self):
        # Fresh in-memory database for every test
        for attribute in ("client", "database", "in_memory_mode"):
            patcher = patch.object(connection.db, attribute, getattr(connection.db, attribute))
            patcher.start()
            self.addCleanup(patcher.stop)
        await connection.use_in_memory_mode()
        engine = patch.object(main, "run_workflow_engine", AsyncMock(return_value={"n1": "ok"}))
        engine.start()
        self.addCleanup(engine.stop)
        self.addCleanup(self.reset_scheduler)

    def reset_scheduler(self):
        main.scheduler.remove_all_jobs()
        main.trigger_workflows.clear()
        main.active_workflow_runs.clear()

    def flow(self, workflow_id=None):
        return {
            "workflow_id": workflow_id,
            "nodes": [{"id": "n1", "type": "schedule", "data": {"cron": self.YEARLY}}],
            "edges": [],
        }

    async def test_same_node_id_does_not_collide(self):
        await main.run_workflow(self.flow(), self.USER_A)
        await main.run_workflow(self.flow(), self.USER_B)
        await main.run_workflow(self.flow("wf2"), self.USER_A)
        self.assertEqual(len(main.scheduler.get_jobs()), 3)

    async def test_running_schedule_cannot_be_started_twice(self):
        await main.run_workflow(self.flow("wf1"), self.USER_A)
        main.active_workflow_runs.clear()  # the live job alone must block it
        response = await main.run_workflow(self.flow("wf1"), self.USER_A)
        self.assertEqual(response.status_code, 409)

    async def test_users_only_see_and_stop_their_own_schedules(self):
        await main.run_workflow(self.flow(), self.USER_A)
        self.assertEqual((await main.list_scheduled_workflows(self.USER_B))["count"], 0)
        self.assertIn("error", await main.stop_schedule("scheduled_n1", None, self.USER_B))
        self.assertEqual(len(main.scheduler.get_jobs()), 1)

    async def test_stopping_a_schedule_allows_a_new_run(self):
        await main.run_workflow(self.flow(), self.USER_A)
        stopped = await main.stop_schedule("scheduled_n1", "current_canvas", self.USER_A)
        self.assertIn("message", stopped)
        again = await main.run_workflow(self.flow(), self.USER_A)
        self.assertEqual(again["status"], "active")

    async def test_cancel_leaves_other_workflows_running(self):
        await main.run_workflow(self.flow("wf1"), self.USER_A)
        await main.run_workflow(self.flow(), self.USER_A)
        await main.cancel_workflow_run("current_canvas", self.USER_A)
        self.assertEqual([wf for _, _, wf, _ in main._user_jobs(self.USER_A)], ["wf1"])

    async def test_saved_workflow_status_is_persisted_for_its_owner_only(self):
        workflows = connection.get_database().workflows
        await workflows.insert_one({"_id": "wf1", "user_id": self.USER_A, "status": "idle"})
        await main.run_workflow(self.flow("wf1"), self.USER_A)
        self.assertEqual((await workflows.find_one({"_id": "wf1"}))["status"], "active")
        await main.cancel_workflow_run("wf1", self.USER_B)
        self.assertEqual((await workflows.find_one({"_id": "wf1"}))["status"], "active")
        await main.cancel_workflow_run("wf1", self.USER_A)
        self.assertEqual((await workflows.find_one({"_id": "wf1"}))["status"], "idle")

    async def test_schedule_endpoints_require_login(self):
        transport = httpx.ASGITransport(app=main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            for method, path in (
                ("GET", "/schedule/list"),
                ("POST", "/schedule/stop/scheduled_n1"),
                ("POST", "/schedule?workflow_id=x&cron=*"),
            ):
                response = await client.request(method, path)
                self.assertIn(response.status_code, (401, 403), path)


if __name__ == "__main__":
    unittest.main()
