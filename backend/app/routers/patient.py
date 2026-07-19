"""Patient Digital Front Door API — real, persistent, mutable.

Every action changes stored state that survives reloads: booking an appointment,
sending a message, paying a bill, running triage, starting a visit. Nothing is
scripted. Triage calls the real local LLM (see triage.py) and fails honestly.
"""
import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .. import db, triage as triage_mod

router = APIRouter(prefix="/api/patient")
ME = "pat_me"   # single seeded patient session (real record; auth is a later layer)

CARE_TEAM = [
    {"name": "Dr. Ellen Chen", "role": "Primary Care Physician", "avatar": "EC"},
    {"name": "Priya Nair, RN", "role": "Care Coordinator", "avatar": "PN"},
    {"name": "Dr. Marcus Reed", "role": "Cardiology", "avatar": "MR"},
]


def uid(p): return f"{p}_{int(time.time() * 1e6)}"


def seed():
    c = db.conn()
    if db.one(c.execute("SELECT id FROM patient_profiles WHERE id=?", (ME,))):
        return
    c.execute("INSERT INTO patient_profiles (id,name,dob,mrn,plan,pcp,created_at) VALUES (?,?,?,?,?,?,?)",
              (ME, "Maria Alvarez", "1984-03-22", "MRN 4820193", "BlueCare PPO", "Dr. Ellen Chen", db.now()))
    c.execute("""INSERT INTO patient_appointments (id,patient_id,kind,provider,specialty,when_text,reason,status,created_at)
                 VALUES (?,?,?,?,?,?,?,?,?)""",
              (uid("appt"), ME, "Video Visit", "Dr. Ellen Chen", "Primary Care", "Today, 2:30 PM",
               "Follow-up — hypertension", "ready", db.now()))
    c.execute("""INSERT INTO patient_appointments (id,patient_id,kind,provider,specialty,when_text,reason,status,created_at)
                 VALUES (?,?,?,?,?,?,?,?,?)""",
              (uid("appt"), ME, "In Person", "Dr. Marcus Reed", "Cardiology", "Apr 18, 9:15 AM",
               "Echocardiogram review", "scheduled", db.now()))
    for desc, cents in [("Visit copay — Mar 28", 4000)]:
        c.execute("INSERT INTO patient_bills (id,patient_id,description,amount_cents,status,created_at) VALUES (?,?,?,?, 'due', ?)",
                  (uid("bill"), ME, desc, cents, db.now()))
    recs = [("vital", "Heart rate", "74 bpm", "today"), ("vital", "Blood pressure", "118/76", "today"),
            ("vital", "SpO₂", "98%", "today"), ("vital", "Temp", "98.4°F", "today"),
            ("result", "Lipid panel", "Normal", "Apr 2"), ("result", "CBC", "Normal", "Apr 2"),
            ("result", "SARS-CoV-2 PCR", "Not detected", "Mar 28"),
            ("med", "Lisinopril 10mg", "Once daily", None), ("med", "Atorvastatin 20mg", "Nightly", None)]
    for k, n, v, t in recs:
        c.execute("INSERT INTO patient_records (id,patient_id,kind,name,value,taken_at) VALUES (?,?,?,?,?,?)",
                  (uid("rec"), ME, k, n, v, t))
    c.execute("INSERT INTO patient_messages (id,patient_id,with_whom,from_role,body,at) VALUES (?,?,?,?,?,?)",
              (uid("msg"), ME, "Priya Nair, RN", "care_team",
               "Hi Maria — your home BP readings look good. Let's review at your visit today.", db.now() - 3600))
    c.commit()


# ---- profile / care team ----

@router.get("/me")
def me():
    p = db.one(db.conn().execute("SELECT * FROM patient_profiles WHERE id=?", (ME,)))
    if not p:
        raise HTTPException(404, "no patient")
    p["care_team"] = CARE_TEAM
    return p


@router.get("/care-team")
def care_team():
    return CARE_TEAM


# ---- appointments ----

class BookIn(BaseModel):
    kind: str = "Video Visit"
    provider: str = "Next available provider"
    specialty: str = "Primary Care"
    reason: str = ""
    when_text: str = "Next available"


@router.get("/appointments")
def appointments():
    return db.rows(db.conn().execute(
        "SELECT * FROM patient_appointments WHERE patient_id=? AND status!='cancelled' ORDER BY created_at",
        (ME,)))


