import unittest
from unittest.mock import AsyncMock, patch

import httpx
from app import main
from app.database.connection import InMemoryDatabase
from app.lead_forms import form_id


class LeadFormTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = InMemoryDatabase()
        self.owner = "owner"
        self.key = "a" * 32
        self.record = {"user_id": self.owner, "workflow_id": "saved", "node_id": "n1",
                       "flow": {"workflow_id": "saved", "nodes": [
                           {"id": "n1", "type": "webhook", "data": {"label": "Lead Form Webhook"}}],
                           "edges": []}}
        self.public = form_id(self.key, self.record)
        self.url = "/lead-forms/" + self.public
        self.lead = {"name": "Ada", "email": "ada@example.test", "company": "North",
                     "phone": "+1 555 000 1234", "interest": "Demo"}
        self.delivery = AsyncMock(return_value={})
        for mock in [patch.dict(main.webhook_triggers, {self.key: self.record}, clear=True),
                     patch("app.lead_forms.get_database", return_value=self.db),
                     patch.object(main, "_run_automatically", self.delivery)]:
            mock.start()
            self.addCleanup(mock.stop)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.addCleanup(main.app.dependency_overrides.clear)

    async def test_submission_is_private_and_stops_with_workflow(self):
        history = "/workflows/saved/submissions?node_id=n1"
        self.assertIn((await self.client.get(history)).status_code, [401, 403])
        self.assertEqual((await self.client.get(self.url)).json(), {"open": True})
        self.delivery.assert_not_called()
        self.assertEqual((await self.client.get("/lead-forms/" + self.key)).status_code, 404)
        response = await self.client.post(self.url, json=self.lead)
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.json(), {"received": True})
        self.delivery.assert_awaited_once()
        self.assertEqual(self.delivery.await_args.args[2][0].data["webhook_payload"], self.lead)
        main.app.dependency_overrides[main.get_current_user] = lambda: "other"
        self.assertEqual((await self.client.get(history)).json(), [])
        main.app.dependency_overrides[main.get_current_user] = lambda: self.owner
        self.assertEqual((await self.client.get("/workflows/saved/forms")).json(), {"n1": self.public})
        main.webhook_triggers.clear()
        self.assertEqual((await self.client.post(self.url, json=self.lead)).status_code, 404)
        self.assertEqual((await self.client.get(history)).json()[0]["phone"], self.lead["phone"])
        self.delivery.assert_awaited_once()

    async def test_validation_and_scope(self):
        for bad in [{"email": "x"}, {"name": " "}, {"phone": "abc"}, {"interest": "x" * 2001}, {"extra": "x"}]:
            self.assertEqual((await self.client.post(self.url, json={**self.lead, **bad})).status_code, 422)
        data = self.record["flow"]["nodes"][0]["data"]
        data["lead_form"] = "off"
        self.assertEqual((await self.client.post(self.url, json=self.lead)).status_code, 404)
        data.clear()
        self.assertIsNone(form_id(self.key, self.record))
        data["lead_form"] = "on"
        self.assertEqual(form_id(self.key, self.record), self.public)
        self.delivery.assert_not_called()
