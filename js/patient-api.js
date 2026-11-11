/* Real Digital Front Door API client. Every call hits the 1VE backend and
   changes persistent state — no mocked behavior. */
const PAPI = {
  async _get(p) { const r = await fetch("/api/patient" + p); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); },
  async _post(p, b) { const r = await fetch("/api/patient" + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); },
  login: (b) => PAPI._post("/login", b),
  providerLogin: async (b) => {
    const r = await fetch("/api/provider/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Provider login failed");
    return data;
  },
  me: () => PAPI._get("/me"),
  appointments: () => PAPI._get("/appointments"),
  book: (b) => PAPI._post("/appointments", b),
  messages: () => PAPI._get("/messages"),
  sendMessage: (b) => PAPI._post("/messages", b),
  bills: () => PAPI._get("/bills"),
  pay: (id) => PAPI._post(`/bills/${id}/pay`, {}),
  records: () => PAPI._get("/records"),
  triage: (symptoms) => PAPI._post("/triage", { symptoms }),
  startVisit: (appointment_id) => PAPI._post("/visits/start", { appointment_id }),
  careplan: () => PAPI._get("/careplan"),
  toggleTask: (id) => PAPI._post(`/careplan/${id}/toggle`, {}),

  // Video sessions API (active & past sessions, who joined, HIPAA consent)
  sessions: async (status) => {
    const r = await fetch("/api/sessions" + (status ? `?status=${status}` : ""));
    if (!r.ok) throw new Error("Failed to load sessions");
    return r.json();
  },
  activeSession: async (patientId) => {
    const r = await fetch("/api/sessions/active" + (patientId ? `?patient_id=${patientId}` : ""));
    if (!r.ok) throw new Error("Failed to load active session");
    return r.json();
  },
  createSession: async (b) => {
    const r = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    if (!r.ok) throw new Error("Failed to create session");
    return r.json();
  },
  joinSession: async (id, b) => {
    const r = await fetch(`/api/sessions/${id}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Failed to join session");
    return data;
  },
  endSession: async (id, b) => {
    const r = await fetch(`/api/sessions/${id}/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    if (!r.ok) throw new Error("Failed to end session");
    return r.json();
  },

  // Transcripts stored to SQLite
  addTranscript: async (id, b) => {
    const r = await fetch(`/api/sessions/${id}/transcript`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    if (!r.ok) return { ok: false };
    return r.json();
  },
  getTranscripts: async (id) => {
    const r = await fetch(`/api/sessions/${id}/transcript`);
    if (!r.ok) return [];
    return r.json();
  },
  sendSignal: async (id, b) => {
    const r = await fetch(`/api/sessions/${id}/signal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}),
    });
    return r.json();
  },
  getSignals: async (id, since, role) => {
    const r = await fetch(`/api/sessions/${id}/signals?since=${since || 0}&role=${role || ""}`);
    if (!r.ok) return { signals: [] };
    return r.json();
  },
};