@router.post("/appointments")
def book(body: BookIn):
    c = db.conn(); aid = uid("appt")
    c.execute("""INSERT INTO patient_appointments (id,patient_id,kind,provider,specialty,when_text,reason,status,created_at)
                 VALUES (?,?,?,?,?,?,?, 'scheduled', ?)""",
              (aid, ME, body.kind, body.provider, body.specialty, body.when_text, body.reason, db.now()))
    c.commit()
    return {"id": aid, "status": "scheduled"}


@router.post("/appointments/{aid}/cancel")
def cancel(aid: str):
    c = db.conn()
    c.execute("UPDATE patient_appointments SET status='cancelled' WHERE id=? AND patient_id=?", (aid, ME))
    c.commit()
    return {"id": aid, "status": "cancelled"}


# ---- messages ----

class MsgIn(BaseModel):
    with_whom: str
    body: str


@router.get("/messages")
def messages():
    return db.rows(db.conn().execute(
        "SELECT * FROM patient_messages WHERE patient_id=? ORDER BY at", (ME,)))


@router.post("/messages")
def send_message(body: MsgIn):
    c = db.conn(); mid = uid("msg")
    c.execute("INSERT INTO patient_messages (id,patient_id,with_whom,from_role,body,at) VALUES (?,?,?,'patient',?,?)",
              (mid, ME, body.with_whom, body.body, db.now()))
    c.commit()
    return {"id": mid, "sent": True}


# ---- bills ----

@router.get("/bills")
def bills():
    rows = db.rows(db.conn().execute(
        "SELECT * FROM patient_bills WHERE patient_id=? ORDER BY created_at DESC", (ME,)))
    due = sum(b["amount_cents"] for b in rows if b["status"] == "due")
    return {"bills": rows, "balance_due_cents": due}


@router.post("/bills/{bid}/pay")
def pay(bid: str):
    c = db.conn()
    b = db.one(c.execute("SELECT status FROM patient_bills WHERE id=? AND patient_id=?", (bid, ME)))
    if not b:
        raise HTTPException(404, "bill not found")
    if b["status"] == "paid":
        return {"id": bid, "status": "paid", "note": "already paid"}
    c.execute("UPDATE patient_bills SET status='paid', paid_at=? WHERE id=?", (db.now(), bid))
    c.commit()
    # Honest: we mutate our own ledger. No real payment processor is connected.
    return {"id": bid, "status": "paid", "processor": "none",
            "note": "Balance updated in 1VE. No external payment processor is connected."}


# ---- records ----

@router.get("/records")
def records():
    rows = db.rows(db.conn().execute(
        "SELECT kind,name,value,taken_at FROM patient_records WHERE patient_id=?", (ME,)))
    grouped = {"vital": [], "result": [], "med": []}
    for r in rows:
        grouped.setdefault(r["kind"], []).append(r)
    # Honest about provenance: these are records stored in 1VE, not a live EHR feed.
    return {"records": grouped, "ehr_connected": False,
            "source_note": "Records stored in 1VE. Live EHR sync is not connected."}


# ---- triage (real LLM) ----

class TriageIn(BaseModel):
    symptoms: str


@router.post("/triage")
def run_triage(body: TriageIn):
    if not body.symptoms.strip():
        raise HTTPException(400, "describe your symptoms")
    result = triage_mod.triage(body.symptoms.strip())
    c = db.conn()
    c.execute("""INSERT INTO triage_sessions
                   (id,patient_id,symptoms,disposition,urgency,reasoning,red_flags,source,model,created_at)
                 VALUES (?,?,?,?,?,?,?,?,?,?)""",
              (uid("triage"), ME, body.symptoms.strip(), result["disposition"], result.get("urgency"),
               result.get("reasoning"), db.dumps(result.get("red_flags", [])),
               result["source"], result.get("model"), db.now()))
    c.commit()
    return result


# ---- visits ----

class VisitIn(BaseModel):
    appointment_id: str | None = None


@router.post("/visits/start")
def start_visit(body: VisitIn):
    c = db.conn(); vid = uid("visit")
    c.execute("INSERT INTO patient_visits (id,patient_id,appointment_id,status,started_at) VALUES (?,?,?, 'live', ?)",
              (vid, ME, body.appointment_id, db.now()))
    if body.appointment_id:
        c.execute("UPDATE patient_appointments SET status='ready' WHERE id=?", (body.appointment_id,))
    c.commit()
    return {"id": vid, "status": "live"}
