# backend/app/core/runner.py

import networkx as nx
import sys
import os
import json
import re
import atexit
import asyncio
import ipaddress
import socket
import time
from urllib.parse import urlparse
from typing import List, Dict, Any, Optional, Union
import httpx

from datetime import datetime
from dataclasses import dataclass
from abc import ABC, abstractmethod

# Add the backend directory to Python path
sys.path.append(os.path.join(os.path.dirname(__file__), '..', '..'))

from apscheduler.schedulers.background import BackgroundScheduler

# Import models
from ..models.workflow import Node, Edge, Workflow

# Import services
from services.gpt import run_gpt_node, openai_model_id
from services.email import run_email_node
from services.webhook import run_webhook_node
from services.whatsapp import run_whatsapp_node
from services.googlesheets import write_to_sheet
from services.file_upload import upload_to_drive, download_from_drive
from services.image_generation import run_image_generation_node
from services.discord import run_discord_node
from services.report_generator import run_report_generator_node
from services.social_media import run_social_media_node
from services.gmail_trigger import format_email_event, fetch_latest_email_event


def _is_truthy(value: Optional[str]) -> bool:
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _require_user_owned_keys() -> bool:
    """Whether workflow nodes must use user-owned credentials only."""
    explicit = os.getenv("ALLOW_SERVER_KEY_FALLBACK")
    if explicit is not None:
        return not _is_truthy(explicit)

    app_env = os.getenv("APP_ENV", "development").strip().lower()
    return app_env in {"prod", "production"}


def _server_key(*env_names: str) -> Optional[str]:
    """Server-owned credential from the environment, only when fallback is allowed."""
    if _require_user_owned_keys():
        return None
    for name in env_names:
        value = os.getenv(name)
        if value:
            return value
    return None


class SkipSignal(str):
    """A node result meaning "there is nothing to process", so downstream nodes are skipped.

    It is a distinct type so that ordinary node output (an email, an AI reply)
    can never be mistaken for it, whatever words it contains.
    """


async def _blocked_url_reason(url: str) -> Optional[str]:
    """Why a user-supplied URL must not be requested by the server, or None if it is allowed."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return "Only http and https URLs are allowed"

    if _is_truthy(os.getenv("ALLOW_PRIVATE_API_TARGETS")):
        return None

    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        addresses = await asyncio.get_running_loop().getaddrinfo(
            parsed.hostname, port, type=socket.SOCK_STREAM
        )
    except (socket.gaierror, ValueError):
        return f"Could not resolve host '{parsed.hostname}'"

    for address in addresses:
        ip = ipaddress.ip_address(address[4][0].split("%")[0])
        if not ip.is_global:
            return f"Requests to private or internal addresses are not allowed ({parsed.hostname})"

    return None


def _fill_upstream(value: Any, upstream_text: str) -> Any:
    """Replace {{upstream}} placeholders anywhere inside a JSON-like value."""
    if isinstance(value, str):
        return value.replace("{{upstream}}", upstream_text)
    if isinstance(value, dict):
        return {key: _fill_upstream(item, upstream_text) for key, item in value.items()}
    if isinstance(value, list):
        return [_fill_upstream(item, upstream_text) for item in value]
    return value


# Fix the import path for API manager
try:
    from services.api_key_manager import get_user_api_manager
except ImportError:
    # Fallback for deployment contexts
    async def get_user_api_manager(user_id: str):
        return None

# In-memory tracking of processed Gmail messages to prevent re-processing identical emails
PROCESSED_GMAIL_MESSAGE_IDS: set = set()

# Import database operations
from ..database.user_operations import get_user_by_id, update_user_stats
from ..database.workflow_operations import save_execution_history
from .lead_rows import build_lead_rows, is_lead_submission


@dataclass
class NodeExecutionContext:
    """Context for node execution containing all necessary data."""
    node: Node
    input_data: Dict[str, Any]
    api_manager: Optional[Any]
    user_id: Optional[str] = None
    lead_rows: Optional[List[List[Any]]] = None


@dataclass
class ExecutionResult:
    """Result of node execution."""
    success: bool
    data: Any
    error_message: Optional[str] = None


class WorkflowScheduler:
    """Handles workflow scheduling operations."""

    def __init__(self):
        self.scheduler = BackgroundScheduler()
        self.scheduler.start()
        atexit.register(lambda: self.scheduler.shutdown())

    def schedule_task(self, cron_expr: str, workflow: Dict[str, Any]) -> None:
        """Schedule a workflow task with cron expression."""
        self.scheduler.add_job(
            lambda: self._run_workflow_sync(workflow),
            trigger="cron",
            **self._parse_cron_expr(cron_expr)
        )

    def _parse_cron_expr(self, expr: str) -> Dict[str, str]:
        """Parse cron expression into scheduler parameters."""
        fields = expr.split()
        if len(fields) != 5:
            raise ValueError(f"Invalid cron expression: {expr}")

        return {
            "minute": fields[0],
            "hour": fields[1],
            "day": fields[2],
            "month": fields[3],
            "day_of_week": fields[4],
        }

    def _run_workflow_sync(self, workflow: Dict[str, Any]) -> Any:
        """Synchronous wrapper for workflow execution."""
        import asyncio
        return asyncio.run(run_workflow_engine(workflow["nodes"], workflow["edges"]))


class ContentProcessor:
    """Handles processing of content between workflow nodes."""

    @staticmethod
    def extract_file_attachments(input_data: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Extract file attachments from input data."""
        attachments = []

        for pred_id, pred_result in input_data.items():
            if not pred_result or not isinstance(pred_result, str):
                continue

            # Handle different types of file results
            if "Document parsed:" in pred_result:
                json_path = pred_result.split("Document parsed: ")[-1]
                if os.path.exists(json_path):
                    attachments.append({
                        "path": json_path,
                        "name": "parsed_document.json",
                        "type": "file"
                    })

            elif "Report generated:" in pred_result:
                report_path = pred_result.split("Report generated: ")[-1]
                if os.path.exists(report_path):
                    attachments.append({
                        "path": report_path,
                        "name": os.path.basename(report_path),
                        "type": "file"
                    })

            elif "Image generated:" in pred_result:
                image_path = ContentProcessor._find_image_path(pred_result)
                if image_path:
                    attachments.append({
                        "path": image_path,
                        "name": os.path.basename(image_path),
                        "type": "file"
                    })

            elif "File uploaded:" in pred_result:
                file_url = pred_result.split("File uploaded: ")[-1]
                attachments.append({
                    "url": file_url,
                    "name": "uploaded_file",
                    "type": "url"
                })

        return attachments

    @staticmethod
    def _find_image_path(pred_result: str) -> Optional[str]:
        """Find and validate image path from generation result."""
        image_path = pred_result.split("Image generated: ")[-1].strip()

        image_path = os.path.normpath(image_path)
        if os.path.exists(image_path):
            return os.path.abspath(image_path)

        alternative_paths = [
        os.path.abspath(image_path),
        os.path.join(os.getcwd(), image_path),
        os.path.join(os.getcwd(), os.path.basename(image_path)),
        ]

        for alt_path in alternative_paths:
            normalized_path = os.path.normpath(alt_path)
            if os.path.exists(normalized_path):
                return normalized_path

            print(f"Image path not found: {image_path}")
            print(f"Tried paths: {alternative_paths}")
            return None

    @staticmethod
    def extract_ai_content(input_data: Dict[str, Any]) -> List[Dict[str, str]]:
        """Extract AI-generated content from input data."""
        ai_content = []

        for pred_id, pred_result in input_data.items():
            if not ContentProcessor._is_ai_content(pred_result):
                continue

            ai_model = ContentProcessor._determine_ai_model(pred_id)
            ai_content.append({
                "model": ai_model,
                "content": pred_result,
                "source_id": pred_id
            })

        return ai_content

    @staticmethod
    def _is_ai_content(pred_result: Any) -> bool:
        """Check if result is AI-generated content."""
        if not isinstance(pred_result, str) or len(pred_result.strip()) <= 10:
            return False

        excluded_terms = [
            "failed", "error", "not implemented", "sent successfully",
            "uploaded", "generated:", "deleted", "saved", "webhook",
            "document parsed:"
        ]

        return not any(term in pred_result.lower() for term in excluded_terms)

    @staticmethod
    def _determine_ai_model(pred_id: str) -> str:
        """Determine AI model type from predecessor ID."""
        pred_id_lower = str(pred_id).lower()

        if "gpt" in pred_id_lower:
            return "GPT"
        elif "claude" in pred_id_lower:
            return "Claude"
        elif "gemini" in pred_id_lower:
            return "Gemini"
        elif "llama" in pred_id_lower:
            return "Llama"
        elif "mistral" in pred_id_lower:
            return "Mistral"

        return "AI Assistant"


class BaseNodeExecutor(ABC):
    """Base class for node executors."""

    @abstractmethod
    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        """Execute the node with given context."""
        pass

    def _setup_api_keys(self, context: NodeExecutionContext, required_keys: List[str]) -> None:
        """Setup API keys from the API manager."""
        if not context.api_manager:
            return

        # Implementation would depend on specific API key requirements
        pass


