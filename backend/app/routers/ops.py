"""Operational API: trigger ingest, live escalations, acknowledge, history.

This is the integration edge from slide 9: clinical events (Labs/Admission/
Discharge/Scheduling — the HL7/ADT world) arrive here, are matched to messages
by trigger type, and each match starts an escalation run.
"""
import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .. import db
from ..escalation import engine, outreach

router = APIRouter(prefix="/api")
ORG = "org_default"


def uid(prefix: str) -> str:
    return f"{prefix}_{int(time.time() * 1e6)}"


class TriggerIn(BaseModel):
    type: str                      # Labs | Admission | Discharge | Scheduling
    patient_ref: str = "unknown"
    site_id: str | None = None
    department: str | None = None
    detail: dict = {}


@router.post("/triggers")
def ingest_trigger(body: TriggerIn):
    """Record a clinical event and start an escalation for every enabled
    message subscribed to this trigger type."""
    c = db.conn()
    ev_id = uid("evt")
    payload = {"site_id": body.site_id, "department": body.department,
               "patient_ref": body.patient_ref, **body.detail}
    c.execute(
        """INSERT INTO trigger_events (id, org_id, type, patient_ref, payload, received_at)
           VALUES (?,?,?,?,?,?)""",
        (ev_id, ORG, body.type, body.patient_ref, db.dumps(payload), db.now()))

    matches = db.rows(c.execute(
        """SELECT m.id FROM messages m
             JOIN message_triggers t ON t.message_id = m.id
            WHERE m.org_id=? AND m.enabled=1 AND t.trigger_type=?""",
        (ORG, body.type)))
    c.commit()

    started = []
    for m in matches:
        esc_id = uid("esc")
        c.execute(
            """INSERT INTO escalations
                 (id, org_id, message_id, trigger_event_id, status,
                  current_step, current_attempt, started_at)
               VALUES (?,?,?,?, 'running', 0, 0, ?)""",
            (esc_id, ORG, m["id"], ev_id, db.now()))
        c.commit()
        engine.start(esc_id)
        started.append(esc_id)

    return {"event_id": ev_id, "matched_messages": len(matches), "escalations": started}


@router.get("/escalations")
def list_escalations():
    c = db.conn()
    escs = db.rows(c.execute(
        """SELECT e.*, m.name AS message_name, m.priority, ev.type AS trigger_type,
                  ev.patient_ref
             FROM escalations e
             JOIN messages m ON m.id = e.message_id
             JOIN trigger_events ev ON ev.id = e.trigger_event_id
            WHERE e.org_id=? ORDER BY e.started_at DESC LIMIT 100""", (ORG,)))
    for e in escs:
        e["outreach_count"] = db.one(c.execute(
            "SELECT count(*) n FROM outreach_log WHERE escalation_id=? AND status!='note'",
            (e["id"],)))["n"]
    return escs


class AckIn(BaseModel):
    by: str = "clinician"


@router.post("/escalations/{esc_id}/ack")
def acknowledge(esc_id: str, body: AckIn):
    c = db.conn()
    esc = db.one(c.execute("SELECT status FROM escalations WHERE id=?", (esc_id,)))
    if not esc:
        raise HTTPException(404, "escalation not found")
    if esc["status"] != "running":
        return {"status": esc["status"], "note": "already closed"}
    c.execute("UPDATE escalations SET status='acknowledged', acknowledged_by=?, acknowledged_at=? WHERE id=?",
              (body.by, db.now(), esc_id))
    c.execute(
        """INSERT INTO outreach_log
             (id, escalation_id, step_order, role, attempt, target_user, channel, status, detail, at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (uid("olog"), esc_id, 0, "-", 0, body.by, "system", "acknowledged",
         f"acknowledged by {body.by}", db.now()))
    c.commit()
    return {"status": "acknowledged"}


@router.get("/escalations/{esc_id}/history")
def escalation_history(esc_id: str):
    return db.rows(db.conn().execute(
        "SELECT * FROM outreach_log WHERE escalation_id=? ORDER BY at", (esc_id,)))


@router.get("/history")
def recent_history(limit: int = 60):
    return db.rows(db.conn().execute(
        """SELECT o.*, m.name AS message_name
             FROM outreach_log o
             JOIN escalations e ON e.id = o.escalation_id
             JOIN messages m ON m.id = e.message_id
            ORDER BY o.at DESC LIMIT ?""", (limit,)))


@router.get("/stats")
def stats():
    c = db.conn()
    g = lambda q, *a: db.one(c.execute(q, a))["n"]
    return {
        "roles": g("SELECT count(*) n FROM roles WHERE org_id=?", ORG),
        "teams": g("SELECT count(*) n FROM teams WHERE org_id=?", ORG),
        "messages": g("SELECT count(*) n FROM messages WHERE org_id=?", ORG),
        "escalations_running": g("SELECT count(*) n FROM escalations WHERE status='running'"),
        "escalations_total": g("SELECT count(*) n FROM escalations WHERE org_id=?", ORG),
        "outreach_total": g("SELECT count(*) n FROM outreach_log WHERE status!='note'"),
        "active_threads": engine.active_count(),
        "outreach_channel": outreach.channel_name(),
    }
