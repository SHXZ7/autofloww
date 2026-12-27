"""Presentation and validation shared by workflow destinations."""
import json
import re
from datetime import date
from decimal import Decimal, InvalidOperation


INVOICE_PROMPT = (
    "Extract one invoice. Return only a JSON object with vendor, invoice_number (string), "
    "invoice_date, due_date (YYYY-MM-DD), currency (ISO code), subtotal, tax, total "
    "(numbers), and line_items (array of descriptions, quantities and amounts). "
    "Use null for missing or ambiguous fields. Never infer approval or payment."
)
LEAD_PROMPT = (
    "Score the submitted lead using only stated evidence. Allocate up to 40 points for "
    "purchase intent, 30 for a specific use case, 20 for timing and 10 for contact details. "
    "Return only a JSON object with score (integer 1-100), reasoning (one sentence citing "
    "the evidence), qualification (Qualified, Nurture or Review) and next_action. "
    "Use Review for insufficient information. Never invent contact details."
)


def as_object(value):
    if isinstance(value, str):
        raw = re.sub(r"^\s*```(?:json)?\s*|\s*```\s*$", "", value, flags=re.I)
        try:
            value = json.loads(raw)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def readable(value):
    if value is None:
        return ""
    if isinstance(value, dict):
        return "\n".join(f"{label(k)}: {readable(v)}" for k, v in value.items() if v is not None)
    if isinstance(value, list):
        return "\n".join(f"• {readable(item)}" for item in value)
    return str(value)


def label(key):
    return str(key).replace("_", " ").title()


def invoice_record(data):
    """Keep monetary values numeric and surface uncertainty without guessing currency."""
    issues = []
    fields = {}
    for key, alias in (("vendor", "vendor_name"), ("invoice_number", "invoice_no"),
                       ("invoice_date", "date"), ("due_date", "due_date"), ("currency", "currency")):
        value = data.get(key, data.get(alias))
        text = str(value).strip() if isinstance(value, (str, int)) and not isinstance(value, bool) else ""
        if key.endswith("date") and text:
            try:
                text = date.fromisoformat(text).isoformat()
            except ValueError:
                issues.append(f"Check {label(key)} ({text})")
                text = ""
        if key == "currency":
            text = text.upper()
            if text and not re.fullmatch("[A-Z]{3}", text):
                issues.append(f"Check currency ({text})")
                text = ""
        if not text and key in ("vendor", "invoice_number", "currency"):
            issues.append(f"Missing {label(key)}")
        fields[key] = text

    amounts = {}
    for key in ("subtotal", "tax", "total"):
        raw = data.get(key, data.get("total_amount") if key == "total" else None)
        fields[key] = ""
        if raw in (None, ""):
            if key == "total":
                issues.append("Missing total")
            continue
        try:
            number = Decimal(str(raw))
            if not number.is_finite() or abs(number) >= 10**15:
                raise InvalidOperation
            amounts[key] = number
            fields[key] = float(number)
        except InvalidOperation:
            issues.append(f"Check {key} ({raw})")
    if len(amounts) == 3 and amounts["subtotal"] + amounts["tax"] != amounts["total"]:
        issues.append("Subtotal plus tax differs from total. Check discounts and fees.")
    fields["line_items"] = readable(data.get("line_items", data.get("line_item_summary")))
    fields["status"] = "Needs review" if issues else "Extracted"
    fields["review_notes"] = " · ".join(issues)
    return fields


def record_title(record, default):
    if "invoice_number" in record:
        return " · ".join(str(v) for v in ("Invoice", record["invoice_number"], record.get("vendor"),
                                            record.get("status")) if v)
    if "score" in record and "reasoning" in record:
        return " · ".join(str(v) for v in ("Lead", record.get("company") or record.get("name"),
                                            record.get("qualification")) if v)
    return str(record.get("title") or record.get("subject") or default)


def notion_properties(schema, record):
    values = {label(k).casefold(): v for k, v in record.items()}
    props = {}
    for name, spec in schema.items():
        value = values.get(label(name).casefold())
        if value in (None, ""):
            continue
        kind = spec.get("type")
        if kind == "number" and type(value) in (int, float):
            props[name] = {"number": value}
        elif kind == "date" and isinstance(value, str):
            try:
                props[name] = {"date": {"start": date.fromisoformat(value).isoformat()}}
            except ValueError:
                continue
        elif kind == "rich_text" and len(readable(value)) <= 1900:
            props[name] = {"rich_text": [{"text": {"content": readable(value)}}]}
        elif kind == "email" and isinstance(value, str) and "@" in value:
            props[name] = {"email": value}
        elif kind in ("select", "status") and any(
            option.get("name") == value for option in spec[kind].get("options", [])
        ):
            props[name] = {kind: {"name": value}}
    return props


def notion_blocks(record, content):
    parts = [(label(k), readable(v)) for k, v in record.items() if v not in (None, "")]
    blocks = []
    for name, text in parts or [("", content)]:
        for start in range(0, len(text), 1800):
            spans = []
            if name and not start:
                spans.append({"text": {"content": name[:150] + ": "}, "annotations": {"bold": True}})
            spans.append({"text": {"content": text[start:start + 1800]}})
            blocks.append({"object": "block", "type": "paragraph", "paragraph": {"rich_text": spans}})
    if len(blocks) > 100:
        raise ValueError("Notion content exceeds 100 blocks. Split the input into smaller records.")
    return blocks


def discord_embeds(items):
    """Bound the combined text, including titles, across a Discord webhook payload."""
    remaining = 5900
    embeds = []
    for title, text, color in items:
        if not text or len(embeds) == 10 or remaining < 300:
            continue
        title = str(title)[:240]
        limit = min(3900, remaining - len(title))
        if len(text) > limit:
            text = text[:limit - 1].rstrip() + "…"
        embeds.append({"title": title, "description": text, "color": color})
        remaining -= len(title) + len(text)
    return embeds