class AINodeExecutor(BaseNodeExecutor):
    """Executor for AI nodes (GPT, Claude, Gemini, etc.)."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            model = context.node.data.get("model", "openai/gpt-oss-120b")
            groq_key, openai_key = await self._get_ai_api_keys(context, model)

            if _require_user_owned_keys() and not (groq_key or openai_key):
                return ExecutionResult(
                    False,
                    None,
                    "Missing user AI key. Add your Groq/OpenAI key in Settings > API Keys.",
                )

            prompt = self._build_prompt(context)
            if not prompt:
                return ExecutionResult(False, None, f"No prompt provided for {context.node.type} node")

            result = await run_gpt_node(
                prompt,
                model,
                groq_api_key=groq_key,
                openai_api_key=openai_key,
                allow_server_keys=not _require_user_owned_keys(),
            )

            return ExecutionResult(True, result)

        except Exception as e:
            return ExecutionResult(False, None, f"Error executing {context.node.type} node: {str(e)}")

    async def _get_ai_api_keys(self, context: NodeExecutionContext, model: str):
        """Return (groq_key, openai_key) for this user.

        Keys are passed to the call directly. They are never written to
        os.environ, where one user's key would be visible to every other run.
        """
        if not context.api_manager:
            return None, None

        groq_key = await context.api_manager.get_groq_key()
        openai_key = None
        if openai_model_id(model):
            openai_key = await context.api_manager.get_openai_key()

        return groq_key, openai_key

    def _build_prompt(self, context: NodeExecutionContext) -> str:
        """Build prompt from node data and input context."""
        prompt = context.node.data.get("prompt") or context.node.data.get("label", "")

        # Check for parsed document content
        for pred_id, pred_result in context.input_data.items():
            if "Document parsed:" in str(pred_result):
                enhanced_prompt = self._enhance_prompt_with_document(prompt, pred_result)
                if enhanced_prompt:
                    return enhanced_prompt

        # For trigger-driven flows (e.g., gmail_trigger -> AI), include predecessor text
        # so extraction nodes can work without manual copy/paste wiring.
        context_parts: List[str] = []
        for pred_id, pred_result in context.input_data.items():
            if not pred_result:
                continue
            pred_text = str(pred_result).strip()
            if pred_text:
                context_parts.append(f"[{pred_id}] {pred_text}")

        if context_parts:
            return (
                f"{prompt}\n\n"
                "Upstream workflow context:\n"
                f"{chr(10).join(context_parts)}"
            )

        return prompt

    def _enhance_prompt_with_document(self, prompt: str, pred_result: str) -> Optional[str]:
        """Enhance prompt with document content."""
        try:
            json_path = str(pred_result).split("Document parsed: ")[-1]
            with open(json_path, 'r', encoding='utf-8') as f:
                parsed_data = json.load(f)

            document_content = parsed_data.get('content', '')
            if document_content:
                return f"{prompt}\n\nDocument content to analyze:\n{document_content}"
        except Exception as e:
            print(f"Error reading parsed document for AI: {str(e)}")

        return None


class EmailNodeExecutor(BaseNodeExecutor):
    """Executor for email nodes."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            email_data = await self._build_email_data(context)
            user_google_token_json = None
            if context.api_manager:
                user_google_token_json = (
                    await context.api_manager.get_google_token_json()
                    or await context.api_manager.get_gmail_token_json()
                )

            if _require_user_owned_keys() and not user_google_token_json:
                return ExecutionResult(
                    False,
                    None,
                    "Missing user Google token. Add google_token_json in Settings > API Keys.",
                )

            if user_google_token_json:
                email_data["google_token_json"] = user_google_token_json

            result = await run_email_node(email_data)
            return ExecutionResult(True, result)

        except Exception as e:
            return ExecutionResult(False, None, f"Error executing email node: {str(e)}")

    async def _build_email_data(self, context: NodeExecutionContext) -> Dict[str, Any]:
        """Build email data with attachments and enhanced content."""
        email_data = dict(context.node.data or {})
        email_body = email_data.get("body", "")
        attachments = ContentProcessor.extract_file_attachments(context.input_data)

        # Auto-fill recipient with logged in user email if not provided
        if not email_data.get("to") and context.user_id:
            try:
                user_obj = await get_user_by_id(context.user_id)
                if user_obj and user_obj.get("email"):
                    email_data["to"] = user_obj.get("email")
                    print(f"✨ Auto-filled Email recipient with user account email: {email_data['to']}")
            except Exception as e:
                print(f"Notice auto-filling email recipient: {e}")

        # Add AI content to email body
        ai_content = ContentProcessor.extract_ai_content(context.input_data)
        if ai_content:
            email_body += "\n\n## AI summary\n"
            for ai_item in ai_content:
                if len(ai_content) > 1:
                    email_body += f"\n### {ai_item['model']}\n"
                email_body += f"\n{ai_item['content']}\n"

        # If no explicit body and no AI content, pull from upstream output
        if not email_body.strip():
            for pred_id, pred_result in context.input_data.items():
                if pred_result and isinstance(pred_result, str):
                    email_body = pred_result.strip()
                    break

        # Auto-fill subject if empty
        if not email_data.get("subject"):
            if "invoice" in email_body.lower():
                email_data["subject"] = "AutoFlow: New Invoice Processed"
            else:
                email_data["subject"] = "AutoFlow: Automation Run Completed"

        # Add document content
        email_body = self._add_document_content(email_body, context.input_data)

        return {
            **email_data,
            "body": email_body,
            "attachments": attachments
        }

    def _add_document_content(self, email_body: str, input_data: Dict[str, Any]) -> str:
        """Add parsed document content to email body."""
        for pred_id, pred_result in input_data.items():
            if "Document parsed:" not in str(pred_result):
                continue

            try:
                json_path = str(pred_result).split("Document parsed: ")[-1]
                with open(json_path, 'r', encoding='utf-8') as f:
                    parsed_data = json.load(f)

                email_body += "\n\n## Parsed document\n\n"
                email_body += f"Document: {parsed_data.get('metadata', {}).get('file_name', 'Unknown')}\n"
                email_body += f"Type: {parsed_data.get('type', 'Unknown').upper()}\n"
                email_body += f"Pages: {parsed_data.get('total_pages', 'Unknown')}\n"

                content = parsed_data.get('content', '')
                if content.strip():
                    if len(content) > 5000:
                        content = content[:5000] + "\n\n... (content truncated for email)"
                    email_body += f"**Document Content:**\n{content}"
                else:
                    email_body += "**Note:** No text content could be extracted from this document."

            except Exception as e:
                email_body += f"\n\nError reading parsed document: {str(e)}"

        return email_body


class DiscordNodeExecutor(BaseNodeExecutor):
    """Executor for Discord nodes."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            discord_data = await self._build_discord_data(context)
            result = await run_discord_node(discord_data)
            if str(result).lower().startswith("error"):
                return ExecutionResult(False, None, result)
            return ExecutionResult(True, result)
        except Exception as e:
            return ExecutionResult(False, None, f"Error: {str(e)}")

    async def _build_discord_data(self, context: NodeExecutionContext) -> Dict[str, Any]:
        """Build Discord message data with embeds."""
        message = context.node.data.get("message", "")
        username = context.node.data.get("username") or "AutoFlow Bot"
        webhook_url = (context.node.data.get("webhook_url") or "").strip()

        # An address typed into the step wins; otherwise use the one saved in Settings
        if not webhook_url and context.api_manager:
            webhook_url = (await context.api_manager.get_discord_webhook() or "").strip()
        if not webhook_url:
            webhook_url = _server_key("SOCIAL_MEDIA_TEST_WEBHOOK") or ""

        if not webhook_url:
            raise ValueError("No Discord webhook. Add one to the step or in Settings > API Keys.")

        blocked = await _blocked_url_reason(webhook_url)
        if blocked:
            raise ValueError(f"Discord webhook rejected: {blocked}")

        # Build embeds from connected content
        embeds = self._build_discord_embeds(context)

        return {
            **context.node.data,
            "message": message,
            "embeds": embeds,
            "username": username,
            "webhook_url": webhook_url,
        }

    def _build_discord_embeds(self, context: NodeExecutionContext) -> List[Dict[str, Any]]:
        """Build Discord embeds from input data."""
        embeds = []

        # Add main message embed if provided
        if context.node.data.get("message"):
            main_embed = {
                "title": "AutoFlow Workflow Results",
                "description": context.node.data.get("message"),
                "color": 5814783,
                "footer": {"text": "Sent via AutoFlow"}
            }
            embeds.append(main_embed)

        # Process input data for additional embeds
        for pred_id, pred_result in context.input_data.items():
            if not pred_result or not isinstance(pred_result, str):
                continue

            embed = self._create_embed_from_result(pred_id, pred_result)
            if embed:
                embeds.append(embed)

        return embeds[:10]  # Discord limit

    def _create_embed_from_result(self, pred_id: str, pred_result: str) -> Optional[Dict[str, Any]]:
        """Create Discord embed from node result."""
        if "Report generated:" in pred_result:
            report_path = pred_result.split("Report generated: ")[-1]
            return {
                "title": "Report Generated",
                "description": f"Report created: **{os.path.basename(report_path)}**",
                "color": 3066993
            }
        elif "Document parsed:" in pred_result:
            parsed_path = pred_result.split("Document parsed: ")[-1]
            return {
                "title": "Document Processed",
                "description": (
                    "Document has been parsed and analyzed.\n"
                    f"Output file: **{os.path.basename(parsed_path)}**"
                ),
                "color": 3447003
            }
        elif "Image generated:" in pred_result:
            image_path = pred_result.split("Image generated: ")[-1]
            return {
                "title": "Generated Image",
                "description": f"Image created: **{os.path.basename(image_path)}**",
                "color": 10181046
            }
        elif "File uploaded:" in pred_result:
            file_url = pred_result.split("File uploaded: ")[-1].strip()
            return {
                "title": "File Uploaded",
                "description": f"Uploaded file is available [here]({file_url})",
                "color": 5763719
            }
        elif ContentProcessor._is_ai_content(pred_result):
            ai_model = ContentProcessor._determine_ai_model(pred_id)
            return {
                "title": f"{ai_model} Response",
                "description": pred_result[:1500] + "..." if len(pred_result) > 1500 else pred_result,
                "color": 5814783
            }
        elif pred_result.strip():
            return {
                "title": f"Node Output ({pred_id})",
                "description": pred_result[:1500] + "..." if len(pred_result) > 1500 else pred_result,
                "color": 10070709
            }

        return None


class FileUploadNodeExecutor(BaseNodeExecutor):
    """Executor for file upload nodes."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            file_path = self._determine_file_path(context)
            file_name = context.node.data.get("name")

            # If no physical file was provided, auto-create one from upstream output!
            if not file_path or not os.path.exists(file_path):
                upstream_content = ""
                for pred_id, pred_result in context.input_data.items():
                    if pred_result:
                        upstream_content = str(pred_result).strip()
                        break

                if upstream_content:
                    downloads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "downloads"))
                    os.makedirs(downloads_dir, exist_ok=True)
                    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

                    is_json = upstream_content.startswith("{") or "```json" in upstream_content
                    ext = ".json" if is_json else ".txt"
                    auto_filename = f"autoflow_export_{timestamp}{ext}"
                    auto_path = os.path.join(downloads_dir, auto_filename)

                    with open(auto_path, "w", encoding="utf-8") as f:
                        f.write(upstream_content)

                    file_path = auto_path
                    if not file_name:
                        file_name = auto_filename
                    print(f"✨ Auto-created file for Drive upload from upstream data: {file_path}")
                else:
                    return ExecutionResult(False, None, f"File not found and no upstream data available to upload.")

            if not file_name:
                file_name = os.path.basename(file_path)
            mime_type = self._get_mime_type(file_path, context.node.data.get("mime_type"))

            user_google_token_json = None
            if context.api_manager:
                user_google_token_json = await context.api_manager.get_google_token_json()

            if _require_user_owned_keys() and not user_google_token_json:
                return ExecutionResult(
                    False,
                    None,
                    "Missing user Google token. Add google_token_json in Settings > API Keys.",
                )

            result = await upload_to_drive(
                file_path,
                file_name,
                mime_type,
                token_json=user_google_token_json,
            )

            if result.get("success"):
                return ExecutionResult(True, f"File uploaded: {result['file_url']}")
            else:
                return ExecutionResult(False, None, f"File upload failed: {result.get('error', 'Unknown error')}")

        except Exception as e:
            return ExecutionResult(False, None, f"File upload failed: {str(e)}")

    def _determine_file_path(self, context: NodeExecutionContext) -> str:
        """Determine file path from node data or connected nodes."""
        file_path = context.node.data.get("path", "")

        # Check for files from connected nodes
        for pred_id, pred_result in context.input_data.items():
            if "Image generated:" in str(pred_result):
                image_path = str(pred_result).split("Image generated: ")[-1]
                if os.path.exists(image_path):
                    return image_path
            elif "Report generated:" in str(pred_result):
                report_path = str(pred_result).split("Report generated: ")[-1]
                if os.path.exists(report_path):
                    return report_path
            elif "Document parsed:" in str(pred_result):
                json_path = str(pred_result).split("Document parsed: ")[-1]
                if os.path.exists(json_path):
                    return json_path

        return file_path

    def _get_mime_type(self, file_path: str, provided_mime_type: str = None) -> str:
        """Get MIME type for file."""
        if provided_mime_type:
            return provided_mime_type

        import mimetypes
        mime_type, _ = mimetypes.guess_type(file_path)
        return mime_type or 'application/octet-stream'


