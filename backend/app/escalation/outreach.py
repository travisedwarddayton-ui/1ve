"""Outreach dispatch adapter.

Fail-closed by design: 1VE never pretends a notification was delivered. If no
real channel is wired (the default), an outreach is *recorded* with status
``not_delivered`` and a detail explaining no channel is connected. Only when a
channel actually accepts the payload do we record ``delivered``.

Configure a real channel with ONE_VE_OUTREACH_WEBHOOK=<url> (any endpoint that
accepts a JSON POST — e.g. a Teams/Slack incoming webhook or an SMS bridge).
"""
import json
import os
import urllib.request

WEBHOOK = os.environ.get("ONE_VE_OUTREACH_WEBHOOK", "").strip()


def channel_name() -> str:
    return "webhook" if WEBHOOK else "none"


def dispatch(*, message_name, priority, role, target_user, patient_ref, attempt) -> tuple[str, str, str]:
    """Attempt to deliver one outreach.

    Returns (channel, status, detail). status is 'delivered' or 'not_delivered'.
    """
    body = {
        "message": message_name,
        "priority": priority,
        "role": role,
        "target": target_user,
        "patient_ref": patient_ref,
        "attempt": attempt,
    }
    if not WEBHOOK:
        return ("none", "not_delivered",
                "recorded only — no outreach channel connected "
                "(set ONE_VE_OUTREACH_WEBHOOK to enable real delivery)")
    try:
        req = urllib.request.Request(
            WEBHOOK, data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            code = resp.status
        if 200 <= code < 300:
            return ("webhook", "delivered", f"webhook accepted (HTTP {code})")
        return ("webhook", "not_delivered", f"webhook rejected (HTTP {code})")
    except Exception as e:  # network/endpoint failure — fail closed, record it
        return ("webhook", "not_delivered", f"webhook error: {e}")
