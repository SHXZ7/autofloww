"""Usage numbers for the owner of this AutoFlow server, behind the password in STATS_PASSWORD.

Only counts leave this module: no names, emails, workflow contents, step output or keys.
"""
import hmac
import os
import time
from collections import Counter
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

# A shorter password is too easy to guess, so the page stays off
MIN_PASSWORD_LENGTH = 8
DAYS_SHOWN = 30

# Wrong guesses allowed per window, from one address and from everyone together
WINDOW_SECONDS = 15 * 60
MAX_FAILURES_PER_ADDRESS = 5
MAX_FAILURES_TOTAL = 100

_failures: Dict[str, List[float]] = {}


def configured_password() -> Optional[str]:
    password = os.getenv("STATS_PASSWORD", "")
    return password if len(password) >= MIN_PASSWORD_LENGTH else None


def check_password(given: str, address: str, now: Optional[float] = None) -> str:
    """"ok", "wrong", "locked" or "off". Repeated wrong guesses lock further tries for a while."""
    expected = configured_password()
    if expected is None:
        return "off"
    now = time.time() if now is None else now
    for key in list(_failures):
        _failures[key] = [at for at in _failures[key] if now - at < WINDOW_SECONDS]
        if not _failures[key]:
            del _failures[key]
    if (len(_failures.get(address, [])) >= MAX_FAILURES_PER_ADDRESS
            or sum(len(times) for times in _failures.values()) >= MAX_FAILURES_TOTAL):
        return "locked"
    # compare_digest takes the same time however much of the guess is right
    if hmac.compare_digest(str(given).encode("utf-8"), expected.encode("utf-8")):
        _failures.pop(address, None)
        return "ok"
    _failures.setdefault(address, []).append(now)
    return "wrong"


def reset_failures() -> None:
    _failures.clear()


def _day(value: Any) -> Optional[str]:
    return value.strftime("%Y-%m-%d") if isinstance(value, datetime) else None


async def collect_stats(database, in_memory: bool = False, now: Optional[datetime] = None) -> Dict[str, Any]:
    now = now or datetime.utcnow()
    days = [(now - timedelta(days=back)).strftime("%Y-%m-%d") for back in range(DAYS_SHOWN - 1, -1, -1)]
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=DAYS_SHOWN)

    def documents(collection, *fields):
        # Ask MongoDB for the needed fields only; the in-memory database has no such option
        if in_memory:
            return collection.find({})
        return collection.find({}, {field: 1 for field in fields})

    users = new_week = new_month = google = 0
    signups = Counter()
    async for user in documents(database.users, "created_at", "api_keys.google_token_json"):
        users += 1
        created = user.get("created_at")
        if isinstance(created, datetime):
            new_week += created >= week_ago
            new_month += created >= month_ago
            signups[_day(created)] += 1
        google += bool((user.get("api_keys") or {}).get("google_token_json"))

    saved = deleted = 0
    steps = Counter()
    async for workflow in documents(database.workflows, "is_active", "nodes.type"):
        if workflow.get("is_active", True) is False:
            deleted += 1
            continue
        saved += 1
        steps.update(node.get("type") or "unknown" for node in workflow.get("nodes") or [])

    runs = succeeded = runs_week = timed = total_ms = 0
    ok_by_day = Counter()
    failed_by_day = Counter()
    step_errors = Counter()
    active_week = set()
    active_month = set()
    async for run in documents(database.workflow_executions, "user_id", "created_at", "status",
                               "duration_ms", "nodes.id", "nodes.type", "result"):
        runs += 1
        ok = run.get("status") != "failed"
        succeeded += ok
        if run.get("duration_ms"):
            timed += 1
            total_ms += run["duration_ms"]
        created = run.get("created_at")
        if isinstance(created, datetime):
            (ok_by_day if ok else failed_by_day)[_day(created)] += 1
            if created >= week_ago:
                runs_week += 1
                active_week.add(str(run.get("user_id")))
            if created >= month_ago:
                active_month.add(str(run.get("user_id")))
        kinds = {node.get("id"): node.get("type") for node in run.get("nodes") or []}
        for step_id, output in (run.get("result") or {}).items():
            if step_id in kinds and isinstance(output, str) and output.lower().startswith("error"):
                step_errors[kinds[step_id] or "unknown"] += 1

    return {
        "generated_at": now.isoformat() + "Z",
        "temporary_database": in_memory,
        "users": {"total": users, "new_7_days": new_week, "new_30_days": new_month,
                  "active_7_days": len(active_week), "active_30_days": len(active_month),
                  "google_connected": google},
        "workflows": {"saved": saved, "deleted": deleted},
        "runs": {"total": runs, "last_7_days": runs_week, "succeeded": succeeded, "failed": runs - succeeded,
                 "average_ms": round(total_ms / timed) if timed else None},
        "daily": [{"date": day, "signups": signups[day], "succeeded": ok_by_day[day],
                   "failed": failed_by_day[day]} for day in days],
        "steps": [{"type": kind, "count": count} for kind, count in steps.most_common(12)],
        "step_errors": [{"type": kind, "count": count} for kind, count in step_errors.most_common(8)],
    }
