/* 1VE product experience — launcher + patient Digital Front Door + Virtual Visit
   room + provider Care Team Dashboard. UI-only, mocked (js/product-data.js). */
(() => {
  const app = document.getElementById("app");

  const state = {
    view: "home",          // home | patient | visit | provider
    ptScreen: "home",      // home | triage | schedule | records | billing | messages
    // real front-door data, loaded from the backend
    pdata: { me: null, appointments: [], bills: null, records: null, messages: [], careplan: null },
    triageInput: "",
    triageResult: null,
    triageBusy: false,
    busy: false,
    visitStage: "waiting", // waiting | live | summary
    visitRole: "patient",  // patient | provider
    chat: [...VISIT_CHAT],
    mic: true, cam: true,
  };
  const initials = n => (n || "?").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();

  /* ---------- icons ---------- */
  const I = {
    brand: `<svg viewBox="0 0 48 34"><polyline points="2,24 12,6 22,24" fill="none" stroke="#19b8b0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="26,10 36,28 46,10" fill="none" stroke="#19b8b0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    brandWhite: `<svg viewBox="0 0 48 34"><polyline points="2,24 12,6 22,24" fill="none" stroke="#19b8b0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="26,10 36,28 46,10" fill="none" stroke="#19b8b0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    video: `<svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="2.5"/><path d="M17 10l5-3v10l-5-3z"/></svg>`,
    stethoscope: `<svg viewBox="0 0 24 24"><path d="M6 3v5a4 4 0 0 0 8 0V3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 16a5 5 0 0 0 10 0v-3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="11" r="2.4"/></svg>`,
    calendar: `<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2"/></svg>`,
    chat: `<svg viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2z"/></svg>`,
    folder: `<svg viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
    card: `<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 9h20" stroke="#fff" stroke-width="2"/></svg>`,
    search: `<svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l5.5 5.5"/></svg>`,
    chev: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M9 6l6 6-6 6"/></svg>`,
    mic: `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
    micOff: `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" opacity=".5"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M4 4l16 16" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
    cam: `<svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="2.5"/><path d="M17 10l5-3v10l-5-3z"/></svg>`,
    camOff: `<svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="2.5" opacity=".5"/><path d="M17 10l5-3v10l-5-3zM3 3l18 18" stroke="#fff" stroke-width="2" fill="none"/></svg>`,
    share: `<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4" stroke="#fff" stroke-width="2"/></svg>`,
    endcall: `<svg viewBox="0 0 24 24"><path d="M2.5 13c5-5 14-5 19 0l-2.5 2.5-3-1.2v-2.3a11 11 0 0 0-8 0v2.3l-3 1.2z" transform="rotate(135 12 12)"/></svg>`,
    heart: `<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.4-8-11a4.5 4.5 0 0 1 8-2.6A4.5 4.5 0 0 1 20 10c0 5.6-8 11-8 11z"/></svg>`,
    warn: `<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5" stroke="#fff" stroke-width="2"/></svg>`,
    doc: `<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z" fill="none" stroke="#fff" stroke-width="2"/><path d="M14 2v6h6" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
    back: `<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
    grid: `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>`,
  };
  const dfdIcon = k => ({ video: I.video, stethoscope: I.stethoscope, calendar: I.calendar, chat: I.chat, folder: I.folder, card: I.card, heart: I.heart })[k] || I.grid;
  const esc = s => (s == null ? "" : String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])));

  // Hash-based routing so the browser Back/Forward buttons work. All navigation
  // sets the URL hash; a single hashchange listener re-renders from it. Internal
  // state changes (pay, send, visit stage) call render() directly and don't
  // touch history.
  function navHash(hash) {
    if (location.hash === "#" + hash) route();   // same route → just re-render
    else location.hash = "#" + hash;             // → hashchange → route()
  }
  const go = v => navHash(v);

  async function route() {
    const parts = location.hash.replace(/^#/, "").split("/");
    state.view = ["patient", "visit", "provider"].includes(parts[0]) ? parts[0] : "home";
    if (state.view === "patient") state.ptScreen = parts[1] || "home";
    await render();
  }

  /* ==================== LAUNCHER ==================== */
  function launcher() {
    const cards = [
      { v: "patient", cls: "patient", icon: I.video, t: "Patient · Digital Front Door", d: "The front door to care on any device — start a video visit, check symptoms, schedule, message the care team, view records, and pay a bill." },
      { v: "visit", cls: "visit", icon: I.stethoscope, t: "Virtual Visit", d: "The telehealth room where patient and provider meet — waiting room, live video, in-visit vitals and chat, and an after-visit summary." },
      { v: "provider", cls: "provider", icon: I.grid, t: "Care Team Dashboard", d: "The provider command center — virtual visit queue, live escalation alerts, unit census and rounding, all in one view." },
    ];
    return `
      <div class="launch">
        <div class="launch__top">
          <span class="mark">${I.brand}<span class="mark__word">ANDOR</span></span>
          <a class="launch__admin" href="admin.html">Admin Console ${I.chev}</a>
        </div>
        <div class="launch__hero">
          <div class="launch__eyebrow">1Virtual Experience™</div>
          <h1 class="launch__title">One virtual experience,<br><span>every point of care.</span></h1>
          <p class="launch__sub">A unified digital platform connecting patients, providers, and care teams across the full journey — from the digital front door to the virtual visit to the bedside.</p>
        </div>
        <div class="launch__grid">
          ${cards.map(c => `
            <button class="launch__card" data-launch="${c.v}">
              <span class="launch__icon launch__icon--${c.cls}">${c.icon}</span>
              <span class="launch__ctitle">${c.t}</span>
              <span class="launch__cdesc">${c.d}</span>
              <span class="launch__go">Open experience ${I.chev}</span>
            </button>`).join("")}
        </div>
      </div>`;
  }

  /* ==================== PATIENT — DIGITAL FRONT DOOR (real) ==================== */
  // All screens read live backend state; every action mutates it for real.

  async function loadPatient() {
    const [me, appointments, bills, records, messages, careplan] = await Promise.all([
      PAPI.me(), PAPI.appointments(), PAPI.bills(), PAPI.records(), PAPI.messages(), PAPI.careplan(),
    ]);
    state.pdata = { me, appointments, bills, records, messages, careplan };
  }

  const NAV = [
    { k: "home", label: "Home" }, { k: "careplan", label: "Care Plan" },
    { k: "triage", label: "Symptom Checker" }, { k: "schedule", label: "Visits" },
    { k: "messages", label: "Messages" }, { k: "records", label: "Records" },
    { k: "billing", label: "Billing" },
  ];

  function patientView() {
    const me = state.pdata.me || { name: "" };
    return `<div class="portal">
      <header class="portal__bar">
        <span class="portal__brand mark">${I.brand}<span class="mark__word">ANDOR</span></span>
        <nav class="portal__nav">
          ${NAV.map(n => `<button class="navlink ${state.ptScreen === n.k ? "is-active" : ""}" data-nav="${n.k}">${n.label}</button>`).join("")}
        </nav>
        <div class="portal__me"><span class="avatar">${initials(me.name)}</span><span class="portal__me-name">${esc(me.name)}</span></div>
        <span class="portal__exit" data-home>${I.back} Exit</span>
      </header>
      <main class="portal__main" id="ptScreen">${patientScreen()}</main>
    </div>`;
  }

  function patientScreen() {
    if (state.ptScreen === "careplan") return careplanScreen();
    if (state.ptScreen === "triage") return triageScreen();
    if (state.ptScreen === "records") return recordsScreen();
    if (state.ptScreen === "billing") return billingScreen();
    if (state.ptScreen === "schedule") return scheduleScreen();
    if (state.ptScreen === "messages") return messagesScreen();
    return frontDoor();
  }

  function careplanScreen() {
    const cp = state.pdata.careplan || { items: {}, tasks_done: 0, tasks_total: 0 };
    const g = cp.items || {};
    const pct = cp.tasks_total ? Math.round((cp.tasks_done / cp.tasks_total) * 100) : 0;
    const statusPill = s => {
      const map = { scheduled: ["Scheduled", "routine"], in_progress: ["In progress", "running"], completed: ["Completed", "acknowledged"] };
      const [label, cls] = map[s] || [s, "low"];
      return `<span class="pill pill--${cls}">${label}</span>`;
    };
    return `<div class="page"><div class="page-title">Your Care Plan</div>
      <div class="card" style="margin-bottom:20px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <div class="side-panel__h" style="margin:0;">Self-care progress</div>
          <div class="act-sub">${cp.tasks_done} of ${cp.tasks_total} done</div>
        </div>
        <div class="cp-bar"><div class="cp-bar__fill" style="width:${pct}%;"></div></div>
        <div class="act-sub" style="margin-top:8px;">Set by ${esc(cp.author || "your care team")} · LUMINA Dental</div>
      </div>

      ${(g.goal || []).length ? `<div class="section-h" style="margin-top:0;">Goals</div>
        ${(g.goal || []).map(x => `<div class="cp-goal"><div class="cp-goal__t">${esc(x.title)}</div><div class="act-sub">${esc(x.detail)}</div></div>`).join("")}` : ""}

      <div class="section-h">My tasks</div>
      <div class="list-card">
        ${(g.task || []).map(x => `
          <div class="cp-task ${x.status === "done" ? "is-done" : ""}" data-task="${x.id}">
            <span class="cp-check ${x.status === "done" ? "is-on" : ""}"></span>
            <div><div class="li-title">${esc(x.title)}</div><div class="li-sub">${esc(x.detail)}${x.due ? " · " + esc(x.due) : ""}</div></div>
          </div>`).join("") || `<div class="list-item"><div class="li-sub">No tasks assigned.</div></div>`}
      </div>

      <div class="section-h">Treatment plan</div>
      <div class="list-card">
        ${(g.treatment || []).map(x => `<div class="list-item"><div><div class="li-title">${esc(x.title)}</div><div class="li-sub">${esc(x.detail)}${x.due ? " · " + esc(x.due) : ""}</div></div>${statusPill(x.status)}</div>`).join("") || `<div class="list-item"><div class="li-sub">No treatments planned.</div></div>`}
      </div>

      ${(g.followup || []).length ? `<div class="section-h">Follow-up</div>
      <div class="list-card">
        ${(g.followup || []).map(x => `<div class="list-item"><div><div class="li-title">${esc(x.title)}</div><div class="li-sub">${esc(x.detail)}${x.due ? " · " + esc(x.due) : ""}</div></div>${statusPill(x.status)}</div>`).join("")}
      </div>` : ""}
    </div>`;
  }

  function frontDoor() {
    const me = state.pdata.me || { name: "", care_team: [] };
    const ready = state.pdata.appointments.find(a => a.status === "ready");
    const balance = ((state.pdata.bills && state.pdata.bills.balance_due_cents) || 0) / 100;
    const cp = state.pdata.careplan;
    const actions = [
      { key: "visit", icon: "video", label: "Start a Video Visit", sub: "See a provider now", accent: true },
      { key: "careplan", icon: "heart", label: "Care Plan", sub: cp ? `${cp.tasks_done}/${cp.tasks_total} tasks done` : "Your plan of care" },
      { key: "triage", icon: "stethoscope", label: "Symptom Checker", sub: "Real-time care advice" },
      { key: "schedule", icon: "calendar", label: "Schedule a Visit", sub: "Book an appointment" },
      { key: "messages", icon: "chat", label: "Messages", sub: `${state.pdata.messages.length} in thread` },
      { key: "billing", icon: "card", label: "Billing", sub: balance > 0 ? `$${balance.toFixed(2)} due` : "Nothing due" },
    ];
    const journey = ["Pre-Visit", "Visit Prep", "In Service", "Follow-Up"].map((s, i) =>
      `<div class="journey__step ${i < 1 ? "done" : i === 1 ? "active" : ""}"><div class="journey__line"></div><div class="journey__dot">${i < 1 ? "✓" : i + 1}</div><div class="journey__label">${s}</div></div>`).join("");
    const recent = (state.pdata.messages || []).slice(-2).reverse();
    return `
      <div class="portal-welcome">Welcome back,<b>${esc(me.name.split(" ")[0] || "")}</b></div>
      <div class="home-grid">
        <div class="home-main">
          ${ready ? `
            <div class="hero">
              <span class="hero__tag">${I.video} ${esc(ready.kind)} · ready to join</span>
              <div class="hero__grid">
                <div>
                  <div class="hero__when">${esc(ready.when_text)}</div>
                  <div class="hero__who">${esc(ready.provider)} · ${esc(ready.specialty)}</div>
                  <div class="hero__reason">${esc(ready.reason)}</div>
                  <button class="btn btn--ghost" data-join="${ready.id}">Join video visit</button>
                </div>
                <div class="journey">${journey}</div>
              </div>
            </div>` : `
            <div class="hero-empty">
              <div class="side-panel__h">No visit ready to join</div>
              <div class="act-sub" style="margin-bottom:14px;">Book a visit and it will appear here when it's time.</div>
              <button class="btn btn--primary" data-act="schedule">Schedule a visit</button>
            </div>`}

          <div class="section-h">How can we help?</div>
          <div class="actions-grid">
            ${actions.map(a => `
              <button class="action-card ${a.accent ? "action-card--accent" : ""}" data-act="${a.key}">
                <span class="act-ico">${dfdIcon(a.icon)}</span>
                <span class="act-label">${esc(a.label)}</span>
                <span class="act-sub">${esc(a.sub)}</span>
              </button>`).join("")}
          </div>
        </div>

        <aside class="home-side">
          <div class="side-panel">
            <div class="side-panel__h">Your care team</div>
            ${(me.care_team || []).map(m => `
              <div class="team-item"><span class="avatar">${esc(m.avatar)}<span class="dot-online"></span></span>
                <div><div class="team-item__name">${esc(m.name)}</div><div class="team-item__role">${esc(m.role)}</div></div></div>`).join("")}
          </div>
          <div class="side-panel">
            <div class="side-panel__h">Recent messages</div>
            ${recent.length ? recent.map(m => `<div class="team-item" style="align-items:flex-start;"><div><div class="team-item__name">${esc(m.from_role === "patient" ? "You" : m.with_whom)}</div><div class="team-item__role">${esc(m.body.slice(0, 60))}${m.body.length > 60 ? "…" : ""}</div></div></div>`).join("")
              : `<div class="act-sub">No messages yet.</div>`}
            <button class="btn btn--ghost" style="margin-top:12px;width:100%;" data-act="messages">Open messages</button>
          </div>
        </aside>
      </div>`;
  }

  function triageScreen() {
    const r = state.triageResult;
    let inner;
    if (state.triageBusy) {
      inner = `<div class="triage-result lvl-video"><div class="waiting__ring" style="width:84px;height:84px;margin:10px auto 20px;"></div>
        <div class="triage-result__title" style="font-size:18px;">Reviewing your symptoms…</div>
        <div class="triage-result__body">Our clinical model is assessing what you described.</div></div>`;
    } else if (r) {
      const map = {
        emergency: { lvl: "emergency", ico: I.warn, cta: `<button class="btn btn--danger btn--block" data-call911>Call 911</button>` },
        video: { lvl: "video", ico: I.video, cta: `<button class="btn btn--primary btn--block" data-triage-visit>Start video visit</button>` },
        evisit: { lvl: "evisit", ico: I.doc, cta: `<button class="btn btn--primary btn--block" data-triage-evisit>Send e-visit to care team</button>` },
        self_care: { lvl: "evisit", ico: I.heart, cta: `<button class="btn btn--ghost btn--block" data-nav="home">Got it</button>` },
        unavailable: { lvl: "evisit", ico: I.doc, cta: `<button class="btn btn--primary btn--block" data-triage-evisit>Message care team</button>` },
      };
      const m = map[r.disposition] || map.video;
      const title = { emergency: "Seek emergency care", video: "A video visit is recommended", evisit: "An e-visit will do", self_care: "Self-care guidance", unavailable: "Connecting you with a nurse" }[r.disposition] || "Care recommendation";
      const flags = (r.red_flags || []).length ? `<div class="triage-flags"><div class="triage-flags__t">Noted concerns</div>${r.red_flags.map(f => `<span class="triage-flag">${esc(f)}</span>`).join("")}</div>` : "";
      const src = r.source === "llm"
        ? `<div class="triage-src">Assessed by 1VE clinical model${r.model ? " · " + esc(r.model) : ""}</div>`
        : `<div class="triage-src triage-src--warn">Automated triage unavailable — routed to a human</div>`;
      inner = `<div class="triage-result lvl-${m.lvl}">
          <div class="triage-result__icon">${m.ico}</div>
          <div class="triage-result__title">${esc(title)}</div>
          <div class="triage-result__body">${esc(r.reasoning || r.recommended_action || "")}</div>
          ${flags}${m.cta}
          <button class="btn btn--ghost btn--block" style="margin-top:10px;" data-triage-restart>Start over</button>
          ${src}</div>`;
    } else {
      inner = `<div class="triage__q">What's bothering you today?</div>
        <div class="act-sub" style="margin:0 0 14px;">Describe your symptoms in your own words. A clinical model assesses urgency and routes you to the right level of care.</div>
        <textarea id="symInput" class="triage-textarea" rows="5" placeholder="e.g. I've had a cough and mild fever for two days, no chest pain">${esc(state.triageInput)}</textarea>
        <button class="btn btn--primary btn--block" style="margin-top:14px;" id="symGo">Get care advice</button>`;
    }
    return `<div class="page"><div class="page-title">Symptom Checker</div><div class="card">${inner}</div></div>`;
  }

  function recordsScreen() {
    const rec = state.pdata.records || { records: {} };
    const g = rec.records || {};
    const listOf = arr => `<div class="list-card">${(arr || []).map(x => `<div class="list-item"><div><div class="li-title">${esc(x.name)}</div><div class="li-sub">${esc(x.value || "")}${x.taken_at ? " · " + esc(x.taken_at) : ""}</div></div>${I.chev}</div>`).join("") || `<div class="list-item"><div class="li-sub">None on file.</div></div>`}</div>`;
    return `<div class="page"><div class="page-title">Health Records</div>
      <div class="section-h" style="margin-top:0;">Vitals</div>
      <div class="vitals-grid">
        ${(g.vital || []).map(v => `<div class="vital"><div class="vital__n">${esc((v.value || "").split(" ")[0])}</div><div class="vital__l">${esc(v.name)}</div></div>`).join("")}
      </div>
      <div class="section-h">Recent results</div>${listOf(g.result)}
      <div class="section-h">Medications</div>${listOf(g.med)}
      <div class="ehr-note">${rec.ehr_connected ? "" : "⚠ " + esc(rec.source_note || "Live EHR sync is not connected.")}</div>
    </div>`;
  }

  function billingScreen() {
    const b = state.pdata.bills || { bills: [], balance_due_cents: 0 };
    const bal = (b.balance_due_cents || 0) / 100;
    const due = b.bills.filter(x => x.status === "due");
    const paid = b.bills.filter(x => x.status === "paid");
    return `<div class="page"><div class="page-title">Billing</div>
      <div class="card card--center">
        <div class="act-sub">Balance due</div>
        <div style="font-size:40px;font-weight:700;color:var(--deep);margin:6px 0;">$${bal.toFixed(2)}</div>
        <div class="act-sub">${esc((state.pdata.me || {}).plan || "")}</div>
        ${due.length ? `<button class="btn btn--primary" style="margin-top:16px;" data-pay="${due[0].id}">Pay $${(due[0].amount_cents / 100).toFixed(2)}</button>`
          : `<div style="margin-top:14px;color:var(--green);font-weight:600;">You're all paid up ✓</div>`}
      </div>
      ${due.length ? `<div class="section-h">Open charges</div><div class="list-card">${due.map(x => `<div class="list-item"><div><div class="li-title">${esc(x.description)}</div><div class="li-sub">$${(x.amount_cents / 100).toFixed(2)} · due</div></div>${I.chev}</div>`).join("")}</div>` : ""}
      <div class="section-h">Paid</div>
      <div class="list-card">${paid.length ? paid.map(x => `<div class="list-item"><div><div class="li-title">${esc(x.description)}</div><div class="li-sub">$${(x.amount_cents / 100).toFixed(2)} · paid</div></div>${I.chev}</div>`).join("") : `<div class="list-item"><div class="li-sub">No paid charges yet.</div></div>`}</div>
      <div class="ehr-note">⚠ No external payment processor is connected — payments update your 1VE ledger only.</div>
    </div>`;
  }

  function scheduleScreen() {
    const appts = state.pdata.appointments.filter(a => a.status !== "cancelled");
    return `<div class="page"><div class="page-title">Visits</div>
      <div class="section-h" style="margin-top:0;">Upcoming</div>
      <div class="list-card">
        ${appts.length ? appts.map(a => `<div class="list-item"><div><div class="li-title">${esc(a.kind)} · ${esc(a.provider)}</div><div class="li-sub">${esc(a.when_text)} · ${esc(a.reason)}</div></div>${I.chev}</div>`).join("") : `<div class="list-item"><div class="li-sub">No upcoming appointments.</div></div>`}
      </div>
      <div class="section-h">Book new</div>
      <div class="list-card">
        ${["Primary Care", "Cardiology", "Dermatology", "Behavioral Health"].map(s =>
          `<div class="list-item" data-book="${esc(s)}"><div class="li-title">${s}</div>${I.chev}</div>`).join("")}
      </div>
      <div class="act-sub" style="margin-top:10px;">Booking creates a real appointment on your account.</div>
    </div>`;
  }

  function messagesScreen() {
    const msgs = state.pdata.messages || [];
    const team = (state.pdata.me || {}).care_team || [];
    const to = team[1] || team[0] || { name: "Care team" };
    return `<div class="page"><div class="page-title">Messages</div>
      <div class="card">
        <div class="msg-thread">
          ${msgs.length ? msgs.map(m => `<div class="tmsg tmsg--${m.from_role === "patient" ? "me" : "them"}"><div class="tmsg__name">${esc(m.from_role === "patient" ? "You" : m.with_whom)}</div>${esc(m.body)}</div>`).join("") : `<div class="act-sub">No messages yet. Start a conversation with your care team.</div>`}
        </div>
        <div class="msg-compose">
          <input id="msgInput" placeholder="Message ${esc(to.name)}…">
          <button class="btn btn--primary" id="msgSend" data-to="${esc(to.name)}">Send</button>
        </div>
      </div>
    </div>`;
  }

  function bindPatient() {
    app.querySelector("[data-home]")?.addEventListener("click", () => go("home"));
    // nav + action cards both switch section; "visit" starts a real visit
    const gotoSection = k => {
      if (k === "visit") return startRealVisit();
      navHash("patient/" + k);
    };
    app.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => gotoSection(b.dataset.nav)));
    app.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => gotoSection(b.dataset.act)));
    app.querySelector("[data-join]")?.addEventListener("click", () => startRealVisit(app.querySelector("[data-join]").dataset.join));

    // triage — real LLM
    app.querySelector("#symGo")?.addEventListener("click", runRealTriage);
    app.querySelector("[data-triage-restart]")?.addEventListener("click", () => { state.triageResult = null; state.triageInput = ""; render(); });
    app.querySelector("[data-triage-visit]")?.addEventListener("click", () => startRealVisit());
    app.querySelector("[data-triage-evisit]")?.addEventListener("click", async () => {
      const team = (state.pdata.me || {}).care_team || [];
      await PAPI.sendMessage({ with_whom: (team[1] || team[0] || {}).name || "Care team", body: `e-Visit from Symptom Checker: ${state.triageInput}` });
      state.pdata.messages = await PAPI.messages();
      state.triageResult = null; navHash("patient/messages");
    });
    app.querySelector("[data-call911]")?.addEventListener("click", () => alert("In a real deployment this dials emergency services. Call 911."));

    // care plan — real task toggle (persists)
    app.querySelectorAll("[data-task]").forEach(el => el.addEventListener("click", async () => {
      await PAPI.toggleTask(el.dataset.task);
      state.pdata.careplan = await PAPI.careplan(); render();
    }));

    // billing — real pay
    app.querySelector("[data-pay]")?.addEventListener("click", async e => {
      const id = e.currentTarget.dataset.pay; e.currentTarget.textContent = "Processing…";
      await PAPI.pay(id); state.pdata.bills = await PAPI.bills(); render();
    });

    // schedule — real book
    app.querySelectorAll("[data-book]").forEach(el => el.addEventListener("click", async () => {
      await PAPI.book({ kind: "Video Visit", specialty: el.dataset.book, provider: "Next available provider", reason: "New request", when_text: "Next available" });
      state.pdata.appointments = await PAPI.appointments(); render();
    }));

    // messages — real send
    const send = async () => {
      const inp = app.querySelector("#msgInput"), btn = app.querySelector("#msgSend");
      if (!inp || !inp.value.trim()) return;
      await PAPI.sendMessage({ with_whom: btn.dataset.to, body: inp.value.trim() });
      state.pdata.messages = await PAPI.messages(); render();
      const t = app.querySelector(".msg-thread"); if (t) t.scrollTop = t.scrollHeight;
    };
    app.querySelector("#msgSend")?.addEventListener("click", send);
    app.querySelector("#msgInput")?.addEventListener("keydown", e => { if (e.key === "Enter") send(); });
  }

  async function runRealTriage() {
    const inp = app.querySelector("#symInput");
    state.triageInput = inp ? inp.value : state.triageInput;
    if (!state.triageInput.trim()) { inp && inp.focus(); return; }
    state.triageBusy = true; render();
    try { state.triageResult = await PAPI.triage(state.triageInput.trim()); }
    catch (e) { state.triageResult = { source: "unavailable", disposition: "unavailable", reasoning: "We couldn't reach triage just now — your care team will follow up.", red_flags: [] }; }
    state.triageBusy = false; render();
  }

  async function startRealVisit(appointmentId) {
    try { await PAPI.startVisit(appointmentId || null); } catch (e) {}
    state.visitRole = "patient"; state.visitStage = "waiting"; go("visit");
  }

  /* ==================== VIRTUAL VISIT ==================== */
  function visitView() {
    if (state.visitStage === "waiting") return waitingRoom();
    if (state.visitStage === "summary") return visitSummary();
    return visitRoom();
  }

  function waitingRoom() {
    const isPt = state.visitRole === "patient";
    return `<div class="waiting"><div class="waiting__card">
      <div class="waiting__ring"><span class="avatar">${isPt ? "EC" : PATIENT.avatar}</span></div>
      <div class="waiting__title">${isPt ? "Connecting you with Dr. Chen" : "Bringing in Maria Alvarez"}</div>
      <div class="waiting__sub">${isPt ? "Your provider will join shortly. Please make sure your camera and microphone are enabled." : "The patient is in the virtual waiting room and ready to begin."}</div>
      <button class="btn btn--primary" data-visit-connect>${isPt ? "I'm ready" : "Admit & start visit"}</button>
      <div style="margin-top:14px;"><a class="launch__go" style="color:#9fc0c4;cursor:pointer;" data-home>Leave</a></div>
    </div></div>`;
  }

  function visitRoom() {
    const isPt = state.visitRole === "patient";
    const bigName = isPt ? "Dr. Ellen Chen · Primary Care" : `${PATIENT.name} · ${PATIENT.mrn}`;
    const bigAv = isPt ? "EC" : PATIENT.avatar;
    const selfAv = isPt ? PATIENT.avatar : "EC";
    return `<div class="visit">
      <div class="visit__bar">
        <span class="mark">${I.brandWhite}<span class="mark__word">1VE</span></span>
        <span class="visit__badge">Virtual Visit · ${isPt ? "Patient view" : "Provider view"}</span>
        <span class="visit__rec"><i></i> Recording for the record</span>
      </div>
      <div class="visit__body">
        <div class="visit__stage">
          <div class="tile-main">
            <span class="avatar">${bigAv}</span>
            <span class="tile-name">${esc(bigName)}</span>
            <div class="tile-self"><span class="avatar">${selfAv}</span><span class="tile-self__tag">You${state.cam ? "" : " · camera off"}</span></div>
          </div>
        </div>
        <aside class="visit__side">
          <div class="vs-info">
            <div class="vs-info__name">${esc(PATIENT.name)}</div>
            <div class="vs-info__meta">${PATIENT.mrn} · DOB ${PATIENT.dob} · ${esc(PATIENT.plan)}</div>
            <div class="vs-vitals">
              <div class="vs-vital"><div class="vs-vital__n">${PATIENT.vitals.hr}</div><div class="vs-vital__l">HR</div></div>
              <div class="vs-vital"><div class="vs-vital__n">${PATIENT.vitals.bp}</div><div class="vs-vital__l">BP</div></div>
              <div class="vs-vital"><div class="vs-vital__n">${PATIENT.vitals.spo2}%</div><div class="vs-vital__l">SpO₂</div></div>
            </div>
          </div>
          <div class="vs-chat" id="vsChat">
            ${state.chat.map(m => `<div class="msg msg--${m.who}"><div class="msg__name">${esc(m.name)}</div>${esc(m.text)}</div>`).join("")}
          </div>
          <div class="vs-compose"><input id="chatInput" placeholder="Message…"><button data-send>Send</button></div>
        </aside>
      </div>
      <div class="visit__controls">
        <button class="ctrl ${state.mic ? "" : "is-off"}" data-toggle="mic">${state.mic ? I.mic : I.micOff}<span class="ctrl__label">${state.mic ? "Mute" : "Unmute"}</span></button>
        <button class="ctrl ${state.cam ? "" : "is-off"}" data-toggle="cam">${state.cam ? I.cam : I.camOff}<span class="ctrl__label">${state.cam ? "Stop video" : "Start video"}</span></button>
        <button class="ctrl" data-noop>${I.share}<span class="ctrl__label">Share</span></button>
        <button class="ctrl ctrl--end" data-end>${I.endcall}<span class="ctrl__label">End</span></button>
      </div>
    </div>`;
  }

  function visitSummary() {
    const isPt = state.visitRole === "patient";
    return `<div class="waiting"><div class="visit-summary">
      <div class="triage-result__icon" style="background:var(--teal);margin:0 auto 18px;width:76px;height:76px;border-radius:22px;display:flex;align-items:center;justify-content:center;">${I.doc}</div>
      <div class="waiting__title">Visit complete</div>
      <div class="waiting__sub">${isPt ? "Dr. Chen has shared an after-visit summary. A follow-up in 2 weeks and an updated prescription have been sent to your pharmacy." : "After-visit summary sent to the patient. Orders and follow-up recorded."}</div>
      <div class="panel" style="text-align:left;background:rgba(255,255,255,.06);border:0;color:#dff0f1;margin-bottom:22px;">
        <div class="panel__body" style="padding:16px 20px;">
          <div style="font-weight:600;margin-bottom:6px;">After-visit summary</div>
          <div style="font-size:13px;line-height:1.7;color:#bcd6d9;">• Continue Lisinopril 10mg daily<br>• Home BP log twice daily for 2 weeks<br>• Follow-up video visit in 2 weeks<br>• Labs: BMP in 1 week</div>
        </div>
      </div>
      <button class="btn btn--primary" data-home>Back to 1VE</button>
    </div></div>`;
  }

  function bindVisit() {
    app.querySelector("[data-home]")?.addEventListener("click", () => { resetVisit(); go(state.visitRole === "provider" ? "provider" : "patient"); });
    app.querySelector("[data-visit-connect]")?.addEventListener("click", () => { state.visitStage = "live"; render(); });
    app.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => { state[b.dataset.toggle] = !state[b.dataset.toggle]; render(); }));
    app.querySelector("[data-end]")?.addEventListener("click", () => { state.visitStage = "summary"; render(); });
    const send = () => {
      const inp = app.querySelector("#chatInput"); if (!inp || !inp.value.trim()) return;
      state.chat.push({ who: state.visitRole, name: state.visitRole === "patient" ? "You" : "Dr. Chen", text: inp.value.trim() });
      render();
      const c = app.querySelector("#vsChat"); if (c) c.scrollTop = c.scrollHeight;
    };
    app.querySelector("[data-send]")?.addEventListener("click", send);
    app.querySelector("#chatInput")?.addEventListener("keydown", e => { if (e.key === "Enter") send(); });
  }
  function resetVisit() { state.visitStage = "waiting"; state.chat = [...VISIT_CHAT]; state.mic = true; state.cam = true; }

  /* ==================== PROVIDER — CARE TEAM DASHBOARD ==================== */
  function providerView() {
    const urgent = QUEUE.filter(q => q.acuity === "urgent").length;
    return `<div class="prov">
      <div class="prov__top">
        <span class="mark">${I.brand}<span class="mark__word">ANDOR</span></span>
        <span class="visit__badge" style="background:var(--wash);color:var(--ink);">Care Team Dashboard</span>
        <div class="prov__spacer"></div>
        <a class="launch__admin" data-home style="cursor:pointer;">Exit ${I.chev}</a>
        <div class="prov__me" style="margin-left:18px;"><span class="avatar">${PROVIDER.avatar}</span><div><div class="prov__me-name">${esc(PROVIDER.name)}</div><div class="prov__me-role">${esc(PROVIDER.role)}</div></div></div>
      </div>
      <div class="prov__body">
        <div class="prov-kpis">
          <div class="kpi"><div class="kpi__n">${QUEUE.filter(q => q.state === "ready").length}</div><div class="kpi__l">Patients waiting</div></div>
          <div class="kpi"><div class="kpi__n kpi__n--urgent">${urgent}</div><div class="kpi__l">Urgent</div></div>
          <div class="kpi"><div class="kpi__n">${ALERTS.filter(a => a.status === "running").length}</div><div class="kpi__l">Active escalations</div></div>
          <div class="kpi"><div class="kpi__n">${CENSUS.length}</div><div class="kpi__l">Unit census</div></div>
        </div>

        <div class="panel">
          <div class="panel__head"><span class="panel__title">Virtual Visit Queue</span><span class="panel__count">${QUEUE.length} in queue</span></div>
          <div class="panel__body">
            ${QUEUE.map(q => `
              <div class="qrow ${q.acuity === "urgent" ? "qrow--urgent" : ""}">
                <span class="avatar">${q.name.split(" ").map(n => n[0]).join("")}</span>
                <div class="qrow__main"><div class="qrow__name">${esc(q.name)} <span class="pill pill--${q.acuity}">${q.acuity}</span></div>
                  <div class="qrow__meta">MRN ${q.mrn} · ${esc(q.reason)} · ${esc(q.modality)}</div></div>
                <span class="qrow__wait">${esc(q.wait)}</span>
                ${q.state === "ready" ? `<button class="btn btn--primary" data-see="${q.id}">${I.video} See now</button>` : `<button class="btn btn--ghost">Open e-visit</button>`}
              </div>`).join("")}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:22px;">
          <div class="panel">
            <div class="panel__head"><span class="panel__title">Escalation Alerts</span><span class="panel__count">live</span></div>
            <div class="panel__body">
              ${ALERTS.map(a => `
                <div class="alert-item"><span class="alert-dot alert-dot--${a.status}"></span>
                  <div class="alert-item__main"><div class="alert-item__msg">${esc(a.msg)} <span class="pill pill--${a.status}">${a.status}</span></div>
                    <div class="alert-item__meta">${esc(a.patient)} · ${esc(a.role)} · ${esc(a.step)} · ${esc(a.ago)}</div></div>
                </div>`).join("")}
            </div>
          </div>
          <div class="panel">
            <div class="panel__head"><span class="panel__title">Unit Census · Rounding</span><span class="panel__count">MICU</span></div>
            <div class="panel__body">
              ${CENSUS.map(c => `
                <div class="census-row"><span class="census-bed">${esc(c.bed)}</span>
                  <div class="census-main"><div class="census-name">${esc(c.name)}</div><div class="census-note">${esc(c.note)}</div></div>
                  <span class="status-tag status-${c.status}">${esc(c.status)}</span></div>`).join("")}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  function bindProvider() {
    app.querySelector("[data-home]")?.addEventListener("click", () => go("home"));
    app.querySelectorAll("[data-see]").forEach(b => b.addEventListener("click", () => { state.visitRole = "provider"; state.visitStage = "waiting"; state.chat = [...VISIT_CHAT]; go("visit"); }));
  }

  /* ==================== router ==================== */
  async function render() {
    if (state.view === "patient") {
      try { await loadPatient(); }
      catch (e) { app.innerHTML = `<div class="portal"><div class="portal__main"><div class="card">Couldn't reach the 1VE backend.<br><br><a class="launch__go" data-home style="cursor:pointer;">← Back</a></div></div></div>`; app.querySelector("[data-home]")?.addEventListener("click", () => go("home")); return; }
      app.innerHTML = patientView(); bindPatient();
    }
    else if (state.view === "visit") { app.innerHTML = visitView(); bindVisit(); }
    else if (state.view === "provider") { app.innerHTML = providerView(); bindProvider(); }
    else {
      app.innerHTML = launcher();
      app.querySelectorAll("[data-launch]").forEach(b => b.addEventListener("click", () => go(b.dataset.launch)));
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", route);
  route();
})();