class ImageGenerationNodeExecutor(BaseNodeExecutor):
    """Executor for image generation nodes."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            prompt = self._get_prompt(context)
            if not prompt:
                return ExecutionResult(False, None, "Image prompt is required")

            updated_data = {**context.node.data, "prompt": prompt, "api_key": await self._image_api_key(context)}
            result = await run_image_generation_node(updated_data)
            if str(result).lower().startswith(("error", "image generation failed")):
                return ExecutionResult(False, None, result)
            return ExecutionResult(True, result)

        except Exception as e:
            return ExecutionResult(False, None, f"Error generating image: {str(e)}")

    def _get_prompt(self, context: NodeExecutionContext) -> str:
        """Get image generation prompt."""
        prompt = context.node.data.get("prompt", "")

        # If no prompt, check AI-generated content
        if not prompt:
            for pred_id, pred_result in context.input_data.items():
                if ContentProcessor._is_ai_content(pred_result):
                    return pred_result.strip()[:500]

        return prompt

    async def _image_api_key(self, context: NodeExecutionContext) -> Optional[str]:
        """The user's key for the chosen provider, or a server key where that is allowed."""
        provider = context.node.data.get("provider", "openai")
        if provider == "stability":
            user_key = await context.api_manager.get_stability_key() if context.api_manager else None
            return user_key or _server_key("STABILITY_API_KEY")
        user_key = await context.api_manager.get_openai_key() if context.api_manager else None
        return user_key or _server_key("OPENAI_API_KEY")


class NotionNodeExecutor(BaseNodeExecutor):
    """Executor for Notion nodes (creates database pages or appends blocks)."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            data = context.node.data or {}
            database_id = str(data.get("database_id", "")).strip()

            # Clean database ID if user passed a Notion URL
            if "/" in database_id:
                raw_id = database_id.split("/")[-1].split("?")[0]
                database_id = raw_id.split("-")[-1] if "-" in raw_id else raw_id
            database_id = database_id.replace("-", "").strip()

            api_key = (
                data.get("api_key")
                or (await context.api_manager.get_api_key("notion_token") if context.api_manager else None)
                or (await context.api_manager.get_api_key("notion") if context.api_manager else None)
                or _server_key("NOTION_API_KEY", "NOTION_TOKEN")
            )
            title = data.get("title") or ""
            content = data.get("content", "")

            # If no explicit content, pull from upstream AI or node output
            if not content:
                for pred_id, pred_result in context.input_data.items():
                    if pred_result and isinstance(pred_result, str):
                        content = pred_result.strip()
                        break

            # If title is blank or default, try to build a clean title from JSON invoice data
            if not title:
                if content:
                    try:
                        clean_c = content
                        if "```json" in clean_c:
                            clean_c = clean_c.split("```json")[-1].split("```")[0].strip()
                        elif "```" in clean_c:
                            clean_c = clean_c.split("```")[-1].split("```")[0].strip()
                        parsed = json.loads(clean_c)
                        if isinstance(parsed, dict):
                            vendor = parsed.get("vendor") or parsed.get("company") or parsed.get("sender")
                            amount = parsed.get("total_amount") or parsed.get("amount") or parsed.get("total")
                            inv_num = parsed.get("invoice_number") or parsed.get("invoice_no")
                            if vendor and amount:
                                title = f"Invoice - {vendor} (${amount})"
                            elif vendor:
                                title = f"Invoice - {vendor}"
                            elif inv_num:
                                title = f"Invoice #{inv_num}"
                    except Exception:
                        pass
                if not title:
                    title = "AutoFlow Invoice Entry"

            if not api_key:
                return ExecutionResult(False, None, "Notion is not connected. Add your Notion token in Settings > API Keys.")

            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Notion-Version": "2022-06-28",
            }

            async with httpx.AsyncClient(timeout=30.0) as client:
                parent_target = None
                parent_type = "database"

                # 1. If user provided database_id, verify whether it is a database or page
                if database_id:
                    try:
                        db_chk = await client.get(f"https://api.notion.com/v1/databases/{database_id}", headers=headers)
                        if db_chk.status_code == 200:
                            parent_target = database_id
                            parent_type = "database"
                        else:
                            pg_chk = await client.get(f"https://api.notion.com/v1/pages/{database_id}", headers=headers)
                            if pg_chk.status_code == 200:
                                parent_target = database_id
                                parent_type = "page"
                    except Exception:
                        parent_target = database_id
                        parent_type = "database"

                # 2. If NO database_id was provided: auto-discover or auto-create!
                if not parent_target:
                    print("🔍 No database_id provided in Notion node; auto-discovering shared Notion resources...")
                    try:
                        search_res = await client.post(
                            "https://api.notion.com/v1/search",
                            headers=headers,
                            json={"page_size": 25}
                        )
                        if search_res.status_code == 200:
                            results = search_res.json().get("results", [])

                            # A. Prefer accessible databases
                            databases = [r for r in results if r.get("object") == "database"]
                            if databases:
                                chosen_db = databases[0]
                                for db_item in databases:
                                    db_title_arr = db_item.get("title", [])
                                    db_title_text = "".join([t.get("plain_text", "") for t in db_title_arr]).lower()
                                    if any(k in db_title_text for k in ["invoice", "autoflow", "billing", "entry", "diode"]):
                                        chosen_db = db_item
                                        break
                                parent_target = chosen_db.get("id")
                                parent_type = "database"
                                print(f"✨ Auto-discovered Notion Database: {parent_target}")
                            else:
                                # B. If no database exists, look for shared pages to create a database or subpage
                                pages = [r for r in results if r.get("object") == "page"]
                                if pages:
                                    parent_page_id = pages[0].get("id")
                                    # Try to create a dedicated database
                                    create_db_payload = {
                                        "parent": {"type": "page_id", "page_id": parent_page_id},
                                        "title": [{"type": "text", "text": {"content": "AutoFlow Invoices & Entries"}}],
                                        "properties": {
                                            "Name": {"title": {}},
                                        }
                                    }
                                    new_db_res = await client.post(
                                        "https://api.notion.com/v1/databases",
                                        headers=headers,
                                        json=create_db_payload
                                    )
                                    if new_db_res.status_code in (200, 201):
                                        parent_target = new_db_res.json().get("id")
                                        parent_type = "database"
                                        print(f"✨ Created new Notion Database: {parent_target}")
                                    else:
                                        # Fallback to subpage directly under the parent page
                                        parent_target = parent_page_id
                                        parent_type = "page"
                                        print(f"✨ Creating page directly under Notion Page: {parent_target}")
                    except Exception as e:
                        print(f"⚠️ Notion auto-discovery failed: {str(e)}")

                if not parent_target:
                    return ExecutionResult(
                        False,
                        None,
                        "No Notion database or page found. Make sure you share at least one page or database with your integration in Notion (open your Notion page -> click '...' at top right -> Add connections -> select your integration)."
                    )

                url = "https://api.notion.com/v1/pages"

                # Detect dynamic title property name for database
                title_prop = "Name"
                if parent_type == "database":
                    try:
                        db_res = await client.get(f"https://api.notion.com/v1/databases/{parent_target}", headers=headers)
                        if db_res.status_code == 200:
                            props = db_res.json().get("properties", {})
                            for p_name, p_meta in props.items():
                                if p_meta.get("type") == "title":
                                    title_prop = p_name
                                    break
                    except Exception:
                        pass

                # Build content blocks
                blocks = []
                if content:
                    clean_text = content.strip()
                    if clean_text.startswith("{") or clean_text.startswith("```"):
                        code_content = clean_text
                        if code_content.startswith("```json"):
                            code_content = code_content[7:]
                        elif code_content.startswith("```"):
                            code_content = code_content[3:]
                        if code_content.endswith("```"):
                            code_content = code_content[:-3]
                        blocks.append({
                            "object": "block",
                            "type": "code",
                            "code": {
                                "language": "json",
                                "rich_text": [{"type": "text", "text": {"content": code_content.strip()[:2000]}}]
                            }
                        })
                    else:
                        blocks.append({
                            "object": "block",
                            "type": "paragraph",
                            "paragraph": {
                                "rich_text": [{"type": "text", "text": {"content": clean_text[:2000]}}]
                            }
                        })

                if parent_type == "database":
                    payload = {
                        "parent": {"database_id": parent_target},
                        "properties": {
                            title_prop: {
                                "title": [{"text": {"content": str(title)[:200]}}]
                            }
                        },
                        "children": blocks
                    }
                else:
                    payload = {
                        "parent": {"page_id": parent_target},
                        "properties": {
                            "title": {
                                "title": [{"text": {"content": str(title)[:200]}}]
                            }
                        },
                        "children": blocks
                    }

                res = await client.post(url, headers=headers, json=payload)
                if res.status_code in (200, 201):
                    res_data = res.json()
                    page_url = res_data.get("url", f"https://notion.so/{parent_target}")
                    return ExecutionResult(True, f"Notion Page Created: {page_url}")

                # If first attempt failed because property name wasn't Name, try fallback to Title
                if res.status_code == 400 and title_prop == "Name" and parent_type == "database":
                    payload["properties"] = {"Title": {"title": [{"text": {"content": str(title)[:200]}}]}}
                    retry_res = await client.post(url, headers=headers, json=payload)
                    if retry_res.status_code in (200, 201):
                        res_data = retry_res.json()
                        page_url = res_data.get("url", f"https://notion.so/{parent_target}")
                        return ExecutionResult(True, f"Notion Page Created: {page_url}")

                return ExecutionResult(False, None, f"Notion API error ({res.status_code}): {res.text}")

        except Exception as e:
            return ExecutionResult(False, None, f"Notion execution error: {str(e)}")


class SlackNodeExecutor(BaseNodeExecutor):
    """Executor for Slack nodes (posts to webhook or chat.postMessage)."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            data = context.node.data or {}
            saved_slack = await context.api_manager.get_api_key("slack_token") if context.api_manager else None
            webhook_url = data.get("webhook_url") or (saved_slack if saved_slack and saved_slack.startswith("http") else None) or _server_key("SLACK_WEBHOOK_URL")
            token = data.get("token") or (saved_slack if saved_slack and not saved_slack.startswith("http") else None) or _server_key("SLACK_BOT_TOKEN")

            # A webhook URL typed into the node is user input, so it gets the same check as API actions
            if data.get("webhook_url"):
                blocked = await _blocked_url_reason(str(data["webhook_url"]))
                if blocked:
                    return ExecutionResult(False, None, f"Slack webhook rejected: {blocked}")

            channel = data.get("channel", "")

            # Message content: from node data or upstream AI / output
            message = data.get("message", "")
            if not message:
                for pred_id, pred_result in context.input_data.items():
                    if pred_result and isinstance(pred_result, str):
                        message = pred_result.strip()
                        break

            if not message:
                message = "AutoFlow automation executed successfully."

            if webhook_url:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    res = await client.post(webhook_url, json={"text": message})
                    if res.status_code == 200:
                        return ExecutionResult(True, f"Slack notification sent: {message[:100]}")
                    return ExecutionResult(False, None, f"Slack webhook error ({res.status_code}): {res.text}")

            if token and not channel:
                # Auto-discover Slack channel
                try:
                    async with httpx.AsyncClient(timeout=10.0) as client:
                        ch_res = await client.get(
                            "https://slack.com/api/conversations.list?types=public_channel,private_channel&limit=25",
                            headers={"Authorization": f"Bearer {token}"}
                        )
                        if ch_res.status_code == 200 and ch_res.json().get("ok"):
                            ch_list = ch_res.json().get("channels", [])
                            if ch_list:
                                chosen = ch_list[0]
                                for ch in ch_list:
                                    if ch.get("name") in ["general", "random", "autoflow", "notifications"]:
                                        chosen = ch
                                        break
                                channel = chosen.get("id") or chosen.get("name")
                                print(f"✨ Auto-discovered Slack channel: #{chosen.get('name')} ({channel})")
                except Exception as ch_err:
                    print(f"ℹ️ Slack channel auto-discovery notice: {ch_err}")

            if token and channel:
                target_ch = channel.lstrip("#")
                headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
                payload = {"channel": target_ch, "text": message}
                async with httpx.AsyncClient(timeout=20.0) as client:
                    res = await client.post("https://slack.com/api/chat.postMessage", headers=headers, json=payload)
                    res_data = res.json()
                    if res_data.get("ok"):
                        return ExecutionResult(True, f"Slack message posted to #{target_ch}")
                    return ExecutionResult(False, None, f"Slack API error: {res_data.get('error')}")

            return ExecutionResult(False, None, "Slack is not connected. Add a webhook address to the step, or a Slack key in Settings > API Keys.")

        except Exception as e:
            return ExecutionResult(False, None, f"Slack execution error: {str(e)}")


