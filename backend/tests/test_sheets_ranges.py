import unittest
from unittest.mock import MagicMock, patch

from services import googlesheets


class SheetsRangeTests(unittest.TestCase):
    def test_automatic_files_are_scoped_and_headers_precede_rows(self):
        api = MagicMock()
        files = api.files()
        values = api.spreadsheets().values()
        files.list.return_value.execute.side_effect = [{}, {}, {"files": [{"id": "one"}]}, {}]
        files.create.return_value.execute.side_effect = [{"id": s} for s in ("one", "two", "other")]
        headers = ["Name", "Score"]
        values.get.return_value.execute.side_effect = [{}, {}, {"values": [headers]}, {}]
        values.append.return_value.execute.return_value = {"updates": {"updatedRows": 1}}
        with patch.object(googlesheets, "build", return_value=api), patch.object(
            googlesheets.Credentials, "from_authorized_user_info"
        ):
            for user, workflow in [("u", "a"), ("u", "b"), ("u", "a"), ("v", "a")]:
                result = googlesheets.write_to_sheet(
                    None, None, [["Score", "Name"], [80, "Sam"]], "{}", structured=True,
                    user_id=user, workflow_id=workflow, workflow_name="Same title",
                )
                self.assertIn("Appended 1 row", result)
        self.assertEqual([c.kwargs["spreadsheetId"] for c in values.append.call_args_list],
                         ["one", "two", "one", "other"])
        self.assertEqual(values.append.call_args_list[2].kwargs["body"]["values"], [["Sam", 80]])
        scopes = [c.kwargs["body"]["appProperties"]["autoflowWorkflow"] for c in files.create.call_args_list]
        self.assertEqual(len(set(scopes)), 3)
        self.assertIn(scopes[0], files.list.call_args_list[2].kwargs["q"])
        self.assertEqual([c[0] for c in values.method_calls if c[0] in ("update", "append")],
                         ["update", "append", "update", "append", "append", "update", "append"])

    def test_append_uses_the_requested_range_or_a_default(self):
        cases = (
            (None, "A1:Z", "A1:Z"),
            ("Test Runs", "'Test Runs'!A1:Z", "'Test Runs'!A1:Z"),
            ("Test Runs!A1", "'Test Runs'!A1:Z", "'Test Runs'!A1"),
            ("'Test Runs'!B2:D", "'Test Runs'!B2:D", "'Test Runs'!B2:D"),
            ("Team! Ops!A:B", "'Team! Ops'!A:B", "'Team! Ops'!A:B"),
        )
        for requested, read_range, append_range in cases:
            with self.subTest(requested=requested):
                api = MagicMock()
                values_api = api.spreadsheets().values()
                values_api.get.return_value.execute.return_value = {"values": []}
                values_api.append.return_value.execute.return_value = {"updates": {"updatedRows": 1}}
                with (
                    patch.object(googlesheets, "build", return_value=api),
                    patch.object(googlesheets.Credentials, "from_authorized_user_info"),
                ):
                    result = googlesheets.write_to_sheet(
                        spreadsheet_id="test-sheet",
                        range_name=requested,
                        values=[["AutoFlow test", "Passed"]],
                        token_json="{}",
                    )
                self.assertIn("Appended 1 row", result)
                self.assertEqual(values_api.get.call_args.kwargs["range"], read_range)
                self.assertEqual(values_api.append.call_args.kwargs["range"], append_range)

    def test_lead_append_creates_a_dedicated_tab_and_writes_the_submitted_values(self):
        api = MagicMock()
        sheets = api.spreadsheets()
        sheets.get.return_value.execute.return_value = {"sheets": [{"properties": {"title": "Sheet1"}}]}
        values_api = sheets.values()
        values_api.get.return_value.execute.return_value = {"values": []}
        values_api.append.return_value.execute.return_value = {"updates": {"updatedRows": 1}}
        headers = ["Name", "Email", "Company", "Interest", "Score", "Reasoning"]
        lead = ["Alex", "alex@example.test", "Example Co", "=Text entered in the form", 81, "Good fit"]
        with (
            patch.object(googlesheets, "build", return_value=api),
            patch.object(googlesheets.Credentials, "from_authorized_user_info"),
        ):
            result = googlesheets.write_to_sheet("test-sheet", None, [headers, lead], "{}", lead_log=True)

        self.assertIn("Appended 1 row", result)
        request = sheets.batchUpdate.call_args.kwargs["body"]["requests"][0]
        self.assertEqual(request["addSheet"]["properties"]["title"], "Leads")
        self.assertEqual(values_api.update.call_args.kwargs["body"], {"values": [headers]})
        self.assertEqual(values_api.append.call_args.kwargs["range"], "'Leads'!A1:F")
        self.assertEqual(values_api.append.call_args.kwargs["body"], {"values": [lead]})
        self.assertEqual(values_api.append.call_args.kwargs["valueInputOption"], "RAW")

    def test_lead_append_rejects_an_incompatible_existing_table(self):
        api = MagicMock()
        values_api = api.spreadsheets().values()
        values_api.get.return_value.execute.return_value = {"values": [["From", "Subject"]]}
        with (
            patch.object(googlesheets, "build", return_value=api),
            patch.object(googlesheets.Credentials, "from_authorized_user_info"),
        ):
            result = googlesheets.write_to_sheet(
                "test-sheet", "Mail!A1", [["Name", "Email"], ["Alex", "alex@example.test"]], "{}", lead_log=True,
            )
        self.assertIn("destination headers do not match", result)
        values_api.append.assert_not_called()
