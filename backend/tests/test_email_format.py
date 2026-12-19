import base64
from email import message_from_bytes
from email.policy import default
import os
import unittest
from unittest.mock import patch

from services.email import run_email_node
from services.email_format import render_workflow_email


class EmailFormatTests(unittest.TestCase):
    def test_formats_workflow_content_without_bolding_entire_email(self):
        html = render_workflow_email(
            "## AI summary\n\n- **Role:** Engineer\n- *Skills:* Python\n\nNext steps."
        )

        self.assertIn("#F6F1EA", html)
        self.assertIn("#EB5E3D", html)
        self.assertIn("AI summary</h2>", html)
        self.assertIn("<ul ", html)
        self.assertIn("<strong>Role:</strong> Engineer", html)
        self.assertIn("<em>Skills:</em> Python", html)
        self.assertIn("Next steps.</p>", html)

    def test_workflow_text_cannot_add_raw_html_or_load_remote_images(self):
        html = render_workflow_email(
            '<script>alert(1)</script>\n\n![Chart](https://example.com/chart.png)\n\n'
            '[Read more](https://example.com)'
        )
        self.assertIn("&lt;script&gt;", html)
        self.assertNotIn("<img", html)
        self.assertIn("Chart</p>", html)
        self.assertIn('href="https://example.com"', html)


class EmailDeliveryFormatTests(unittest.IsolatedAsyncioTestCase):
    async def test_gmail_message_contains_html_and_plain_text(self):
        with (
            patch.dict(os.environ, {"EMAIL_USER": "sender@example.test"}),
            patch("google.oauth2.credentials.Credentials.from_authorized_user_info"),
            patch("googleapiclient.discovery.build") as build,
        ):
            send = build.return_value.users.return_value.messages.return_value.send
            send.return_value.execute.return_value = {"id": "test-id"}
            result = await run_email_node({
                "to": "recipient@example.test",
                "subject": "Run summary",
                "body": "## AI summary\n\n**Done** successfully.",
                "google_token_json": "{}",
            })
        self.assertIn("via Gmail API", result)
        raw = send.call_args.kwargs["body"]["raw"]
        message = message_from_bytes(base64.urlsafe_b64decode(raw), policy=default)
        self.assertEqual(message["Subject"], "Run summary")
        self.assertIn("**Done** successfully.", message.get_body(("plain",)).get_content())
        self.assertIn("<strong>Done</strong> successfully.", message.get_body(("html",)).get_content())
