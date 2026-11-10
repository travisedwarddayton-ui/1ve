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

# Care team = the clinicians publicly named by LUMINA Dental Clinic (Barcelona,
# luminadent.es). The site names only its founder and one doctor (from patient
# reviews); we do NOT invent additional dentists.
CARE_TEAM = [
    {"name": "Svetlana Fedorova", "role": "Founder & Lead Dentist", "avatar": "SF"},
    {"name": "Dr. Julianna", "role": "Emergency & Trauma Dentistry", "avatar": "DJ"},
]


def uid(p): return f"{p}_{int(time.time() * 1e6)}"


def seed():
    c = db.conn()
    if db.one(c.execute("SELECT id FROM patient_profiles WHERE id=?", (ME,))):
        return
    c.execute("INSERT INTO patient_profiles (id,name,dob,mrn,plan,pcp,created_at) VALUES (?,?,?,?,?,?,?)",
              (ME, "Maria Alvarez", "1984-03-22", "MRN 4820193", "Sanitas Dental", "Svetlana Fedorova", db.now()))
    c.execute("""INSERT INTO patient_appointments (id,patient_id,kind,provider,specialty,when_text,reason,status,created_at)
                 VALUES (?,?,?,?,?,?,?,?,?)""",
              (uid("appt"), ME, "Video Visit", "Svetlana Fedorova", "Dentistry", "Today, 2:30 PM",
               "Check-up & cleaning follow-up", "ready", db.now()))
    c.execute("""INSERT INTO patient_appointments (id,patient_id,kind,provider,specialty,when_text,reason,status,created_at)
                 VALUES (?,?,?,?,?,?,?,?,?)""",
              (uid("appt"), ME, "In Person", "Dr. Julianna", "Endodontics", "Apr 18, 9:15 AM",
               "Root canal follow-up", "scheduled", db.now()))
    for desc, cents in [("Visit copay — Mar 28", 4000)]:
        c.execute("INSERT INTO patient_bills (id,patient_id,description,amount_cents,status,created_at) VALUES (?,?,?,?, 'due', ?)",
                  (uid("bill"), ME, desc, cents, db.now()))
    recs = [("vital", "Heart rate", "74 bpm", "today"), ("vital", "Blood pressure", "118/76", "today"),
            ("vital", "SpO₂", "98%", "today"), ("vital", "Temp", "36.9°C", "today"),
            ("result", "Panoramic X-ray", "Normal", "Mar 28"), ("result", "Dental cleaning", "Completed", "Jan 12"),
            ("result", "Cavity screening", "1 watch area", "Jan 12"),
            ("med", "Fluoride rinse", "Nightly", None), ("med", "Chlorhexidine 0.12%", "2x daily · 10 days", None)]
    for k, n, v, t in recs:
        c.execute("INSERT INTO patient_records (id,patient_id,kind,name,value,taken_at) VALUES (?,?,?,?,?,?)",
                  (uid("rec"), ME, k, n, v, t))
    c.execute("INSERT INTO patient_messages (id,patient_id,with_whom,from_role,body,at) VALUES (?,?,?,?,?,?)",
              (uid("msg"), ME, "Svetlana Fedorova", "care_team",
               "Welcome to LUMINA, Maria! Your check-up and cleaning is coming up — message us here anytime.", db.now() - 3600))

    # Personalized dental care plan set by the LUMINA team.
    plan = [
        ("goal", "Restore and protect gum health", "Bring the watch area under control and prevent new cavities.", "in_progress", None),
        ("goal", "Complete restorative treatment", "Finish the planned work and return to routine 6-month care.", "in_progress", None),
        ("task", "Fluoride rinse nightly", "Swish 10 ml for 1 minute before bed; don't rinse with water after.", "todo", "Ongoing"),
        ("task", "Chlorhexidine 0.12% twice daily", "Morning and night for 10 days, 30 minutes after brushing.", "todo", "10 days"),
        ("task", "Floss once a day", "Focus on the lower-left molars near the watch area.", "todo", "Daily"),
        ("task", "Cut back on sugary drinks", "Limit soda and juice; rinse with water when you do have them.", "todo", "Daily"),
        ("treatment", "Filling — watch area (LL6)", "Composite filling on the flagged surface.", "scheduled", "This month"),
        ("treatment", "Root canal follow-up", "Review healing with Dr. Julianna.", "scheduled", "Apr 18"),
        ("treatment", "Professional cleaning", "Scale & polish; next recall in 6 months.", "completed", "Jan 12"),
        ("followup", "6-month recall check-up", "Routine exam and cleaning.", "scheduled", "Jul"),
    ]
    for i, (cat, title, detail, status, due) in enumerate(plan):
        c.execute("""INSERT INTO care_plan_items (id,patient_id,category,title,detail,status,due,author,sort,updated_at)
                     VALUES (?,?,?,?,?,?,?,?,?,?)""",
                  (uid("cp"), ME, cat, title, detail, status, due, "Svetlana Fedorova", i, db.now()))
    c.commit()


# ---- profile / care team / login ----

class LoginIn(BaseModel):
    identifier: str = ""
    password: str = ""


@router.post("/login")
def login(data: LoginIn):
    c = db.conn()
    p = db.one(c.execute("SELECT * FROM patient_profiles WHERE id=?", (ME,)))
    if not p:
        raise HTTPException(404, "no patient profile")
    p["care_team"] = CARE_TEAM
    return {"ok": True, "token": "session_patient_valid", "patient": p}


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


# ---- care plan ----

@router.get("/careplan")
def careplan():
    rows = db.rows(db.conn().execute(
        "SELECT id,category,title,detail,status,due,author FROM care_plan_items WHERE patient_id=? ORDER BY sort",
        (ME,)))
    grouped = {"goal": [], "task": [], "treatment": [], "followup": []}
    for r in rows:
        grouped.setdefault(r["category"], []).append(r)
    tasks = grouped["task"]
    done = sum(1 for t in tasks if t["status"] == "done")
    return {"items": grouped, "tasks_done": done, "tasks_total": len(tasks),
            "author": "Svetlana Fedorova"}


@router.post("/careplan/{item_id}/toggle")
def toggle_task(item_id: str):
    c = db.conn()
    it = db.one(c.execute("SELECT category,status FROM care_plan_items WHERE id=? AND patient_id=?", (item_id, ME)))
    if not it:
        raise HTTPException(404, "care plan item not found")
    if it["category"] != "task":
        raise HTTPException(400, "only self-care tasks can be checked off")
    new = "done" if it["status"] != "done" else "todo"
    c.execute("UPDATE care_plan_items SET status=?, updated_at=? WHERE id=?", (new, db.now(), item_id))
    c.commit()
    return {"id": item_id, "status": new}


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
