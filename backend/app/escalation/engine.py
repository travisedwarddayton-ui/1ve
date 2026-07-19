"""Escalation runner.

Each active escalation runs the LangGraph in its own daemon thread (a clean
separable unit — the seam where a production build swaps in a worker queue for
10k-scale). Runs are resumable: on startup any escalation still `running` is
picked back up, and finalization writes terminal status + a closing audit line.
"""
import threading
import time

from .. import db
from .graph import build_graph, EscState

_graph = build_graph()          # checkpointer omitted: our DB is source of truth
_threads: dict[str, threading.Thread] = {}
_lock = threading.Lock()


def _finalize(escalation_id: str, final_state: EscState) -> None:
    c = db.conn()
    row = db.one(c.execute("SELECT status FROM escalations WHERE id=?", (escalation_id,)))
    if row and row["status"] == "acknowledged":
        status = "acknowledged"
    else:
        status = "exhausted"
    c.execute("UPDATE escalations SET status=?, ended_at=? WHERE id=?",
              (status, db.now(), escalation_id))
    c.execute(
        """INSERT INTO outreach_log
             (id, escalation_id, step_order, role, attempt, target_user, channel, status, detail, at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (f"olog_{int(time.time()*1e6)}", escalation_id,
         final_state.get("step", 0), "-", 0, None, "system", "note",
         f"escalation {status}", db.now()))
    c.commit()


def _run(escalation_id: str, initial: EscState) -> None:
    try:
        final = _graph.invoke(initial, config={"recursion_limit": 500})
    except Exception as e:  # never leave a run wedged; record and exit
        db.conn().execute(
            """INSERT INTO outreach_log
                 (id, escalation_id, step_order, role, attempt, target_user, channel, status, detail, at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (f"olog_{int(time.time()*1e6)}", escalation_id, 0, "-", 0, None,
             "system", "note", f"engine error: {e}", db.now()))
        db.conn().execute("UPDATE escalations SET status='exhausted', ended_at=? WHERE id=?",
                          (db.now(), escalation_id))
        db.conn().commit()
        final = initial
    finally:
        _finalize(escalation_id, final if isinstance(final, dict) else initial)
        with _lock:
            _threads.pop(escalation_id, None)


def start(escalation_id: str) -> None:
    """Launch (or relaunch) the graph for a persisted escalation row."""
    c = db.conn()
    esc = db.one(c.execute("SELECT * FROM escalations WHERE id=?", (escalation_id,)))
    if not esc or esc["status"] != "running":
        return
    ev = db.one(c.execute("SELECT * FROM trigger_events WHERE id=?", (esc["trigger_event_id"],)))
    msg = db.one(c.execute("SELECT * FROM messages WHERE id=?", (esc["message_id"],)))
    steps = db.rows(c.execute(
        "SELECT role, times, gap_minutes FROM escalation_steps WHERE message_id=? ORDER BY step_order",
        (esc["message_id"],)))
    if not steps:
        c.execute("UPDATE escalations SET status='exhausted', ended_at=? WHERE id=?",
                  (db.now(), escalation_id))
        c.commit()
        return

    # Scope for role resolution: prefer the trigger's site/department if present.
    import json
    payload = json.loads(ev["payload"]) if ev else {}
    site_id = payload.get("site_id") or _first_site(esc["org_id"])
    department = payload.get("department") or "MICU"

    initial: EscState = {
        "escalation_id": escalation_id,
        "ladder": steps,
        "step": esc["current_step"],
        "attempt": esc["current_attempt"],
        "message_name": msg["name"] if msg else "Message",
        "priority": msg["priority"] if msg else "Routine",
        "patient_ref": (ev or {}).get("patient_ref") or payload.get("patient_ref", "unknown"),
        "site_id": site_id,
        "department": department,
        "done": "",
    }
    with _lock:
        if escalation_id in _threads:
            return
        t = threading.Thread(target=_run, args=(escalation_id, initial), daemon=True)
        _threads[escalation_id] = t
        t.start()


def _first_site(org_id: str) -> str:
    r = db.one(db.conn().execute("SELECT id FROM sites WHERE org_id=? ORDER BY name LIMIT 1", (org_id,)))
    return r["id"] if r else "site_1"


def resume_running() -> int:
    """Relaunch any escalation left `running` (e.g. after a restart)."""
    running = db.rows(db.conn().execute("SELECT id FROM escalations WHERE status='running'"))
    for r in running:
        start(r["id"])
    return len(running)


def active_count() -> int:
    with _lock:
        return len(_threads)
