/* Thin API client for the 1VE backend. Same-origin (backend serves this SPA). */
const API = {
  async get(path) {
    const r = await fetch("/api" + path);
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return r.json();
  },
  async post(path, body) {
    const r = await fetch("/api" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return r.json();
  },
  sites: () => API.get("/sites"),
  departments: () => API.get("/departments"),
  users: () => API.get("/users"),
  roles: (site, dept) => API.get(`/roles?site_id=${encodeURIComponent(site)}&department=${encodeURIComponent(dept)}`),
  createRole: (b) => API.post("/roles", b),
  teams: () => API.get("/teams"),
  createTeam: (b) => API.post("/teams", b),
  messages: () => API.get("/messages"),
  createMessage: (b) => API.post("/messages", b),
  trigger: (b) => API.post("/triggers", b),
  escalations: () => API.get("/escalations"),
  ack: (id, by) => API.post(`/escalations/${id}/ack`, { by }),
  escHistory: (id) => API.get(`/escalations/${id}/history`),
  history: () => API.get("/history"),
  stats: () => API.get("/stats"),
};
