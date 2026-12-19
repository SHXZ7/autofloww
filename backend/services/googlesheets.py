from __future__ import print_function
import os
import json
from typing import List, Any, Optional, Dict

# Try to import Google Sheets dependencies
try:
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from google.auth.transport.requests import Request
    GOOGLE_AVAILABLE = True
except ImportError:
    GOOGLE_AVAILABLE = False


def _is_truthy(value: Optional[str]) -> bool:
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _allow_server_fallback() -> bool:
    explicit = os.getenv("ALLOW_SERVER_KEY_FALLBACK")
    if explicit is not None:
        return _is_truthy(explicit)

    app_env = os.getenv("APP_ENV", "development").strip().lower()
    return app_env not in {"prod", "production"}


def _quote_sheet_tab(tab: str) -> str:
    if tab.startswith("'") and tab.endswith("'"):
        return tab
    escaped_tab = tab.replace("'", "''")
    return f"'{escaped_tab}'"


def _sheets_range(range_name: Optional[str]) -> str:
    """Choose a range for the first tab or normalize a supplied tab and range."""
    target = (range_name or "").strip()
    if not target:
        return "A1:Z"
    if target.startswith("'") and target.endswith("'"):
        return f"{target}!A1:Z"
    tab, separator, cells = target.rpartition("!")
    if separator and tab:
        return f"{_quote_sheet_tab(tab)}!{cells or 'A1:Z'}"
    if any(character.isspace() for character in target):
        return f"{_quote_sheet_tab(target)}!A1:Z"
    return target


def _ensure_leads_tab(spreadsheets, spreadsheet_id: str) -> None:
    def tab_exists():
        metadata = spreadsheets.get(spreadsheetId=spreadsheet_id, fields="sheets(properties(title))").execute()
        return any(sheet["properties"]["title"] == "Leads" for sheet in metadata.get("sheets", []))

    if tab_exists():
        return
    try:
        spreadsheets.batchUpdate(
            spreadsheetId=spreadsheet_id,
            body={"requests": [{"addSheet": {"properties": {
                "title": "Leads", "gridProperties": {"frozenRowCount": 1},
            }}}]},
        ).execute()
    except HttpError as error:
        if error.resp.status != 400 or not tab_exists():
            raise


