import unittest
from unittest.mock import MagicMock, AsyncMock, patch

from services.discord import run_discord_node


class DiscordLinks(unittest.IsolatedAsyncioTestCase):
    async def test_message_link_and_optional_metadata(self):
        for missing, timeout in [(False, False), (True, False), (True, True)]:
            with patch("services.discord.aiohttp.ClientSession") as client:
                session = client.return_value.__aenter__.return_value = MagicMock()
                response = session.post.return_value.__aenter__.return_value
                response.status = 200
                response.json = AsyncMock(return_value={"guild_id": None if missing else "123",
                                                       "channel_id": "456", "id": "789"})
                metadata = session.get.return_value.__aenter__.return_value
                metadata.status = 200
                metadata.json = AsyncMock(return_value={"guild_id": "123"})
                if timeout:
                    metadata.json.side_effect = TimeoutError()
                result = await run_discord_node({
                    "webhook_url": "https://discord.com/api/webhooks/111/fixture?thread_id=456",
                    "message": "Test",
                })
                session.post.assert_called_once()
                self.assertIn("thread_id=456&wait=true", session.post.call_args.args[0])
                self.assertNotIn("fixture", result)
                self.assertEqual(result, "Discord message sent successfully" +
                                 ("" if timeout else " https://discord.com/channels/123/456/789"))
