from fastapi import FastAPI, File, UploadFile, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ValidationError
from typing import List, Dict, Optional, Any, Tuple
from dotenv import load_dotenv
import os
import tempfile
import json
import re
import asyncio
import copy
import hashlib
import hmac
from urllib.parse import quote_plus

# Load .env from the backend directory regardless of where uvicorn is launched from
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

from .models.workflow import Node, Edge, Workflow
from .lead_forms import lead_routes
from .prompts.workflow_prompt import (
    SYSTEM_PROMPT,
    MODIFY_SYSTEM_PROMPT,
    ALLOWED_GENERATION_NODE_TYPES,
    NODE_DATA_FIELDS,
)
from .core.runner import SkipSignal, build_workflow_graph, run_workflow_engine
from services import gemini, cloudflare_ai
from services.gpt import run_gpt_node, fetch_live_models, KNOWN_GROQ_MODELS, openai_model_id
from fastapi.middleware.cors import CORSMiddleware
from services.scheduler import schedule_workflow
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
import time
import shutil
from .models.user import UserCreate, UserLogin, User, UserResponse
from .auth.auth import hash_password, verify_password, create_access_token, get_current_user
from .stats import check_password, collect_stats
from .database.connection import connect_to_mongo, close_mongo_connection, get_database, db
from bson import ObjectId
from .database.user_operations import create_user, get_user_by_email, get_user_by_id, update_user_stats, update_last_login, update_user
from .database.workflow_operations import save_workflow, get_user_workflows, update_workflow, delete_workflow, save_execution_history, get_execution_history
from datetime import datetime, timedelta, timezone
import uuid
from .auth.email_service import send_password_reset_email
from services.api_key_manager import get_user_api_manager
from services.gmail_trigger import fetch_latest_email_event
from google_auth_oauthlib.flow import Flow
# Add fallback import for encryption
try:
    from .utils.encryption import encrypt_api_key, decrypt_api_key
except ImportError:
    # Fallback functions if encryption module is not available
    def encrypt_api_key(api_key: str):
        return {"encrypted": api_key, "version": "fallback"}

    def decrypt_api_key(encrypted_data):
        if isinstance(encrypted_data, dict):
            return encrypted_data.get("encrypted", "")
        return str(encrypted_data) if encrypted_data else ""

app = FastAPI(title="AutoFlow API", description="Visual Workflow Automation Platform")

# Add event handlers for database connection
@app.on_event("startup")
async def startup_event():
    """Initialize database connection on startup"""
    global listener_event_loop
    try:
        listener_event_loop = asyncio.get_running_loop()

        # Check if we should force in-memory mode
        if os.getenv("FORCE_IN_MEMORY_DB", "").lower() == "true":
            print("⚠️ FORCE_IN_MEMORY_DB is set to true")
            print("⚠️ Using in-memory database instead of MongoDB")
            # Relative: started from the repo root, "app" is the root app.py, not this package
            from .database.connection import use_in_memory_mode
            await use_in_memory_mode()
        else:
            await connect_to_mongo()
        if os.getenv("REQUIRE_MONGODB") == "1" and db.in_memory_mode:
            raise RuntimeError("MongoDB required for this deployment")

        if not db.in_memory_mode:
            await _restore_saved_webhooks()

        print("✅ AutoFlow API started successfully")

        # Add test data in memory mode
        if (db.in_memory_mode and os.getenv("FORCE_IN_MEMORY_DB", "").lower() == "true"
                and os.getenv("APP_ENV", "").lower() in {"dev", "development", "local", "test"}):
            await create_test_data()

    except Exception as e:
        if os.getenv("REQUIRE_MONGODB") == "1":
            raise
        print(f"⚠️ AutoFlow API started with warnings: {str(e)}")
        print("🔄 The API will continue to run with limited functionality")

async def create_test_data():
    """Create some test data when running in memory mode"""

    # Create test user
    test_user = {
        "_id": "1",
        "name": "Test User",
        "email": "test@autoflow.com",
        "password": hash_password("password123"),
        "created_at": datetime.utcnow(),
        "is_active": True,
        "profile": {
            "workspace": "Test Workspace",
            "plan": "Free Plan",
            "workflow_count": 1,
            "execution_count": 5
        }
    }

    # Add test user to in-memory database
    await db.database.users.insert_one(test_user)

    # Create test workflow
    test_workflow = {
        "_id": "1",
        "user_id": "1",
        "name": "Test Workflow",
        "nodes": [
            {
                "id": "1",
                "type": "gpt",
                "data": {"label": "GPT Node", "model": "openai/gpt-oss-120b"},
                "position": {"x": 100, "y": 100}
            }
        ],
        "edges": [],
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow(),
        "is_active": True
    }

    # Add test workflow to in-memory database
    await db.database.workflows.insert_one(test_workflow)

    print("🧪 Created test data for in-memory mode")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for testing
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

scheduler = BackgroundScheduler()
scheduler.start()
listener_event_loop: Optional[asyncio.AbstractEventLoop] = None

gmail_trigger_state: Dict[str, str] = {}
google_oauth_state_store: Dict[str, Dict[str, Any]] = {}
active_workflow_runs: Dict[str, Dict[str, Any]] = {}

# Workflows behind schedule and Gmail listener jobs, keyed by job ID.
trigger_workflows: Dict[str, Workflow] = {}

@app.get("/_internal/activity", include_in_schema=False)
async def container_activity():
    return {"busy": bool(scheduler.get_jobs()) or any(
        run.get("status") == "running" for run in active_workflow_runs.values()
    )}

def _active_run_key(user_id: str, workflow_id: Optional[str]) -> str:
    return f"{user_id}:{workflow_id or 'current_canvas'}"

def _job_id(kind: str, user_id: str, workflow_id: Optional[str], node_id: str) -> str:
    """Scheduler job ID, unique per user, workflow and node."""
    return "|".join([kind, user_id, workflow_id or "current_canvas", node_id])

def _user_jobs(user_id: str, workflow_id: Optional[str] = None) -> List[Tuple[Any, str, str, str]]:
    """The user's live jobs as (job, kind, workflow_id, node_id), optionally for one workflow."""
    found = []
    for job in scheduler.get_jobs():
        parts = job.id.split("|", 3)
        if len(parts) != 4 or parts[1] != user_id:
            continue
        if workflow_id is not None and parts[2] != workflow_id:
            continue
        found.append((job, parts[0], parts[2], parts[3]))
    return found

async def _set_workflow_status(user_id: str, workflow_id: Optional[str], status: str) -> None:
    """Persist the run status of a saved workflow that belongs to this user."""
    if not workflow_id or workflow_id == "current_canvas":
        return
    try:
        database = get_database()
        if db.in_memory_mode:
            query = {"_id": workflow_id, "user_id": user_id}
        else:
            query = {"_id": ObjectId(workflow_id), "user_id": ObjectId(user_id)}
        await database.workflows.update_one(
            query, {"$set": {"status": status, "updated_at": datetime.utcnow()}}
        )
    except Exception as e:
        print(f"⚠️ Error updating workflow status in DB: {str(e)}")

# Webhook workflows, keyed by a secret derived from owner, workflow and step. Kept in the
# database too, so their addresses keep working after the server restarts.
webhook_triggers: Dict[str, Dict[str, Any]] = {}
_WEBHOOK_SECRET = (os.getenv("SECRET_KEY") or "autoflow-local-webhooks").encode()


def _webhook_key(user_id: str, workflow_id: Optional[str], node_id: str) -> str:
    message = f"{user_id}|{workflow_id or 'current_canvas'}|{node_id}".encode()
    return hmac.new(_WEBHOOK_SECRET, message, hashlib.sha256).hexdigest()[:32]


async def _register_webhook(user_id: str, flow: Workflow, node_id: str) -> str:
    key = _webhook_key(user_id, flow.workflow_id, node_id)
    record = {
        "user_id": user_id,
        "workflow_id": flow.workflow_id or "current_canvas",
        "node_id": node_id,
        "flow": json.loads(flow.json()),
    }
    webhook_triggers[key] = record
    try:
        collection = get_database().webhook_triggers
        if await collection.find_one({"_id": key}):
            await collection.update_one({"_id": key}, {"$set": record})
        else:
            await collection.insert_one({"_id": key, **record})
    except Exception as e:
        print(f"⚠️ Could not store webhook {key}: {e}")
    return key


async def _restore_saved_webhooks():
    """Restore status for persisted listeners without triggering any workflow."""
    restored = 0
    async for record in get_database().webhook_triggers.find({}):
        key = record.get("_id")
        if not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{32}", key):
            continue
        if not all(record.get(field) for field in ("user_id", "workflow_id", "node_id", "flow")):
            continue
        webhook_triggers[key] = record
        active_workflow_runs.setdefault(_active_run_key(record["user_id"], record["workflow_id"]), {
            "is_active": True, "status": "active", "workflow_id": record["workflow_id"], "job_ids": [],
        })
        restored += 1
    print(f"Restored {restored} persisted webhook listeners")
    return restored


async def _find_webhook(key: str) -> Optional[Dict[str, Any]]:
    if key in webhook_triggers:
        return webhook_triggers[key]
    try:
        record = await get_database().webhook_triggers.find_one({"_id": key})
    except Exception as e:
        print(f"⚠️ Could not look up webhook {key}: {e}")
        return None
    if record:
        webhook_triggers[key] = record
    return record


def _user_webhooks(user_id: str, workflow_id: Optional[str] = None) -> List[str]:
    return [
        key for key, record in webhook_triggers.items()
        if record["user_id"] == user_id and (workflow_id is None or record["workflow_id"] == workflow_id)
    ]


async def _remove_webhooks(user_id: str, workflow_id: str) -> int:
    keys = _user_webhooks(user_id, workflow_id)
    for key in keys:
        webhook_triggers.pop(key, None)
    try:
        result = await get_database().webhook_triggers.delete_many({"user_id": user_id, "workflow_id": workflow_id})
        return max(len(keys), getattr(result, "deleted_count", 0))
    except Exception as e:
        print(f"⚠️ Could not remove stored webhooks: {e}")
        return len(keys)


