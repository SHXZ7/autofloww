"""The owner's stats: only the right password gets them, and they hold counts only."""
import json
import os
import sys
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import main, stats
from app.database import connection

PASSWORD = "correct-horse-battery"


class OwnerStatsTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        stats.reset_failures()
        self.previous = (connection.db.database, connection.db.in_memory_mode)
        connection.db.database = connection.InMemoryDatabase()
        connection.db.in_memory_mode = True
        database = connection.db.database
        now = datetime.utcnow()
        await database.users.insert_one({"name": "Private Person", "email": "private@example.com", "created_at": now,
                                         "api_keys": {"google_token_json": "secret-token"}})
        await database.users.insert_one({"name": "Old", "email": "old@example.com",
                                         "created_at": now - timedelta(days=90)})
        nodes = [{"id": "a", "type": "gpt"}, {"id": "b", "type": "slack"}]
        await database.workflows.insert_one({"nodes": nodes, "is_active": True})
        await database.workflows.insert_one({"nodes": nodes, "is_active": False})
        await database.workflow_executions.insert_one(
            {"user_id": "1", "nodes": nodes, "status": "failed", "duration_ms": 300, "created_at": now,
             "result": {"a": "private output", "b": "Error: no channel"}})
        await database.workflow_executions.insert_one(
            {"user_id": "1", "nodes": nodes, "status": "success", "duration_ms": 100, "created_at": now, "result": {}})
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()
        connection.db.database, connection.db.in_memory_mode = self.previous
        stats.reset_failures()

    async def ask(self, password, address="1.1.1.1"):
        return await self.client.post("/admin/stats", json={"password": password},
                                      headers={"x-forwarded-for": address})

    async def test_off_until_a_long_enough_password_is_set(self):
        for value in ("", "short"):
            with patch.dict(os.environ, {"STATS_PASSWORD": value}):
                self.assertEqual((await self.ask(value)).status_code, 503)

    async def test_wrong_password_is_refused_then_locked_out(self):
        with patch.dict(os.environ, {"STATS_PASSWORD": PASSWORD}):
            for _ in range(stats.MAX_FAILURES_PER_ADDRESS):
                self.assertEqual((await self.ask("guess")).status_code, 401)
            self.assertEqual((await self.ask(PASSWORD)).status_code, 429)
            # Someone else's guesses do not lock the owner out
            self.assertEqual((await self.ask(PASSWORD, "2.2.2.2")).status_code, 200)

    async def test_lock_ends_after_the_window(self):
        with patch.dict(os.environ, {"STATS_PASSWORD": PASSWORD}):
            for _ in range(stats.MAX_FAILURES_PER_ADDRESS):
                stats.check_password("guess", "x", now=1000)
            self.assertEqual(stats.check_password(PASSWORD, "x", now=1001), "locked")
            self.assertEqual(stats.check_password(PASSWORD, "x", now=1001 + stats.WINDOW_SECONDS), "ok")

    async def test_counts_without_personal_data(self):
        with patch.dict(os.environ, {"STATS_PASSWORD": PASSWORD}):
            response = await self.ask(PASSWORD)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
        data = response.json()
        self.assertEqual(data["users"], {"total": 2, "new_7_days": 1, "new_30_days": 1, "active_7_days": 1,
                                         "active_30_days": 1, "google_connected": 1})
        self.assertEqual(data["workflows"], {"saved": 1, "deleted": 1})
        self.assertEqual(data["runs"], {"total": 2, "last_7_days": 2, "succeeded": 1, "failed": 1, "average_ms": 200})
        self.assertEqual(data["step_errors"], [{"type": "slack", "count": 1}])
        self.assertEqual((data["daily"][-1]["succeeded"], data["daily"][-1]["failed"], data["daily"][-1]["signups"]),
                         (1, 1, 1))
        text = json.dumps(data)
        for private in ("private@example.com", "Private Person", "secret-token", "private output", "no channel"):
            self.assertNotIn(private, text)


if __name__ == "__main__":
    unittest.main()
