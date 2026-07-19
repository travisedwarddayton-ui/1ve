"""Idempotent seed — the MICU scenario from the Andor screenshots.

Sites 1-6, the department catalog, MICU roles with real members, the created
Teams, and a fully-wired 'COVID-19 Labs Alert' message whose escalation ladder
matches slide 77 (MICU Fellow x3 @15m -> MICU Resident x1 @15m -> MICU Fellow
x3 @5m). Re-running is safe: every insert is OR IGNORE / keyed by stable id.
"""
from . import db

ORG = "org_default"

DEPARTMENTS = [
    "Anesthetics", "Breast Screening", "Cardiology", "Ears, nose and throat (ENT)",
    "Gastroenterology", "General Surgery", "Gynecology", "Hematology",
    "MICU", "Neurology", "Nutrition and dietics",
]

USERS = [
    "Alex Smith", "Bernard Smith", "Chad Smith", "Donald Smith", "Eric Smith",
    "Franklin Smith", "Gerald Smith", "Harold Smith", "John Smith", "Sarah Smith",
    "Alex Woods", "Ariana Bishop", "Bernard Shaw", "Charlie Pattinson", "Drew Jones",
]

# department -> [(role, description, always_occupied, members)]
ROLES = {
    "MICU": [
        ("MICU Attending", "Attending physician coverage for the medical intensive care unit. Always-occupied role with escalation priority.", True, ["John Smith", "Sarah Smith", "Eric Smith"]),
        ("MICU Resident", "Resident on service; receives secondary outreach for unit alerts and lab notifications.", False, ["Chad Smith"]),
        ("Charge RN - MICU", "Charge nurse for the unit shift; coordinates bed management and team messaging.", False, ["Ariana Bishop"]),
        ("MICU Fellow", "Critical-care fellow; first outreach for STEMI and stroke alert escalations.", False, ["Drew Jones"]),
    ],
    "Cardiology": [
        ("Cardiology On-Call", "On-call cardiologist rotation; receives STEMI activation alerts.", False, ["Bernard Smith", "Donald Smith"]),
    ],
}

TEAMS = [
    ("Infectious Disease Team", 3, ["MICU"], ["MICU Attending"], ["Alex Woods"], "ID physicians and pharmacists; receives isolation-status and culture-result notifications across sites."),
    ("STEMI - Cardiology On-Call Team", 1, ["Cardiology"], ["Cardiology On-Call"], ["ALL"], "Activated on STEMI alerts from the ED; on-call cardiologist, cath lab nursing, and house supervisor."),
    ("Neurology Stroke Alert Team", 2, ["Neurology"], [], ["Bernard Shaw", "Charlie Pattinson"], "Stroke alert activation group; vascular neurology, ED charge, and imaging coordination."),
    ("MICU", 4, ["MICU"], ["MICU Attending", "MICU Resident", "MICU Fellow", "Charge RN - MICU"], ["ALL"], "Medical intensive care unit team; target of critical-lab escalations."),
]


def run():
    c = db.conn()
    c.execute("INSERT OR IGNORE INTO organizations (id, name, created_at) VALUES (?,?,?)",
              (ORG, "Orlando Health (demo tenant)", db.now()))

    for i in range(1, 7):
        c.execute("INSERT OR IGNORE INTO sites (id, org_id, name) VALUES (?,?,?)",
                  (f"site_{i}", ORG, f"Site {i}"))
    for d in DEPARTMENTS:
        c.execute("INSERT OR IGNORE INTO departments (id, org_id, name) VALUES (?,?,?)",
                  (f"dept_{d[:12].replace(' ', '_').lower()}", ORG, d))
    for u in USERS:
        c.execute("INSERT OR IGNORE INTO users (id, org_id, name, title) VALUES (?,?,?,?)",
                  (f"user_{u.replace(' ', '_').lower()}", ORG, u, "Dr."))

    # Roles at Site 1 (idempotent by stable id).
    for dept, roles in ROLES.items():
        for name, desc, always, members in roles:
            rid = f"role_site_1_{dept[:8]}_{name[:14]}".replace(" ", "_").replace("-", "_").lower()
            c.execute(
                """INSERT OR IGNORE INTO roles
                     (id, org_id, site_id, department, name, description,
                      always_occupied, min_capacity, enabled, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (rid, ORG, "site_1", dept, name, desc, int(always), 1, 1, db.now()))
            for m in members:
                c.execute("INSERT OR IGNORE INTO role_members (role_id, user_id) VALUES (?,?)",
                          (rid, f"user_{m.replace(' ', '_').lower()}"))

    for name, _, depts, roles, members, desc in TEAMS:
        tid = f"team_{name[:18].replace(' ', '_').replace('-', '_').lower()}"
        c.execute(
            """INSERT OR IGNORE INTO teams (id, org_id, name, description, enabled, ms_enabled, created_at)
               VALUES (?,?,?,?,1,1,?)""",
            (tid, ORG, name, desc, db.now()))
        for d in depts:
            c.execute("INSERT OR IGNORE INTO team_departments (team_id, department) VALUES (?,?)", (tid, d))
        for r in roles:
            c.execute("INSERT OR IGNORE INTO team_roles (team_id, role) VALUES (?,?)", (tid, r))
        for m in members:
            c.execute("INSERT OR IGNORE INTO team_members (team_id, member) VALUES (?,?)", (tid, m))

    # The COVID-19 Labs Alert message with the slide-77 escalation ladder.
    mid = "msg_covid19_labs_alert"
    exists = db.one(c.execute("SELECT id FROM messages WHERE id=?", (mid,)))
    if not exists:
        c.execute(
            """INSERT INTO messages
                 (id, org_id, name, description, priority, purge_enabled, purge_days, enabled, created_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (mid, ORG, "COVID-19 Labs Alert",
             "Critical lab-result alert for COVID-19 PCR results. Routes to the MICU team with escalating outreach until acknowledged.",
             "Urgent", 1, 3, 1, db.now()))
        c.execute("INSERT OR IGNORE INTO message_triggers (message_id, trigger_type) VALUES (?,?)",
                  (mid, "Labs"))
        ladder = [("MICU Fellow", 3, 15), ("MICU Resident", 1, 15), ("MICU Fellow", 3, 5)]
        tid = "team_micu"
        for i, (role, times, gap) in enumerate(ladder):
            c.execute(
                """INSERT INTO escalation_steps
                     (id, message_id, team_id, step_order, role, times, gap_minutes)
                   VALUES (?,?,?,?,?,?,?)""",
                (f"step_covid_{i}", mid, tid, i, role, times, gap))

    c.commit()