class AirtableNodeExecutor(BaseNodeExecutor):
    """Executor for Airtable nodes with auto-discovery and smart field mapping."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            data = context.node.data or {}
            base_id = (data.get("base_id") or "").strip()
            table_name = (data.get("table_name") or "").strip()
            api_key = (
                data.get("api_key")
                or (await context.api_manager.get_api_key("airtable_token") if context.api_manager else None)
                or (await context.api_manager.get_api_key("airtable") if context.api_manager else None)
                or _server_key("AIRTABLE_API_KEY")
            )

            # Extract fields: check explicit fields or extract structured JSON from upstream
            fields = data.get("fields") or {}
            if not fields:
                for pred_id, pred_result in context.input_data.items():
                    if pred_result and isinstance(pred_result, str):
                        clean_c = pred_result.strip()
                        if "```json" in clean_c:
                            clean_c = clean_c.split("```json")[-1].split("```")[0].strip()
                        elif "```" in clean_c:
                            clean_c = clean_c.split("```")[-1].split("```")[0].strip()
                        try:
                            parsed = json.loads(clean_c)
                            if isinstance(parsed, dict):
                                fields = {str(k): (str(v) if not isinstance(v, (int, float, bool)) else v) for k, v in parsed.items()}
                                break
                        except Exception:
                            pass
                        fields = {"Notes": pred_result.strip()[:1000]}
                        break

            if not api_key:
                return ExecutionResult(False, None, "Airtable is not connected. Add your Airtable token in Settings > API Keys.")

            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }

            async with httpx.AsyncClient(timeout=25.0) as client:
                # 1. AUTO-DISCOVERY: If base_id is empty, auto-discover accessible bases
                if not base_id:
                    print("🔍 No base_id provided; auto-discovering accessible Airtable bases...")
                    try:
                        meta_res = await client.get("https://api.airtable.com/v0/meta/bases", headers=headers)
                        if meta_res.status_code == 200:
                            bases = meta_res.json().get("bases", [])
                            if bases:
                                chosen_base = bases[0]
                                for b in bases:
                                    b_name = b.get("name", "").lower()
                                    if any(k in b_name for k in ["autoflow", "invoice", "entry", "automation"]):
                                        chosen_base = b
                                        break
                                base_id = chosen_base.get("id")
                                print(f"✨ Auto-discovered Airtable Base: '{chosen_base.get('name')}' ({base_id})")
                    except Exception as meta_err:
                        print(f"ℹ️ Airtable base auto-discovery notice: {meta_err}")

                if not base_id:
                    return ExecutionResult(
                        False,
                        None,
                        "No accessible Airtable base found. Ensure your Airtable Personal Access Token has 'schema.bases:read' and 'data.records:write' scopes."
                    )

                # 2. AUTO-DISCOVERY: Check tables in the base
                if not table_name or table_name.lower() in {"table 1", "default", ""}:
                    try:
                        tables_res = await client.get(f"https://api.airtable.com/v0/meta/bases/{base_id}/tables", headers=headers)
                        if tables_res.status_code == 200:
                            tables = tables_res.json().get("tables", [])
                            if tables:
                                table_name = tables[0].get("name", "Table 1")
                                print(f"✨ Auto-discovered Airtable Table: '{table_name}'")
                    except Exception as tbl_err:
                        print(f"ℹ️ Airtable table auto-discovery notice: {tbl_err}")

                if not table_name:
                    table_name = "Table 1"

                url = f"https://api.airtable.com/v0/{base_id}/{table_name}"
                res = await client.post(url, headers=headers, json={"fields": fields, "typecast": True})
                if res.status_code in (200, 201):
                    res_json = res.json()
                    record_id = res_json.get("id", "created")
                    record_url = f"https://airtable.com/{base_id}"
                    return ExecutionResult(True, f"Airtable Record Created in '{table_name}': {record_id} ({record_url})")

                # If specific fields failed schema validation, fallback to generic Name/Notes field
                if res.status_code == 422:
                    fallback_fields = {"Notes": str(fields)[:1000]}
                    fallback_res = await client.post(url, headers=headers, json={"fields": fallback_fields, "typecast": True})
                    if fallback_res.status_code in (200, 201):
                        record_id = fallback_res.json().get("id", "created")
                        return ExecutionResult(True, f"Airtable Record Created: {record_id}")

                return ExecutionResult(False, None, f"Airtable API error ({res.status_code}): {res.text}")

        except Exception as e:
            return ExecutionResult(False, None, f"Airtable execution error: {str(e)}")


class GoogleSheetsNodeExecutor(BaseNodeExecutor):
    """Executor for Google Sheets nodes (auto-discovers or creates sheet, appends rows)."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            node = context.node
            data = node.data or {}
            spreadsheet_id = data.get("spreadsheet_id")
            range_name = data.get("range")
            values = data.get("values", [])
            api_manager = context.api_manager

            user_google_token_json = await api_manager.get_google_token_json() if api_manager else None

            if _require_user_owned_keys() and not user_google_token_json:
                return ExecutionResult(
                    False,
                    None,
                    "Missing user Google token. Add google_token_json in Settings > API Keys.",
                )

            if context.lead_rows and not values:
                result = write_to_sheet(
                    spreadsheet_id=spreadsheet_id,
                    range_name=range_name,
                    values=context.lead_rows,
                    token_json=user_google_token_json,
                    lead_log=True,
                )
                if result.startswith("Error:"):
                    return ExecutionResult(False, None, result)
                return ExecutionResult(True, result)

            # Check for parsed document data
            for pred_id, pred_result in context.input_data.items():
                if "Document parsed:" in str(pred_result):
                    values = WorkflowEngine()._extract_sheet_values_from_document(pred_result)
                    if values:
                        break

            # If no explicit values are provided, extract from upstream outputs
            if not values:
                values = WorkflowEngine()._extract_sheet_values_from_upstream(context.input_data)

            if not values:
                formatted_values = None
            elif isinstance(values, list) and len(values) > 0 and isinstance(values[0], str):
                formatted_values = [values]
            else:
                formatted_values = values

            result_str = write_to_sheet(
                spreadsheet_id=spreadsheet_id,
                range_name=range_name,
                values=formatted_values,
                token_json=user_google_token_json,
            )

            if isinstance(result_str, str) and result_str.startswith("Error:"):
                return ExecutionResult(False, None, result_str)

            return ExecutionResult(True, result_str)

        except Exception as e:
            return ExecutionResult(False, None, f"Google Sheets execution error: {str(e)}")