def _node_dicts(nodes: List[Node]) -> List[Dict[str, Any]]:
    found = []
    for node in nodes:
        position = getattr(node, "position", None)
        if position is None:
            position = {"x": 0, "y": 0}
        elif hasattr(position, "model_dump"):
            position = position.model_dump()
        elif hasattr(position, "dict"):
            position = position.dict()
        found.append({"id": node.id, "type": node.type, "data": node.data, "position": position})
    return found


async def _record_run(user_id: str, workflow_id: Optional[str], name: str, nodes: List[Node], edges: List[Edge],
                      result: Dict[str, Any], duration_ms: int) -> None:
    """Save a run to the user's history and count it, whatever started it."""
    try:
        edges_dict = [{"id": edge.id, "source": edge.source, "target": edge.target} for edge in edges]
        await save_execution_history(
            user_id, None if workflow_id in (None, "current_canvas") else workflow_id,
            _node_dicts(nodes), edges_dict, result, workflow_name=name, duration_ms=duration_ms,
        )
    except Exception as e:
        print(f"Warning: Could not save execution history: {str(e)}")
    try:
        user = await get_user_by_id(user_id)
        if user:
            current_count = user.get("profile", {}).get("execution_count", 0)
            await update_user_stats(user_id, {"execution_count": current_count + 1})
    except Exception as e:
        print(f"Warning: Could not update user stats: {str(e)}")


