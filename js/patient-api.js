/* Real Digital Front Door API client. Every call hits the 1VE backend and
   changes persistent state — no mocked behavior. */
const PAPI = {
  async _get(p) { const r = await fetch("/api/patient" + p); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); },
  async _post(p, b) { const r = await fetch("/api/patient" + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); },
  login: (b) => PAPI._post("/login", b),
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
};