class ApiActionNodeExecutor(BaseNodeExecutor):
    """Universal REST API action executor."""

    async def execute(self, context: NodeExecutionContext) -> ExecutionResult:
        try:
            data = context.node.data or {}
            url = data.get("url", "")
            method = str(data.get("method", "POST")).upper()
            headers = data.get("headers") or {}
            body = data.get("body") or {}

            upstream_text = ""
            for pred_id, pred_result in context.input_data.items():
                if pred_result and isinstance(pred_result, str):
                    upstream_text = pred_result.strip()
                    break

            if not url:
                return ExecutionResult(False, None, "No address set. Add the address to call in the step's settings.")

            blocked = await _blocked_url_reason(url)
            if blocked:
                return ExecutionResult(False, None, f"API Action rejected: {blocked}")

            if not body and upstream_text:
                body = {"payload": upstream_text}
            elif upstream_text:
                body = _fill_upstream(body, upstream_text)

            # Redirects stay disabled (the httpx default) so a public URL cannot bounce to an internal one
            async with httpx.AsyncClient(timeout=30.0) as client:
                res = await client.request(
                    method=method,
                    url=url,
                    headers=headers,
                    json=body if method in ("POST", "PUT", "PATCH") else None,
                )
                if res.status_code >= 400:
                    return ExecutionResult(False, None, f"The API answered {res.status_code}: {res.text[:300]}")
                return ExecutionResult(True, f"API Response ({res.status_code}): {res.text[:300]}")

        except Exception as e:
            return ExecutionResult(False, None, f"API Action error: {str(e)}")


class NodeExecutorFactory:
    """Factory for creating node executors."""

    _executors = {
        "gpt": AINodeExecutor,
        "llama": AINodeExecutor,
        "gemini": AINodeExecutor,
        "claude": AINodeExecutor,
        "mistral": AINodeExecutor,
        "email": EmailNodeExecutor,
        "discord": DiscordNodeExecutor,
        "file_upload": FileUploadNodeExecutor,
        "image_generation": ImageGenerationNodeExecutor,
        "notion": NotionNodeExecutor,
        "slack": SlackNodeExecutor,
        "airtable": AirtableNodeExecutor,
        "google_sheets": GoogleSheetsNodeExecutor,
        "api_action": ApiActionNodeExecutor,
        "integration": ApiActionNodeExecutor,
    }

    @classmethod
    def create_executor(cls, node_type: str) -> Optional[BaseNodeExecutor]:
        """Create appropriate executor for node type."""
        executor_class = cls._executors.get(node_type)
        if executor_class:
            return executor_class()
        return None