def _track_gmail_check(user_id: str, workflow_id: Optional[str], status: str, subject: str = "") -> None:
    run_info = active_workflow_runs.get(_active_run_key(user_id, workflow_id))
    if run_info is not None:
        run_info["gmail_check"] = {"at": time.time_ns() // 1_000_000, "status": status, "subject": subject}


def _publish_run(user_id: str, workflow_id: Optional[str], result: Dict[str, Any], source: str, subject: str = ""):
    run = {"at": time.time_ns() // 1_000_000, "results": result, "source": source, "subject": subject}
    run_info = active_workflow_runs.get(_active_run_key(user_id, workflow_id))
    if run_info is not None:
        run_info["last_run"] = run
    return run


def _did_work(result: Dict[str, Any]) -> bool:
    return any(not isinstance(value, SkipSignal) for value in result.values())


async def _restore_gmail_run(user_id: str, flow: Workflow) -> Dict[str, str]:
    """Restore the latest real Gmail run across restarts, including an unsaved canvas."""
    nodes = {(node.id, node.type) for node in flow.nodes}
    edges = {(edge.source, edge.target) for edge in flow.edges}
    triggers = {node.id: node.data for node in flow.nodes if node.type == "gmail_trigger"}
    for record in await get_execution_history(user_id, limit=25):
        if (record.get("workflow_id") or None) != flow.workflow_id:
            continue
        previous_nodes = {node["id"]: node for node in record.get("nodes", [])}
        if nodes != {(key, node["type"]) for key, node in previous_nodes.items()}:
            continue
        if edges != {(edge["source"], edge["target"]) for edge in record.get("edges", [])}:
            continue
        if not flow.workflow_id and any(
            {key: value for key, value in previous_nodes[node.id].get("data", {}).items()
             if key not in {"trigger_payload", "trigger_checked"}}
            != {key: value for key, value in node.data.items() if key != "trigger_checked"}
            for node in flow.nodes
        ):
            continue
        if any(
            (data.get("query", ""), data.get("label_filter", "INBOX")) != (
                previous_nodes[key].get("data", {}).get("query", ""),
                previous_nodes[key].get("data", {}).get("label_filter", "INBOX"),
            ) for key, data in triggers.items()
        ):
            continue
        results = record.get("result", {})
        ids = {}
        subject = ""
        for node_id in triggers:
            output = str(results.get(node_id, ""))
            message_id = re.search(r"\nMessage ID: ([^\n]+)$", output)
            if output.startswith("Gmail trigger fired.") and message_id:
                ids[node_id] = message_id[1]
                subject = output.partition("\nSubject: ")[2].split("\n", 1)[0]
        if ids:
            at = record["created_at"]
            stamp = int((at if at.tzinfo else at.replace(tzinfo=timezone.utc)).timestamp() * 1000)
            state = active_workflow_runs[_active_run_key(user_id, flow.workflow_id)]
            state["last_run"] = {"at": stamp, "results": results, "source": "gmail", "subject": subject}
            return ids
    return {}

async def _run_automatically(
    user_id: str, flow: Workflow, nodes: Optional[List[Node]] = None, *, gmail_subject: Optional[str] = None,
) -> Dict[str, Any]:
    """Run a workflow started by a schedule, an email or a webhook, and record it."""
    start = time.time()
    run_nodes = nodes if nodes is not None else copy.deepcopy(flow.nodes)
    try:
        result = await run_workflow_engine(run_nodes, flow.edges, user_id,
                                         sheet_scope=flow.sheet_scope or flow.workflow_id, workflow_name=flow.name)
    except Exception as e:
        result = {"error": f"Workflow execution failed: {str(e)}"}
    if gmail_subject is not None:
        if not _did_work(result):
            return result
        _publish_run(user_id, flow.workflow_id, result, "gmail", gmail_subject)
    else:
        _publish_run(user_id, flow.workflow_id, result, "webhook" if nodes is not None else "schedule")
    await _record_run(user_id, flow.workflow_id, flow.name or "Unnamed Workflow", run_nodes, flow.edges,
                      result, int((time.time() - start) * 1000))
    return result


def _remove_job(user_id: str, job_id: str, node_id: str) -> bool:
    """Remove a job together with the workflow and Gmail state kept for it."""
    try:
        scheduler.remove_job(job_id)
    except Exception as e:
        print(f"⚠️ Error removing job {job_id}: {str(e)}")
        return False
    trigger_workflows.pop(job_id, None)
    gmail_trigger_state.pop(_gmail_state_key(user_id, job_id, node_id), None)
    return True

BASE_DIR = tempfile.gettempdir()
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
REPORTS_DIR = os.path.join(BASE_DIR, "generated_reports")
IMAGES_DIR = os.path.join(BASE_DIR, "generated_images")

# Create directories if they don't exist
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(REPORTS_DIR, exist_ok=True)
os.makedirs(IMAGES_DIR, exist_ok=True)

GOOGLE_OAUTH_SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive.file",
]


def _google_oauth_credentials_path() -> str:
    return os.getenv(
        "GOOGLE_OAUTH_CLIENT_SECRETS_FILE",
        os.path.join(os.path.dirname(__file__), "..", "credentials.json"),
    )


def _google_oauth_redirect_uri() -> str:
    return os.getenv("GOOGLE_OAUTH_REDIRECT_URI", "http://127.0.0.1:8000/api/google/oauth/callback")


def _frontend_base_url() -> str:
    return os.getenv("FRONTEND_BASE_URL", "http://127.0.0.1:3000")


def _build_google_oauth_flow(state: Optional[str] = None) -> Flow:
    config = os.getenv("GOOGLE_OAUTH_CLIENT_JSON")
    if config:
        return Flow.from_client_config(
            json.loads(config), scopes=GOOGLE_OAUTH_SCOPES, state=state,
            redirect_uri=_google_oauth_redirect_uri(),
        )
    return Flow.from_client_secrets_file(
        _google_oauth_credentials_path(),
        scopes=GOOGLE_OAUTH_SCOPES,
        state=state,
        redirect_uri=_google_oauth_redirect_uri(),
    )


def _cleanup_google_oauth_states() -> None:
    now_ts = time.time()
    expired = [
        key for key, value in google_oauth_state_store.items()
        if (now_ts - float(value.get("created_at", 0))) > 600
    ]
    for key in expired:
        google_oauth_state_store.pop(key, None)

# Mount static files to serve uploaded files and generated content
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/reports", StaticFiles(directory=REPORTS_DIR), name="reports")
app.mount("/images", StaticFiles(directory=IMAGES_DIR), name="images")


def _validate_workflow_payload(workflow_data: dict) -> Workflow:
    """Validate workflow payload and normalize through Pydantic schema."""
    try:
        if hasattr(Workflow, "model_validate"):
            return Workflow.model_validate(workflow_data)
        return Workflow.parse_obj(workflow_data)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc


def _sanitize_workflow_payload(raw_workflow: dict) -> dict:
    """Normalize potentially noisy React Flow payload to strict workflow schema."""
    raw_nodes = raw_workflow.get("nodes", []) if isinstance(raw_workflow, dict) else []
    raw_edges = raw_workflow.get("edges", []) if isinstance(raw_workflow, dict) else []

    nodes = []
    for node in raw_nodes:
        if not isinstance(node, dict):
            continue
        nodes.append(
            {
                "id": node.get("id"),
                "type": "whatsapp" if node.get("type") in {"twilio", "sms"} else node.get("type"),
                "position": node.get("position"),
                "data": node.get("data") or {},
            }
        )

    edges = []
    for edge in raw_edges:
        if not isinstance(edge, dict):
            continue
        edges.append(
            {
                "id": edge.get("id"),
                "source": edge.get("source"),
                "target": edge.get("target"),
                "type": edge.get("type"),
                "animated": edge.get("animated"),
                "style": edge.get("style"),
                "markerEnd": edge.get("markerEnd"),
            }
        )

    sanitized = {"nodes": nodes, "edges": edges}

    if isinstance(raw_workflow, dict):
        if "name" in raw_workflow:
            sanitized["name"] = raw_workflow.get("name")
        if "workflow_id" in raw_workflow:
            sanitized["workflow_id"] = raw_workflow.get("workflow_id")

    return sanitized


def _extract_json_from_llm_output(raw_output: str) -> dict:
    """Extract JSON object from LLM output text."""
    cleaned = raw_output.strip()

    # First try direct JSON parsing.
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # Then try fenced code blocks.
    fenced_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fenced_match:
        try:
            return json.loads(fenced_match.group(1))
        except json.JSONDecodeError:
            pass

    # Last resort: parse from first '{' to last '}'.
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        snippet = cleaned[start:end + 1]
        try:
            return json.loads(snippet)
        except json.JSONDecodeError as exc:
            # Attempt to repair common LLM JSON syntax issues (trailing commas before } or ])
            repaired = re.sub(r",\s*([\]}])", r"\1", snippet)
            try:
                return json.loads(repaired)
            except json.JSONDecodeError:
                pass
            raise HTTPException(status_code=422, detail=f"Model returned invalid JSON: {str(exc)}") from exc

    raise HTTPException(status_code=422, detail="Model output did not contain a valid JSON object")


def _validate_runnable_graph(workflow: Workflow) -> None:
    try:
        build_workflow_graph(workflow.nodes, workflow.edges)
        for node in workflow.nodes:
            if node.type == "schedule":
                try:
                    CronTrigger.from_crontab(str(node.data.get("cron", "*/1 * * * *")))
                except ValueError as exc:
                    raise ValueError(f"Invalid schedule for {node.id}: {exc}") from exc
            elif node.type == "gmail_trigger":
                try:
                    interval = int(node.data.get("poll_interval", 1))
                    if interval < 1:
                        raise ValueError
                except (ValueError, TypeError, OverflowError) as exc:
                    raise ValueError(f"Invalid Gmail polling interval for {node.id}. Use a positive number of minutes.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _validate_generated_workflow_rules(workflow: Workflow) -> None:
    """Apply additional strict generation-time business rules."""
    _validate_runnable_graph(workflow)
    node_ids = {node.id for node in workflow.nodes}

    for node in workflow.nodes:
        if node.type not in ALLOWED_GENERATION_NODE_TYPES:
            raise HTTPException(status_code=422, detail=f"Invalid generated node type: {node.type}")

        if node.position is None:
            raise HTTPException(status_code=422, detail=f"Node '{node.id}' is missing required position")

        allowed_fields = NODE_DATA_FIELDS.get(node.type, set())
        common_extra_fields = {"service", "label", "action", "description", "name"}
        actual_fields = set(node.data.keys())
        unexpected = sorted(actual_fields - allowed_fields - common_extra_fields)
        if unexpected:
            raise HTTPException(
                status_code=422,
                detail=f"Node '{node.id}' has unsupported data fields: {unexpected}",
            )

    for edge in workflow.edges:
        expected_edge_id = f"e_{edge.source}_{edge.target}"
        if edge.id != expected_edge_id:
            raise HTTPException(
                status_code=422,
                detail=f"Edge id must be '{expected_edge_id}' for {edge.source}->{edge.target}",
            )

        if edge.source not in node_ids or edge.target not in node_ids:
            raise HTTPException(
                status_code=422,
                detail=f"Edge {edge.id} references unknown node ids",
            )


class WorkflowGenerateRequest(BaseModel):
    request: Optional[str] = None
    user_request: Optional[str] = None
    model: str = "openai/gpt-oss-120b"
    max_retries: int = 3


class WorkflowModifyRequest(BaseModel):
    instruction: str
    workflow: dict
    model: str = "openai/gpt-oss-120b"
    max_retries: int = 3


async def _generate_valid_workflow_with_retries(
    request_text: str,
    model: str,
    max_retries: int,
    system_prompt: str = SYSTEM_PROMPT,
    provider_keys=None,
) -> Tuple[Workflow, list]:
    """Generate a workflow using the LLM with retry on invalid output."""
    attempts = max(1, min(max_retries, 5))
    last_error = "Unknown generation failure"

    for attempt in range(1, attempts + 1):
        if attempt == 1:
            llm_prompt = f"{system_prompt}\n\nUser: {request_text}\nOutput:"
        else:
            llm_prompt = (
                f"{system_prompt}\n\nUser: {request_text}\n\n"
                f"CRITICAL: Your previous response was rejected due to: {last_error}\n"
                f"You MUST return ONLY valid, well-formed JSON matching the required schema with no trailing commas, no unescaped quotes, and no extra text.\n"
                f"Output:"
            )

        llm_output = await run_gpt_node(llm_prompt, model, max_tokens=3500, temperature=0.1,
                                        **(provider_keys or {}))

        if isinstance(llm_output, str) and llm_output.startswith("Error:"):
            if gemini.is_gemini(model):
                raise HTTPException(502, llm_output)
            last_error = llm_output
            continue

        try:
            generated_json = _extract_json_from_llm_output(llm_output)
            workflow = _validate_workflow_payload(generated_json)
            _validate_generated_workflow_rules(workflow)
            if system_prompt == SYSTEM_PROMPT and (gemini.is_gemini(model) or model in KNOWN_GROQ_MODELS
                                                   or openai_model_id(model) or model.startswith("anthropic/")):
                for step in workflow.nodes:
                    if step.type in {"gpt", "gemini", "claude", "llama", "mistral"}:
                        step.data["model"] = model

            # Smart Auto-Inference for gmail_trigger queries if LLM left it blank:
            req_lower = request_text.lower()
            job_keywords = ["job", "application", "applied", "interview", "offer", "candidate", "recruiting", "recruiter", "careers", "intern"]
            invoice_keywords = ["invoice", "receipt", "bill", "billing", "payment", "due"]
            for node in workflow.nodes:
                if node.type == "gmail_trigger":
                    if node.data is None:
                        node.data = {}
                    current_query = (node.data.get("query") or "").strip()
                    if not current_query:
                        if any(k in req_lower for k in job_keywords):
                            node.data["query"] = "subject:(application OR interview OR job OR offer OR candidate OR careers OR recruiting OR 'thank you for applying')"
                            print(f"🎯 Auto-inferred Gmail search query for jobs: {node.data['query']}")
                        elif any(k in req_lower for k in invoice_keywords):
                            node.data["query"] = "subject:(invoice OR bill OR receipt OR payment OR statement)"
                            print(f"🧾 Auto-inferred Gmail search query for invoices: {node.data['query']}")

            raw_inputs = generated_json.get("required_inputs", [])
            # Strip fields that AutoFlow already handles via Settings and auto-discovery/creation
            auto_keys = {
                "database_id", "spreadsheet_id", "base_id", "api_key", "token",
                "notion_token", "title", "content", "range", "values", "table_name", "fields", "channel",
                "webhook_url", "password", "secret", "authorization", "headers", "file_path", "path"
            }
            cleaned_inputs = []
            steps = {node.id: node.type for node in workflow.nodes}
            for item in raw_inputs if isinstance(raw_inputs, list) else []:
                if not isinstance(item, dict) or not isinstance(item.get("fields"), list):
                    continue
                node_id = item.get("nodeId") or item.get("node_id")
                if not isinstance(node_id, str) or node_id not in steps:
                    continue
                allowed = NODE_DATA_FIELDS.get(steps[node_id], set()) - auto_keys
                fields = [field for field in item["fields"] if isinstance(field, dict)
                          and isinstance(field.get("key"), str) and field["key"] in allowed]
                if fields:
                    cleaned_inputs.append({**item, "nodeId": node_id, "fields": fields})
            return workflow, cleaned_inputs
        except HTTPException as exc:
            last_error = str(exc.detail)
            continue
        except Exception as exc:
            last_error = str(exc)
            continue

    raise HTTPException(
        status_code=422,
        detail=f"Failed to generate valid workflow after {attempts} attempts: {last_error}",
    )


@app.get("/api/models")
@app.get("/models")
async def get_models():
    """Return live available AI models from active AI providers."""
    return await fetch_live_models()


async def _gemini_key(user_id):
    manager = await get_user_api_manager(user_id)
    return await manager.get_gemini_key()


class ModelPreferences(BaseModel):
    openai: bool = False
    anthropic: bool = False


@app.get("/api/user/model-preferences")
async def model_preferences(user_id: str = Depends(get_current_user)):
    user = await get_user_by_id(user_id)
    return ModelPreferences(**((user or {}).get("model_preferences") or {}))


@app.put("/api/user/model-preferences")
async def save_model_preferences(prefs: ModelPreferences, user_id: str = Depends(get_current_user)):
    if not await update_user(user_id, {"model_preferences": prefs.dict()}):
        raise HTTPException(500, "Unable to save model preferences")
    return prefs


@app.get("/api/user/models")
async def user_models(user_id: str = Depends(get_current_user)):
    manager = await get_user_api_manager(user_id)
    prefs = await model_preferences(user_id)
    return await fetch_live_models(
        groq_key=await manager.get_groq_key(),
        gemini_key=await manager.get_gemini_key(), use_server_gemini=False,
        user_openai_key=await manager.get_openai_key() if prefs.openai else None,
        anthropic_key=await manager.get_anthropic_key() if prefs.anthropic else None,
    )


async def _generation_keys(user_id, model):
    manager = await get_user_api_manager(user_id)
    if gemini.is_gemini(model):
        return {"gemini_api_key": await manager.get_gemini_key(), "allow_server_keys": False}
    if openai_model_id(model) or model.startswith("anthropic/"):
        prefs = await model_preferences(user_id)
        if prefs.openai and openai_model_id(model):
            key = await manager.get_openai_key()
            if key:
                return {"openai_api_key": key, "allow_server_keys": False}
        if prefs.anthropic and model.startswith("anthropic/"):
            key = await manager.get_anthropic_key()
            if key:
                return {"anthropic_api_key": key, "allow_server_keys": False}
        raise HTTPException(400, "Enable this provider and configure its API key in Settings.")
    return {"groq_api_key": await manager.get_groq_key()}


@app.post("/api/voice/transcribe")
async def transcribe_voice(request: Request, user_id: str = Depends(get_current_user)):
    import io
    import wave

    if request.headers.get("content-type") != "audio/wav":
        raise HTTPException(415, "Expected WAV audio.")
    audio = bytearray()
    async for chunk in request.stream():
        if len(audio) + len(chunk) > 2_000_000:
            raise HTTPException(413, "Record up to one minute at a time.")
        audio.extend(chunk)
    try:
        with wave.open(io.BytesIO(audio), "rb") as clip:
            if (clip.getnchannels(), clip.getsampwidth(), clip.getframerate()) != (1, 2, 16000):
                raise ValueError
            count = clip.getnframes()
            if not 0 < count <= 960000 or len(clip.readframes(count)) != count * 2:
                raise ValueError
            samples = bytes(audio)
    except (wave.Error, EOFError, ValueError):
        raise HTTPException(400, "Invalid recording. Try again.")
    key = await _gemini_key(user_id)
    if not key:
        raise HTTPException(503, "Add a Gemini key in Settings > API keys or configure GEMINI_API_KEY.")
    text = await gemini.transcribe(key, samples)
    if text.startswith("Error:"):
        raise HTTPException(502, text)
    if text == "[SILENCE]":
        raise HTTPException(422, "No speech detected. Try again.")
    return {"text": text}


@app.post("/workflows/generate")
async def generate_workflow_from_prompt(
    payload: WorkflowGenerateRequest,
    current_user_id: str = Depends(get_current_user),
):
    """Generate workflow JSON from natural language user request."""
    request_text = (payload.request or payload.user_request or "").strip()
    if not request_text:
        raise HTTPException(status_code=400, detail="request (or user_request) must not be empty")

    workflow, required_inputs = await _generate_valid_workflow_with_retries(
        request_text=request_text,
        model=payload.model,
        provider_keys=await _generation_keys(current_user_id, payload.model),
        max_retries=payload.max_retries,
    )

    return {
        "nodes": [node.dict() for node in workflow.nodes],
        "edges": [edge.dict() for edge in workflow.edges],
        "required_inputs": required_inputs,
        "generated_by": "llm",
        "requested_by": current_user_id,
    }


@app.post("/workflows/modify")
async def modify_workflow_from_prompt(
    payload: WorkflowModifyRequest,
    current_user_id: str = Depends(get_current_user),
):
    """Modify an existing workflow using a natural language instruction."""
    instruction = payload.instruction.strip()
    if not instruction:
        raise HTTPException(status_code=400, detail="instruction must not be empty")

    sanitized_workflow = _sanitize_workflow_payload(payload.workflow)
    existing_workflow = _validate_workflow_payload(sanitized_workflow)
    workflow_json = {
        "nodes": [node.dict() for node in existing_workflow.nodes],
        "edges": [edge.dict() for edge in existing_workflow.edges],
    }

    request_text = (
        f"Current workflow JSON:\n{json.dumps(workflow_json, ensure_ascii=False)}\n\n"
        f"Modification instruction: {instruction}\n"
        "Return the full updated workflow JSON."
    )

    workflow, required_inputs = await _generate_valid_workflow_with_retries(
        request_text=request_text,
        model=payload.model,
        provider_keys=await _generation_keys(current_user_id, payload.model),
        max_retries=payload.max_retries,
        system_prompt=MODIFY_SYSTEM_PROMPT,
    )

    return {
        "nodes": [node.dict() for node in workflow.nodes],
        "edges": [edge.dict() for edge in workflow.edges],
        "required_inputs": required_inputs,
        "generated_by": "llm-modify",
        "requested_by": current_user_id,
    }

def run_scheduled_workflow(job_id: str, user_id: str):
    """Execute a scheduled workflow (called from the scheduler's thread)."""
    print(f"Running scheduled workflow {job_id} at {time.strftime('%X')}")
    workflow = trigger_workflows.get(job_id)
    if not workflow:
        return
    if listener_event_loop and listener_event_loop.is_running():
        # The database client belongs to the server's loop, so the run happens there
        future = asyncio.run_coroutine_threadsafe(_run_automatically(user_id, workflow), listener_event_loop)
        try:
            future.result(timeout=900)
        except Exception as e:
            print(f"❌ Scheduled workflow {job_id} failed: {e}")
    else:
        asyncio.run(_run_automatically(user_id, workflow))


def _gmail_state_key(user_id: str, workflow_id: str, node_id: str) -> str:
    return f"{user_id}:{workflow_id}:{node_id}"


async def _run_gmail_listener_once(workflow_id: str, node_id: str, user_id: str):
    """Poll Gmail for new email and run workflow only on new messages."""
    record_workflow_id = None
    try:
        workflow = trigger_workflows.get(workflow_id)
        if not workflow:
            return
        record_workflow_id = workflow.workflow_id

        trigger_node = next((n for n in workflow.nodes if n.id == node_id and n.type == "gmail_trigger"), None)
        if not trigger_node:
            return

        api_manager = await get_user_api_manager(user_id)
        token_json = await api_manager.get_gmail_token_json() if api_manager else None

        # Gmail trigger should listen to the logged-in user's connected mailbox only.
        # Do not fall back to env/file tokens here to avoid cross-account behavior.
        if not token_json:
            _track_gmail_check(user_id, record_workflow_id, "disconnected")
            print(f"⚠️ Gmail listener skipped for user {user_id}: no user Gmail token connected")
            return

        query = (trigger_node.data or {}).get("query", "")
        label_filter = (trigger_node.data or {}).get("label_filter", "INBOX")

        event = await fetch_latest_email_event(token_json=token_json, query=query, label=label_filter, raise_on_error=True)
        if not event:
            _track_gmail_check(user_id, record_workflow_id, "no_new")
            return

        state_key = _gmail_state_key(user_id, workflow_id, node_id)
        latest_message_id = event.get("message_id", "")
        previous_message_id = gmail_trigger_state.get(state_key)

        # Bootstrap state: if the latest email is UNREAD, trigger it!
        # Only treat it as historical baseline if it has already been read.
        if not previous_message_id:
            if event.get("is_unread"):
                print(f"📩 Gmail trigger detected unread email {latest_message_id} on startup. Processing...")
            else:
                gmail_trigger_state[state_key] = latest_message_id
                print(f"📩 Gmail trigger initialized for {state_key} (historical read email: {latest_message_id})")
                _track_gmail_check(user_id, record_workflow_id, "no_new")
                return
        elif previous_message_id == latest_message_id:
            _track_gmail_check(user_id, record_workflow_id, "no_new")
            return

        gmail_trigger_state[state_key] = latest_message_id
        _track_gmail_check(user_id, record_workflow_id, "found", event.get("subject") or "")

        flow_payload = {
            "name": workflow.name,
            "workflow_id": workflow.workflow_id,
            "nodes": [n.dict() for n in workflow.nodes],
            "edges": [e.dict() for e in workflow.edges],
        }

        for node in flow_payload["nodes"]:
            if node.get("id") == node_id:
                node.setdefault("data", {})["trigger_payload"] = event
                break

        validated_flow = _validate_workflow_payload(_sanitize_workflow_payload(flow_payload))
        result = await _run_automatically(
            user_id, workflow, validated_flow.nodes, gmail_subject=event.get("subject") or "",
        )
        if not _did_work(result):
            _track_gmail_check(user_id, record_workflow_id, "no_new")
        print(f"✅ Gmail trigger fired workflow {workflow_id}: {result}")

    except Exception as e:
        _track_gmail_check(user_id, record_workflow_id, "error")
        print(f"❌ Gmail listener error for workflow {workflow_id}: {str(e)}")


def run_gmail_listener_job(workflow_id: str, node_id: str, user_id: str):
    global listener_event_loop

    try:
        if listener_event_loop and listener_event_loop.is_running():
            future = asyncio.run_coroutine_threadsafe(
                _run_gmail_listener_once(workflow_id, node_id, user_id),
                listener_event_loop,
            )
            # Keep timeout under poll interval to avoid overlapping executions.
            future.result(timeout=50)
        else:
            print(
                f"⚠️ Gmail listener loop unavailable for workflow {workflow_id}; "
                "skipping this poll cycle"
            )
    except Exception as e:
        print(f"❌ Gmail listener dispatch error for workflow {workflow_id}: {str(e)}")

def _draft_scope(payload):
    canvas = payload.get("canvas_activity_id")
    if isinstance(canvas, str) and re.fullmatch(r"[A-Za-z0-9_-]{12,64}", canvas):
        return "draft:" + canvas
    return None


async def _sheet_scope(flow, payload, user_id):
    if not flow.workflow_id:
        return _draft_scope(payload) or "draft:" + uuid.uuid4().hex
    if not any(node.type == "google_sheets" for node in flow.nodes):
        return flow.workflow_id
    # Preserve the original destination after a draft is saved and reopened.
    query = {"_id": flow.workflow_id, "user_id": user_id}
    if not db.in_memory_mode:
        query = {key: ObjectId(value) for key, value in query.items()}
    saved = await get_database().workflows.find_one(query)
    return (saved or {}).get("sheet_scope") or flow.workflow_id


@app.post("/workflows/save")
async def save_user_workflow(
    workflow_data: dict,
    current_user_id: str = Depends(get_current_user)
):
    """Save a workflow to MongoDB"""
    try:
        validated_workflow = _validate_workflow_payload(_sanitize_workflow_payload(workflow_data))
        workflow_name = validated_workflow.name or f"Workflow_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        nodes = [node.dict() for node in validated_workflow.nodes]
        edges = [edge.dict() for edge in validated_workflow.edges]

        workflow_id = await save_workflow(current_user_id, workflow_name, nodes, edges,
                                          sheet_scope=_draft_scope(workflow_data))

        return {
            "message": "Workflow saved successfully",
            "workflow_id": workflow_id
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Save workflow error: {str(e)}")
        return {"error": f"Failed to save workflow: {str(e)}"}

@app.get("/workflows")
async def get_workflows(current_user_id: str = Depends(get_current_user)):
    """Get all workflows for the current user"""
    try:
        workflows = await get_user_workflows(current_user_id)
        # Augment with live execution status
        for wf in workflows:
            wf_id = str(wf.get("_id", ""))
            wf_key = _active_run_key(current_user_id, wf_id)
            run_info = active_workflow_runs.get(wf_key, {})
            if run_info.get("is_active") or _user_jobs(current_user_id, wf_id) or _user_webhooks(current_user_id, wf_id):
                wf["status"] = "active"
                wf["is_active"] = True
            else:
                # A status saved before a server restart is stale: no job means idle
                wf["status"] = "idle"
                wf["is_active"] = False
        return {"workflows": workflows}

    except Exception as e:
        print(f"❌ Get workflows error: {str(e)}")
        return {"error": f"Failed to get workflows: {str(e)}"}

@app.put("/workflows/{workflow_id}")
async def update_user_workflow(
    workflow_id: str,
    workflow_data: dict,
    current_user_id: str = Depends(get_current_user)
):
    """Update an existing workflow"""
    try:
        validated_workflow = _validate_workflow_payload(_sanitize_workflow_payload(workflow_data))
        nodes = [node.dict() for node in validated_workflow.nodes]
        edges = [edge.dict() for edge in validated_workflow.edges]

        name = (validated_workflow.name or "").strip()[:120] or None
        success = await update_workflow(workflow_id, current_user_id, nodes, edges, name)

        if success:
            return {"message": "Workflow updated successfully"}
        else:
            return {"error": "Workflow not found or update failed"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Update workflow error: {str(e)}")
        return {"error": f"Failed to update workflow: {str(e)}"}

@app.delete("/workflows/{workflow_id}")
async def delete_user_workflow(
    workflow_id: str,
    current_user_id: str = Depends(get_current_user)
):
    """Delete a workflow"""
    try:
        print(f"🗑️ Attempting to delete workflow {workflow_id} for user {current_user_id}")

        success = await delete_workflow(workflow_id, current_user_id)

        if success:
            for job, _, _, node_id in _user_jobs(current_user_id, workflow_id):
                _remove_job(current_user_id, job.id, node_id)
            await _remove_webhooks(current_user_id, workflow_id)
            await get_database().lead_submissions.delete_many({"user_id": current_user_id, "workflow_id": workflow_id})
            # Update user workflow count
            try:
                user = await get_user_by_id(current_user_id)
                if user:
                    current_count = user.get("profile", {}).get("workflow_count", 0)
                    new_count = max(0, current_count - 1)  # Ensure it doesn't go negative
                    await update_user_stats(current_user_id, workflow_count=new_count)
                    print(f"📊 Updated user workflow count to {new_count}")
            except Exception as e:
                print(f"Warning: Could not update user workflow count: {str(e)}")

            return {"message": "Workflow deleted successfully"}
        else:
            return {"error": "Workflow not found or you don't have permission to delete it"}

    except Exception as e:
        print(f"❌ Delete workflow error: {str(e)}")
        return {"error": f"Failed to delete workflow: {str(e)}"}

# Add endpoint for permanent deletion (admin only or for cleanup)
@app.delete("/workflows/{workflow_id}/permanent")
async def permanently_delete_workflow(
    workflow_id: str,
    current_user_id: str = Depends(get_current_user)
):
    """Permanently delete a workflow (hard delete)"""
    try:
        # Relative, so it also resolves when the app is started through the root app.py
        from .database.workflow_operations import hard_delete_workflow

        success = await hard_delete_workflow(workflow_id, current_user_id)

        if success:
            await _remove_webhooks(current_user_id, workflow_id)
            await get_database().lead_submissions.delete_many({"user_id": current_user_id, "workflow_id": workflow_id})
            return {"message": "Workflow permanently deleted"}
        else:
            return {"error": "Workflow not found or delete failed"}

    except Exception as e:
        print(f"❌ Permanent delete workflow error: {str(e)}")
        return {"error": f"Failed to permanently delete workflow: {str(e)}"}

@app.post("/run")
async def run_workflow(flow_data: dict, current_user_id: str = Depends(get_current_user)):
    """Execute workflow with user tracking, active run locking, and history saving"""
    flow = _validate_workflow_payload(_sanitize_workflow_payload(flow_data))
    _validate_runnable_graph(flow)
    flow.sheet_scope = await _sheet_scope(flow, flow_data, current_user_id)
    wf_key = _active_run_key(current_user_id, flow.workflow_id)

    # Check if this workflow is already active or running
    current_run = active_workflow_runs.get(wf_key, {})
    active_jobs = _user_jobs(current_user_id, flow.workflow_id or "current_canvas")
    live_webhooks = _user_webhooks(current_user_id, flow.workflow_id or "current_canvas")
    if current_run.get("is_active") or active_jobs or live_webhooks:
        return JSONResponse(
            status_code=409,
            content={
                "error": "This workflow is currently active. You must cancel the current run before starting a new run.",
                "is_active": True,
                "workflow_id": flow.workflow_id,
                "status": "active"
            }
        )

    print(f"Received workflow with {len(flow.nodes)} nodes")
    print(f"Node types: {[node.type for node in flow.nodes]}")
    print(f"Edges: {len(flow.edges)}")
    print(f"User: {current_user_id}")

    has_schedule = any(node.type == "schedule" for node in flow.nodes)
    has_gmail_trigger = any(node.type == "gmail_trigger" for node in flow.nodes)
    has_webhook = any(node.type == "webhook" for node in flow.nodes)
    has_triggers = has_schedule or has_gmail_trigger or has_webhook
    registered_job_ids = []
    webhook_keys: Dict[str, str] = {}

    # Check for schedule nodes and register them
    for node in flow.nodes:
        if node.type == "schedule":
            cron_expr = node.data.get("cron", "*/1 * * * *")
            job_id = _job_id("schedule", current_user_id, flow.workflow_id, node.id)
            trigger_workflows[job_id] = flow
            scheduler.add_job(
                run_scheduled_workflow,
                CronTrigger.from_crontab(cron_expr),
                args=[job_id, current_user_id],
                id=job_id,
                replace_existing=True
            )
            registered_job_ids.append(job_id)
        elif node.type == "gmail_trigger":

            poll_interval = max(1, int(node.data.get("poll_interval", 1)))
            job_id = _job_id("gmail", current_user_id, flow.workflow_id, node.id)
            trigger_workflows[job_id] = flow

            scheduler.add_job(
                run_gmail_listener_job,
                "interval",
                minutes=poll_interval,
                args=[job_id, node.id, current_user_id],
                id=job_id,
                replace_existing=True,
            )
            registered_job_ids.append(job_id)
            print(f"📩 Registered Gmail trigger listener: {job_id} (every {poll_interval} min)")

    # Mark workflow run state
    if has_triggers:
        canvas_id = flow_data.get("canvas_activity_id")
        same_canvas = flow.workflow_id or canvas_id == current_run.get("canvas_activity_id")
        active_workflow_runs[wf_key] = {
            **(current_run if same_canvas else {}),
            "canvas_activity_id": canvas_id,
            "status": "active",
            "is_active": True,
            "job_ids": registered_job_ids,
            "started_at": datetime.utcnow().isoformat(),
            "name": flow.name or "Unnamed Workflow",
            "workflow_id": flow.workflow_id,
        }
        await _set_workflow_status(current_user_id, flow.workflow_id, "active")
    else:
        active_workflow_runs[wf_key] = {
            "status": "running",
            "is_active": True,
            "job_ids": [],
            "started_at": datetime.utcnow().isoformat(),
            "name": flow.name or "Unnamed Workflow",
            "workflow_id": flow.workflow_id,
        }

    # For gmail_trigger nodes, pre-fetch latest email so manual run executes immediately with real data
    # and update the trigger state so subsequent listener polls only fire on newer emails.
    gmail_subjects: Dict[str, str] = {}
    if has_gmail_trigger:
        gmail_nodes = [node for node in flow.nodes if node.type == "gmail_trigger"]
        for node in gmail_nodes:
            node.data["trigger_checked"] = True
        try:
            restored_ids = (
                await _restore_gmail_run(current_user_id, flow)
                if not active_workflow_runs[wf_key].get("last_run") else {}
            )
            api_manager = await get_user_api_manager(current_user_id)
            token_json = await api_manager.get_gmail_token_json() if api_manager else None
            if token_json:
                for node in gmail_nodes:
                    query = node.data.get("query", "")
                    label_filter = node.data.get("label_filter", "INBOX")
                    event = await fetch_latest_email_event(token_json=token_json, query=query, label=label_filter, raise_on_error=True)
                    if not event:
                        _track_gmail_check(current_user_id, flow.workflow_id, "no_new")
                        continue
                    job_id = _job_id("gmail", current_user_id, flow.workflow_id, node.id)
                    gmail_trigger_state[_gmail_state_key(current_user_id, job_id, node.id)] = event.get("message_id", "")
                    if restored_ids.get(node.id) == event.get("message_id"):
                        _track_gmail_check(current_user_id, flow.workflow_id, "no_new")
                        continue
                    node.data["trigger_payload"] = event
                    gmail_subjects[node.id] = event.get("subject") or ""
                    _track_gmail_check(current_user_id, flow.workflow_id, "found", gmail_subjects[node.id])
            else:
                _track_gmail_check(current_user_id, flow.workflow_id, "disconnected")
        except Exception as e:
            _track_gmail_check(current_user_id, flow.workflow_id, "error")
            print(f"⚠️ Error preparing Gmail trigger node for execution: {str(e)}")

    workflow_name = flow.name or "Unnamed Workflow"
    # If a saved workflow_id was passed, try to resolve its name from DB
    if flow.workflow_id:
        try:
            _q = (
                {"_id": flow.workflow_id, "user_id": current_user_id} if db.in_memory_mode
                else {"_id": ObjectId(flow.workflow_id), "user_id": ObjectId(current_user_id)}
            )
            _wf = await get_database().workflows.find_one(_q)
            if _wf and _wf.get("name"):
                workflow_name = _wf["name"]
        except Exception:
            pass

    # Automatic runs are recorded under the saved name, not whatever the editor sent
    flow.name = workflow_name
    for node in flow.nodes:
        if node.type == "webhook":
            webhook_keys[node.id] = await _register_webhook(current_user_id, flow, node.id)

    start_time = time.time()
    try:
        # Run a copy: the registered triggers keep the workflow as it was saved
        result = await run_workflow_engine(copy.deepcopy(flow.nodes), flow.edges, current_user_id,
                                           sheet_scope=flow.sheet_scope, workflow_name=flow.name)
        print(f"Workflow execution result: {result}")
    except Exception as e:
        print(f"Workflow execution error: {str(e)}")
        result = {"error": f"Workflow execution failed: {str(e)}"}
    finally:
        # Clean up any one-off trigger payload so it is not cached in stored workflows
        for node in flow.nodes:
            if node.type == "gmail_trigger" and node.data:
                node.data.pop("trigger_payload", None)
                node.data.pop("trigger_checked", None)

        # If single-shot (no persistent background triggers), release the active lock upon run completion
        if not has_triggers:
            active_workflow_runs[wf_key] = {
                "status": "idle",
                "is_active": False,
                "job_ids": [],
                "workflow_id": flow.workflow_id,
            }

    duration_ms = int((time.time() - start_time) * 1000)

    gmail_subject = next((subject for node_id, subject in gmail_subjects.items() if not isinstance(result.get(node_id), SkipSignal)), None)
    gmail_activity = active_workflow_runs.get(wf_key, {})
    if gmail_subjects and gmail_subject is None and gmail_activity.get("gmail_check", {}).get("status") == "found":
        _track_gmail_check(current_user_id, flow.workflow_id, "no_new")
    last_run = None
    if not (has_gmail_trigger or has_webhook) or _did_work(result):
        last_run = _publish_run(
            current_user_id, flow.workflow_id, result, "manual", gmail_subject or "",
        )
        await _record_run(current_user_id, flow.workflow_id, workflow_name, flow.nodes, flow.edges, result, duration_ms)

    if result.get("error"):
        return {
            "error": result["error"],
            "last_run": last_run,
            "gmail_check": gmail_activity.get("gmail_check"),
            "is_active": has_triggers,
            "status": "active" if has_triggers else "idle",
            "webhooks": webhook_keys,
        }
    return {
        "message": result,
        "last_run": last_run,
        "gmail_check": gmail_activity.get("gmail_check"),
        "is_active": has_triggers,
        "status": "active" if has_triggers else "idle",
        # Step id -> secret key; the address is <API>/webhook/trigger/<key>
        "webhooks": webhook_keys,
    }


@app.get("/executions")
async def get_executions(current_user_id: str = Depends(get_current_user), workflow_id: Optional[str] = None):
    """Get workflow execution history for the current user"""
    try:
        if workflow_id:
            return await get_execution_history(current_user_id, limit=1, workflow_id=workflow_id)
        executions = await get_execution_history(current_user_id)
        return executions
    except Exception as e:
        print(f"❌ Get executions error: {str(e)}")
        return []

@app.api_route("/webhook/trigger/{key}", methods=["POST", "PUT", "GET"])
async def trigger_webhook_workflow(key: str, request: Request):
    """Start a live webhook workflow. Anyone with the secret address may call it."""
    record = await _find_webhook(key)
    if not record:
        raise HTTPException(status_code=404, detail="No live workflow uses this address. Run the workflow to turn it on.")

    # Take whatever the caller sent: JSON, a form, or plain text
    payload: Any
    content_type = request.headers.get("content-type", "")
    try:
        if "json" in content_type:
            payload = await request.json()
        elif "form" in content_type:
            payload = dict(await request.form())
        else:
            text = (await request.body()).decode("utf-8", errors="replace")
            payload = text or dict(request.query_params)
    except Exception:
        payload = (await request.body()).decode("utf-8", errors="replace")

    return await _deliver_webhook(record, payload)


async def _deliver_webhook(record, payload):
    flow = Workflow(**record["flow"])
    nodes = copy.deepcopy(flow.nodes)
    for node in nodes:
        if node.id == record["node_id"]:
            node.data["webhook_payload"] = payload if payload not in (None, "") else {"received": True}
    result = await _run_automatically(record["user_id"], flow, nodes)

    failed = bool(result.get("error")) or any(isinstance(v, str) and v.lower().startswith("error") for v in result.values())
    return {"message": "Workflow ran", "status": "failed" if failed else "success"}


app.include_router(lead_routes(webhook_triggers, _deliver_webhook))


class StatsRequest(BaseModel):
    password: str


@app.post("/admin/stats")
async def owner_stats(body: StatsRequest, request: Request):
    """Usage counts for the server's owner, who set STATS_PASSWORD. Not tied to any user account."""
    # Behind a proxy (Azure) the visitor is the last address the proxy added
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    address = forwarded or (request.client.host if request.client else "unknown")
    outcome = check_password(body.password, address)
    if outcome == "off":
        raise HTTPException(status_code=503, detail="Stats are not set up. Set STATS_PASSWORD (8 characters or more) on the server.")
    if outcome == "locked":
        raise HTTPException(status_code=429, detail="Too many wrong passwords. Try again in 15 minutes.")
    if outcome == "wrong":
        raise HTTPException(status_code=401, detail="Wrong password.")
    try:
        stats = await collect_stats(get_database(), db.in_memory_mode)
    except Exception as e:
        print(f"Error collecting stats: {str(e)}")
        raise HTTPException(status_code=500, detail="Could not read the stats.")
    return JSONResponse(stats, headers={"Cache-Control": "no-store"})


@app.post("/schedule")
async def add_schedule(workflow_id: str, cron: str, current_user_id: str = Depends(get_current_user)):
    """Change the cron expression of one of the user's schedules (`workflow_id` is its job ID)"""
    owned = {job.id for job, kind, _, _ in _user_jobs(current_user_id) if kind == "schedule"}
    if workflow_id not in owned:
        return {"error": f"Workflow {workflow_id} not found"}
    try:
        trigger = CronTrigger.from_crontab(cron)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid cron expression: {str(e)}")
    scheduler.reschedule_job(workflow_id, trigger=trigger)
    return {"message": f"Workflow {workflow_id} scheduled with cron {cron}"}

@app.post("/schedule/stop/{schedule_id}")
async def stop_schedule(
    schedule_id: str,
    workflow_id: Optional[str] = None,
    current_user_id: str = Depends(get_current_user)
):
    """Stop the user's schedules matching a job ID, a workflow ID or `scheduled_<node id>`"""
    matches = [
        (job.id, wf_id, node_id)
        for job, kind, wf_id, node_id in _user_jobs(current_user_id)
        if kind == "schedule" and schedule_id in (job.id, wf_id, f"scheduled_{node_id}")
    ]
    if workflow_id:
        # A canvas that was started before being saved is still filed under current_canvas
        matches = (
            [m for m in matches if m[1] == workflow_id]
            or [m for m in matches if m[1] == "current_canvas"]
        )
    if not matches:
        return {"error": f"No scheduled job found with ID: {schedule_id}"}

    stopped_workflows = set()
    for job_id, wf_id, node_id in matches:
        if _remove_job(current_user_id, job_id, node_id):
            stopped_workflows.add(wf_id)
            print(f"Successfully stopped scheduled workflow: {job_id}")

    # Release the run lock once a workflow has no jobs left
    for wf_id in stopped_workflows:
        if not _user_jobs(current_user_id, wf_id):
            active_workflow_runs.pop(_active_run_key(current_user_id, wf_id), None)
            await _set_workflow_status(current_user_id, wf_id, "idle")

    if not stopped_workflows:
        return {"error": f"Failed to stop workflow {schedule_id}"}
    return {"message": f"Scheduled workflow {schedule_id} stopped successfully"}

@app.post("/workflows/{workflow_id}/cancel")
async def cancel_workflow_run(workflow_id: str, current_user_id: str = Depends(get_current_user)):
    """Cancel an active workflow run, stop its background listeners/schedules, and reset status to idle"""
    try:
        wf_key = _active_run_key(current_user_id, workflow_id)

        removed_count = 0
        for job, _, _, node_id in _user_jobs(current_user_id, workflow_id):
            if _remove_job(current_user_id, job.id, node_id):
                removed_count += 1
                print(f"🛑 Cancelled job {job.id} for workflow {workflow_id}")
        removed_count += await _remove_webhooks(current_user_id, workflow_id)

        # Reset active status in memory
        active_workflow_runs[wf_key] = {
            **active_workflow_runs.get(wf_key, {}),
            "status": "idle",
            "is_active": False,
            "job_ids": [],
            "cancelled_at": datetime.utcnow().isoformat(),
            "workflow_id": workflow_id,
        }

        # Reset in database if saved
        await _set_workflow_status(current_user_id, workflow_id, "idle")

        return {
            "message": f"Workflow run cancelled successfully",
            "status": "idle",
            "is_active": False,
            "jobs_stopped": removed_count,
        }
    except Exception as e:
        print(f"❌ Error cancelling workflow {workflow_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to cancel workflow: {str(e)}")

@app.post("/workflows/cancel-active")
async def cancel_active_workflow(body: dict = {}, current_user_id: str = Depends(get_current_user)):
    """Cancel whatever workflow or session run is currently active for the user"""
    workflow_id = body.get("workflow_id") or "current_canvas"
    return await cancel_workflow_run(workflow_id, current_user_id)

@app.get("/workflows/{workflow_id}/status")
async def get_workflow_status(workflow_id: str, current_user_id: str = Depends(get_current_user)):
    """Check whether a workflow is currently active, running, or idle"""
    wf_key = _active_run_key(current_user_id, workflow_id)
    run_info = active_workflow_runs.get(wf_key, {})

    # Live scheduler jobs and webhook addresses that belong to this workflow
    active_jobs = [job.id for job, _, _, _ in _user_jobs(current_user_id, workflow_id)]
    active_jobs += [f"webhook|{key[:6]}" for key in _user_webhooks(current_user_id, workflow_id)]

    is_active = bool(run_info.get("is_active") or len(active_jobs) > 0)
    status = run_info.get("status", "active" if is_active else "idle")
    if not is_active:
        status = "idle"

    return {
        "workflow_id": workflow_id,
        "is_active": is_active,
        "status": status,
        "started_at": run_info.get("started_at"),
        "active_jobs": active_jobs,
        "last_run": run_info.get("last_run"),
        "gmail_check": run_info.get("gmail_check"),
    }

@app.get("/schedule/list")
async def list_scheduled_workflows(current_user_id: str = Depends(get_current_user)):
    """List the current user's scheduled workflows and listeners"""
    scheduled_workflows = []
    for job, _, _, _ in _user_jobs(current_user_id):
        scheduled_workflows.append({
            "workflow_id": job.id,
            "next_run": str(job.next_run_time),
            "trigger": str(job.trigger)
        })
    return {"scheduled_workflows": scheduled_workflows, "count": len(scheduled_workflows)}

@app.post("/upload")
async def upload_file(file: UploadFile = File(...), current_user_id: str = Depends(get_current_user)):
    """Upload a file to the server"""
    try:
        file_path = os.path.join(UPLOAD_DIR, file.filename)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        print(f"📁 File uploaded by user {current_user_id}: {file.filename}")

        return {
            "filename": file.filename,
            "file_path": file_path,
            "mime_type": file.content_type,
            "size": os.path.getsize(file_path)
        }
    except Exception as e:
        return {"error": f"Failed to upload file: {str(e)}"}

@app.post("/parse-document")
async def parse_document(file: UploadFile = File(...), current_user_id: str = Depends(get_current_user)):
    """Parse uploaded document and return structured data"""
    try:
        # Save uploaded file temporarily
        file_path = os.path.join(UPLOAD_DIR, file.filename)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Import and use document parser
        from services.document_parser import run_document_parser_node

        result = await run_document_parser_node({"file_path": file_path})

        print(f"📄 Document parsed by user {current_user_id}: {file.filename}")

        return {
            "filename": file.filename,
            "file_path": file_path,
            "result": result
        }
    except Exception as e:
        return {"error": f"Failed to parse document: {str(e)}"}

@app.post("/generate-report")
async def generate_report_endpoint(report_data: dict):
    """Generate a report from provided data"""
    try:
        from services.report_generator import run_report_generator_node
        result = await run_report_generator_node(report_data)
        return {"message": result}
    except Exception as e:
        return {"error": f"Report generation failed: {str(e)}"}

@app.post("/auth/signup")
async def signup(user_data: UserCreate):
    """Register a new user"""
    try:
        # Check if database is connected
        if db.database is None:
            return {"error": "Database connection not available. Please try again later."}

        # Create user in MongoDB
        user_doc = await create_user({
            "name": user_data.name,
            "email": user_data.email,
            "password": user_data.password
        })

        # Create access token
        access_token = create_access_token(data={"sub": str(user_doc["_id"])})

        # Return user data (without password) with profile
        user_response = User(
            id=str(user_doc["_id"]),
            name=user_doc["name"],
            email=user_doc["email"],
            created_at=user_doc["created_at"],
            is_active=user_doc["is_active"],
            profile=user_doc.get("profile")
        )

        print(f"✅ New user registered: {user_data.email}")

        return {
            "user": user_response,
            "token": access_token
        }

    except ValueError as e:
        return {"error": str(e)}
    except RuntimeError as e:
        print(f"❌ Database error during signup: {str(e)}")
        return {"error": "Database connection error. Please try again later."}
    except Exception as e:
        print(f"❌ Signup error: {str(e)}")
        return {"error": f"Signup failed: {str(e)}"}

@app.post("/auth/login")
async def login(user_data: UserLogin):
    """Authenticate user and return token"""
    try:
        # Check if database is connected
        if db.database is None:
            raise HTTPException(status_code=503, detail="Database connection not available")

        # Find user by email in MongoDB
        user = await get_user_by_email(user_data.email)

        if not user:
            return {"error": "Invalid email or password"}

        # Verify password
        if not verify_password(user_data.password, user["password"]):
            return {"error": "Invalid email or password"}

        # Check if user is active
        if not user.get("is_active", True):
            return {"error": "Account is disabled"}

        # Update last login
        try:
            await update_last_login(str(user["_id"]))
        except Exception as e:
            print(f"Warning: Could not update last login: {str(e)}")

        # Create access token
        access_token = create_access_token(data={"sub": str(user["_id"])})

        # Return user data (without password) with profile
        user_response = User(
            id=str(user["_id"]),
            name=user["name"],
            email=user["email"],
            created_at=user["created_at"],
            is_active=user["is_active"],
            profile=user.get("profile")
        )

        print(f"✅ User logged in: {user_data.email}")

        return {
            "user": user_response,
            "token": access_token
        }

    except RuntimeError as e:
        print(f"❌ Database error during login: {str(e)}")
        return {"error": "Database connection error. Please try again later."}
    except Exception as e:
        print(f"❌ Login error: {str(e)}")
        return {"error": f"Login failed: {str(e)}"}

@app.get("/auth/me")
async def get_current_user_info(current_user_id: str = Depends(get_current_user)):
    """Get current user information"""
    try:
        # Check if database is connected
        if db.database is None:
            raise HTTPException(status_code=503, detail="Database connection not available")

        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        user_response = User(
            id=str(user["_id"]),
            name=user["name"],
            email=user["email"],
            created_at=user["created_at"],
            is_active=user["is_active"],
            profile=user.get("profile")
        )

        return user_response

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Get user error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to get user information")

@app.put("/auth/profile")
async def update_profile(
    profile_data: dict,
    current_user_id: str = Depends(get_current_user)
):
    """Update user profile information"""
    try:
        # Check if database is connected
        if db.database is None:
            raise HTTPException(status_code=503, detail="Database connection not available")

        # Get current user
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Prepare update data
        update_data = {}

        # Update basic user fields
        if "name" in profile_data:
            update_data["name"] = profile_data["name"]
        if "email" in profile_data:
            # Check if email is already taken by another user
            existing_user = await get_user_by_email(profile_data["email"])
            if existing_user and existing_user["_id"] != current_user_id:
                raise HTTPException(status_code=400, detail="Email already taken")
            update_data["email"] = profile_data["email"].lower()

        # Update profile fields
        current_profile = user.get("profile", {})
        new_profile = current_profile.copy()

        if "workspace" in profile_data:
            new_profile["workspace"] = profile_data["workspace"]
        if "timezone" in profile_data:
            new_profile["timezone"] = profile_data["timezone"]
        if "notifications" in profile_data:
            new_profile["notifications"] = {
                **new_profile.get("notifications", {}),
                **profile_data["notifications"]
            }

        update_data["profile"] = new_profile

        # Update user in database
        success = await update_user(current_user_id, update_data)

        if success:
            # Get updated user data
            updated_user = await get_user_by_id(current_user_id)

            # Return updated user data (without password)
            user_response = User(
                id=str(updated_user["_id"]),
                name=updated_user["name"],
                email=updated_user["email"],
                created_at=updated_user["created_at"],
                is_active=updated_user["is_active"],
                profile=updated_user.get("profile")
            )

            print(f"✅ Profile updated for user: {updated_user['email']}")

            return {
                "message": "Profile updated successfully",
                "user": user_response
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to update profile")

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Profile update error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to update profile: {str(e)}")

@app.put("/auth/password")
async def change_password(
    password_data: dict,
    current_user_id: str = Depends(get_current_user)
):
    """Change user password"""
    try:
        # Check if database is connected
        if db.database is None:
            raise HTTPException(status_code=503, detail="Database connection not available")

        # Get current user
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Verify current password
        current_password = password_data.get("current_password")
        if not current_password:
            raise HTTPException(status_code=400, detail="Current password is required")

        if not verify_password(current_password, user["password"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect")

        # Check new password
        new_password = password_data.get("new_password")
        if not new_password or len(new_password) < 6:
            raise HTTPException(status_code=400, detail="New password must be at least 6 characters")

        # Hash new password
        hashed_password = hash_password(new_password)

        # Update user password
        success = await update_user(current_user_id, {"password": hashed_password})

        if success:
            print(f"✅ Password updated for user: {user['email']}")
            return {"message": "Password updated successfully"}
        else:
            raise HTTPException(status_code=500, detail="Failed to update password")

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Password update error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to update password: {str(e)}")

@app.post("/auth/forgot-password")
async def forgot_password(request_data: dict):
    """Send password reset email"""
    try:
        email = request_data.get("email")
        if not email:
            raise HTTPException(status_code=400, detail="Email is required")

        # Check if user exists
        user = await get_user_by_email(email)
        if not user:
            # Don't reveal if user exists or not for security
            return {"message": "If an account with that email exists, we've sent a password reset link"}

        # Generate reset token
        reset_token = str(uuid.uuid4())
        expires_at = datetime.utcnow() + timedelta(hours=1)  # Token expires in 1 hour

        # Store reset token in user document
        await update_user(str(user["_id"]), {
            "password_reset": {
                "token": reset_token,
                "expires_at": expires_at,
                "created_at": datetime.utcnow()
            }
        })

        # Send reset email
        email_sent = await send_password_reset_email(
            email=email,
            reset_token=reset_token,
            user_name=user.get("name", "User")
        )

        if not email_sent:
            raise HTTPException(status_code=500, detail="Failed to send reset email")

        return {"message": "If an account with that email exists, we've sent a password reset link"}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Forgot password error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to process password reset request")


@app.get("/auth/validate-reset-token/{token}")
async def validate_reset_token(token: str):
    """Validate if reset token is valid and not expired"""
    try:
        # Find user with this reset token
        if db.in_memory_mode:
            # In-memory search
            for user_data in db.database.collections.get("users", {}).data.values():
                reset_data = user_data.get("password_reset", {})
                if reset_data.get("token") == token:
                    user = user_data
                    break
            else:
                raise HTTPException(status_code=400, detail="Invalid reset token")
        else:
            # MongoDB search
            user = await db.database.users.find_one({
                "password_reset.token": token
            })

        if not user:
            raise HTTPException(status_code=400, detail="Invalid reset token")

        # Check if token is expired
        reset_data = user.get("password_reset", {})
        expires_at = reset_data.get("expires_at")

        if not expires_at or datetime.utcnow() > expires_at:
            raise HTTPException(status_code=400, detail="Reset token has expired")

        return {"valid": True, "message": "Token is valid"}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Token validation error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to validate reset token")

@app.post("/auth/reset-password")
async def reset_password(reset_data: dict):
    """Reset user password using reset token"""
    try:
        token = reset_data.get("token")
        new_password = reset_data.get("new_password")

        if not token or not new_password:
            raise HTTPException(status_code=400, detail="Token and new password are required")

        if len(new_password) < 6:
            raise HTTPException(status_code=400, detail="Password must be at least 6 characters long")

        # Find user with this reset token
        if db.in_memory_mode:
            # In-memory search
            user = None
            user_id = None
            for uid, user_data in db.database.collections.get("users", {}).data.items():
                reset_data_stored = user_data.get("password_reset", {})
                if reset_data_stored.get("token") == token:
                    user = user_data
                    user_id = uid
                    break
        else:
            # MongoDB search
            user = await db.database.users.find_one({
                "password_reset.token": token
            })
            user_id = str(user["_id"]) if user else None

        if not user:
            raise HTTPException(status_code=400, detail="Invalid reset token")

        # Check if token is expired
        reset_data_stored = user.get("password_reset", {})
        expires_at = reset_data_stored.get("expires_at")

        if not expires_at or datetime.utcnow() > expires_at:
            raise HTTPException(status_code=400, detail="Reset token has expired")

        # Hash new password
        hashed_password = hash_password(new_password)

        # Update user password and remove reset token
        update_data = {
            "password": hashed_password,
            "password_reset": None,  # Remove reset token
            "updated_at": datetime.utcnow()
        }

        success = await update_user(user_id, update_data)

        if not success:
            raise HTTPException(status_code=500, detail="Failed to update password")

        return {"message": "Password has been reset successfully"}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Password reset error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to reset password")


@app.post("/api/google/oauth/start")
async def start_google_oauth(current_user_id: str = Depends(get_current_user)):
    """Generate Google OAuth consent URL for one-click account connection."""
    try:
        credentials_path = _google_oauth_credentials_path()
        if not os.getenv("GOOGLE_OAUTH_CLIENT_JSON") and not os.path.exists(credentials_path):
            raise HTTPException(
                status_code=500,
                detail="Google OAuth is not configured on server (credentials.json missing).",
            )

        _cleanup_google_oauth_states()
        flow = _build_google_oauth_flow()
        auth_url, state = flow.authorization_url(
            access_type="offline",
            include_granted_scopes="true",
            prompt="consent",
        )

        google_oauth_state_store[state] = {
            "user_id": current_user_id,
            "created_at": time.time(),
        }

        return {"auth_url": auth_url}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Google OAuth start error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to start Google OAuth flow")


@app.get("/api/google/oauth/callback")
async def google_oauth_callback(state: Optional[str] = None, code: Optional[str] = None, error: Optional[str] = None):
    """Handle Google OAuth callback and persist token JSON to user's API keys."""
    frontend_base = _frontend_base_url().rstrip("/")

    def _redirect(status: str, message: str = "") -> RedirectResponse:
        target = f"{frontend_base}/settings?google_connect={quote_plus(status)}"
        if message:
            target += f"&message={quote_plus(message)}"
        return RedirectResponse(url=target)

    try:
        if error:
            return _redirect("error", f"Google returned: {error}")

        if not state or not code:
            return _redirect("error", "Missing OAuth state or code")

        state_payload = google_oauth_state_store.pop(state, None)
        if not state_payload:
            return _redirect("error", "OAuth session expired. Please connect again")

        if (time.time() - float(state_payload.get("created_at", 0))) > 600:
            return _redirect("error", "OAuth session timed out. Please connect again")

        user_id = state_payload.get("user_id")
        if not user_id:
            return _redirect("error", "User session missing for OAuth callback")

        flow = _build_google_oauth_flow(state=state)
        flow.fetch_token(code=code)
        creds = flow.credentials

        if not creds or not creds.refresh_token:
            return _redirect("error", "No refresh token received. Reconnect and approve all scopes")

        token_payload = {
            "type": "authorized_user",
            "client_id": creds.client_id,
            "client_secret": creds.client_secret,
            "refresh_token": creds.refresh_token,
            "token_uri": creds.token_uri,
            "scopes": GOOGLE_OAUTH_SCOPES,
        }

        user = await get_user_by_id(user_id)
        if not user:
            return _redirect("error", "User not found while saving Google connection")

        current_api_keys = user.get("api_keys", {})
        token_json_text = json.dumps(token_payload)
        encrypted_token = encrypt_api_key(token_json_text)
        if not encrypted_token:
            return _redirect("error", "Failed to encrypt Google token")

        updated_api_keys = {
            **current_api_keys,
            "google_token_json": encrypted_token,
            # Keep backward compatibility for nodes still reading gmail_token_json.
            "gmail_token_json": encrypted_token,
        }

        success = await update_user(user_id, {"api_keys": updated_api_keys})
        if not success:
            return _redirect("error", "Failed to save Google token")

        return _redirect("success", "Google account connected successfully")
    except Exception as e:
        print(f"❌ Google OAuth callback error: {str(e)}")
        return _redirect("error", "Google connect failed. Please try again")

@app.get("/api/user/api-keys")
async def get_user_api_keys(current_user_id: str = Depends(get_current_user)):
    """Get user's API keys (masked for security)"""
    try:
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        api_keys_data = user.get("api_keys", {})

        # Return masked API keys
        masked_keys = {}
        service_keys = [
            "openai", "anthropic", "groq", "gemini", "openrouter", "google", "google_token_json", "discord", "github",
            "gmail_token_json",
            "whatsapp_token", "whatsapp_phone_number_id", "whatsapp_sender_number", "stability",
            "cloudflare_api_token", "cloudflare_account_id",
            "twitter_api_key", "twitter_api_secret", "twitter_access_token",
            "twitter_access_secret", "linkedin_token", "instagram_token",
            "notion_token", "slack_token", "airtable_token"
        ]

        for service in service_keys:
            if service in api_keys_data and api_keys_data[service]:
                masked_keys[service] = {
                    "key": "•" * 20,
                    "isActive": True
                }
            else:
                masked_keys[service] = {
                    "key": "",
                    "isActive": False
                }

        # Image steps may also use a local development key. Never send key values.
        manager = await get_user_api_manager(current_user_id)
        return {"apiKeys": masked_keys, "imageProviders": {
            "cloudflare": bool(await manager.get_cloudflare_credentials()),
            "stability": bool(await manager.get_stability_key()),
            "gemini": bool(await manager.get_gemini_key()),
        }}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Get API keys error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to get API keys")

@app.post("/api/user/cloudflare/test")
async def test_cloudflare_connection(values: dict, current_user_id: str = Depends(get_current_user)):
    manager = await get_user_api_manager(current_user_id)
    if values.get("cloudflare_account_id") or values.get("cloudflare_api_token"):
        account = values.get("cloudflare_account_id") or await manager.get_api_key("cloudflare_account_id")
        token = values.get("cloudflare_api_token") or await manager.get_api_key("cloudflare_api_token")
    else:
        account, token = await manager.get_cloudflare_credentials() or (None, None)
    try:
        await cloudflare_ai.request_ai(account, token)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
    return {"connected": True}


@app.put("/api/user/api-keys")
async def update_user_api_keys(
    api_keys_data: dict,
    current_user_id: str = Depends(get_current_user)
):
    """Update user's API keys"""
    try:
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        api_keys = api_keys_data.get("apiKeys", {})
        current_api_keys = user.get("api_keys", {})
        updated_api_keys = {}

        service_keys = [
            "openai", "anthropic", "groq", "gemini", "openrouter", "google", "google_token_json", "discord", "github",
            "gmail_token_json",
            "whatsapp_token", "whatsapp_phone_number_id", "whatsapp_sender_number", "stability",
            "cloudflare_api_token", "cloudflare_account_id",
            "twitter_api_key", "twitter_api_secret", "twitter_access_token",
            "twitter_access_secret", "linkedin_token", "instagram_token",
            "notion_token", "slack_token", "airtable_token"
        ]

        for service in service_keys:
            if service in api_keys:
                key_data = api_keys[service]
                new_key = key_data.get("key", "")

                # Only update if it's not the masked placeholder
                if new_key and new_key != "•" * 20:
                    encrypted_key = encrypt_api_key(new_key)
                    if encrypted_key:
                        updated_api_keys[service] = encrypted_key
                elif service in current_api_keys:
                    # Keep existing key if masked placeholder is sent
                    updated_api_keys[service] = current_api_keys[service]

        if "cloudflare_account_id" in updated_api_keys or "cloudflare_api_token" in updated_api_keys:
            if not all(updated_api_keys.get(k) for k in ("cloudflare_account_id", "cloudflare_api_token")):
                raise HTTPException(status_code=400, detail="Cloudflare needs both an account ID and an API token.")
            account = api_keys["cloudflare_account_id"]["key"]
            if account and account != "•" * 20 and not re.fullmatch(r"[0-9a-fA-F]{32}", account):
                raise HTTPException(status_code=400, detail="Enter the 32-character Cloudflare account ID.")

        # Update user with new API keys
        success = await update_user(current_user_id, {"api_keys": updated_api_keys})

        if success:
            # Return masked keys for frontend
            masked_keys = {}
            for service in service_keys:
                if service in updated_api_keys and updated_api_keys[service]:
                    masked_keys[service] = {
                        "key": "•" * 20,
                        "isActive": True
                    }
                else:
                    masked_keys[service] = {
                        "key": "",
                        "isActive": False
                    }

            print(f"✅ API keys updated for user: {current_user_id}")
            return {
                "message": "API keys updated successfully",
                "apiKeys": masked_keys
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to update API keys")

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Update API keys error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to update API keys")

@app.get("/api/user/api-keys/decrypt/{service}")
async def get_decrypted_api_key(
    service: str,
    current_user_id: str = Depends(get_current_user)
):
    """Get decrypted API key for internal use (admin/system only)"""
    try:
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        api_keys_data = user.get("api_keys", {})

        if service not in api_keys_data:
            raise HTTPException(status_code=404, detail=f"{service} API key not found")

        encrypted_data = api_keys_data[service]
        decrypted_key = decrypt_api_key(encrypted_data)

        if not decrypted_key:
            raise HTTPException(status_code=500, detail="Failed to decrypt API key")

        return {"key": decrypted_key}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Decrypt API key error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to decrypt API key")


@app.get("/api/user/api-keys/decrypt/{service}")
async def get_decrypted_api_key(
    service: str,
    current_user_id: str = Depends(get_current_user)
):
    """Get decrypted API key for internal use (admin/system only)"""
    try:
        user = await get_user_by_id(current_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        api_keys_data = user.get("api_keys", {})

        if service not in api_keys_data:
            raise HTTPException(status_code=404, detail=f"{service} API key not found")

        encrypted_data = api_keys_data[service]
        decrypted_key = decrypt_api_key(encrypted_data)

        if not decrypted_key:
            raise HTTPException(status_code=500, detail="Failed to decrypt API key")

        return {"key": decrypted_key}

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Decrypt API key error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to decrypt API key")
