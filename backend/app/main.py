"""1VE backend — FastAPI app.

Serves the admin API under /api and the static SPA at /. On startup it
initializes the schema, seeds the MICU scenario, and resumes any escalation
left running from a prior process (crash-safe by design).
"""
import os

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import db, seed
from .escalation import engine
from .routers import admin, ops, patient

FRONTEND = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

app = FastAPI(title="1Virtual Experience", version="3.0")
app.include_router(admin.router)
app.include_router(ops.router)
app.include_router(patient.router)


@app.get("/api/health")
def health():
    return {"ok": True, "active_escalations": engine.active_count()}


@app.on_event("startup")
def _startup():
    db.init_db()
    seed.run()
    patient.seed()
    resumed = engine.resume_running()
    if resumed:
        print(f"[1ve] resumed {resumed} running escalation(s)")


# Static SPA last so /api/* wins. html=True serves index.html at /.
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