class WorkflowEngine:
    """Main workflow execution engine."""

    def __init__(self):
        self.scheduler = WorkflowScheduler()

    async def run_workflow(self, nodes: List[Node], edges: List[Edge], user_id: Optional[str] = None) -> Dict[str, Any]:
        """Run a complete workflow."""
        try:
            # Build execution graph
            graph = self._build_graph(nodes, edges)

            # Get execution order
            execution_order = self._get_execution_order(graph)
            if not execution_order:
                return {"error": "Cycle detected in workflow"}

            # Setup API manager
            api_manager = await get_user_api_manager(user_id) if user_id else None

            # Execute nodes
            results = await self._execute_nodes(graph, execution_order, api_manager, user_id)

            return results

        except Exception as e:
            return {"error": f"Workflow execution failed: {str(e)}"}

    def _build_graph(self, nodes: List[Node], edges: List[Edge]) -> nx.DiGraph:
        """Build NetworkX graph from nodes and edges."""
        graph = nx.DiGraph()

        for node in nodes:
            graph.add_node(node.id, data=node)

        for edge in edges:
            graph.add_edge(edge.source, edge.target)
            print(f"Added edge: {edge.source} -> {edge.target}")

        return graph

    def _get_execution_order(self, graph: nx.DiGraph) -> Optional[List[str]]:
        """Get topological execution order."""
        try:
            execution_order = list(nx.topological_sort(graph))
            print(f"Execution order: {execution_order}")

            for node_id in execution_order:
                node_type = graph.nodes[node_id]["data"].type
                print(f"Node {node_id} ({node_type}) will execute")

            return execution_order

        except nx.NetworkXUnfeasible:
            print("Cycle detected - printing graph structure:")
            print(f"Nodes: {list(graph.nodes())}")
            print(f"Edges: {list(graph.edges())}")
            return None

    async def _execute_nodes(self, graph: nx.DiGraph, execution_order: List[str],
                           api_manager: Any, user_id: Optional[str]) -> Dict[str, Any]:
        """Execute nodes in topological order."""
        results = {}

        for node_id in execution_order:
            node: Node = graph.nodes[node_id]["data"]
            input_data = {
                pred: results.get(pred)
                for pred in graph.predecessors(node_id)
            }

            print(f"Executing node {node_id} ({node.type})")
            print(f"Input data for {node_id}: {input_data}")

            # Check if any predecessor indicates that no trigger data was fired / execution should skip
            skip_reason = None
            for pred_id, pred_res in input_data.items():
                if isinstance(pred_res, SkipSignal):
                    skip_reason = SkipSignal(f"Skipped: Upstream {pred_id} has no new trigger data")
                    break

            if skip_reason:
                print(f"⏭️ Skipping node {node_id} ({node.type}): {skip_reason}")
                results[node_id] = skip_reason
                continue

            # Execute node
            lead_rows = None
            if node.type == "google_sheets" and not (node.data or {}).get("values"):
                lead_rows = self._lead_rows_for_sheet(graph, node_id, results)
            context = NodeExecutionContext(node, input_data, api_manager, user_id, lead_rows)
            result = await self._execute_single_node(context)

            results[node_id] = result
            print(f"Node {node_id} result: {result}")

        return results

    def _lead_rows_for_sheet(self, graph, node_id, results):
        """Keep the webhook's submitted values even when a model sits before Sheets."""
        upstream = dict(nx.single_target_shortest_path_length(graph, node_id))
        lead_sources = []
        models = []
        for upstream_id, distance in upstream.items():
            if not distance:
                continue
            node = graph.nodes[upstream_id]["data"]
            payload = (node.data or {}).get("webhook_payload")
            if node.type == "webhook" and is_lead_submission(payload):
                lead_sources.append((upstream_id, payload))
            elif NodeExecutorFactory._executors.get(node.type) is AINodeExecutor:
                models.append((distance, upstream_id))
        if len(lead_sources) != 1:
            return None
        webhook_id, payload = lead_sources[0]
        scoring_nodes = sorted((distance, model_id) for distance, model_id in models if nx.has_path(graph, webhook_id, model_id))
        analysis = results.get(scoring_nodes[0][1]) if scoring_nodes else None
        return build_lead_rows(payload, analysis)

    async def _execute_single_node(self, context: NodeExecutionContext) -> str:
        """Execute a single node."""
        print(f"Executing {context.node.type} node: {context.node.id}")

        # Try to use specific executor
        executor = NodeExecutorFactory.create_executor(context.node.type)
        if executor:
            result = await executor.execute(context)
            if result.success:
                return result.data
            # Run history marks a node as failed only when its result starts with "Error"
            message = result.error_message or f"Error executing {context.node.type} node"
            return message if message.lower().startswith("error") else f"Error: {message}"

        # Fallback to legacy execution for non-refactored nodes
        return await self._execute_legacy_node(context)

    async def _execute_legacy_node(self, context: NodeExecutionContext) -> str:
        """Execute node using legacy method (for nodes not yet refactored)."""
        node = context.node
        input_data = context.input_data or {}
        api_manager = context.api_manager

        try:
            if node.type == "webhook":
                # A webhook step starts the workflow: it hands on what was sent to it.
                # It must never request its own address, which would start the workflow again.
                payload = node.data.get("webhook_payload")
                if payload in (None, "", {}):
                    return "Webhook step ran by hand, without a request. Data sent to its address will be passed on here."
                return payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False, indent=2)

            elif node.type == "whatsapp":
                return await self._execute_messaging_node(context)

            elif node.type == "schedule":
                cron_expr = node.data.get("cron", "*/1 * * * *")
                return f"Schedule set: {cron_expr}"

            elif node.type == "gmail_trigger":
                return await self._execute_gmail_trigger_node(context)

            elif node.type == "document_parser":
                file_path = self._get_document_parser_file_path(node, input_data)
                updated_data = {**node.data, "file_path": file_path}
                token_json = await api_manager.get_google_token_json() if api_manager else None
                return await self._execute_document_parser(updated_data, token_json)

            elif node.type == "report_generator":
                return await self._execute_report_generator(node, input_data, api_manager)

            elif node.type == "social_media":
                return await self._execute_social_media_node(node, input_data, api_manager)

            elif node.type == "delay":
                return await self._execute_delay_node(node)

            return f"Error: The {node.type} step is not supported"

        except Exception as e:
            return f"Error executing {node.type} node {node.id}: {str(e)}"

    async def _execute_gmail_trigger_node(self, context: NodeExecutionContext) -> str:
        """Execute Gmail trigger node and return latest email event summary."""
        node = context.node
        node_data = node.data or {}

        # Preferred path for scheduled listeners or manual run: payload injected.
        # Consume the injected trigger_payload so it is NOT perpetually replayed on repeated runs.
        trigger_payload = node_data.pop("trigger_payload", None)
        checked = node_data.pop("trigger_checked", False)
        if isinstance(trigger_payload, dict) and trigger_payload.get("message_id"):
            msg_id = trigger_payload.get("message_id")
            user_key = self._gmail_seen_key(context, msg_id)
            if user_key in PROCESSED_GMAIL_MESSAGE_IDS:
                print(f"📩 Gmail trigger: email {msg_id} already processed. Skipping duplicate trigger.")
                return SkipSignal(f"No new emails: Message ID {msg_id} was already processed.")
            PROCESSED_GMAIL_MESSAGE_IDS.add(user_key)
            return format_email_event(trigger_payload)
        if checked:
            return SkipSignal("Skipped: No new Gmail message to process.")

        # Dynamic fallback: if executed directly, fetch latest email matching query/filter
        if context.api_manager:
            try:
                token_json = await context.api_manager.get_gmail_token_json()
                if token_json:
                    query = node_data.get("query", "")
                    label_filter = node_data.get("label_filter", "INBOX")
                    event = await fetch_latest_email_event(token_json=token_json, query=query, label=label_filter)
                    if event and event.get("message_id"):
                        msg_id = event["message_id"]
                        user_key = self._gmail_seen_key(context, msg_id)
                        if user_key in PROCESSED_GMAIL_MESSAGE_IDS:
                            print(f"📩 Gmail trigger: latest email {msg_id} has already been processed. Skipping.")
                            return SkipSignal(f"No new emails: Message ID {msg_id} was already processed.")
                        PROCESSED_GMAIL_MESSAGE_IDS.add(user_key)
                        return format_email_event(event)
            except Exception as e:
                print(f"Gmail trigger fallback error: {str(e)}")

        return SkipSignal("Gmail trigger armed and listening for new emails")

    @staticmethod
    def _gmail_seen_key(context: NodeExecutionContext, msg_id: str) -> str:
        """Per user and per trigger step, so two workflows watching one inbox both get each email."""
        data = context.node.data or {}
        watch = f"{context.node.id}|{data.get('query', '')}|{data.get('label_filter', 'INBOX')}"
        return f"{context.user_id or 'global'}:{watch}:{msg_id}"

    def _extract_sheet_values_from_document(self, pred_result: str) -> Optional[List[List[str]]]:
        """Extract sheet values from parsed document."""
        try:
            json_path = pred_result.split("Document parsed: ")[-1]
            with open(json_path, 'r', encoding='utf-8') as f:
                parsed_data = json.load(f)

            if parsed_data.get('type') == 'excel':
                sheets = parsed_data.get('sheets', {})
                if sheets:
                    first_sheet = list(sheets.values())[0]
                    sheet_values = [first_sheet['columns']]
                    for row_data in first_sheet['data']:
                        row = [str(row_data.get(col, '')) for col in first_sheet['columns']]
                        sheet_values.append(row)
                    return sheet_values
            else:
                metadata = parsed_data.get('metadata', {})
                return [
                    ["Document Info", "Value"],
                    ["File Name", metadata.get('file_name', '')],
                    ["Type", parsed_data.get('type', '')],
                    ["Content", parsed_data.get('content', '')[:1000]]
                ]
        except Exception as e:
            print(f"Error reading parsed document for sheets: {str(e)}")
        return None

    def _extract_sheet_values_from_upstream(self, input_data: Dict[str, Any]) -> List[List[str]]:
        """Build sheet rows from upstream outputs with dynamic schema inference.

        Priority:
        1) Structured AI output (JSON object/list, JSON code fence)
        2) Key-value text blocks ("field: value")
        3) Generic source/output fallback
        """
        structured_tables: List[List[List[str]]] = []
        fallback_rows: List[List[str]] = []

        for pred_id, pred_result in input_data.items():
            if pred_result is None:
                continue

            table = self._coerce_to_sheet_table(pred_result)
            if table:
                structured_tables.append(table)
                continue

            pred_text = str(pred_result).strip()
            if pred_text:
                fallback_rows.append([pred_id, pred_text])

        if structured_tables:
            # If multiple structured tables exist, prefer the latest one
            # (typically closest predecessor AI output).
            return structured_tables[-1]

        if fallback_rows:
            return [["Source", "Output"], *fallback_rows]

        return [["Output"], ["No upstream data received"]]

    def _coerce_to_sheet_table(self, value: Any) -> Optional[List[List[str]]]:
        """Try converting arbitrary value into a tabular [rows][cols] shape."""
        parsed = value

        if isinstance(value, str):
            parsed = self._try_parse_structured_text(value)
            if parsed is None:
                return None

        if isinstance(parsed, dict):
            headers = list(parsed.keys())
            return [headers, [self._to_cell(parsed.get(k)) for k in headers]]

        if isinstance(parsed, list):
            if not parsed:
                return None

            if all(isinstance(item, dict) for item in parsed):
                headers: List[str] = []
                for item in parsed:
                    for key in item.keys():
                        if key not in headers:
                            headers.append(key)

                rows: List[List[str]] = [headers]
                for item in parsed:
                    rows.append([self._to_cell(item.get(h)) for h in headers])
                return rows

            if all(isinstance(item, (list, tuple)) for item in parsed):
                rows: List[List[str]] = []
                for item in parsed:
                    rows.append([self._to_cell(cell) for cell in item])
                return rows if rows else None

            return [["value"], *[[self._to_cell(item)] for item in parsed]]

        return None

    def _try_parse_structured_text(self, text: str) -> Optional[Any]:
        """Parse structured content from text (JSON fence, JSON, key-value lines)."""
        raw = text.strip()
        if not raw:
            return None

        # 1) JSON code block
        code_match = re.search(r"```(?:json)?\s*(.*?)```", raw, flags=re.IGNORECASE | re.DOTALL)
        if code_match:
            candidate = code_match.group(1).strip()
            try:
                return json.loads(candidate)
            except Exception:
                pass

        # 2) Raw JSON
        try:
            return json.loads(raw)
        except Exception:
            pass

        # 3) Simple key-value text blocks
        kv_pairs = {}
        lines = [line.strip() for line in raw.splitlines() if line.strip()]
        for line in lines:
            if ":" not in line:
                continue
            key, val = line.split(":", 1)
            key = key.strip().lstrip("-*")
            val = val.strip()
            if key and val:
                kv_pairs[key] = val

        if len(kv_pairs) >= 2:
            return kv_pairs

        return None

    def _to_cell(self, value: Any) -> str:
        """Normalize arbitrary values to safe sheet cell strings."""
        if value is None:
            return ""
        if isinstance(value, (dict, list)):
            try:
                return json.dumps(value, ensure_ascii=False)
            except Exception:
                return str(value)
        return str(value)

    def _get_document_parser_file_path(self, node: Node, input_data: Dict[str, Any]) -> str:
        """Get file path for document parser with enhanced download capability."""
        file_path = node.data.get("file_path", "")

        for pred_id, pred_result in input_data.items():
            pred_str = str(pred_result)
            if "File uploaded:" in pred_str:
                drive_url = pred_str.split("File uploaded: ")[-1].strip()
                print(f"📥 Attempting to download file for parsing: {drive_url}")
                return drive_url  # Return the URL directly, handle download in async method
            # If the predecessor already returned a parsed document path, pass it through
            if "Document parsed:" in pred_str:
                parsed_path = pred_str.split("Document parsed: ")[-1].strip()
                if os.path.exists(parsed_path):
                    return parsed_path

        # Use the pre-configured file path from node data
        if file_path and os.path.exists(file_path):
            print(f"📄 Using pre-configured document: {file_path}")
            return file_path

        return file_path

    async def _execute_messaging_node(self, context: NodeExecutionContext) -> str:
        """Execute WhatsApp Cloud API node."""
        node = context.node
        input_data = context.input_data or {}
        api_manager = context.api_manager

        # Build message, optionally appending predecessor output
        message = node.data.get("message", "")
        if not message:
            # Use predecessor output as the message body
            for pred_result in input_data.values():
                pred_str = str(pred_result)
                if pred_str and not pred_str.startswith("Schedule set:"):
                    message = pred_str
                    break

        node_data = {**node.data, "message": message}

        user_whatsapp_token = None
        user_whatsapp_phone_number_id = None
        if api_manager:
            whatsapp_token = await api_manager.get_whatsapp_token()
            whatsapp_phone_number_id = await api_manager.get_whatsapp_phone_number_id()
            user_whatsapp_token = whatsapp_token
            user_whatsapp_phone_number_id = whatsapp_phone_number_id
            if whatsapp_token and not node_data.get("access_token"):
                node_data["access_token"] = whatsapp_token
            if whatsapp_phone_number_id and not node_data.get("phone_number_id"):
                node_data["phone_number_id"] = whatsapp_phone_number_id

        if _require_user_owned_keys() and (not user_whatsapp_token or not user_whatsapp_phone_number_id):
            return (
                "Error: Missing user WhatsApp credentials. "
                "Add WhatsApp token and phone_number_id in Settings > API Keys."
            )

        print(f"Executing whatsapp node: {node.id}")
        return await run_whatsapp_node(node_data)

    async def _execute_document_parser(self, node_data: Dict[str, Any], token_json: Optional[str] = None) -> str:
        """Execute document parser with enhanced file handling and cleanup."""
        print(f"🔧 Attempting to import document parser...")

        # Get the file path (potentially a URL that needs downloading)
        file_path_or_url = node_data.get("file_path", "")

        # Check if we need to download the file first
        if file_path_or_url.startswith("http"):
            print(f"📥 Need to download file from: {file_path_or_url}")
            try:
                # Download the file asynchronously
                local_path = await self._download_file_for_parsing(file_path_or_url, token_json)
                if local_path:
                    print(f"✅ Successfully downloaded file to: {local_path}")
                    # Update node data with local path
                    node_data = {**node_data, "file_path": local_path}
                    file_path = local_path
                    is_temp_file = local_path.startswith("temp_downloads")
                else:
                    return "Error: Failed to download file for parsing"
            except Exception as e:
                return f"Error: Failed to download file: {str(e)}"
        else:
            file_path = file_path_or_url
            is_temp_file = file_path.startswith("temp_downloads") if file_path else False

        # Validate that we have a file path
        if not file_path:
            return "Error: No document configured. Double-click the Document Parser node and upload a file first."

        if not os.path.exists(file_path):
            return f"Error: File not found at path: {file_path}. Please re-upload the document in the node settings."

        try:
            # Try multiple import methods
            methods = [
                lambda: self._import_document_parser_method1(),
                lambda: self._import_document_parser_method2(),
                lambda: self._import_document_parser_method3(),
                lambda: self._import_document_parser_method4(),
            ]

            for i, method in enumerate(methods, 1):
                try:
                    run_document_parser_node = method()
                    print(f"✅ Method {i}: Successfully imported document parser")

                    # Execute document parsing
                    result = await run_document_parser_node(node_data)

                    # Clean up temporary file if needed
                    if is_temp_file:
                        await self._cleanup_temp_files(file_path)

                    return result

                except Exception as e:
                    print(f"❌ Method {i} failed: {str(e)}")
                    continue

            # If all methods fail
            error_msg = (
                f"Error: Could not import document parser service. "
                f"Tried {len(methods)} different methods. "
                f"File path: {file_path}"
            )
            print(f"❌ {error_msg}")

            # Clean up temporary file even on failure
            if is_temp_file:
                await self._cleanup_temp_files(file_path)

            return error_msg

        except Exception as e:
            # Clean up temporary file on any error
            if is_temp_file:
                await self._cleanup_temp_files(file_path)

            error_msg = f"Document parsing failed: {str(e)}"
            print(f"❌ {error_msg}")
            return error_msg

    def _import_document_parser_method1(self):
        from services.document_parser import run_document_parser_node
        return run_document_parser_node

    def _import_document_parser_method2(self):
        import services.document_parser as doc_parser
        return doc_parser.run_document_parser_node

    def _import_document_parser_method3(self):
        import importlib
        doc_parser_module = importlib.import_module('services.document_parser')
        return getattr(doc_parser_module, 'run_document_parser_node')

    def _import_document_parser_method4(self):
        services_path = os.path.join(os.path.dirname(__file__), '..', '..', 'services')
        abs_services_path = os.path.abspath(services_path)

        if abs_services_path not in sys.path:
            sys.path.insert(0, abs_services_path)
            print(f"Added to path: {abs_services_path}")

        from services import run_document_parser_node
        return run_document_parser_node

    # Longest wait a delay step may hold a run open for; runs happen inside one web request
    MAX_DELAY_SECONDS = 120

    async def _execute_delay_node(self, node: Node) -> str:
        data = node.data or {}
        try:
            amount = float(data.get("duration", data.get("seconds", 5)) or 0)
        except (TypeError, ValueError):
            return "Error: The delay must be a number"
        unit = str(data.get("unit") or "seconds").lower()
        seconds = amount * {"seconds": 1, "minutes": 60, "hours": 3600}.get(unit, 1)
        if seconds < 0:
            return "Error: The delay cannot be negative"
        if seconds > self.MAX_DELAY_SECONDS:
            return f"Error: Delays can be at most {self.MAX_DELAY_SECONDS // 60} minutes"
        await asyncio.sleep(seconds)
        return f"Waited {amount:g} {unit}"

    async def _execute_social_media_node(self, node: Node, input_data: Dict[str, Any], api_manager: Any = None) -> str:
        data = dict(node.data or {})
        content = (data.get("content") or "").strip()
        image_path = data.get("image_path") or ""
        for pred_result in input_data.values():
            text = str(pred_result or "")
            if not image_path and "Image generated:" in text:
                image_path = text.split("Image generated: ")[-1].strip()
            elif not content and text.strip() and not isinstance(pred_result, SkipSignal):
                content = text.strip()

        credentials = {}
        if api_manager:
            for name in ("twitter_api_key", "twitter_api_secret", "twitter_access_token", "twitter_access_secret", "linkedin_token", "instagram_token"):
                credentials[name] = await api_manager.get_api_key(name)
        if not _require_user_owned_keys():
            fallback = {
                "twitter_api_key": "TWITTER_API_KEY", "twitter_api_secret": "TWITTER_API_SECRET",
                "twitter_access_token": "TWITTER_ACCESS_TOKEN", "twitter_access_secret": "TWITTER_ACCESS_TOKEN_SECRET",
                "linkedin_token": "LINKEDIN_ACCESS_TOKEN", "instagram_token": "INSTAGRAM_ACCESS_TOKEN",
            }
            for name, env_name in fallback.items():
                credentials[name] = credentials.get(name) or os.getenv(env_name)

        if data.get("webhook_url"):
            blocked = await _blocked_url_reason(str(data["webhook_url"]))
            if blocked:
                return f"Error: Webhook rejected: {blocked}"

        return await run_social_media_node({**data, "content": content, "image_path": image_path, "credentials": credentials})

    async def _download_file_for_parsing(self, url: str, token_json: Optional[str] = None) -> Optional[str]:
        """Fetch a Drive file that an earlier step uploaded, so it can be parsed."""
        match = re.search(r"/d/([A-Za-z0-9_-]+)", url) or re.search(r"[?&]id=([A-Za-z0-9_-]+)", url)
        if not match:
            return None
        return await download_from_drive(match.group(1), token_json=token_json)

    async def _cleanup_temp_files(self, path: str) -> None:
        try:
            if path and os.path.exists(path):
                os.remove(path)
        except OSError as e:
            print(f"Could not remove temporary file {path}: {e}")

    def _add_document_content_to_report(self, report_content: str, report_data: Dict[str, Any], pred_result: str):
        """Add a parsed document's text to the report being built."""
        json_path = pred_result.split("Document parsed: ")[-1].strip()
        try:
            with open(json_path, "r", encoding="utf-8") as f:
                parsed = json.load(f)
        except Exception as e:
            report_content += f"## Document\n\nThe document could not be read: {e}\n\n"
            return report_content, report_data
        name = parsed.get("metadata", {}).get("file_name", os.path.basename(json_path))
        content = (parsed.get("content") or "").strip()
        if len(content) > 8000:
            content = content[:8000] + "\n\n... (shortened)"
        report_content += f"## Document: {name}\n\n{content or 'No text could be read from this document.'}\n\n"
        report_data["document"] = name
        return report_content, report_data

    async def _execute_report_generator(self, node: Node, input_data: Dict[str, Any], api_manager: Any = None) -> str:
        """Execute report generator with enhanced content from all connected nodes."""
        title = node.data.get("title", "AutoFlow Report")
        content = node.data.get("content", "")
        format_type = node.data.get("format", "pdf")
        google_token_json = await api_manager.get_google_token_json() if api_manager else None

        report_content = content if content else "# AutoFlow Workflow Report\n\n"
        report_data = {}

        # Enhanced processing of input data for report content
        for pred_id, pred_result in input_data.items():
            if pred_result and isinstance(pred_result, str):
                print(f"📊 Processing input from node {pred_id}: {pred_result[:100]}...")

                if "File uploaded:" in pred_result:
                    report_content, report_data = await self._add_file_upload_content_to_report(
                        report_content, report_data, pred_result, pred_id, google_token_json)
                elif "Document parsed:" in pred_result:
                    report_content, report_data = self._add_document_content_to_report(
                        report_content, report_data, pred_result)
                elif ContentProcessor._is_ai_content(pred_result):
                    ai_model = ContentProcessor._determine_ai_model(pred_id)
                    report_content += f"## {ai_model} Analysis\n\n{pred_result}\n\n"
                    report_data[f"ai_response_{pred_id}"] = pred_result[:200] + "..." if len(pred_result) > 200 else pred_result
                elif "Image generated:" in pred_result:
                    image_path = pred_result.split("Image generated: ")[-1]
                    image_filename = os.path.basename(image_path)
                    report_content += f"## Generated Image\n\nImage created: {image_filename}\n\n"
                    report_data["generated_image"] = image_filename
                elif "Email sent successfully" in pred_result:
                    report_content += f"## Email Notification\n\n{pred_result}\n\n"
                    report_data[f"email_result_{pred_id}"] = pred_result
                elif "Webhook" in pred_result and "executed successfully" in pred_result:
                    report_content += f"## Webhook Execution\n\n{pred_result}\n\n"
                    report_data[f"webhook_result_{pred_id}"] = pred_result
                else:
                    # Generic result processing
                    report_content += f"## Node {pred_id} Result\n\n{pred_result}\n\n"
                    report_data[f"node_result_{pred_id}"] = pred_result[:100] + "..." if len(pred_result) > 100 else pred_result

        # Add workflow metadata
        report_data.update({
            "workflow_execution_time": datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            "total_nodes_processed": len(input_data),
            "report_generated_by": "AutoFlow Report Generator",
            "input_node_count": len([pred_id for pred_id, result in input_data.items() if result])
        })

        updated_data = {
            **node.data,
            "title": title,
            "content": report_content,
            "format": format_type,
            "data": report_data
        }

        print(f"📊 Generated report with {len(report_content)} characters of content")
        print(f"📈 Report data keys: {list(report_data.keys())}")

        return await run_report_generator_node(updated_data)

    async def _add_file_upload_content_to_report(
        self,
        content: str,
        data: Dict[str, Any],
        pred_result: str,
        pred_id: str,
        google_token_json: Optional[str] = None,
    ) -> tuple:
        """Enhanced file upload content processing for reports."""
        try:
            file_url = pred_result.split("File uploaded: ")[-1].strip()
            print(f"📁 Processing uploaded file for report: {file_url}")

            # Extract file ID from Google Drive URL and get file info
            if "drive.google.com" in file_url and "/d/" in file_url:
                file_id = file_url.split("/d/")[1].split("/")[0]
                print(f"📋 Extracted file ID: {file_id}")

                # Try to get file metadata
                try:
                    from services.file_upload import get_drive_file_info
                    file_info_result = await get_drive_file_info(file_id, token_json=google_token_json)

                    if file_info_result.get("success"):
                        file_info = file_info_result["file_info"]

                        content += f"## Uploaded File Analysis\n\n"
                        content += f"**File Name:** {file_info.get('name', 'Unknown')}\n\n"
                        content += f"**File Type:** {file_info.get('mimeType', 'Unknown')}\n\n"
                        content += f"**File Size:** {self._format_file_size(file_info.get('size'))}\n\n"
                        content += f"**Upload Date:** {file_info.get('createdTime', 'Unknown')}\n\n"
                        content += f"**File URL:** [View File]({file_url})\n\n"

                        if file_info.get('isGoogleWorkspace'):
                            content += f"**Type:** Google Workspace Document\n\n"

                        # Store detailed file info in report data
                        data[f"uploaded_file_{pred_id}"] = {
                            "name": file_info.get('name'),
                            "type": file_info.get('mimeType'),
                            "size": file_info.get('size'),
                            "url": file_url,
                            "created": file_info.get('createdTime'),
                            "is_workspace": file_info.get('isGoogleWorkspace', False)
                        }

                        # Try to download and analyze the file content if it's a document
                        if self._is_analyzable_file(file_info.get('mimeType', '')):
                            content += await self._analyze_uploaded_file_content(
                                file_id,
                                file_info,
                                google_token_json,
                            )

                    else:
                        # Fallback if we can't get file info
                        content += f"## Uploaded File\n\n"
                        content += f"**File URL:** [View File]({file_url})\n\n"
                        content += f"**Note:** Could not retrieve detailed file information.\n\n"

                        data[f"uploaded_file_{pred_id}"] = {
                            "url": file_url,
                            "status": "info_unavailable"
                        }

                except Exception as file_error:
                    print(f"⚠️ Could not get file info: {str(file_error)}")
                    content += f"## Uploaded File\n\n"
                    content += f"**File URL:** [View File]({file_url})\n\n"
                    content += f"**Error:** Could not retrieve file details - {str(file_error)}\n\n"

                    data[f"uploaded_file_{pred_id}"] = {
                        "url": file_url,
                        "error": str(file_error)
                    }
            else:
                # Handle non-Google Drive URLs
                content += f"## Uploaded File\n\n"
                content += f"**File URL:** {file_url}\n\n"
                data[f"uploaded_file_{pred_id}"] = {"url": file_url}

        except Exception as e:
            print(f"❌ Error processing uploaded file: {str(e)}")
            content += f"## File Upload Error\n\nError processing uploaded file: {str(e)}\n\n"
            data[f"upload_error_{pred_id}"] = str(e)

        return content, data

    def _format_file_size(self, size_bytes):
        """Format file size in human readable format."""
        if not size_bytes or not str(size_bytes).isdigit():
            return "Unknown"

        size_bytes = int(size_bytes)
        if size_bytes < 1024:
            return f"{size_bytes} bytes"
        elif size_bytes < 1024 * 1024:
            return f"{size_bytes / 1024:.1f} KB"
        elif size_bytes < 1024 * 1024 * 1024:
            return f"{size_bytes / (1024 * 1024):.1f} MB"
        else:
            return f"{size_bytes / (1024 * 1024 * 1024):.1f} GB"

    def _is_analyzable_file(self, mime_type: str) -> bool:
        """Check if file type can be analyzed for content."""
        analyzable_types = [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/plain',
            'text/csv',
            'application/json',
            'application/vnd.google-apps.document',
            'application/vnd.google-apps.spreadsheet'
        ]
        return any(mime_type.startswith(t) for t in analyzable_types)

    async def _analyze_uploaded_file_content(
        self,
        file_id: str,
        file_info: dict,
        google_token_json: Optional[str] = None,
    ) -> str:
        """Download and analyze file content for the report with enhanced resume analysis."""
        try:
            print(f"🔍 Attempting to analyze file content for report...")

            # Download the file
            local_path = await download_from_drive(file_id, token_json=google_token_json)
            if not local_path or not os.path.exists(local_path):
                return "**Content Analysis:** Could not download file for analysis.\n\n"

            # Parse the document
            try:
                from services.document_parser import run_document_parser_node
                parse_result = await run_document_parser_node({"file_path": local_path})

                if "Document parsed:" in parse_result:
                    json_path = parse_result.split("Document parsed: ")[-1]

                    if os.path.exists(json_path):
                        with open(json_path, 'r', encoding='utf-8') as f:
                            parsed_data = json.load(f)

                        content_analysis = "### Content Analysis\n\n"

                        # Add document metadata
                        metadata = parsed_data.get('metadata', {})
                        document_content = parsed_data.get('content', '')

                        # Enhanced analysis for resume files
                        if self._is_resume_file(file_info.get('name', ''), document_content):
                            content_analysis += await self._analyze_resume_content(document_content, metadata)
                        else:
                            # General document analysis
                            content_analysis += self._analyze_general_document(document_content, metadata, parsed_data)

                        # Cleanup temp files
                        try:
                            if local_path.startswith("downloads"):
                                os.remove(local_path)
                            if os.path.exists(json_path):
                                os.remove(json_path)
                        except:
                            pass

                        return content_analysis

                else:
                    return f"**Content Analysis:** {parse_result}\n\n"

            except Exception as parse_error:
                print(f"⚠️ Document parsing failed: {str(parse_error)}")
                return f"**Content Analysis:** Could not parse document - {str(parse_error)}\n\n"

        except Exception as e:
            print(f"⚠️ File analysis error: {str(e)}")
            return f"**Content Analysis:** Analysis failed - {str(e)}\n\n"

    def _is_resume_file(self, filename: str, content: str) -> bool:
        """Check if the file appears to be a resume/CV."""
        filename_lower = filename.lower()
        content_lower = content.lower()

        # Check filename indicators
        resume_keywords_filename = ['resume', 'cv', 'curriculum', 'vitae']
        filename_indicators = any(keyword in filename_lower for keyword in resume_keywords_filename)

        # Check content indicators
        resume_keywords_content = [
            'experience', 'education', 'skills', 'employment', 'work history',
            'qualifications', 'achievements', 'objective', 'summary', 'career',
            'projects', 'certifications', 'languages', 'references'
        ]
        content_indicators = sum(1 for keyword in resume_keywords_content if keyword in content_lower)

        return filename_indicators or content_indicators >= 3

    async def _analyze_resume_content(self, content: str, metadata: dict) -> str:
        """Analyze resume content and extract key information."""
        analysis = "**Document Type:** Resume/CV\n\n"

        if metadata:
            if 'character_count' in metadata:
                analysis += f"**Character Count:** {metadata['character_count']:,}\n"
            if 'word_count' in metadata:
                analysis += f"**Word Count:** {metadata['word_count']:,}\n"
            analysis += "\n"

        # Extract key sections
        sections = self._extract_resume_sections(content)

        if sections:
            analysis += "**Resume Structure Analysis:**\n\n"

            for section_name, section_content in sections.items():
                if section_content:
                    analysis += f"- **{section_name}:** {len(section_content)} characters\n"

            analysis += "\n"

        # Extract key information
        key_info = self._extract_key_resume_info(content)

        if key_info:
            analysis += "**Key Information Extracted:**\n\n"

            if key_info.get('contact_info'):
                analysis += f"- **Contact Information:** Found {len(key_info['contact_info'])} contact items\n"

            if key_info.get('skills'):
                analysis += f"- **Skills Mentioned:** {len(key_info['skills'])} skills identified\n"

            if key_info.get('experience_years'):
                analysis += f"- **Experience Indicators:** {key_info['experience_years']} year references found\n"

            if key_info.get('education'):
                analysis += f"- **Education:** {len(key_info['education'])} education-related terms\n"

            analysis += "\n"

        # Content preview
        if len(content) > 500:
            content_preview = content[:500] + "..."
            analysis += f"**Content Preview:**\n\n```\n{content_preview}\n```\n\n"
        else:
            analysis += f"**Full Content:**\n\n```\n{content}\n```\n\n"

        return analysis

    def _extract_resume_sections(self, content: str) -> dict:
        """Extract common resume sections."""
        import re

        sections = {}
        content_lower = content.lower()

        # Common section headers
        section_patterns = {
            'Summary/Objective': r'(summary|objective|profile|overview)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)',
            'Experience': r'(experience|employment|work history|professional experience)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)',
            'Education': r'(education|academic|qualifications|degree)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)',
            'Skills': r'(skills|competencies|technical skills|core competencies)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)',
            'Projects': r'(projects|portfolio|work samples)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)',
            'Certifications': r'(certifications|certificates|licenses)[\s\S]*?(?=\n[A-Z]|\n\n|\Z)'
        }

        for section_name, pattern in section_patterns.items():
            matches = re.findall(pattern, content_lower, re.IGNORECASE | re.MULTILINE)
            if matches:
                sections[section_name] = matches[0]

        return sections

    def _extract_key_resume_info(self, content: str) -> dict:
        """Extract key resume information."""
        import re

        key_info = {}

        # Extract contact information patterns
        email_pattern = r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b'
        phone_pattern = r'[\+]?[1-9]?[0-9]{7,15}'

        emails = re.findall(email_pattern, content)
        phones = re.findall(phone_pattern, content)

        contact_info = []
        if emails:
            contact_info.extend(emails)
        if phones:
            contact_info.extend(phones)

        key_info['contact_info'] = contact_info

        # Extract skills (common technical terms)
        skill_keywords = [
            'python', 'java', 'javascript', 'react', 'node', 'sql', 'html', 'css',
            'aws', 'docker', 'kubernetes', 'git', 'agile', 'scrum', 'machine learning',
            'data analysis', 'project management', 'leadership', 'communication'
        ]

        found_skills = [skill for skill in skill_keywords if skill.lower() in content.lower()]
        key_info['skills'] = found_skills

        # Extract experience years
        year_pattern = r'\b(19|20)\d{2}\b'
        years = re.findall(year_pattern, content)
        key_info['experience_years'] = len(set(years))

        # Extract education keywords
        education_keywords = [
            'bachelor', 'master', 'phd', 'degree', 'university', 'college',
            'graduate', 'undergraduate', 'diploma', 'certification'
        ]

        found_education = [edu for edu in education_keywords if edu.lower() in content.lower()]
        key_info['education'] = found_education

        return key_info

    def _analyze_general_document(self, content: str, metadata: dict, parsed_data: dict) -> str:
        """Analyze general document content."""
        analysis = f"**Document Type:** {parsed_data.get('type', 'Unknown').upper()}\n\n"

        # Add document metadata
        if metadata:
            if 'character_count' in metadata:
                analysis += f"**Character Count:** {metadata['character_count']:,}\n"
            if 'word_count' in metadata:
                analysis += f"**Word Count:** {metadata['word_count']:,}\n"
            analysis += "\n"

        # Add Excel-specific information
        if parsed_data.get('type') == 'excel':
            sheets = parsed_data.get('sheets', {})
            if sheets:
                analysis += f"**Spreadsheet Information:**\n\n"
                for sheet_name, sheet_data in sheets.items():
                    analysis += f"- **{sheet_name}:** {sheet_data.get('shape', {}).get('rows', 0)} rows, {sheet_data.get('shape', {}).get('columns', 0)} columns\n"
                analysis += "\n"

        # Content preview
        if content:
            if len(content) > 1000:
                content_summary = content[:1000] + "..."
                analysis += f"**Content Preview:**\n\n```\n{content_summary}\n```\n\n"
            else:
                analysis += f"**Full Content:**\n\n```\n{content}\n```\n\n"

        return analysis

# Global workflow engine instance
workflow_engine = WorkflowEngine()

# Maintain backward compatibility
scheduler = workflow_engine.scheduler.scheduler

def schedule_task(cron_expr: str, workflow: Dict[str, Any]) -> None:
    """Schedule a workflow task (backward compatibility)."""
    workflow_engine.scheduler.schedule_task(cron_expr, workflow)

def parse_cron_expr(expr: str) -> Dict[str, str]:
    """Parse cron expression (backward compatibility)."""
    return workflow_engine.scheduler._parse_cron_expr(expr)

def run_workflow_sync(workflow: Dict[str, Any]) -> Any:
    """Run workflow synchronously (backward compatibility)."""
    return workflow_engine.scheduler._run_workflow_sync(workflow)

async def run_workflow_engine(nodes: List[Node], edges: List[Edge], user_id: str = None) -> Dict[str, Any]:
    """Run workflow engine (backward compatibility)."""
    return await workflow_engine.run_workflow(nodes, edges, user_id)

async def execute_node(node: Node, input_data: Dict[str, Any] = None, api_manager=None) -> str:
    """Execute single node (backward compatibility)."""
    context = NodeExecutionContext(node, input_data or {}, api_manager)
    return await workflow_engine._execute_single_node(context)