def write_to_sheet(
    spreadsheet_id: Optional[str] = None,
    range_name: Optional[str] = None,
    values: Optional[List[List[Any]]] = None,
    token_json: Optional[str] = None,
    *,
    lead_log: bool = False,
) -> str:
    """Write data to Google Sheets with automatic discovery, creation, and row appending."""
    if not GOOGLE_AVAILABLE:
        return "Error: Google Sheets API not available. Install with: pip install google-api-python-client google-auth google-auth-oauthlib"
    
    if not values:
        values = [["AutoFlow Execution", "Completed successfully"]]
    
    # Ensure values is a 2D array
    if isinstance(values, list) and values and not isinstance(values[0], list):
        values = [values]

    try:
        SCOPES = [
            'https://www.googleapis.com/auth/spreadsheets',
            'https://www.googleapis.com/auth/drive.file'
        ]
        backend_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        TOKEN_FILE = os.path.join(backend_root, "sheets_token.json")
        CREDENTIALS_FILE = os.path.join(backend_root, "credentials.json")
        
        creds = None
        if token_json:
            try:
                token_data = json.loads(token_json) if isinstance(token_json, str) else token_json
                token_scopes = token_data.get("scopes") or SCOPES
                creds = Credentials.from_authorized_user_info(token_data, token_scopes)
                print("Loaded user Google token from API keys")
            except Exception as e:
                return f"Error: Invalid user Google token JSON: {str(e)}"
        elif os.path.exists(TOKEN_FILE):
            print("Loading existing Sheets token...")
            creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
        
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                print("Refreshing expired token...")
                try:
                    creds.refresh(Request())
                    print("Token refreshed successfully")
                except Exception as e:
                    print(f"Token refresh failed: {e}")
                    if not token_json and os.path.exists(TOKEN_FILE):
                        os.remove(TOKEN_FILE)
                    creds = None
            
            if not creds:
                if token_json or not _allow_server_fallback():
                    return "Error: Missing/invalid user Google token. Add google_token_json in Settings > API Keys."

                print("Starting new OAuth flow...")
                if not os.path.exists(CREDENTIALS_FILE):
                    return "Error: credentials.json file not found. Please download it from Google Cloud Console and ensure Google Sheets API is enabled."
                
                flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
                creds = flow.run_local_server(port=0)
                print("OAuth flow completed successfully")
            
            if not token_json:
                with open(TOKEN_FILE, 'w') as token:
                    token.write(creds.to_json())
                    print("Token saved successfully")
        
        print("Building Sheets service...")
        service = build('sheets', 'v4', credentials=creds)

        # Clean spreadsheet ID
        target_id = (spreadsheet_id or "").strip()
        if target_id and "/" in target_id:
            # If user pasted a full Google Sheets URL
            parts = target_id.split("/d/")
            if len(parts) > 1:
                target_id = parts[1].split("/")[0]

        if not target_id or target_id.lower() in {"auto", "autoflow", "default", "none"}:
            target_id = None

        target_range = _sheets_range(range_name)
        use_leads_tab = lead_log and (
            not (range_name or "").strip() or target_range in {"Leads", "'Leads'!A1", "'Leads'!A1:F", "'Leads'!A1:Z"}
        )

        # 1. AUTO-DISCOVERY: Check for an existing 'AutoFlow' spreadsheet via Drive
        if not target_id:
            print("🔍 No spreadsheet ID provided; searching for existing AutoFlow spreadsheet in Google Drive...")
            try:
                drive_service = build('drive', 'v3', credentials=creds)
                query = "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name contains 'AutoFlow'"
                drive_res = drive_service.files().list(
                    q=query,
                    spaces='drive',
                    fields='files(id, name, webViewLink)',
                    pageSize=5
                ).execute()
                drive_files = drive_res.get('files', [])
                if drive_files:
                    target_id = drive_files[0]['id']
                    found_name = drive_files[0].get('name', 'AutoFlow Automations')
                    print(f"✨ Auto-discovered existing Google Sheet: '{found_name}' (ID: {target_id})")
            except Exception as drive_err:
                print(f"ℹ️ Drive search notice: {drive_err}")

        # 2. AUTO-CREATION: If no existing spreadsheet, create 'AutoFlow Automations'
        if not target_id:
            print("✨ Creating new 'AutoFlow Automations' Google Sheet automatically...")
            new_sheet_body = {
                'properties': {
                    'title': 'AutoFlow Automations'
                },
                'sheets': [
                    {
                        'properties': {
                            'title': 'Leads' if use_leads_tab else 'Sheet1',
                            'gridProperties': {
                                'frozenRowCount': 1
                            }
                        }
                    }
                ]
            }
            new_sheet = service.spreadsheets().create(body=new_sheet_body).execute()
            target_id = new_sheet['spreadsheetId']
            created_url = new_sheet.get('spreadsheetUrl', f"https://docs.google.com/spreadsheets/d/{target_id}")
            print(f"✅ Created new Google Sheet: {created_url}")

        spreadsheet_url = f"https://docs.google.com/spreadsheets/d/{target_id}"

        if use_leads_tab:
            _ensure_leads_tab(service.spreadsheets(), target_id)
            target_range = "'Leads'!A1:F"

        # An A1 anchor still looks across the table when checking existing rows.
        table_range = f"{target_range}:Z" if target_range == "A1" or target_range.endswith("!A1") else target_range

        # 3. Check existing data to prevent duplicate header rows & duplicate data rows
        existing_rows = []
        try:
            head_res = service.spreadsheets().values().get(
                spreadsheetId=target_id,
                range=table_range
            ).execute()
            existing_rows = head_res.get('values', [])
        except Exception as head_err:
            if lead_log:
                raise
            print(f"Notice reading existing data: {head_err}")

        if lead_log and existing_rows:
            expected = [str(cell).strip().casefold() for cell in values[0]]
            actual = [str(cell).strip().casefold() for cell in existing_rows[0]]
            if expected != actual:
                return "Error: The destination headers do not match the lead columns. Use an empty Leads tab or the headers Name, Email, Company, Interest, Score, Reasoning."
        elif use_leads_tab:
            # Set a fixed header row so concurrent first submissions cannot append it twice.
            service.spreadsheets().values().update(
                spreadsheetId=target_id,
                range="'Leads'!A1:F1",
                valueInputOption="RAW",
                body={"values": [values[0]]},
            ).execute()
            existing_rows = [values[0]]

        existing_headers = [existing_rows[0]] if existing_rows else []

        rows_to_append = values
        if existing_headers and len(existing_headers) > 0 and len(values) > 1:
            # If the sheet already has a header row, and values has [headers, data_row],
            # skip the header row so we append clean data only
            first_row_strings = [str(x).strip().lower() for x in values[0]]
            existing_strings = [str(x).strip().lower() for x in existing_headers[0]]
            if first_row_strings == existing_strings or any(k in first_row_strings for k in ["from", "vendor", "invoice", "date", "total", "amount", "subject", "message id"]):
                rows_to_append = values[1:]
        elif existing_headers and len(values) == 1:
            first_row_strings = [str(x).strip().lower() for x in values[0]]
            existing_strings = [str(x).strip().lower() for x in existing_headers[0]]
            if first_row_strings == existing_strings:
                rows_to_append = []

        # Deduplication against existing data in the sheet:
        if existing_rows and rows_to_append:
            id_col_idx = None
            if existing_headers and len(existing_headers[0]) > 0:
                for idx, col_name in enumerate(existing_headers[0]):
                    col_clean = str(col_name).strip().lower().replace("_", " ")
                    if col_clean in {"message id", "id", "email id"}:
                        id_col_idx = idx
                        break

            existing_ids = set()
            if id_col_idx is not None:
                for r in existing_rows[1:]:
                    if len(r) > id_col_idx and str(r[id_col_idx]).strip():
                        existing_ids.add(str(r[id_col_idx]).strip())

            existing_signatures = {
                tuple(str(cell).strip() for cell in r)
                for r in existing_rows
                if r
            }

            clean_rows = []
            for row in rows_to_append:
                row_sig = tuple(str(cell).strip() for cell in row)
                if row_sig in existing_signatures:
                    continue
                if id_col_idx is not None and len(row) > id_col_idx:
                    row_id = str(row[id_col_idx]).strip()
                    if row_id and row_id in existing_ids:
                        continue
                clean_rows.append(row)

            if not clean_rows:
                print(f"✨ Skipping append: all row(s) already exist in Google Sheet {target_id}")
                return f"Google Sheets: No new rows appended (all rows already exist in sheet: {spreadsheet_url})"

            rows_to_append = clean_rows

        if not rows_to_append:
            return f"Google Sheets: No new rows to append. Sheet: {spreadsheet_url}"

        print(f"📊 Appending {len(rows_to_append)} row(s) to Google Sheet: {target_id}")
        append_result = service.spreadsheets().values().append(
            spreadsheetId=target_id,
            range=target_range,
            valueInputOption='RAW' if lead_log else 'USER_ENTERED',
            insertDataOption='INSERT_ROWS',
            body={'values': rows_to_append}
        ).execute()

        updates = append_result.get('updates', {})
        updated_rows = updates.get('updatedRows', len(rows_to_append))
        print(f"✅ Successfully appended {updated_rows} row(s) to Google Sheet: {spreadsheet_url}")

        return f"Google Sheets updated successfully. Appended {updated_rows} row(s) to spreadsheet: {spreadsheet_url}"
        
    except Exception as e:
        error_msg = f"Error: Google Sheets write failed: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg


async def run_google_sheets_node(node_data: Dict[str, Any]) -> str:
    """Run Google Sheets node with auto-discovery and auto-creation support."""
    try:
        spreadsheet_id = node_data.get("spreadsheet_id", "")
        range_name = node_data.get("range")
        values = node_data.get("values", [])
        
        result = write_to_sheet(
            spreadsheet_id=spreadsheet_id,
            range_name=range_name,
            values=values,
            token_json=node_data.get("google_token_json"),
        )
        return result
        
    except Exception as e:
        error_msg = f"Google Sheets node error: {str(e)}"
        print(f"❌ {error_msg}")
        return error_msg
