import json
import re


LEAD_FIELDS = ("name", "email", "company", "interest")
LEAD_HEADERS = ["Name", "Email", "Company", "Interest", "Score", "Reasoning"]


def is_lead_submission(payload):
    return isinstance(payload, dict) and all(isinstance(payload.get(field), str) for field in LEAD_FIELDS)


def _score_value(value):
    match = re.fullmatch(r"\s*(\d{1,3})(?:\s*/\s*100)?\s*", str(value))
    if match and 1 <= int(match[1]) <= 100:
        return int(match[1])
    return ""


def _parse_lead_analysis(analysis):
    if not analysis or (isinstance(analysis, str) and analysis.lower().startswith("error")):
        return "", ""
    if isinstance(analysis, dict):
        structured = analysis
    else:
        text = str(analysis).strip()
        fence = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.DOTALL | re.IGNORECASE)
        try:
            structured = json.loads(fence[1] if fence else text)
        except json.JSONDecodeError:
            structured = None
    if isinstance(structured, dict):
        return _score_value(structured.get("score")), str(structured.get("reasoning") or "")

    plain = str(analysis).replace("**", "")
    score = re.search(r"(?im)^\s*(?:[-#]+\s*)?(?:lead\s+)?score\s*:\s*(\d{1,3}(?:\s*/\s*100)?)(?![\d/])", plain)
    reasoning = re.search(
        r"(?ims)^\s*(?:[-#]+\s*)?reasoning[ \t]*:?[ \t]*(.*?)"
        r"(?=^\s*(?:[-#]+\s*)?(?:qualification(?: status)?|status|next steps)\b|\Z)",
        plain,
    )
    return _score_value(score[1]) if score else "", reasoning[1].strip() if reasoning else plain.strip()


def build_lead_rows(payload, analysis):
    score, reasoning = _parse_lead_analysis(analysis)
    extra_fields = [field for field in payload if field not in LEAD_FIELDS]
    extra_headers = [field.replace("_", " ").title() for field in extra_fields]
    return [
        [*LEAD_HEADERS[:4], *extra_headers, *LEAD_HEADERS[4:]],
        [*(payload[field] for field in LEAD_FIELDS), *(payload[field] for field in extra_fields), score, reasoning],
    ]
