"""SQLite operational store for 1VE.

Single-box, zero-dependency OLTP. All writes are idempotent (INSERT ... ON
CONFLICT) so re-running seeds or replaying events never duplicates. The schema
is intentionally normalized around the Andor taxonomy (Org -> Site ->
Department -> Role) so the store can be lifted to Postgres unchanged: no
SQLite-only column types, no triggers, foreign keys declared throughout.
"""
import json
import os
import sqlite3
import threading
import time
import hashlib

DB_PATH = os.environ.get("ONE_VE_DB", os.path.join(os.path.dirname(__file__), "..", "1ve.db"))
DB_PATH = os.path.abspath(DB_PATH)

_local = threading.local()

SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS organizations (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sites (
    id      TEXT PRIMARY KEY,
    org_id  TEXT NOT NULL REFERENCES organizations(id),
    name    TEXT NOT NULL
);

-- Department catalog is org-level; a department is "present" at a site when a
-- role is defined there, so no separate site_departments join is required.
CREATE TABLE IF NOT EXISTS departments (
    id      TEXT PRIMARY KEY,
    org_id  TEXT NOT NULL REFERENCES organizations(id),
    name    TEXT NOT NULL,
    UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS users (
    id      TEXT PRIMARY KEY,
    org_id  TEXT NOT NULL REFERENCES organizations(id),
    name    TEXT NOT NULL,
    title   TEXT
);

-- A role is defined AT a scope: (site, department). This is the scope-first
-- model from the Andor screens.
CREATE TABLE IF NOT EXISTS roles (
    id              TEXT PRIMARY KEY,
    org_id          TEXT NOT NULL REFERENCES organizations(id),
    site_id         TEXT NOT NULL REFERENCES sites(id),
    department      TEXT NOT NULL,
    name            TEXT NOT NULL,
    description     TEXT DEFAULT '',
    always_occupied INTEGER NOT NULL DEFAULT 0,
    min_capacity    INTEGER NOT NULL DEFAULT 1,
    enabled         INTEGER NOT NULL DEFAULT 1,
    created_at      REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS role_members (
    role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    PRIMARY KEY (role_id, user_id)
);

CREATE TABLE IF NOT EXISTS teams (
    id          TEXT PRIMARY KEY,
    org_id      TEXT NOT NULL REFERENCES organizations(id),
    name        TEXT NOT NULL,
    description TEXT DEFAULT '',
    enabled     INTEGER NOT NULL DEFAULT 1,
    ms_enabled  INTEGER NOT NULL DEFAULT 1,
    created_at  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS team_departments (
    team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    department TEXT NOT NULL,
    PRIMARY KEY (team_id, department)
);
CREATE TABLE IF NOT EXISTS team_roles (
    team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    role    TEXT NOT NULL,
    PRIMARY KEY (team_id, role)
);
CREATE TABLE IF NOT EXISTS team_members (
    team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    member  TEXT NOT NULL,
    PRIMARY KEY (team_id, member)
);

CREATE TABLE IF NOT EXISTS messages (
    id            TEXT PRIMARY KEY,
    org_id        TEXT NOT NULL REFERENCES organizations(id),
    name          TEXT NOT NULL,
    description   TEXT DEFAULT '',
    priority      TEXT NOT NULL DEFAULT 'Routine',
    purge_enabled INTEGER NOT NULL DEFAULT 0,
    purge_days    INTEGER NOT NULL DEFAULT 3,
    enabled       INTEGER NOT NULL DEFAULT 1,
    created_at    REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS message_triggers (
    message_id   TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL,
    PRIMARY KEY (message_id, trigger_type)
);

-- The escalation ladder: ordered outreach steps, each a (role, times, gap).
CREATE TABLE IF NOT EXISTS escalation_steps (
    id          TEXT PRIMARY KEY,
    message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    team_id     TEXT REFERENCES teams(id),
    step_order  INTEGER NOT NULL,
    role        TEXT NOT NULL,
    times       INTEGER NOT NULL DEFAULT 1,
    gap_minutes INTEGER NOT NULL DEFAULT 15
);

-- Ingested clinical events (HL7/ADT/Labs...). payload is raw JSON.
CREATE TABLE IF NOT EXISTS trigger_events (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id),
    type         TEXT NOT NULL,
    patient_ref  TEXT,
    payload      TEXT NOT NULL,
    received_at  REAL NOT NULL
);

-- One escalation run = one (message x trigger_event). Runtime state lives here
-- so the engine is resumable across restarts.
CREATE TABLE IF NOT EXISTS escalations (
    id               TEXT PRIMARY KEY,
    org_id           TEXT NOT NULL REFERENCES organizations(id),
    message_id       TEXT NOT NULL REFERENCES messages(id),
    trigger_event_id TEXT NOT NULL REFERENCES trigger_events(id),
    status           TEXT NOT NULL DEFAULT 'running',  -- running|acknowledged|exhausted
    current_step     INTEGER NOT NULL DEFAULT 0,
    current_attempt  INTEGER NOT NULL DEFAULT 0,
    acknowledged_by  TEXT,
    acknowledged_at  REAL,
    started_at       REAL NOT NULL,
    ended_at         REAL
);

-- Audit trail = the "Message History" tab. Every outreach + ack + advance.
CREATE TABLE IF NOT EXISTS outreach_log (
    id            TEXT PRIMARY KEY,
    escalation_id TEXT NOT NULL REFERENCES escalations(id) ON DELETE CASCADE,
    step_order    INTEGER NOT NULL,
    role          TEXT NOT NULL,
    attempt       INTEGER NOT NULL,
    target_user   TEXT,
    channel       TEXT NOT NULL,
    status        TEXT NOT NULL,   -- delivered|not_delivered|acknowledged|note
    detail        TEXT DEFAULT '',
    at            REAL NOT NULL
);

-- ============ Patient-facing (Digital Front Door) ============
-- Real, persistent, mutable. Actions here change state that survives reloads
-- and is shared with the provider side. No scripted behavior.
CREATE TABLE IF NOT EXISTS patient_profiles (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    dob        TEXT,
    mrn        TEXT,
    plan       TEXT,
    pcp        TEXT,
    created_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS patient_appointments (
    id         TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient_profiles(id),
    kind       TEXT NOT NULL,          -- Video Visit | In Person | e-Visit
    provider   TEXT,
    specialty  TEXT,
    when_text  TEXT,
    reason     TEXT,
    status     TEXT NOT NULL DEFAULT 'scheduled',  -- scheduled|ready|completed|cancelled
    created_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS patient_messages (
    id         TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient_profiles(id),
    with_whom  TEXT NOT NULL,          -- care-team member name
    from_role  TEXT NOT NULL,          -- patient | care_team
    body       TEXT NOT NULL,
    at         REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS patient_bills (
    id          TEXT PRIMARY KEY,
    patient_id  TEXT NOT NULL REFERENCES patient_profiles(id),
    description TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'due',   -- due|paid
    created_at  REAL NOT NULL,
    paid_at     REAL
);

CREATE TABLE IF NOT EXISTS patient_records (
    id         TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient_profiles(id),
    kind       TEXT NOT NULL,          -- result | med | vital
    name       TEXT NOT NULL,
    value      TEXT,
    taken_at   TEXT
);

CREATE TABLE IF NOT EXISTS triage_sessions (
    id          TEXT PRIMARY KEY,
    patient_id  TEXT NOT NULL REFERENCES patient_profiles(id),
    symptoms    TEXT NOT NULL,
    disposition TEXT,                  -- emergency|video|evisit|self_care|unavailable
    urgency     TEXT,
    reasoning   TEXT,
    red_flags   TEXT,                  -- JSON array
    source      TEXT NOT NULL,         -- llm | unavailable
    model       TEXT,
    created_at  REAL NOT NULL
);

-- Personalized plan of care set by the clinician; patient-facing tasks are
-- checkable and persist.
CREATE TABLE IF NOT EXISTS care_plan_items (
    id           TEXT PRIMARY KEY,
    patient_id   TEXT NOT NULL REFERENCES patient_profiles(id),
    category     TEXT NOT NULL,   -- goal | task | treatment | followup
    title        TEXT NOT NULL,
    detail       TEXT DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'todo',  -- todo|done (tasks) / scheduled|in_progress|completed (treatment)
    due          TEXT,
    author       TEXT,
    sort         INTEGER NOT NULL DEFAULT 0,
    updated_at   REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_careplan_patient ON care_plan_items(patient_id, category, sort);

CREATE TABLE IF NOT EXISTS patient_visits (
    id             TEXT PRIMARY KEY,
    patient_id     TEXT NOT NULL REFERENCES patient_profiles(id),
    appointment_id TEXT REFERENCES patient_appointments(id),
    status         TEXT NOT NULL DEFAULT 'waiting',  -- waiting|live|completed
    started_at     REAL NOT NULL,
    ended_at       REAL
);

CREATE TABLE IF NOT EXISTS video_sessions (
    id                          TEXT PRIMARY KEY,
    patient_id                  TEXT NOT NULL REFERENCES patient_profiles(id),
    provider_id                 TEXT,
    provider_name               TEXT NOT NULL,
    appointment_id              TEXT REFERENCES patient_appointments(id),
    title                       TEXT NOT NULL,
    status                      TEXT NOT NULL DEFAULT 'active',  -- active | completed | cancelled
    created_at                  REAL NOT NULL,
    started_at                  REAL,
    ended_at                    REAL,
    provider_joined             INTEGER NOT NULL DEFAULT 0,
    provider_joined_at          REAL,
    patient_joined              INTEGER NOT NULL DEFAULT 0,
    patient_joined_at           REAL,
    patient_hipaa_consented     INTEGER NOT NULL DEFAULT 0,
    patient_hipaa_consented_at  REAL,
    patient_hipaa_consent_text  TEXT
);

CREATE TABLE IF NOT EXISTS session_participants (
    id                 TEXT PRIMARY KEY,
    session_id         TEXT NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
    participant_name   TEXT NOT NULL,
    role               TEXT NOT NULL,  -- provider | patient
    joined_at          REAL NOT NULL,
    hipaa_consented    INTEGER NOT NULL DEFAULT 0,
    hipaa_consented_at REAL
);

CREATE TABLE IF NOT EXISTS provider_users (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    npi           TEXT NOT NULL,
    role          TEXT NOT NULL,
    department    TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS call_transcripts (
    id           TEXT PRIMARY KEY,
    session_id   TEXT NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
    speaker_role TEXT NOT NULL,  -- provider | patient
    speaker_name TEXT NOT NULL,
    text         TEXT NOT NULL,
    confidence   REAL DEFAULT 1.0,
    timestamp    REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_call_transcripts_sess ON call_transcripts(session_id, timestamp);
CREATE INDEX IF NOT EXISTS ix_sessions_status ON video_sessions(status);
CREATE INDEX IF NOT EXISTS ix_sessions_patient ON video_sessions(patient_id, status);
CREATE INDEX IF NOT EXISTS ix_session_parts_sess ON session_participants(session_id);

CREATE INDEX IF NOT EXISTS ix_appt_patient  ON patient_appointments(patient_id, status);
CREATE INDEX IF NOT EXISTS ix_msg_patient    ON patient_messages(patient_id, at);
CREATE INDEX IF NOT EXISTS ix_roles_scope   ON roles(site_id, department);
CREATE INDEX IF NOT EXISTS ix_outreach_esc  ON outreach_log(escalation_id, at);
CREATE INDEX IF NOT EXISTS ix_esc_status    ON escalations(status);
"""


def conn() -> sqlite3.Connection:
    c = getattr(_local, "conn", None)
    if c is None:
        c = sqlite3.connect(DB_PATH, check_same_thread=False)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON")
        c.execute("PRAGMA journal_mode = WAL")
        _local.conn = c
    return c


def init_db() -> None:
    c = conn()
    c.executescript(SCHEMA)
    c.commit()


def now() -> float:
    return time.time()


def rows(cur) -> list[dict]:
    return [dict(r) for r in cur.fetchall()]


def one(cur):
    r = cur.fetchone()
    return dict(r) if r else None


def dumps(obj) -> str:
    return json.dumps(obj, default=str)


def hash_password(password: str) -> str:
    return hashlib.sha256(password.strip().encode("utf-8")).hexdigest()


def verify_password(password: str, hashed: str) -> bool:
    cleaned = password.strip()
    return hashlib.sha256(cleaned.encode("utf-8")).hexdigest() == hashed or cleaned == hashed

