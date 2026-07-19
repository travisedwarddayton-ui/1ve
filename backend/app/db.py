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
