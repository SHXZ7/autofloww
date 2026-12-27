"""Public lead intake and owner-only submission history."""
import hashlib
import re
import time
from collections import deque
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field, validator

from .auth.auth import get_current_user
from .database.connection import get_database


DEFAULT_FORM_FIELDS = [
    {"name": "name", "label": "Full name", "type": "text", "required": True, "max_length": 100, "autocomplete": "name"},
    {"name": "email", "label": "Email address", "type": "email", "required": True, "max_length": 254, "autocomplete": "email"},
    {"name": "company", "label": "Company", "type": "text", "required": True, "max_length": 150, "autocomplete": "organization"},
    {"name": "phone", "label": "Phone number", "type": "tel", "required": False, "max_length": 32, "autocomplete": "tel"},
    {"name": "interest", "label": "Requirements", "type": "textarea", "required": True, "max_length": 2000, "placeholder": "What are you looking for? Include any goals or timelines."},
]
ALLOWED_FIELD_TYPES = {"text", "email", "tel", "number", "date", "textarea"}
FIELD_NAME = re.compile(r"^[a-z][a-z0-9_]{1,31}$")


def form_fields(record):
    """Return the configured fields, falling back to the original lead form."""
    raw = record.get("flow", {}).get("nodes", [])
    hook = next((node for node in raw if node.get("id") == record.get("node_id") and node.get("type") == "webhook"), None)
    configured = (hook or {}).get("data", {}).get("form_fields")
    if not isinstance(configured, list) or not configured:
        return [dict(field) for field in DEFAULT_FORM_FIELDS]

    fields = []
    seen = set()
    for item in configured:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip().lower()
        if not FIELD_NAME.fullmatch(name) or name in seen:
            continue
        field_type = item.get("type", "text")
        if field_type not in ALLOWED_FIELD_TYPES:
            field_type = "text"
        try:
            max_length = max(1, min(int(item.get("max_length", 2000)), 2000))
        except (TypeError, ValueError):
            max_length = 2000
        fields.append({
            "name": name,
            "label": str(item.get("label") or name.replace("_", " ").title()).strip()[:80],
            "type": field_type,
            "required": bool(item.get("required", False)),
            "max_length": max_length,
            "autocomplete": str(item.get("autocomplete") or "off")[:40],
            "placeholder": str(item.get("placeholder") or "")[:160],
        })
        seen.add(name)
    return fields or [dict(field) for field in DEFAULT_FORM_FIELDS]


class Lead(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., max_length=254)
    company: str = Field(..., min_length=1, max_length=150)
    phone: str = Field("", max_length=32)
    interest: str = Field(..., min_length=1, max_length=2000)

    class Config:
        extra = "forbid"

    @validator("*", pre=True)
    def clean(cls, value):
        if not isinstance(value, str):
            raise ValueError("Expected text")
        return value.strip()

    @validator("email")
    def check_email(cls, value):
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address")
        return value

    @validator("phone")
    def check_phone(cls, value):
        if value and (not re.fullmatch(r"\+?[\d ()-]+", value) or not 7 <= len(re.sub(r"\D", "", value)) <= 15):
            raise ValueError("Enter a valid phone number")
        return value


def form_id(key, record):
    nodes = record["flow"]["nodes"]
    hook = next((n for n in nodes if n["id"] == record["node_id"] and n["type"] == "webhook"), None)
    if not hook:
        return None
    data = hook.get("data", {})
    mode = data.get("lead_form", "auto")
    if mode == "off":
        return None
    if mode != "on":
        # Limit automatic forms to lead workflows, including existing saved templates.
        lead = re.search(r"\bleads?\b", f"{data.get('label', '')} {data.get('description', '')}", re.I)
        if not lead and not (sum(n["type"] == "webhook" for n in nodes) == 1 and
                             any(n.get("data", {}).get("output_format") == "lead" for n in nodes)):
            return None
    scope = record["flow"].get("sheet_scope", "") if record["workflow_id"] == "current_canvas" else ""
    return hashlib.sha256(f"lead-form:{key}:{scope}".encode()).hexdigest()[:32]


def lead_routes(listeners, deliver):
    router = APIRouter()
    recent = deque(maxlen=4096)

    def lookup(public_id):
        if re.fullmatch(r"[0-9a-f]{32}", public_id):
            for key, record in listeners.items():
                if form_id(key, record) == public_id:
                    return record
        raise HTTPException(404, "This form is closed or unavailable.")

    @router.get("/lead-forms/{public_id}")
    async def available(public_id: str):
        record = lookup(public_id)
        configured = any(
            node.get("id") == record.get("node_id") and node.get("type") == "webhook" and node.get("data", {}).get("form_fields")
            for node in record.get("flow", {}).get("nodes", [])
        )
        response = {"open": True}
        if configured:
            response["fields"] = form_fields(record)
        return response

    @router.post("/lead-forms/{public_id}", status_code=202)
    async def submit(public_id: str, payload: dict, request: Request, tasks: BackgroundTasks):
        record = lookup(public_id)
        fields = form_fields(record)
        allowed = {field["name"]: field for field in fields}
        if any(key not in allowed for key in payload):
            raise HTTPException(422, "Unknown form field")
        cleaned = {}
        for name, field in allowed.items():
            value = payload.get(name, "")
            if not isinstance(value, str):
                raise HTTPException(422, "Expected text")
            value = value.strip()
            if field["required"] and not value:
                raise HTTPException(422, f"{field['label']} is required")
            if len(value) > field["max_length"]:
                raise HTTPException(422, f"{field['label']} is too long")
            if name == "email" and value and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
                raise HTTPException(422, "Enter a valid email address")
            if name == "phone" and value and (not re.fullmatch(r"\+?[\d ()-]+", value) or not 7 <= len(re.sub(r"\D", "", value)) <= 15):
                raise HTTPException(422, "Enter a valid phone number")
            cleaned[name] = value
        now = time.monotonic()
        client = request.client.host if request.client else ""
        while recent and recent[0][0] < now - 60:
            recent.popleft()
        if sum(1 for _, form, ip in recent if form == public_id and ip == client) >= 5:
            raise HTTPException(429, "Please wait a minute before submitting again.")
        recent.append((now, public_id, client))
        # Acknowledge only after storing the submission, independent of downstream services.
        await get_database().lead_submissions.insert_one({
            "user_id": record["user_id"], "workflow_id": record["workflow_id"],
            "node_id": record["node_id"], "form_id": public_id,
            "created_at": datetime.now(timezone.utc).isoformat(), "lead": cleaned,
        })
        tasks.add_task(deliver, record, cleaned)
        return {"received": True}

    @router.get("/workflows/{workflow_id}/forms")
    async def forms(workflow_id: str, user: str = Depends(get_current_user)):
        return {record["node_id"]: public_id for key, record in listeners.items()
                if record["user_id"] == user and record["workflow_id"] == workflow_id
                and (public_id := form_id(key, record))}

    @router.get("/workflows/{workflow_id}/submissions")
    async def submissions(workflow_id: str, node_id: str, user: str = Depends(get_current_user)):
        query = {"user_id": user, "workflow_id": workflow_id, "node_id": node_id}
        if workflow_id == "current_canvas":
            query["form_id"] = (await forms(workflow_id, user)).get(node_id)
            if not query["form_id"]:
                return []
        rows = get_database().lead_submissions.find(query).sort("created_at", -1).limit(100)
        return [{"created_at": row["created_at"], **row["lead"]} async for row in rows]

    return router
