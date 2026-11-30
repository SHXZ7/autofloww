import os
import sys
import json
import asyncio
import unittest
from unittest.mock import patch

# Ensure backend root is on sys.path
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.models.workflow import Node, Edge, Workflow, ALLOWED_NODES
from app.prompts.workflow_prompt import ALLOWED_GENERATION_NODE_TYPES, NODE_DATA_FIELDS
from app.core.runner import (
    NodeExecutorFactory,
    NodeExecutionContext,
    ExecutionResult,
    NotionNodeExecutor,
    SlackNodeExecutor,
    AirtableNodeExecutor,
    ApiActionNodeExecutor,
)
from app.main import (
    _validate_workflow_payload,
    _validate_generated_workflow_rules,
    _extract_json_from_llm_output,
)


class TestUniversalIntegrations(unittest.TestCase):
    """Test suite for Universal Integrations (Notion, Slack, Airtable, API Action)."""

    def setUp(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)
        # Never pick up server credentials, so no test can post to a live service
        env = patch.dict(os.environ, {"ALLOW_SERVER_KEY_FALLBACK": "false"})
        env.start()
        self.addCleanup(env.stop)

    def tearDown(self):
        self.loop.close()

    # ─────────────────────────────────────────────────────────────
    # 1. ALLOWED NODES & SCHEMA VALIDATION TESTS
    # ─────────────────────────────────────────────────────────────

    def test_allowed_nodes_contain_universal_services(self):
        """Verify that all universal service types are recognized in the model schema."""
        for service in ["notion", "slack", "airtable", "api_action", "integration"]:
            self.assertIn(service, ALLOWED_NODES, f"Missing {service} in ALLOWED_NODES")
            self.assertIn(service, ALLOWED_GENERATION_NODE_TYPES, f"Missing {service} in ALLOWED_GENERATION_NODE_TYPES")

    def test_notion_node_creation(self):
        """Verify Notion node instantiates with expected schema."""
        node = Node(
            id="n_notion_1",
            type="notion",
            position={"x": 100, "y": 100},
            data={"label": "Notion Node", "database_id": "db_12345", "title": "Customer Note"}
        )
        self.assertEqual(node.type, "notion")
        self.assertEqual(node.data["database_id"], "db_12345")

    def test_slack_node_creation(self):
        """Verify Slack node instantiates with expected schema."""
        node = Node(
            id="n_slack_1",
            type="slack",
            position={"x": 350, "y": 100},
            data={"label": "Slack Node", "webhook_url": "https://hooks.slack.com/services/T/B/X", "message": "Alert"}
        )
        self.assertEqual(node.type, "slack")
        self.assertEqual(node.data["webhook_url"], "https://hooks.slack.com/services/T/B/X")

    def test_airtable_node_creation(self):
        """Verify Airtable node instantiates with expected schema."""
        node = Node(
            id="n_airtable_1",
            type="airtable",
            position={"x": 600, "y": 100},
            data={"label": "Airtable Node", "base_id": "app12345", "table_name": "Invoices"}
        )
        self.assertEqual(node.type, "airtable")
        self.assertEqual(node.data["base_id"], "app12345")

    def test_api_action_node_creation(self):
        """Verify universal API Action node instantiates with expected schema."""
        node = Node(
            id="n_api_1",
            type="api_action",
            position={"x": 850, "y": 100},
            data={"label": "API Action Node", "url": "https://api.stripe.com/v1/charges", "method": "GET"}
        )
        self.assertEqual(node.type, "api_action")
        self.assertEqual(node.data["method"], "GET")

    # ─────────────────────────────────────────────────────────────
    # 2. WORKFLOW ENGINE VALIDATION RULES
    # ─────────────────────────────────────────────────────────────

    def test_connected_universal_workflow_validation(self):
        """Verify a multi-node workflow connecting Gmail -> AI -> Notion -> Slack passes generation validation."""
        workflow_data = {
            "nodes": [
                {"id": "n1", "type": "gmail_trigger", "position": {"x": 100, "y": 100}, "data": {"label": "Gmail Trigger", "query": "label:invoices"}},
                {"id": "n2", "type": "gpt", "position": {"x": 350, "y": 100}, "data": {"label": "GPT Node", "model": "openai/gpt-oss-120b", "prompt": "Extract JSON"}},
                {"id": "n3", "type": "notion", "position": {"x": 600, "y": 100}, "data": {"label": "Notion Node", "database_id": "d123", "title": "New Invoice"}},
                {"id": "n4", "type": "slack", "position": {"x": 850, "y": 100}, "data": {"label": "Slack Node", "webhook_url": "https://hooks.slack.com/123", "message": "Synced"}},
            ],
            "edges": [
                {"id": "e_n1_n2", "source": "n1", "target": "n2"},
                {"id": "e_n2_n3", "source": "n2", "target": "n3"},
                {"id": "e_n3_n4", "source": "n3", "target": "n4"},
            ]
        }
        wf = _validate_workflow_payload(workflow_data)
        _validate_generated_workflow_rules(wf)
        self.assertEqual(len(wf.nodes), 4)
        self.assertEqual(len(wf.edges), 3)

    # ─────────────────────────────────────────────────────────────
    # 3. EXECUTOR FACTORY CREATION TESTS
    # ─────────────────────────────────────────────────────────────

    def test_executor_factory_returns_correct_instances(self):
        """Verify NodeExecutorFactory creates correct instance classes for all universal nodes."""
        self.assertIsInstance(NodeExecutorFactory.create_executor("notion"), NotionNodeExecutor)
        self.assertIsInstance(NodeExecutorFactory.create_executor("slack"), SlackNodeExecutor)
        self.assertIsInstance(NodeExecutorFactory.create_executor("airtable"), AirtableNodeExecutor)
        self.assertIsInstance(NodeExecutorFactory.create_executor("api_action"), ApiActionNodeExecutor)
        self.assertIsInstance(NodeExecutorFactory.create_executor("integration"), ApiActionNodeExecutor)

    # ─────────────────────────────────────────────────────────────
    # 4. EXECUTOR RUNTIME & LOGIC TESTS
    # ─────────────────────────────────────────────────────────────

    def test_notion_without_a_token_reports_an_error(self):
        """Without a Notion token nothing is created, and the run must say so rather than look done."""
        node = Node(
            id="n_notion",
            type="notion",
            data={
                "label": "Notion Node",
                "database_id": "https://www.notion.so/myworkspace/8a5e1234567890abcdef1234567890ab?v=xyz",
                "title": "Meeting Notes",
            }
        )
        context = NodeExecutionContext(
            node=node,
            input_data={"n_upstream": "Action items: Send report by 5 PM"},
            api_manager=None,
        )
        executor = NotionNodeExecutor()
        result = self.loop.run_until_complete(executor.execute(context))

        self.assertFalse(result.success)
        self.assertIn("Notion is not connected", result.error_message)

    def test_slack_without_a_webhook_or_token_reports_an_error(self):
        """Without a Slack webhook or token nothing is posted, and the run must say so."""
        node = Node(
            id="n_slack",
            type="slack",
            data={"label": "Slack Node"}  # No explicit message or webhook
        )
        context = NodeExecutionContext(
            node=node,
            input_data={"n_ai": "Summary: 3 critical tasks completed today."},
            api_manager=None,
        )
        executor = SlackNodeExecutor()
        result = self.loop.run_until_complete(executor.execute(context))

        self.assertFalse(result.success)
        self.assertIn("Slack is not connected", result.error_message)

    def test_airtable_without_a_token_reports_an_error(self):
        """Without an Airtable token nothing is created, and the run must say so."""
        node = Node(
            id="n_airtable",
            type="airtable",
            data={"label": "Airtable Node", "base_id": "appTestBase", "table_name": "Feedback"}
        )
        context = NodeExecutionContext(
            node=node,
            input_data={"n_ai": "Great customer feedback received."},
            api_manager=None,
        )
        executor = AirtableNodeExecutor()
        result = self.loop.run_until_complete(executor.execute(context))

        self.assertFalse(result.success)
        self.assertIn("Airtable is not connected", result.error_message)

    def test_api_action_without_an_address_reports_an_error(self):
        """An API step with no address cannot do anything, and the run must say so."""
        node = Node(
            id="n_api",
            type="api_action",
            data={
                "label": "API Action Node",
                "service": "Custom Webhook",
                "method": "POST",
                "body": {"content": "{{upstream}}"}
            }
        )
        context = NodeExecutionContext(
            node=node,
            input_data={"n_ai": "Hello World from AutoFlow"},
            api_manager=None,
        )
        executor = ApiActionNodeExecutor()
        result = self.loop.run_until_complete(executor.execute(context))

        self.assertFalse(result.success)
        self.assertIn("No address set", result.error_message)

    # ─────────────────────────────────────────────────────────────
    # 5. LLM OUTPUT WITH REQUIRED INPUTS PARSING
    # ─────────────────────────────────────────────────────────────

    def test_end_to_end_generation_with_notion_and_slack(self):
        """Verify full generation pipeline: Prompt -> LLM Mock -> Validation -> Workflow & required_inputs output."""
        from unittest.mock import patch
        from app.main import _generate_valid_workflow_with_retries

        mock_llm_response = json.dumps({
            "nodes": [
                {"id": "n1", "type": "gmail_trigger", "position": {"x": 100, "y": 100}, "data": {"label": "Gmail Trigger", "query": "label:invoices"}},
                {"id": "n2", "type": "gpt", "position": {"x": 350, "y": 100}, "data": {"label": "GPT Node", "model": "openai/gpt-4o", "prompt": "Extract total and items"}},
                {"id": "n3", "type": "notion", "position": {"x": 600, "y": 100}, "data": {"label": "Notion Node", "database_id": "", "title": "Invoice Entry"}},
                {"id": "n4", "type": "slack", "position": {"x": 850, "y": 100}, "data": {"label": "Slack Node", "webhook_url": "", "channel": "general", "message": "Invoice processed"}},
            ],
            "edges": [
                {"id": "e_n1_n2", "source": "n1", "target": "n2"},
                {"id": "e_n2_n3", "source": "n2", "target": "n3"},
                {"id": "e_n3_n4", "source": "n3", "target": "n4"},
            ],
            "required_inputs": [
                {
                    "nodeId": "n3",
                    "service": "notion",
                    "title": "Notion",
                    "icon": "📝",
                    "fields": [
                        {"key": "database_id", "label": "Database ID or URL", "placeholder": "Paste Notion database link or ID..."}
                    ]
                },
                {
                    "nodeId": "n4",
                    "service": "slack",
                    "title": "Slack",
                    "icon": "💬",
                    "fields": [
                        {"key": "webhook_url", "label": "Slack Webhook URL", "placeholder": "https://hooks.slack.com/services/..."}
                    ]
                }
            ]
        })

        async def run_gen():
            with patch("app.main.run_gpt_node", return_value=mock_llm_response):
                return await _generate_valid_workflow_with_retries(
                    request_text="Process invoice emails, log to Notion and notify Slack",
                    model="openai/gpt-oss-120b",
                    max_retries=1,
                )

        wf, req_inputs = self.loop.run_until_complete(run_gen())
        self.assertEqual(len(wf.nodes), 4)
        self.assertEqual(len(wf.edges), 3)
        # The Notion database ID is auto-discovered, so only Slack still needs input
        self.assertEqual(len(req_inputs), 1)
        self.assertEqual(req_inputs[0]["service"], "slack")
        self.assertEqual(req_inputs[0]["fields"][0]["key"], "webhook_url")


if __name__ == "__main__":
    unittest.main()
