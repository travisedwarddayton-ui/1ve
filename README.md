# 1VE — 1Virtual Experience

A rebuild of the Andor Health virtual-care collaboration platform. Two parts:

1. **The product experience** (root `/`, `index.html`) — UI-only, mocked. The
   telehealth product itself:
   - **Launcher** — entry to the three surfaces.
   - **Patient · Digital Front Door** (`#patient`) — a mobile app: ready-to-join
     visit with the Pre-Visit→Visit-Prep→In-Service→Follow-Up journey stepper,
     quick actions (video visit, symptom checker, schedule, messages, records,
     pay), care team, and a branching **Symptom Checker** triage.
   - **Virtual Visit** (`#visit`) — the telehealth room: waiting room → live video
     (provider + patient self-view) with in-visit vitals, chat, and call controls
     → after-visit summary. Renders in patient or provider view.
   - **Care Team Dashboard** (`#provider`) — the provider command center: virtual
     visit queue, live escalation alerts, unit census / rounding, KPIs.
   Files: `css/product.css`, `js/product.js`, `js/product-data.js`.

2. **The admin console** (`/admin.html`) — taxonomy-driven role/team administration
   plus an event-driven **messaging & escalation engine**, wired to a FastAPI
   backend. Modeled on the Andor admin screens (deck slides 64–77) and the
   architecture DFD (slide 9). Details below.

## What it does

A clinical trigger (a critical lab result, an admission, etc.) is matched to
subscribed **messages**, and each match starts an **escalation** that walks a
configured ladder — dispatching outreach to the on-call holder of each role,
waiting the configured gap, and escalating to the next role until someone
**acknowledges** or the ladder is exhausted. Every outreach, acknowledgement,
and step advance is written to an audit trail (the "Message History" tab).

```
Trigger (Labs/Admission/…)  ->  match messages  ->  start escalation
   -> resolve on-call role holder -> dispatch outreach -> wait gap
      -> retry N times -> escalate to next role -> … -> ack | exhausted
```

## Architecture

- **Frontend** — dependency-free SPA (`index.html`, `css/`, `js/`). API-driven;
  three sections: Roles (scope-first Site→Department→Role), Teams (grid + 4-pane
  builder), Messaging (trigger→configure→escalation ladder + live history).
- **Backend** — FastAPI (`backend/app/`). Serves the API under `/api` and the SPA
  at `/`. SQLite operational store (`db.py`), normalized on the Andor taxonomy so
  it lifts to Postgres unchanged. Idempotent writes and seed.
- **Escalation engine** — the ladder is a real **LangGraph `StateGraph`**
  (`backend/app/escalation/graph.py`): `resolve → dispatch → wait → route`
  (retry / advance / ack / exhausted). Runs per-escalation in a daemon thread
  (`engine.py`); runtime state is persisted so runs **resume after a restart**.
- **Outreach** — fail-closed adapter (`outreach.py`). Never claims delivery it
  can't prove: with no channel wired it records `not_delivered` with a reason;
  set `ONE_VE_OUTREACH_WEBHOOK=<url>` to enable real delivery (Teams/Slack/SMS).

## Run

### Option 1: Docker (recommended)

```bash
docker compose up -d --build
# or with plain docker:
docker build -t 1ve .
docker run -d -p 8112:8112 -v 1ve-data:/data --name 1ve 1ve
# open http://localhost:8112
```

### Option 2: Python virtualenv

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
.venv/bin/uvicorn backend.app.main:app --host 0.0.0.0 --port 8112
# open http://localhost:8112
```

Hosted on deathstar as the systemd unit `1ve.service` (port 8112, boots the
FastAPI app; seeds + resumes running escalations on startup).

### Environment
- `ONE_VE_TIME_SCALE` — seconds of real wait per configured gap-minute (default
  `3.0`; set `60` for true minute-for-minute). An honest demo accelerator, not a
  simulation of time.
- `ONE_VE_OUTREACH_WEBHOOK` — real outreach endpoint. Unset ⇒ fail-closed.
- `ONE_VE_DB` — SQLite path (default `backend/1ve.db`).

## API (selected)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/sites` `/departments` `/users` | taxonomy |
| GET/POST | `/api/roles` | roles at a `(site, department)` scope |
| GET/POST | `/api/teams` | distribution-group teams |
| GET/POST | `/api/messages` | messages + triggers + escalation ladder |
| POST | `/api/triggers` | ingest a clinical event → start escalations |
| GET | `/api/escalations` | live + past runs |
| POST | `/api/escalations/{id}/ack` | acknowledge (stops escalation) |
| GET | `/api/history` | outreach audit trail |
| GET | `/api/stats` | dashboard counters |

## Data model

`organizations → sites`, `departments` (org catalog), `users`; `roles`
(scoped to site+department) with `role_members`; `teams` composed of
`team_departments/roles/members`; `messages` with `message_triggers` and
ordered `escalation_steps`; runtime `trigger_events`, `escalations`, and the
`outreach_log` audit trail.

## Provenance / safety

Seed data is the fictional MICU scenario from the screenshots — **no PHI**. The
real Andor data (in the `andor` lakehouse DB) informed the *shapes* only and is
never bundled here.

Frontend routes double as headless screenshot hooks: `#roles`, `#roles/micu`,
`#roles/modal`, `#teams`, `#teams/new`, `#messaging`, `#messaging/history`.
