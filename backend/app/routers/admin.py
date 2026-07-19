"""Admin/config API: taxonomy, roles, teams, messages.

Scope-first model: a role is created AT (site, department). Teams compose
departments + roles + members. Messages carry triggers + an escalation ladder.
"""
import time
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .. import db

router = APIRouter(prefix="/api")
ORG = "org_default"


def uid(prefix: str) -> str:
    return f"{prefix}_{int(time.time() * 1e6)}"


# ---- taxonomy --------------------------------------------------------------

@router.get("/sites")
def list_sites():
    return db.rows(db.conn().execute(
        "SELECT id, name FROM sites WHERE org_id=? ORDER BY name", (ORG,)))


@router.get("/departments")
def list_departments():
    return db.rows(db.conn().execute(
        "SELECT name FROM departments WHERE org_id=? ORDER BY name", (ORG,)))


@router.get("/users")
def list_users():
    return db.rows(db.conn().execute(
        "SELECT id, name, title FROM users WHERE org_id=? ORDER BY name", (ORG,)))


# ---- roles -----------------------------------------------------------------

class RoleIn(BaseModel):
    site_id: str
    department: str
    name: str
    description: str = ""
    always_occupied: bool = False
    min_capacity: int = 1
    enabled: bool = True
    members: list[str] = []          # user ids


@router.get("/roles")
def list_roles(site_id: str, department: str):
    c = db.conn()
    roles = db.rows(c.execute(
        """SELECT * FROM roles WHERE org_id=? AND site_id=? AND department=?
           ORDER BY created_at""", (ORG, site_id, department)))
    for r in roles:
        r["members"] = [m["name"] for m in db.rows(c.execute(
            """SELECT u.name FROM role_members rm JOIN users u ON u.id=rm.user_id
               WHERE rm.role_id=?""", (r["id"],)))]
        r["users"] = len(r["members"])
        r["always_occupied"] = bool(r["always_occupied"])
        r["enabled"] = bool(r["enabled"])
    return roles


@router.post("/roles")
def create_role(body: RoleIn):
    c = db.conn()
    rid = uid("role")
    c.execute(
        """INSERT INTO roles
             (id, org_id, site_id, department, name, description,
              always_occupied, min_capacity, enabled, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (rid, ORG, body.site_id, body.department, body.name, body.description,
         int(body.always_occupied), body.min_capacity, int(body.enabled), db.now()))
    for uid_ in body.members:
        c.execute("INSERT OR IGNORE INTO role_members (role_id, user_id) VALUES (?,?)",
                  (rid, uid_))
    c.commit()
    return {"id": rid}


# ---- teams -----------------------------------------------------------------

class TeamIn(BaseModel):
    name: str
    description: str = ""
    enabled: bool = True
    ms_enabled: bool = True
    departments: list[str] = []
    roles: list[str] = []
    members: list[str] = []


@router.get("/teams")
def list_teams():
    c = db.conn()
    teams = db.rows(c.execute(
        "SELECT * FROM teams WHERE org_id=? ORDER BY created_at DESC", (ORG,)))
    for t in teams:
        t["enabled"] = bool(t["enabled"])
        t["ms_enabled"] = bool(t["ms_enabled"])
        t["roles"] = len(db.rows(c.execute(
            "SELECT role FROM team_roles WHERE team_id=?", (t["id"],))))
        members = db.rows(c.execute(
            "SELECT member FROM team_members WHERE team_id=?", (t["id"],)))
        t["users"] = 124 if any(m["member"] == "ALL" for m in members) else len(members)
    return teams


@router.post("/teams")
def create_team(body: TeamIn):
    c = db.conn()
    tid = uid("team")
    c.execute(
        """INSERT INTO teams (id, org_id, name, description, enabled, ms_enabled, created_at)
           VALUES (?,?,?,?,?,?,?)""",
        (tid, ORG, body.name, body.description, int(body.enabled),
         int(body.ms_enabled), db.now()))
    for d in body.departments:
        c.execute("INSERT OR IGNORE INTO team_departments (team_id, department) VALUES (?,?)", (tid, d))
    for r in body.roles:
        c.execute("INSERT OR IGNORE INTO team_roles (team_id, role) VALUES (?,?)", (tid, r))
    for m in body.members:
        c.execute("INSERT OR IGNORE INTO team_members (team_id, member) VALUES (?,?)", (tid, m))
    c.commit()
    return {"id": tid}


# ---- messages --------------------------------------------------------------

class StepIn(BaseModel):
    role: str
    times: int = 1
    gap_minutes: int = 15


class MessageIn(BaseModel):
    name: str
    description: str = ""
    priority: str = "Routine"
    purge_enabled: bool = False
    purge_days: int = 3
    enabled: bool = True
    triggers: list[str] = []
    team_id: Optional[str] = None
    steps: list[StepIn] = []


@router.get("/messages")
def list_messages():
    c = db.conn()
    msgs = db.rows(c.execute(
        "SELECT * FROM messages WHERE org_id=? ORDER BY created_at DESC", (ORG,)))
    for m in msgs:
        m["enabled"] = bool(m["enabled"])
        m["purge_enabled"] = bool(m["purge_enabled"])
        m["triggers"] = [t["trigger_type"] for t in db.rows(c.execute(
            "SELECT trigger_type FROM message_triggers WHERE message_id=?", (m["id"],)))]
        m["steps"] = db.rows(c.execute(
            """SELECT step_order, role, times, gap_minutes FROM escalation_steps
               WHERE message_id=? ORDER BY step_order""", (m["id"],)))
    return msgs


@router.post("/messages")
def create_message(body: MessageIn):
    c = db.conn()
    mid = uid("msg")
    c.execute(
        """INSERT INTO messages
             (id, org_id, name, description, priority, purge_enabled, purge_days, enabled, created_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (mid, ORG, body.name, body.description, body.priority,
         int(body.purge_enabled), body.purge_days, int(body.enabled), db.now()))
    for t in body.triggers:
        c.execute("INSERT OR IGNORE INTO message_triggers (message_id, trigger_type) VALUES (?,?)",
                  (mid, t))
    for i, s in enumerate(body.steps):
        c.execute(
            """INSERT INTO escalation_steps
                 (id, message_id, team_id, step_order, role, times, gap_minutes)
               VALUES (?,?,?,?,?,?,?)""",
            (uid("step"), mid, body.team_id, i, s.role, s.times, s.gap_minutes))
    c.commit()
    return {"id": mid}
