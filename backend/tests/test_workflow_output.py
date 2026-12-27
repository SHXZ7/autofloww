import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from app.core import runner
from app import main
from app.core.workflow_output import discord_embeds, invoice_record, notion_blocks, notion_properties
from services import googlesheets
from tests.test_every_step import nodes_and_edges


class OutputTests(unittest.IsolatedAsyncioTestCase):
    async def run_graph(self, steps, links):
        nodes, edges = nodes_and_edges(steps, links)
        engine = runner.WorkflowEngine()
        graph = engine._build_graph(nodes, edges)
        manager = AsyncMock()
        manager.get_google_token_json.return_value = "{}"
        return await engine._execute_nodes(graph, engine._get_execution_order(graph), manager, "test")

    async def test_invalid_graph_rejected_before_any_schedule_or_delivery(self):
        base = [("s", "schedule", {}), ("d", "discord", {"message": "hello"})]
        for steps, links in [
            ([], []), (base + [base[0]], []), (base, [("s", "missing")]),
            (base, [("s", "d"), ("d", "s")]),
        ]:
            nodes, edges = nodes_and_edges(steps, links)
            payload = {"nodes": [n.model_dump() for n in nodes], "edges": [e.model_dump() for e in edges]}
            with self.assertRaises(main.HTTPException) as error:
                await main.run_workflow(payload, "graph-test")
            self.assertEqual(error.exception.status_code, 422)
            with patch.object(runner.WorkflowEngine, "_execute_nodes") as execute:
                result = await runner.run_workflow_engine(nodes, edges)
                self.assertIn("error", result)
                execute.assert_not_called()

    async def test_bad_trigger_configuration_does_not_register_partial_jobs(self):
        for kind, data in [("schedule", {"cron": "invalid"}), ("gmail_trigger", {"poll_interval": "bad"})]:
            payload = {"nodes": [{"id": "first", "type": "schedule"},
                                 {"id": "second", "type": kind, "data": data}], "edges": []}
            with patch.object(main.scheduler, "add_job") as add_job, self.assertRaises(main.HTTPException) as error:
                await main.run_workflow(payload, "graph-test")
            self.assertEqual(error.exception.status_code, 422)
            add_job.assert_not_called()

    async def test_arming_a_webhook_does_not_generate_a_fictitious_lead(self):
        with patch.object(runner, "run_gpt_node") as ai, patch.object(runner, "write_to_sheet") as write:
            result = await self.run_graph(
                [("form", "webhook", {}), ("ai", "gpt", {"output_format": "lead"}),
                 ("log", "google_sheets", {})], [("form", "ai"), ("ai", "log")])
        self.assertIsInstance(result["log"], runner.SkipSignal)
        ai.assert_not_called()
        write.assert_not_called()

    async def test_failed_write_blocks_only_dependent_actions(self):
        with (
            patch.object(runner, "write_to_sheet", return_value="Error: incorrect headers"),
            patch.object(runner, "run_email_node") as mail,
            patch.object(runner, "run_discord_node") as discord,
        ):
            result = await self.run_graph(
                [("write", "google_sheets", {"values": ["hello"]}), ("email", "email", {}),
                 ("alert", "discord", {}), ("other", "schedule", {})],
                [("write", "email"), ("email", "alert")])
        self.assertIsInstance(result["alert"], runner.SkipSignal)
        self.assertIn("write failed", result["alert"])
        self.assertTrue(result["other"].startswith("Schedule set"))
        mail.assert_not_called()
        discord.assert_not_called()

    async def test_invoice_reaches_each_destination_with_currency_and_review(self):
        data = {"vendor": "Acme", "invoice_number": "0017", "currency": "eur", "total": 108,
                "subtotal": 100, "tax": 7, "due_date": "2027-01-21"}
        with (
            patch.object(runner, "run_gpt_node", AsyncMock(return_value=json.dumps(data))),
            patch.object(runner, "write_to_sheet", return_value="Google Sheets updated successfully. Appended 1 row") as write,
            patch.object(runner, "run_email_node", AsyncMock(return_value="Email sent")) as email,
            patch.object(runner, "_blocked_url_reason", AsyncMock(return_value=None)),
            patch.object(runner, "run_discord_node", AsyncMock(return_value="Sent")) as discord,
        ):
            result = await self.run_graph(
                [("ai", "gpt", {"output_format": "invoice", "prompt": "Extract"}),
                 ("write", "google_sheets", {}), ("email", "email", {"to": "finance@example.test"}),
                 ("alert", "discord", {"message": "Finance update", "webhook_url": "https://example.test"})],
                [("ai", "write"), ("write", "email"), ("email", "alert")])
        self.assertEqual(result["alert"], "Sent", result)
        headers, row = write.call_args.kwargs["values"]
        self.assertEqual(row[headers.index("Total")], 108)
        self.assertEqual(row[headers.index("Invoice Number")], "0017")
        self.assertIn("Needs review", email.call_args.args[0]["subject"])
        payload = discord.call_args.args[0]
        self.assertIn("EUR", payload["embeds"][0]["description"])
        self.assertIn("differs", payload["embeds"][0]["description"])
        self.assertIn("Appended", payload["embeds"][1]["description"])
        self.assertEqual(json.dumps(payload).count("Finance update"), 1)

    async def test_invalid_model_outputs_do_not_reach_sheets(self):
        for kind, value in [("lead", '{"score":125}'), ("invoice", "No invoice here")]:
            with (patch.object(runner, "run_gpt_node", AsyncMock(return_value=value)),
                  patch.object(runner, "write_to_sheet") as write):
                result = await self.run_graph(
                    [("ai", "gpt", {"output_format": kind}), ("write", "google_sheets", {})],
                    [("ai", "write")])
                self.assertTrue(result["ai"].startswith("Error:"), result)
                write.assert_not_called()

    def test_notion_types_and_long_body(self):
        record = invoice_record({"vendor": "Acme", "invoice_number": "007", "total": 0,
                                 "due_date": "2027-02-03", "line_items": ["x" * 4200]})
        self.assertEqual(record["status"], "Needs review")
        schema = {"Total": {"type": "number"}, "Due date": {"type": "date"}, "Name": {"type": "title"}}
        self.assertEqual(notion_properties(schema, record),
                         {"Total": {"number": 0}, "Due date": {"date": {"start": "2027-02-03"}}})
        blocks = notion_blocks(record, "")
        self.assertEqual(sum(span["text"]["content"].count("x") for block in blocks
                             for span in block["paragraph"]["rich_text"]), 4200)

    async def test_duplicate_sheet_receipt_skips_alert(self):
        with (patch.object(runner, "write_to_sheet", return_value="Google Sheets: No new rows appended"),
              patch.object(runner, "run_discord_node") as send):
            result = await self.run_graph(
                [("write", "google_sheets", {"values": ["existing"]}), ("alert", "discord", {})],
                [("write", "alert")])
        self.assertIsInstance(result["alert"], runner.SkipSignal)
        send.assert_not_called()

    async def test_lead_alert_uses_submitted_company_and_omits_email(self):
        form = {"name": "Ada", "company": "North", "email": "ada@example.test", "interest": "Demo"}
        response = {"company": "Invented", "score": 84, "qualification": "Qualified",
                    "reasoning": "Requested a demo", "next_action": "Offer a demo"}
        with (
            patch.object(runner, "run_gpt_node", AsyncMock(return_value=json.dumps(response))),
            patch.object(runner, "write_to_sheet", return_value="Google Sheets updated successfully") as write,
            patch.object(runner, "_blocked_url_reason", AsyncMock(return_value=None)),
            patch.object(runner, "run_discord_node", AsyncMock(return_value="Sent")) as send,
        ):
            result = await self.run_graph(
                [("form", "webhook", {"webhook_payload": form}), ("ai", "gpt", {"output_format": "lead"}),
                 ("log", "google_sheets", {}), ("alert", "discord", {"webhook_url": "https://example.test"})],
                [("form", "ai"), ("ai", "log"), ("log", "alert")])
        self.assertEqual(result["alert"], "Sent", result)
        self.assertEqual(write.call_args.kwargs["values"][1][1], form["email"])
        alert = json.dumps(send.call_args.args[0]["embeds"])
        for text in ("North", "84/100", "Qualified", "Offer a demo"):
            self.assertIn(text, alert)
        self.assertNotIn(form["email"], alert)
        self.assertNotIn("Invented", alert)

    def test_discord_limits(self):
        embeds = discord_embeds([("Title" * 100, "x" * 7000, 1)] * 12)
        self.assertLessEqual(sum(len(e["title"]) + len(e["description"]) for e in embeds), 6000)
        self.assertTrue(all(len(e["description"]) <= 4096 for e in embeds))

    def test_sheet_reads_no_writes_and_reordered_append(self):
        api = MagicMock()
        calls = api.spreadsheets().values()
        get = calls.get.return_value.execute
        with (patch.object(googlesheets, "build", return_value=api),
              patch.object(googlesheets.Credentials, "from_authorized_user_info")):
            get.return_value = {"values": []}
            self.assertTrue(googlesheets.read_from_sheet("id", "Metrics!A:Z", "{}").startswith("Error:"))
            get.return_value = {"values": [["Total", "Vendor"], ["25", "Example"]]}
            self.assertIn("Example", googlesheets.read_from_sheet("id", "Metrics!A:Z", "{}"))
            calls.append.assert_not_called()
            calls.update.assert_not_called()
            rows = [["Vendor", "Total"], ["Example", 25], ["=literal", 34]]
            calls.append.return_value.execute.return_value = {"updates": {"updatedRows": 1}}
            googlesheets.write_to_sheet("id", None, rows, "{}", structured=True)
            self.assertEqual(calls.append.call_args.kwargs["body"]["values"], [[34, "=literal"]])
            self.assertEqual(calls.append.call_args.kwargs["valueInputOption"], "RAW")
            result = googlesheets.write_to_sheet("id", None, [["Bad"], ["data"]], "{}", structured=True)
            self.assertTrue(result.startswith("Error:"))
            calls.append.assert_called_once()
