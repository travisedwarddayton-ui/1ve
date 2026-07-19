"""Real symptom triage via the local LLM (Qwen on the 4090).

No scripted decision tree: the patient's free-text symptoms are sent to the
local model for genuine clinical reasoning, returned as a structured
disposition. If the model is unreachable (GPU busy / swapped to embed / not
serving), we DO NOT fabricate a result — we return an honest "unavailable"
disposition so the UI routes the patient to a human. That honesty is the point.
"""
import json
import os
import urllib.request

LLM_URL = os.environ.get("ONE_VE_LLM_URL", "http://localhost:8000/v1/chat/completions")
LLM_MODEL = os.environ.get("ONE_VE_LLM_MODEL", "qwen3-30b")
SWAP_URL = os.environ.get("ONE_VE_GPU_SWAP", "http://localhost:8098")

SYSTEM = (
    "You are a clinical triage assistant for a virtual-care platform. Given a "
    "patient's described symptoms, assess urgency and recommend a disposition. "
    "Be conservative: when red-flag or emergency features are present, escalate. "
    "You are not diagnosing; you are routing to the right level of care. "
    "Respond ONLY with a JSON object of the form: "
    '{"disposition": one of "emergency"|"video"|"evisit"|"self_care", '
    '"urgency": one of "emergency"|"urgent"|"routine"|"low", '
    '"reasoning": short patient-facing explanation, '
    '"red_flags": array of concerning features you detected (may be empty), '
    '"recommended_action": one short sentence}.'
)


def _unavailable(detail: str) -> dict:
    """Honest 'we couldn't triage' — never invents a disposition."""
    return {
        "source": "unavailable",
        "disposition": "unavailable",
        "urgency": "unknown",
        "reasoning": ("Automated triage is temporarily unavailable, so we're "
                      "connecting you with a nurse who will review your symptoms."),
        "red_flags": [],
        "recommended_action": "A member of your care team will follow up shortly.",
        "detail": detail,
        "model": None,
    }


def _chat_available(timeout: float = 3.0) -> bool:
    """Read-only check: is the LLM already serving chat? We NEVER trigger a GPU
    swap — the 4090 is a shared, often-busy resource. If chat isn't already
    resident, triage fails honestly rather than touching the GPU."""
    try:
        req = urllib.request.Request(SWAP_URL + "/status")
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read()).get("resident") == "chat"
    except Exception:
        return False


def triage(symptoms: str) -> dict:
    """Return a real triage result, or an honest unavailable disposition.

    Does not touch the GPU: if chat isn't already resident, we don't even call
    the model — we hand off to a human immediately."""
    if not _chat_available():
        return _unavailable("LLM not resident (GPU busy); not triggering a swap")
    payload = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": f"Patient symptoms: {symptoms}"},
        ],
        "temperature": 0.2,
        "max_tokens": 400,
        "response_format": {"type": "json_object"},
    }
    try:
        req = urllib.request.Request(
            LLM_URL, data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=45) as r:
            out = json.loads(r.read())
        content = out["choices"][0]["message"]["content"]
        data = json.loads(content)
    except Exception as e:
        return _unavailable(f"LLM error: {type(e).__name__}")
    disp = data.get("disposition", "video")
    if disp not in ("emergency", "video", "evisit", "self_care"):
        disp = "video"
    return {
        "source": "llm",
        "disposition": disp,
        "urgency": data.get("urgency", "routine"),
        "reasoning": data.get("reasoning", ""),
        "red_flags": data.get("red_flags", []) or [],
        "recommended_action": data.get("recommended_action", ""),
        "model": LLM_MODEL,
    }
