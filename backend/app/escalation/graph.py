"""The escalation ladder as a LangGraph StateGraph.

This is the operational heart of 1VE. A clinical trigger (lab critical,
admission, etc.) starts one run. The graph walks the message's escalation
ladder — an ordered list of (role, times, gap) steps — dispatching outreach to
the on-call holder of each role, waiting the configured gap, and advancing only
when the current step is exhausted, until someone acknowledges or the whole
ladder is exhausted.

Shape:

    START -> resolve -> dispatch -> wait -> (route)
                          ^  \\-------------- more attempts at this step
                          |
             resolve <---- advance to next ladder step
                          |
                         END  <- acknowledged, or ladder exhausted

Runtime counters are persisted to the `escalations` table at every node so the
run is the source of truth and survives a process restart; LangGraph's
SqliteSaver checkpoints the graph itself for clean resume.
"""
import os
import time
from typing import TypedDict

from langgraph.graph import StateGraph, START, END

from .. import db
from . import outreach

# Demo accelerator: real wall-clock waiting, compressed. 1 configured minute of
# gap == TIME_SCALE seconds. Honest and documented — not a simulation of time,
# just a scale factor. Set to 60 for true minute-for-minute behavior.
TIME_SCALE = float(os.environ.get("ONE_VE_TIME_SCALE", "3.0"))


class EscState(TypedDict):
    escalation_id: str
    ladder: list          # [{role, times, gap_minutes}]
    step: int
    attempt: int
    message_name: str
    priority: str
    patient_ref: str
    site_id: str
    department: str
    done: str             # "" | "acknowledged" | "exhausted"


def _uid(prefix: str) -> str:
    return f"{prefix}_{int(time.time()*1e6)}"


def _resolve_targets(site_id: str, department: str, role: str) -> list[str]:
    """On-call holders of `role` at this scope. Falls back to any org holder of
    the role name so a demo scope still resolves a person."""
    c = db.conn()
    q = db.rows(c.execute(
        """SELECT u.name FROM roles r
             JOIN role_members rm ON rm.role_id = r.id
             JOIN users u ON u.id = rm.user_id
            WHERE r.name = ? AND r.site_id = ? AND r.department = ?""",
        (role, site_id, department)))
    if not q:
        q = db.rows(c.execute(
            """SELECT DISTINCT u.name FROM roles r
                 JOIN role_members rm ON rm.role_id = r.id
                 JOIN users u ON u.id = rm.user_id
                WHERE r.name = ?""", (role,)))
    return [r["name"] for r in q] or ["(unfilled)"]


def _log(escalation_id, step, role, attempt, target, channel, status, detail):
    c = db.conn()
    c.execute(
        """INSERT INTO outreach_log
             (id, escalation_id, step_order, role, attempt, target_user, channel, status, detail, at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (_uid("olog"), escalation_id, step, role, attempt, target, channel, status, detail, db.now()))
    c.commit()


def _ack_status(escalation_id) -> bool:
    c = db.conn()
    r = db.one(c.execute("SELECT status FROM escalations WHERE id=?", (escalation_id,)))
    return bool(r and r["status"] == "acknowledged")


# ---- nodes -----------------------------------------------------------------

def node_resolve(state: EscState) -> EscState:
    if _ack_status(state["escalation_id"]):
        return {**state, "done": "acknowledged"}
    step = state["ladder"][state["step"]]
    db.conn().execute(
        "UPDATE escalations SET current_step=?, current_attempt=0 WHERE id=?",
        (state["step"], state["escalation_id"]))
    db.conn().commit()
    return {**state, "attempt": 0}


def node_dispatch(state: EscState) -> EscState:
    esc = state["escalation_id"]
    if _ack_status(esc):
        return {**state, "done": "acknowledged"}
    step = state["ladder"][state["step"]]
    attempt = state["attempt"] + 1
    targets = _resolve_targets(state["site_id"], state["department"], step["role"])
    for target in targets:
        ch, status, detail = outreach.dispatch(
            message_name=state["message_name"], priority=state["priority"],
            role=step["role"], target_user=target,
            patient_ref=state["patient_ref"], attempt=attempt)
        _log(esc, state["step"], step["role"], attempt, target, ch, status, detail)
    db.conn().execute(
        "UPDATE escalations SET current_attempt=? WHERE id=?", (attempt, esc))
    db.conn().commit()
    return {**state, "attempt": attempt}


def node_wait(state: EscState) -> EscState:
    """Real (scaled) wait for the step gap, short-circuited by acknowledgement."""
    esc = state["escalation_id"]
    step = state["ladder"][state["step"]]
    seconds = max(0.0, step["gap_minutes"] * TIME_SCALE)
    waited = 0.0
    while waited < seconds:
        if _ack_status(esc):
            return {**state, "done": "acknowledged"}
        time.sleep(min(1.0, seconds - waited))
        waited += 1.0
    if _ack_status(esc):
        return {**state, "done": "acknowledged"}
    return state


def route(state: EscState) -> str:
    if state.get("done") == "acknowledged":
        return "ack"
    step = state["ladder"][state["step"]]
    if state["attempt"] < step["times"]:
        return "retry"                      # more attempts at this step
    if state["step"] + 1 < len(state["ladder"]):
        return "advance"                    # escalate to next ladder step
    return "exhausted"


def node_advance(state: EscState) -> EscState:
    nxt = state["step"] + 1
    _log(state["escalation_id"], nxt, state["ladder"][nxt]["role"], 0,
         None, "system", "note", "escalated to next ladder step")
    return {**state, "step": nxt}


def build_graph(checkpointer=None):
    g = StateGraph(EscState)
    g.add_node("resolve", node_resolve)
    g.add_node("dispatch", node_dispatch)
    g.add_node("wait", node_wait)
    g.add_node("advance", node_advance)
    g.add_edge(START, "resolve")
    g.add_edge("resolve", "dispatch")
    g.add_edge("dispatch", "wait")
    g.add_conditional_edges("wait", route, {
        "retry": "dispatch",
        "advance": "advance",
        "ack": END,
        "exhausted": END,
    })
    g.add_edge("advance", "resolve")
    return g.compile(checkpointer=checkpointer)
