/* 1VE product experience — launcher + patient Digital Front Door + Virtual Visit
   room + provider Care Team Dashboard. UI-only, mocked (js/product-data.js). */
(() => {
  const app = document.getElementById("app");

  let localStream = null;
  let peerConnection = null;
  let signalingSocket = null;
  let speechRecognizer = null;
  let transcriptPollingInterval = null;
  let canvasAnimId = null;

  function teardownCall() {
    if (transcriptPollingInterval) {
      clearInterval(transcriptPollingInterval);
      transcriptPollingInterval = null;
    }
    if (speechRecognizer) {
      try { speechRecognizer.stop(); } catch (e) {}
      speechRecognizer = null;
    }
    if (signalingSocket) {
      try { signalingSocket.close(); } catch (e) {}
      signalingSocket = null;
    }
    if (peerConnection) {
      try { peerConnection.close(); } catch (e) {}
      peerConnection = null;
    }
    if (localStream) {
      try {
        localStream.getTracks().forEach(t => t.stop());
      } catch (e) {}
      localStream = null;
    }
    if (canvasAnimId) {
      cancelAnimationFrame(canvasAnimId);
      canvasAnimId = null;
    }
  }

  const state = {
    view: "login",         // login | patient | provider | visit
    ptScreen: "home",      // home | triage | schedule | records | billing | messages
    authenticated: sessionStorage.getItem("1ve_auth") === "true",
    authRole: sessionStorage.getItem("1ve_role") || "patient",
    loginRole: location.hash.includes("provider") ? "provider" : "patient",
    loginIdentifier: "MRN 4820193",
    loginPassword: "",
    providerIdentifier: "chen@atcpacwest.com",
    providerPassword: "",
    loginError: null,
    // real front-door data, loaded from the backend
    pdata: { me: null, appointments: [], bills: null, records: null, messages: [], careplan: null },
    // Telehealth sessions & multi-perspective state
    activeSession: null,
    sessions: [],
    provTab: "dashboard",   // dashboard | audit
    currentProvider: (() => {
      try { return JSON.parse(sessionStorage.getItem("1ve_provider")) || PROVIDER; }
      catch (e) { return PROVIDER; }
    })(),
    currentSessionId: null,
    currentSession: null,
    hipaaModal: null,       // { open: bool, session: obj, agreed: bool }
    hipaaError: null,
    createSessionModalOpen: false,
    newSessionDefaultTitle: "",
    auditTranscriptModal: null, // { session: obj, transcripts: [] }
    activeTranscripts: [],
    triageInput: "",
    triageResult: null,
    triageBusy: false,
    busy: false,
    visitStage: "live",     // waiting | live | summary
    visitRole: "patient",   // patient | provider
    chat: [...VISIT_CHAT],
    mic: true, cam: true,
  };
  const initials = n => (n || "?").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();

  /* ---------- icons ---------- */
  const I = {
    brand: `<img src="/assets/starman-gradient.png" alt="Adult &amp; Teen Challenge" class="brand-starman">`,
    brandWhite: `<img src="/assets/atcpw-logo-white-wide.png" alt="Adult &amp; Teen Challenge" class="brand-wide">`,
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

  function performLogout() {
    teardownCall();
    sessionStorage.removeItem("1ve_auth");
    sessionStorage.removeItem("1ve_role");
    sessionStorage.removeItem("1ve_provider");
    state.authenticated = false;
    state.authRole = "patient";
    state.loginRole = "patient";
    state.loginError = null;
    go("login");
  }

  function performProviderLogout() {
    teardownCall();
    sessionStorage.removeItem("1ve_auth");
    sessionStorage.removeItem("1ve_role");
    sessionStorage.removeItem("1ve_provider");
    state.authenticated = false;
    state.authRole = "patient";
    state.loginRole = "provider";
    state.loginError = null;
    location.hash = "#login/provider";
  }

  async function route() {
    const raw = location.hash.replace(/^#/, "");
    const parts = raw.split("/");
    const primary = parts[0];

    // If leaving visit view, tear down call
    if (state.view === "visit" && primary !== "visit") {
      teardownCall();
    }

    // Provider perspective
    if (primary === "provider") {
      const isProvAuth = (state.authenticated || sessionStorage.getItem("1ve_auth") === "true") &&
                         (state.authRole === "provider" || sessionStorage.getItem("1ve_role") === "provider");
      if (!isProvAuth) {
        state.view = "login";
        state.loginRole = "provider";
        state.loginError = "Clinician login required. Please enter your provider credentials.";
        location.hash = "#login/provider";
        await render();
        return;
      }
      state.view = "provider";
      state.visitRole = "provider";
      state.provTab = parts[1] === "audit" ? "audit" : "dashboard";
      await render();
      return;
    }

    // Direct login routes
    if (primary === "login") {
      state.view = "login";
      state.loginRole = parts[1] === "provider" ? "provider" : "patient";
      await render();
      return;
    }

    // Visit perspective
    if (primary === "visit") {
      if (!state.authenticated) {
        state.view = "login";
        location.hash = "#login";
        await render();
        return;
      }
      state.view = "visit";
      state.currentSessionId = parts[1] || state.currentSessionId || null;
      await render();
      return;
    }

    // Patient authentication guard
    if (!state.authenticated || state.authRole !== "patient") {
      state.view = "login";
      state.loginRole = "patient";
      if (raw && raw !== "login") {
        location.hash = "#login";
        return;
      }
      await render();
      return;
    }

    // Authenticated patient flow
    if (primary === "home" || !primary) {
      state.view = "patient";
      state.ptScreen = "home";
      location.hash = "#patient";
      return;
    } else if (primary === "patient") {
      state.view = "patient";
      state.ptScreen = parts[1] || "home";
    } else {
      state.view = "patient";
      state.ptScreen = "home";
    }
    await render();
  }

  /* ==================== LOGIN (PATIENT & PROVIDER) ==================== */
  function loginView() {
    const isProv = state.loginRole === "provider";
    return `
      <div class="login-view">
        <header class="login-top">
          <span class="mark">${I.brand}<span class="mark__word">Adult &amp; Teen Challenge</span></span>
          <span style="font-size: 13px; color: var(--muted); font-weight: 500;">Putting Hope Within Reach · Telehealth Care</span>
        </header>
        <main class="login-body">
          <div class="login-box">
            <div class="login-tabs">
              <button type="button" class="login-tab ${!isProv ? "is-active" : ""}" data-switch-role="patient">
                ${I.heart} Patient Sign In
              </button>
              <button type="button" class="login-tab ${isProv ? "is-active" : ""}" data-switch-role="provider">
                ${I.video} Clinician / Provider
              </button>
            </div>

            <div class="login-badge">${isProv ? "Care Team Command Center" : "Digital Front Door"}</div>
            <h1 class="login-title">${isProv ? "Clinician Sign In" : "Patient Sign In"}</h1>
            <p class="login-subtitle">
              ${isProv
                ? "Sign in with your clinician credentials to access the Adult & Teen Challenge provider command center and telehealth visits."
                : "Sign in to access your appointments, symptom checker, care team messages, and health records."}
            </p>

            ${isProv ? `
              <div style="background:#eaf8f7;border:1px solid #c2ece8;border-left:4px solid var(--teal);border-radius:10px;padding:12px 14px;margin-bottom:18px;font-size:12.5px;color:#18535a;">
                <div style="font-weight:700;margin-bottom:4px;color:#0e363a;">🔑 Seeded Clinician Credentials</div>
                <div>• <b>Dr. Ellen Chen</b>: <code>chen@atcpacwest.com</code> / <code>ProviderPassword2026!</code> (NPI: <code>1841295031</code>)</div>
                <div style="margin-top:4px;">• <b>Dr. Svetlana Voronova</b>: <code>svetlana@atcpacwest.com</code> / <code>LuminaDoctor2026!</code> (NPI: <code>1928374650</code>)</div>
              </div>
            ` : ""}

            ${state.loginError ? `<div class="login-error" style="margin-bottom: 16px;">${esc(state.loginError)}</div>` : ""}

            <form class="login-form" id="loginForm">
              <div class="form-group">
                <label class="form-label" for="loginId">
                  ${isProv ? "Clinician ID, Work Email, or NPI" : "Medical Record # (MRN) or Email"}
                </label>
                <input class="form-input" id="loginId" type="text"
                  placeholder="${isProv ? "e.g. chen@atcpacwest.com or NPI 1841295031" : "e.g. 4820193 or maria@lumina.health"}"
                  value="${esc(isProv ? (state.providerIdentifier || "chen@atcpacwest.com") : (state.loginIdentifier || "MRN 4820193"))}"
                  required autocomplete="username">
              </div>
              <div class="form-group">
                <label class="form-label" for="loginPass">Password</label>
                <input class="form-input" id="loginPass" type="password" placeholder="••••••••"
                  value="${esc(isProv ? (state.providerPassword || "") : (state.loginPassword || ""))}"
                  autocomplete="current-password" required>
              </div>
              <div class="login-options">
                <label><input type="checkbox" id="rememberMe" checked> Remember me</label>
                <a href="#login" id="forgotPassLink">Forgot password?</a>
              </div>
              <button type="submit" class="btn btn--primary" style="width: 100%; justify-content: center; padding: 13px; font-size: 15px;" ${state.busy ? "disabled" : ""}>
                ${state.busy ? "Signing in…" : (isProv ? "Sign In as Clinician / Provider" : "Sign In to Front Door")}
              </button>
            </form>

            <div class="login-quick-demo">
              <div class="demo-hint">Demo Access Credentials</div>
              ${isProv ? `
                <div style="display:flex;flex-direction:column;gap:8px;">
                  <button type="button" class="btn btn--demo" id="btnDemoLoginProv">
                    ⚡ 1-Click Sign In as Dr. Ellen Chen
                  </button>
                  <button type="button" class="btn btn--demo" id="btnDemoLoginProv2">
                    ⚡ 1-Click Sign In as Dr. Svetlana Voronova
                  </button>
                </div>
              ` : `
                <button type="button" class="btn btn--demo" id="btnDemoLogin">
                  ⚡ 1-Click Sign In as Maria Alvarez (Demo Patient)
                </button>
              `}
              <div style="margin-top:12px;font-size:12.5px;text-align:center;color:var(--muted);">
                ${isProv
                  ? `Need patient portal? <a href="#login" data-switch-role="patient" style="color:var(--teal);font-weight:600;cursor:pointer;">Switch to Patient Sign In</a>`
                  : `Are you a clinician? <a href="#login/provider" data-switch-role="provider" style="color:var(--teal);font-weight:600;cursor:pointer;">Switch to Provider Sign In</a>`}
              </div>
            </div>
          </div>
        </main>
      </div>`;
  }

  function bindLogin() {
    const form = app.querySelector("#loginForm");
    const demoPtBtn = app.querySelector("#btnDemoLogin");
    const demoProvBtn = app.querySelector("#btnDemoLoginProv");
    const demoProvBtn2 = app.querySelector("#btnDemoLoginProv2");
    const idInput = app.querySelector("#loginId");
    const passInput = app.querySelector("#loginPass");
    const forgotLink = app.querySelector("#forgotPassLink");

    app.querySelectorAll("[data-switch-role]").forEach(b => {
      b.addEventListener("click", e => {
        e.preventDefault();
        state.loginRole = b.dataset.switchRole;
        state.loginError = null;
        render();
      });
    });

    if (idInput) {
      idInput.addEventListener("input", e => {
        if (state.loginRole === "provider") state.providerIdentifier = e.target.value;
        else state.loginIdentifier = e.target.value;
      });
    }
    if (passInput) {
      passInput.addEventListener("input", e => {
        if (state.loginRole === "provider") state.providerPassword = e.target.value;
        else state.loginPassword = e.target.value;
      });
    }
    if (forgotLink) {
      forgotLink.addEventListener("click", e => {
        e.preventDefault();
        alert(state.loginRole === "provider"
          ? "Clinician credentials:\n• Dr. Ellen Chen: chen@atcpacwest.com / ProviderPassword2026!\n• Dr. Svetlana Voronova: svetlana@atcpacwest.com / LuminaDoctor2026!"
          : "Patient demo:\nEnter any password or click the 1-Click Sign In button.");
      });
    }

    const doSubmit = async (ident, pass, role) => {
      state.busy = true;
      state.loginError = null;
      render();
      try {
        if (role === "provider") {
          const res = await PAPI.providerLogin({ identifier: ident, password: pass });
          state.authenticated = true;
          state.authRole = "provider";
          state.visitRole = "provider";
          state.currentProvider = res.provider || PROVIDER;
          sessionStorage.setItem("1ve_auth", "true");
          sessionStorage.setItem("1ve_role", "provider");
          sessionStorage.setItem("1ve_provider", JSON.stringify(res.provider || PROVIDER));
          state.busy = false;
          go("provider");
        } else {
          await PAPI.login({ identifier: ident, password: pass });
          state.authenticated = true;
          state.authRole = "patient";
          state.visitRole = "patient";
          sessionStorage.setItem("1ve_auth", "true");
          sessionStorage.setItem("1ve_role", "patient");
          state.busy = false;
          go("patient");
        }
      } catch (err) {
        state.busy = false;
        state.loginError = err.message || "Authentication failed. Could not verify credentials.";
        render();
      }
    };

    if (form) {
      form.addEventListener("submit", async e => {
        e.preventDefault();
        if (state.loginRole === "provider") {
          const ident = (idInput ? idInput.value : state.providerIdentifier) || "chen@atcpacwest.com";
          const pass = (passInput ? passInput.value : state.providerPassword) || "";
          await doSubmit(ident, pass, "provider");
        } else {
          const ident = (idInput ? idInput.value : state.loginIdentifier) || "MRN 4820193";
          const pass = (passInput ? passInput.value : state.loginPassword) || "";
          await doSubmit(ident, pass, "patient");
        }
      });
    }

    if (demoPtBtn) {
      demoPtBtn.addEventListener("click", async () => {
        state.loginIdentifier = "MRN 4820193";
        await doSubmit("MRN 4820193", "demo", "patient");
      });
    }

    if (demoProvBtn) {
      demoProvBtn.addEventListener("click", async () => {
        state.providerIdentifier = "chen@atcpacwest.com";
        state.providerPassword = "ProviderPassword2026!";
        await doSubmit("chen@atcpacwest.com", "ProviderPassword2026!", "provider");
      });
    }

    if (demoProvBtn2) {
      demoProvBtn2.addEventListener("click", async () => {
        state.providerIdentifier = "svetlana@atcpacwest.com";
        state.providerPassword = "LuminaDoctor2026!";
        await doSubmit("svetlana@atcpacwest.com", "LuminaDoctor2026!", "provider");
      });
    }
  }

  /* ==================== PATIENT — DIGITAL FRONT DOOR (real) ==================== */
  // All screens read live backend state; every action mutates it for real.

  async function loadPatient() {
    const [me, appointments, bills, records, messages, careplan, actSess] = await Promise.all([
      PAPI.me(), PAPI.appointments(), PAPI.bills(), PAPI.records(), PAPI.messages(), PAPI.careplan(),
      PAPI.activeSession().catch(() => ({ session: null })),
    ]);
    state.pdata = { me, appointments, bills, records, messages, careplan };
    state.activeSession = actSess ? actSess.session : null;
  }

  const NAV = [
    { k: "home", label: "Home" }, { k: "careplan", label: "Care Plan" },
    { k: "triage", label: "Symptom Checker" }, { k: "schedule", label: "Visits" },
    { k: "messages", label: "Messages" }, { k: "records", label: "Records" },
    { k: "billing", label: "Billing" },
  ];

  function hipaaModalView() {
    const sess = state.hipaaModal?.session || {};
    const provName = sess.provider_name || "Dr. Ellen Chen";
    return `
      <div class="modal-overlay" id="hipaaModalOverlay">
        <div class="modal-card">
          <div class="modal-badge">🛡️ HIPAA Telehealth Compliance</div>
          <h2 class="modal-title">Clinical Encounter Recording Consent</h2>
          <p class="modal-intro">
            Before connecting to your video consultation with <b>${esc(provName)}</b>,
            clinical and federal privacy regulations require your acknowledgment and permission to record this encounter.
          </p>

          <div class="hipaa-notice-box">
            <div class="hnb-header">Notice of Audio &amp; Video Recording for Clinical Purposes</div>
            <p>In accordance with HIPAA compliance guidelines, this telehealth consultation will be audio and video recorded and transcribed for:</p>
            <ul>
              <li>Direct, accurate documentation into your confidential Electronic Health Record (EHR)</li>
              <li>Clinical diagnosis, treatment verification, and physician review</li>
              <li>Care team coordination and clinical quality assurance</li>
            </ul>
            <div class="hnb-footer">
              Your Protected Health Information (PHI) is encrypted and guarded under the Health Insurance Portability and Accountability Act (HIPAA). Recordings are strictly restricted to authorized healthcare professionals.
            </div>
          </div>

          <label class="hipaa-checkbox-label">
            <input type="checkbox" id="hipaaConsentCheck" ${state.hipaaModal?.agreed ? "checked" : ""}>
            <span><b>I give permission to record this call for clinical purposes</b> and agree to participate in this virtual care visit.</span>
          </label>

          ${state.hipaaError ? `<div class="login-error" style="margin-bottom:14px;">${esc(state.hipaaError)}</div>` : ""}

          <div class="modal-actions">
            <button class="btn btn--ghost" id="btnCancelHipaa" type="button">Decline / Cancel</button>
            <button class="btn btn--primary" id="btnConfirmHipaa" type="button" ${state.hipaaModal?.agreed ? "" : "disabled"} style="min-width:180px;">
              ${I.video} Consent &amp; Join Visit
            </button>
          </div>
        </div>
      </div>`;
  }

  function patientView() {
    const me = state.pdata.me || { name: "" };
    return `<div class="portal">
      <header class="portal__bar">
        <span class="portal__brand mark">${I.brand}<span class="mark__word">Adult &amp; Teen Challenge</span></span>
        <nav class="portal__nav">
          ${NAV.map(n => `<button class="navlink ${state.ptScreen === n.k ? "is-active" : ""}" data-nav="${n.k}">${n.label}</button>`).join("")}
        </nav>
        <div style="flex:1;"></div>
        <a href="#provider" class="role-toggle" style="margin-right:12px;" title="Switch to Care Team Provider Dashboard">${I.video} Provider View</a>
        <div class="portal__me"><span class="avatar">${initials(me.name)}</span><span class="portal__me-name">${esc(me.name)}</span></div>
        <button class="portal__exit" data-logout title="Sign Out">${I.back} Sign Out</button>
      </header>
      <main class="portal__main" id="ptScreen">${patientScreen()}</main>
      ${state.hipaaModal && state.hipaaModal.open ? hipaaModalView() : ""}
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
          <div id="activeSessionSlot">
            ${state.activeSession ? `
              <div class="active-session-banner">
                <div>
                  <span class="asb-badge"><span class="dot-live"></span> Telehealth Room Ready</span>
                  <h2 class="asb-title">${esc(state.activeSession.title)}</h2>
                  <div class="asb-sub"><b>${esc(state.activeSession.provider_name)}</b> has started a video session for you.</div>
                  <div class="asb-meta">Session ID: <code>${esc(state.activeSession.id)}</code> · Please review HIPAA consent before joining.</div>
                </div>
                <div>
                  <button class="btn btn--join-call" data-patient-join="${esc(state.activeSession.id)}">
                    ${I.video} Join Video Visit
                  </button>
                </div>
              </div>` : ""}
          </div>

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
    app.querySelector("[data-logout]")?.addEventListener("click", performLogout);
    app.querySelector("[data-home]")?.addEventListener("click", performLogout);
    // nav + action cards both switch section; "visit" starts a real visit
    const gotoSection = k => {
      if (k === "visit") return promptPatientJoin();
      navHash("patient/" + k);
    };
    app.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => gotoSection(b.dataset.nav)));
    app.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => gotoSection(b.dataset.act)));

    const promptPatientJoin = (sessId) => {
      let target = state.activeSession;
      if (sessId && target && target.id !== sessId) target = null;
      if (!target) {
        target = {
          id: sessId || (state.activeSession ? state.activeSession.id : "sess_live"),
          provider_name: state.activeSession?.provider_name || "Dr. Ellen Chen",
          title: state.activeSession?.title || "Telehealth Consultation",
        };
      }
      state.hipaaModal = { open: true, session: target, agreed: false };
      state.hipaaError = null;
      render();
    };

    app.querySelectorAll("[data-patient-join]").forEach(b => {
      b.addEventListener("click", () => promptPatientJoin(b.dataset.patientJoin));
    });

    app.querySelectorAll("[data-join]").forEach(b => {
      b.addEventListener("click", () => promptPatientJoin(b.dataset.join));
    });

    // HIPAA modal event listeners
    if (state.hipaaModal && state.hipaaModal.open) {
      const check = app.querySelector("#hipaaConsentCheck");
      const confirmBtn = app.querySelector("#btnConfirmHipaa");
      const cancelBtn = app.querySelector("#btnCancelHipaa");

      if (check) {
        check.addEventListener("change", e => {
          state.hipaaModal.agreed = e.target.checked;
          if (confirmBtn) confirmBtn.disabled = !state.hipaaModal.agreed;
        });
      }

      if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
          state.hipaaModal = null;
          state.hipaaError = null;
          render();
        });
      }

      if (confirmBtn) {
        confirmBtn.addEventListener("click", async () => {
          if (!state.hipaaModal || !state.hipaaModal.agreed) return;
          confirmBtn.disabled = true;
          confirmBtn.textContent = "Connecting to session…";
          try {
            const sess = state.hipaaModal.session;
            const ptName = state.pdata.me?.name || "Maria Alvarez";
            const updated = await PAPI.joinSession(sess.id, {
              role: "patient",
              participant_name: ptName,
              hipaa_consented: true,
              consent_text: "Patient gave electronic permission to record audio and video for clinical and EHR documentation under HIPAA regulations."
            });
            await PAPI.addTranscript(sess.id, {
              speaker_role: "patient",
              speaker_name: ptName,
              text: `${ptName}: Hello Dr. Chen, I have joined the video room and verified HIPAA recording consent.`,
              confidence: 1.0,
            });
            state.currentSessionId = sess.id;
            state.currentSession = updated;
            state.hipaaModal = null;
            state.hipaaError = null;
            state.visitRole = "patient";
            state.visitStage = "live";
            go("visit/" + sess.id);
          } catch (err) {
            state.hipaaError = err.message || "Failed to join session.";
            render();
          }
        });
      }
    }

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

  /* ==================== REAL WEBRTC & SYNTHETIC MEDIA STREAM ==================== */
  function createSyntheticStream(role, name) {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    const isProv = role === "provider";

    let frame = 0;
    function draw() {
      frame++;
      // Clean modern gradient background
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      if (isProv) {
        grad.addColorStop(0, "#082329");
        grad.addColorStop(1, "#134952");
      } else {
        grad.addColorStop(0, "#101e30");
        grad.addColorStop(1, "#213d5b");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle grid
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }

      // Avatar circle with gentle pulse
      const cx = canvas.width / 2;
      const cy = canvas.height / 2 - 35;
      const pulse = Math.sin(frame * 0.05) * 4;
      const radius = 62 + pulse;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = isProv ? "#19b8b0" : "#2f7cf6";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.stroke();

      // Initials
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 38px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials(name), cx, cy);

      // Name
      ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(name, cx, cy + 90);

      // Subtitle
      ctx.font = "13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillStyle = "#9ad8de";
      ctx.fillText(isProv ? "Attending Physician · 1VE Care Team" : "Patient · Virtual Consultation", cx, cy + 118);

      // Live waveform simulation
      ctx.fillStyle = isProv ? "#2dd4bf" : "#60a5fa";
      const bars = 18;
      const bw = 4;
      const startX = cx - (bars * 8) / 2;
      for (let b = 0; b < bars; b++) {
        const h = Math.abs(Math.sin((frame * 0.1) + b * 0.4)) * 18 + 4;
        ctx.fillRect(startX + b * 8, cy + 138 - h / 2, bw, h);
      }

      // Live status pill
      ctx.font = "11.5px monospace";
      ctx.fillStyle = "#22c55e";
      const ts = new Date().toLocaleTimeString();
      ctx.fillText(`● LIVE FEED · ${ts}`, cx, cy + 172);

      canvasAnimId = requestAnimationFrame(draw);
    }
    draw();

    const stream = canvas.captureStream(25);

    // Provide active synthetic audio track via Web Audio API
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const actx = new AudioCtx();
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        gain.gain.value = 0.0001;
        const dst = actx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dst);
        osc.start();
        const audTrack = dst.stream.getAudioTracks()[0];
        if (audTrack) stream.addTrack(audTrack);
      }
    } catch (e) {}

    return stream;
  }

  async function getMediaStream(role, name) {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
          audio: true,
        });
        return s;
      } catch (err) {
        console.warn("Real media device unavailable, using continuous synthetic stream:", err.name);
      }
    }
    return createSyntheticStream(role, name);
  }

  async function initWebRTC(sessionId, stream, role) {
    if (!sessionId || !stream) return;
    try {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
        ],
      });
      peerConnection = pc;

      // Add local stream tracks to connection
      stream.getTracks().forEach(track => {
        try { pc.addTrack(track, stream); } catch (e) {}
      });

      pc.ontrack = (event) => {
        const remoteVideo = document.getElementById("remoteVideo");
        const remotePlaceholder = document.getElementById("remotePlaceholder");
        if (remoteVideo && event.streams && event.streams[0]) {
          remoteVideo.srcObject = event.streams[0];
          remoteVideo.style.display = "block";
          if (remotePlaceholder) remotePlaceholder.style.display = "none";
        }
      };

      const sendSignal = (data) => {
        const payload = JSON.stringify({ sender: role, ...data });
        if (signalingSocket && signalingSocket.readyState === WebSocket.OPEN) {
          signalingSocket.send(payload);
        } else {
          PAPI.sendSignal(sessionId, { from_role: role, signal_data: data }).catch(() => {});
        }
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal({ type: "candidate", candidate: e.candidate });
        }
      };

      const handleSignal = async (msg) => {
        if (!msg || msg.sender === role) return;
        try {
          if (msg.type === "offer" && msg.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({ type: "answer", sdp: answer });
          } else if (msg.type === "answer" && msg.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          } else if (msg.type === "candidate" && msg.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } else if (msg.type === "ready") {
            if (role === "provider") {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendSignal({ type: "offer", sdp: offer });
            }
          }
        } catch (err) {
          console.warn("Signaling dispatch note:", err);
        }
      };

      // Connect WebSocket
      const wsProto = location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProto}//${location.host}/api/sessions/${sessionId}/ws`;
      const ws = new WebSocket(wsUrl);
      signalingSocket = ws;

      ws.onopen = () => {
        sendSignal({ type: "ready", role });
        if (role === "provider") {
          setTimeout(async () => {
            try {
              if (pc.signalingState === "stable") {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                sendSignal({ type: "offer", sdp: offer });
              }
            } catch (e) {}
          }, 800);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          handleSignal(msg);
        } catch (e) {}
      };

      // Polling fallback every 2.5s
      let lastSignalTime = Date.now() / 1000;
      const pollTimer = setInterval(async () => {
        if (!peerConnection) { clearInterval(pollTimer); return; }
        try {
          const res = await PAPI.getSignals(sessionId, lastSignalTime, role);
          if (res && res.signals && res.signals.length) {
            lastSignalTime = res.now;
            for (const s of res.signals) {
              handleSignal(s.data);
            }
          }
        } catch (e) {}
      }, 2500);
    } catch (e) {
      console.warn("WebRTC initialization warning:", e);
    }
  }

  async function setupLiveTranscription(sessionId, role, speakerName) {
    if (!sessionId) return;

    const refreshTranscripts = async () => {
      try {
        const rows = await PAPI.getTranscripts(sessionId);
        state.activeTranscripts = rows || [];
        const feed = document.getElementById("transcriptFeed");
        if (feed) {
          feed.innerHTML = (state.activeTranscripts || []).length ? (state.activeTranscripts || []).map(t => `
            <div class="tr-item ${t.speaker_role === 'patient' ? 'tr-item--patient' : (t.speaker_role === 'system' ? 'tr-item--system' : '')}">
              <div class="tr-meta">
                <span class="tm-speaker">${esc(t.speaker_name || (t.speaker_role === 'provider' ? 'Clinician' : 'Patient'))}</span>
                <span>${t.timestamp ? new Date(t.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''}</span>
              </div>
              <div class="tr-text">${esc(t.text)}</div>
            </div>
          `).join("") : `<div style="color:#92b7bc;font-size:12px;text-align:center;padding:20px;">Listening and recording live transcript into SQLite database…</div>`;
          feed.scrollTop = feed.scrollHeight;
        }
      } catch (e) {}
    };

    // Load initial from SQLite
    try {
      const existing = await PAPI.getTranscripts(sessionId);
      if (!existing || existing.length === 0) {
        await PAPI.addTranscript(sessionId, {
          speaker_role: "system",
          speaker_name: "HIPAA Clinical Auditor",
          text: "Telehealth encounter active. Patient HIPAA recording consent verified for clinical EHR documentation.",
          confidence: 1.0,
        });
        if (role === "provider") {
          await PAPI.addTranscript(sessionId, {
            speaker_role: "provider",
            speaker_name: speakerName,
            text: "Dr. Ellen Chen: Good day. Can you hear and see me clearly? Let's begin your clinical consultation.",
            confidence: 0.99,
          });
        }
      }
      await refreshTranscripts();
    } catch (e) {}

    if (transcriptPollingInterval) clearInterval(transcriptPollingInterval);
    transcriptPollingInterval = setInterval(refreshTranscripts, 2000);

    // Browser SpeechRecognition
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = "en-US";
        rec.onresult = async (event) => {
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              const text = event.results[i][0].transcript.trim();
              const conf = event.results[i][0].confidence || 0.96;
              if (text) {
                await PAPI.addTranscript(sessionId, {
                  speaker_role: role,
                  speaker_name: speakerName,
                  text: text,
                  confidence: Math.round(conf * 100) / 100,
                });
                await refreshTranscripts();
              }
            }
          }
        };
        rec.onerror = (e) => {
          console.log("Speech recognition event:", e.error);
        };
        rec.onend = () => {
          if (state.view === "visit" && state.visitStage === "live" && speechRecognizer) {
            try { rec.start(); } catch (e) {}
          }
        };
        rec.start();
        speechRecognizer = rec;
      } catch (err) {
        console.warn("Speech recognition notice:", err);
      }
    }

    // Manual input form
    const form = document.getElementById("transcriptForm");
    const input = document.getElementById("trManualInput");
    if (form && input) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = "";
        try {
          await PAPI.addTranscript(sessionId, {
            speaker_role: role,
            speaker_name: speakerName,
            text: text,
            confidence: 1.0,
          });
          await refreshTranscripts();
        } catch (e) {}
      });
    }
  }

  /* ==================== PROVIDER — CARE TEAM DASHBOARD ==================== */
  async function loadProvider() {
    try {
      state.sessions = await PAPI.sessions();
      const saved = sessionStorage.getItem("1ve_provider");
      if (saved) {
        try { state.currentProvider = JSON.parse(saved); } catch (e) {}
      }
    } catch (e) {
      console.error("Failed to load sessions:", e);
      state.sessions = [];
    }
  }

  function providerView() {
    const prov = state.currentProvider || PROVIDER;
    const activeSessions = (state.sessions || []).filter(s => s.status === "active");
    const pastSessions = (state.sessions || []).filter(s => s.status !== "active");
    const isAuditTab = state.provTab === "audit";

    const timeAgo = (ts) => {
      if (!ts) return "recently";
      const secs = Math.floor(Date.now() / 1000 - ts);
      if (secs < 60) return "just now";
      if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
      return `${Math.floor(secs / 3600)}h ago`;
    };

    const formatDuration = (d) => {
      if (d == null) return "—";
      const mins = Math.floor(d / 60);
      const secs = d % 60;
      return `${mins}m ${secs}s`;
    };

    return `<div class="prov">
      <div class="prov__top">
        <span class="mark">${I.brand}<span class="mark__word">Adult &amp; Teen Challenge</span></span>
        <span class="visit__badge" style="background:var(--wash);color:var(--ink);">Care Team Command Center</span>

        <div class="prov-nav" style="margin-left: 20px;">
          <button class="prov-nav-btn ${!isAuditTab ? "is-active" : ""}" data-prov-tab="dashboard">
            ${I.grid} Command Center
          </button>
          <button class="prov-nav-btn ${isAuditTab ? "is-active" : ""}" data-prov-tab="audit">
            ${I.folder} Audit
          </button>
        </div>

        <div class="prov__spacer"></div>

        <a href="#patient" id="btnSwitchPatient" class="role-toggle" style="margin-right: 12px;">${I.heart} Switch to Patient View</a>
        <div class="prov__me">
          <span class="avatar">${prov.avatar || initials(prov.name)}</span>
          <div>
            <div class="prov__me-name">${esc(prov.name)}</div>
            <div class="prov__me-role">${esc(prov.role || prov.department || "Primary Care Physician")}</div>
          </div>
        </div>
        <button class="btn btn--ghost" id="btnProvLogout" style="margin-left:12px;font-size:12px;padding:6px 11px;">Sign Out</button>
        <button class="btn btn--primary" data-open-create-session style="margin-left:14px;">${I.video} Create Video Call</button>
      </div>

      ${isAuditTab ? `
        <!-- DEDICATED AUDIT TAB -->
        <div class="audit-tab-container" style="padding: 24px 32px; max-width: 1400px; margin: 0 auto; width: 100%;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;">
            <div>
              <h1 style="font-size:24px;font-weight:700;color:var(--deep);margin:0 0 6px;">Database Sessions Audit Log &amp; Compliance Ledger</h1>
              <p style="font-size:13.5px;color:var(--muted);margin:0;">
                Live SQLite audit log of active and historical telehealth sessions, HIPAA compliance recording consents, participant join events, and transcribed clinical dialogue.
              </p>
            </div>
            <button class="btn btn--primary" data-open-create-session>
              ${I.video} Create Video Call
            </button>
          </div>

          <div class="audit-stats-grid">
            <div class="audit-card">
              <div class="audit-card__n">${state.sessions.length}</div>
              <div class="audit-card__l">Total Sessions in Database</div>
            </div>
            <div class="audit-card">
              <div class="audit-card__n" style="color:var(--coral);">${activeSessions.length}</div>
              <div class="audit-card__l">Active Telehealth Calls</div>
            </div>
            <div class="audit-card">
              <div class="audit-card__n">${pastSessions.length}</div>
              <div class="audit-card__l">Completed Sessions Today</div>
            </div>
            <div class="audit-card">
              <div class="audit-card__n" style="color:var(--teal);">100%</div>
              <div class="audit-card__l">HIPAA Recording Consented</div>
            </div>
          </div>

          <div class="panel">
            <div class="panel__head">
              <div>
                <span class="panel__title">Database Sessions Audit Log</span>
                <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">
                  Tables: <code>video_sessions</code>, <code>session_participants</code>, <code>call_transcripts</code> (SQLite 1ve.db)
                </div>
              </div>
              <span class="panel__count">${state.sessions.length} total recorded</span>
            </div>
            <div class="panel__body" style="padding:0;">
              <div class="table-responsive">
                <table class="sess-table">
                  <thead>
                    <tr>
                      <th>Session / Reason</th>
                      <th>Patient</th>
                      <th>Status</th>
                      <th>Date &amp; Time</th>
                      <th>Duration</th>
                      <th>Who Joined Call</th>
                      <th>HIPAA Consent</th>
                      <th>SQLite Transcripts</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.sessions.length ? state.sessions.map(s => `
                      <tr>
                        <td>
                          <div style="font-weight:600;color:var(--deep);">${esc(s.title)}</div>
                          <div style="font-size:11px;color:var(--muted);">ID: <code>${esc(s.id)}</code></div>
                        </td>
                        <td>
                          <div>${esc(s.patient?.name || "Maria Alvarez")}</div>
                          <div style="font-size:11px;color:var(--muted);">${esc(s.patient?.mrn || "MRN 4820193")}</div>
                        </td>
                        <td>
                          ${s.status === "active"
                            ? `<span class="status-tag status-Critical"><span class="dot-live" style="width:6px;height:6px;"></span> Active</span>`
                            : `<span class="status-tag status-Stable">Completed</span>`}
                        </td>
                        <td style="font-size:12px;white-space:nowrap;">
                          ${new Date(s.created_at * 1000).toLocaleDateString([], { month: "short", day: "numeric" })}
                          <div style="font-size:11px;color:var(--muted);">${new Date(s.created_at * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
                        </td>
                        <td style="font-size:12px;font-weight:500;">
                          ${formatDuration(s.duration_seconds)}
                        </td>
                        <td>
                          <div style="display:flex;flex-direction:column;gap:4px;">
                            ${(s.participants || []).length ? (s.participants || []).map(p => `
                              <span class="tag-joined" style="font-size:11px;padding:2px 7px;">
                                ${p.role === "provider" ? "👨‍⚕️ Provider" : "👤 Patient"}: ${esc(p.participant_name)}
                              </span>
                            `).join("") : `<span style="color:var(--muted);font-size:11.5px;">No joins recorded</span>`}
                          </div>
                        </td>
                        <td>
                          ${s.patient_hipaa_consented
                            ? `<span class="tag-consented" title="${esc(s.patient_hipaa_consent_text || 'HIPAA Consent Recorded')}">✓ Consented</span>`
                            : `<span style="color:var(--muted);font-size:11.5px;">Pending</span>`}
                        </td>
                        <td>
                          <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">
                            <span class="tag-consented" style="background:#eaf8f7;color:#0f5e67;font-size:11px;padding:2px 7px;">
                              💬 ${s.transcript_count || (s.transcripts || []).length} utterances
                            </span>
                            <button class="btn btn--ghost" data-view-transcript="${esc(s.id)}" style="padding:3px 8px;font-size:11px;">
                              View Transcript
                            </button>
                          </div>
                        </td>
                        <td>
                          ${s.status === "active"
                            ? `<div style="display:flex;gap:6px;">
                                <button class="btn btn--primary" data-prov-enter="${esc(s.id)}" style="padding:6px 10px;font-size:12px;">Enter Call</button>
                                <button class="btn btn--ghost" data-prov-end="${esc(s.id)}" style="padding:6px 10px;font-size:12px;color:var(--coral);border-color:#f5c2b8;">End</button>
                              </div>`
                            : `<span style="color:var(--muted);font-size:12px;">Archived</span>`}
                        </td>
                      </tr>
                    `).join("") : `
                      <tr><td colspan="9" style="text-align:center;color:var(--muted);padding:32px;">No session records found in SQLite database.</td></tr>
                    `}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ` : `
        <!-- COMMAND CENTER TAB -->
        <div class="prov__body" style="grid-template-columns: 1.8fr 1fr;">
          <div class="prov-kpis">
            <div class="kpi"><div class="kpi__n">${activeSessions.length}</div><div class="kpi__l">Active Video Sessions</div></div>
            <div class="kpi"><div class="kpi__n">${QUEUE.length}</div><div class="kpi__l">Patients Waiting in Queue</div></div>
            <div class="kpi"><div class="kpi__n">${pastSessions.length}</div><div class="kpi__l">Completed Sessions Today</div></div>
            <div class="kpi"><div class="kpi__n" style="color:var(--teal);">100%</div><div class="kpi__l">HIPAA Consent Audited</div></div>
          </div>

          <!-- Left Column: Active Video Sessions -->
          <div style="display:flex;flex-direction:column;gap:22px;">
            <div class="panel">
              <div class="panel__head">
                <span class="panel__title">Active Telehealth Video Sessions</span>
                <span class="panel__count">${activeSessions.length} active</span>
              </div>
              <div class="panel__body" style="padding-top:16px;">
                ${activeSessions.length ? activeSessions.map(s => `
                  <div class="active-sess-card">
                    <div class="active-sess-main">
                      <div class="active-sess-title">
                        <span class="dot-live"></span>
                        ${esc(s.title)}
                      </div>
                      <div class="active-sess-patient">
                        Patient: <b>${esc(s.patient?.name || "Maria Alvarez")}</b> (${esc(s.patient?.mrn || "MRN 4820193")})
                      </div>
                      <div style="font-size:12px;color:var(--muted);margin-top:3px;">
                        Session ID: <code>${esc(s.id)}</code> · Initiated ${timeAgo(s.created_at)}
                      </div>
                      <div class="active-sess-parts">
                        <span class="tag-joined">👨‍⚕️ Clinician: ${esc(s.provider_name)} (Ready)</span>
                        ${s.patient_joined
                          ? `<span class="tag-joined">👤 Patient: ${esc(s.patient?.name || "Maria Alvarez")} (In Call)</span> <span class="tag-consented">🛡️ HIPAA Consented</span>`
                          : `<span class="tag-waiting">⏳ Patient not joined yet (notified on Front Door)</span>`}
                      </div>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:8px;">
                      <button class="btn btn--primary" data-prov-enter="${esc(s.id)}">
                        ${I.video} Enter Video Call
                      </button>
                      <button class="btn btn--ghost" data-prov-end="${esc(s.id)}" style="color:var(--coral);border-color:#f5c2b8;font-size:12.5px;padding:7px 12px;">
                        End Session
                      </button>
                    </div>
                  </div>
                `).join("") : `
                  <div style="padding:28px 16px;text-align:center;color:var(--muted);">
                    <div style="font-size:14.5px;font-weight:600;margin-bottom:6px;color:var(--deep);">No Active Video Sessions</div>
                    <p style="font-size:13px;margin:0 0 16px;">Click below to launch a new telehealth session for the patient. Once created, the patient will be notified on their front door and prompted for HIPAA recording consent before connecting.</p>
                    <button class="btn btn--primary" data-open-create-session style="margin:0 auto;">
                      ${I.video} Create Video Call for Patient
                    </button>
                  </div>
                `}
              </div>
            </div>
          </div>

          <!-- Right Column: Patient Queue & Rounding -->
          <div style="display:flex;flex-direction:column;gap:22px;">
            <div class="panel">
              <div class="panel__head">
                <span class="panel__title">Virtual Visit Patient Queue</span>
                <span class="panel__count">${QUEUE.length} in queue</span>
              </div>
              <div class="panel__body">
                ${QUEUE.map(q => `
                  <div class="qrow ${q.acuity === "urgent" ? "qrow--urgent" : ""}">
                    <span class="avatar">${q.name.split(" ").map(n => n[0]).join("")}</span>
                    <div class="qrow__main">
                      <div class="qrow__name">${esc(q.name)} <span class="pill pill--${q.acuity}">${q.acuity}</span></div>
                      <div class="qrow__meta">MRN ${q.mrn} · ${esc(q.reason)}</div>
                    </div>
                    <button class="btn btn--primary" data-quick-session="${esc(q.name)}" data-reason="${esc(q.reason)}" style="padding:7px 11px;font-size:12px;">
                      ${I.video} Start Session
                    </button>
                  </div>
                `).join("")}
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
      `}

      <!-- Create Session Modal -->
      ${state.createSessionModalOpen ? `
        <div class="modal-overlay" id="createSessionModal">
          <div class="modal-card">
            <div class="modal-badge">${I.video} Telehealth Session Dispatch</div>
            <h2 class="modal-title">Create New Video Call</h2>
            <p class="modal-intro">Initiate a live telehealth room for the patient. Once created, the patient's Digital Front Door will update immediately with a prompt to give HIPAA compliance permission and join the call.</p>

            <form id="createSessionForm" style="display:flex;flex-direction:column;gap:16px;">
              <div class="form-group">
                <label class="form-label">Patient</label>
                <select class="form-input" id="sessPatient" style="background:#fff;">
                  <option value="pat_me" selected>Maria Alvarez (MRN 4820193 · DOB 1984-03-22)</option>
                  <option value="pat_james">James Okafor (MRN 3391820)</option>
                  <option value="pat_lena">Lena Petrov (MRN 5540021)</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">Assigned Clinician</label>
                <input class="form-input" id="sessProvider" value="${esc(prov.name)}" readonly style="background:#f4f7f8;">
              </div>

              <div class="form-group">
                <label class="form-label">Consultation Reason / Title</label>
                <input class="form-input" id="sessTitle" value="${esc(state.newSessionDefaultTitle || "Follow-up Video Visit — Care Plan Review")}" required placeholder="e.g. Clinical follow-up">
              </div>

              <div class="modal-actions" style="margin-top:10px;">
                <button type="button" class="btn btn--ghost" data-close-modal>Cancel</button>
                <button type="submit" class="btn btn--primary" id="btnSubmitSession" style="min-width:180px;">
                  ${I.video} Create &amp; Launch Call
                </button>
              </div>
            </form>
          </div>
        </div>
      ` : ""}

      <!-- Audit View Transcript Modal -->
      ${state.auditTranscriptModal ? `
        <div class="modal-overlay" id="transcriptModalOverlay">
          <div class="modal-card modal-card--wide">
            <div class="modal-badge">💬 Clinical Transcript Audit</div>
            <h2 class="modal-title">Recorded Encounter Dialogue</h2>
            <p class="modal-intro">
              Direct transcript utterances stored in the SQLite database (<code>call_transcripts</code> table) for Session <code>${esc(state.auditTranscriptModal.session?.id || "")}</code>.
            </p>

            <div class="transcript-modal-list">
              ${(state.auditTranscriptModal.transcripts || []).length ? (state.auditTranscriptModal.transcripts || []).map(t => `
                <div class="tm-item ${t.speaker_role === 'system' ? 'tm-item--system' : ''}">
                  <div class="tm-meta">
                    <span class="tm-speaker">${esc(t.speaker_name || t.speaker_role)} · <span style="font-weight:normal;opacity:0.8;">${t.speaker_role}</span></span>
                    <span>${t.timestamp ? new Date(t.timestamp * 1000).toLocaleString() : ''} · conf ${Math.round((t.confidence || 1) * 100)}%</span>
                  </div>
                  <div class="tm-text">${esc(t.text)}</div>
                </div>
              `).join("") : `<div style="text-align:center;color:var(--muted);padding:24px;">No transcript utterances recorded for this session yet.</div>`}
            </div>

            <div class="modal-actions">
              <button type="button" class="btn btn--primary" data-close-transcript-modal>Close</button>
            </div>
          </div>
        </div>
      ` : ""}
    </div>`;
  }

  function bindProvider() {
    const prov = state.currentProvider || PROVIDER;

    // Tabs toggle
    app.querySelectorAll("[data-prov-tab]").forEach(b => {
      b.addEventListener("click", () => {
        const tab = b.dataset.provTab;
        state.provTab = tab;
        location.hash = tab === "audit" ? "#provider/audit" : "#provider";
      });
    });

    // Provider sign out
    app.querySelector("#btnProvLogout")?.addEventListener("click", () => {
      performProviderLogout();
    });

    // Switch to patient view
    app.querySelector("#btnSwitchPatient")?.addEventListener("click", () => {
      state.authRole = "patient";
      sessionStorage.setItem("1ve_role", "patient");
      go("patient");
    });

    // Create session modal open/close
    app.querySelectorAll("[data-open-create-session]").forEach(b => {
      b.addEventListener("click", () => {
        state.createSessionModalOpen = true;
        state.newSessionDefaultTitle = "Follow-up Video Visit — Care Plan Review";
        render();
      });
    });

    app.querySelectorAll("[data-close-modal]").forEach(b => {
      b.addEventListener("click", () => {
        state.createSessionModalOpen = false;
        render();
      });
    });

    app.querySelectorAll("[data-close-transcript-modal]").forEach(b => {
      b.addEventListener("click", () => {
        state.auditTranscriptModal = null;
        render();
      });
    });

    app.querySelectorAll("[data-quick-session]").forEach(b => {
      b.addEventListener("click", () => {
        state.createSessionModalOpen = true;
        state.newSessionDefaultTitle = `${b.dataset.quickSession} — ${b.dataset.reason}`;
        render();
      });
    });

    // View transcript modal in Audit tab
    app.querySelectorAll("[data-view-transcript]").forEach(b => {
      b.addEventListener("click", async () => {
        const id = b.dataset.viewTranscript;
        const s = (state.sessions || []).find(x => x.id === id);
        try {
          const trs = await PAPI.getTranscripts(id);
          state.auditTranscriptModal = { session: s, transcripts: trs };
          render();
        } catch (e) {
          alert("Could not load transcripts: " + e.message);
        }
      });
    });

    // Create session form submission
    const form = app.querySelector("#createSessionForm");
    if (form) {
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const title = app.querySelector("#sessTitle")?.value || "Video Consultation";
        const patientId = app.querySelector("#sessPatient")?.value || "pat_me";
        const btn = app.querySelector("#btnSubmitSession");
        if (btn) { btn.disabled = true; btn.textContent = "Launching call…"; }
        try {
          const sess = await PAPI.createSession({
            patient_id: patientId,
            provider_name: prov.name,
            title: title.trim(),
          });
          await PAPI.joinSession(sess.id, {
            role: "provider",
            participant_name: prov.name,
          });
          await PAPI.addTranscript(sess.id, {
            speaker_role: "system",
            speaker_name: "1VE Telehealth Dispatch",
            text: `Telehealth session dispatched by ${prov.name}. Consultation initiated.`,
            confidence: 1.0,
          });
          state.createSessionModalOpen = false;
          state.currentSessionId = sess.id;
          state.currentSession = sess;
          state.visitRole = "provider";
          state.visitStage = "live";
          go("visit/" + sess.id);
        } catch (err) {
          alert("Failed to create session: " + err.message);
          if (btn) { btn.disabled = false; btn.textContent = "Create & Launch Call"; }
        }
      });
    }

    // Enter call
    app.querySelectorAll("[data-prov-enter]").forEach(b => {
      b.addEventListener("click", async () => {
        const id = b.dataset.provEnter;
        try {
          const sess = await PAPI.joinSession(id, {
            role: "provider",
            participant_name: prov.name,
          });
          state.currentSessionId = id;
          state.currentSession = sess;
          state.visitRole = "provider";
          state.visitStage = "live";
          go("visit/" + id);
        } catch (e) {
          alert("Error entering call: " + e.message);
        }
      });
    });

    // End call from provider list
    app.querySelectorAll("[data-prov-end]").forEach(b => {
      b.addEventListener("click", async () => {
        const id = b.dataset.provEnd;
        if (!confirm("Are you sure you want to end this video session?")) return;
        try {
          await PAPI.endSession(id, { ended_by: prov.name });
          await loadProvider();
          render();
        } catch (e) {
          alert("Error ending session: " + e.message);
        }
      });
    });
  }

  /* ==================== VIRTUAL VISIT (REAL VIDEO & SQLITE TRANSCRIPTION) ==================== */
  function visitView() {
    if (state.visitStage === "waiting") return waitingRoom();
    if (state.visitStage === "summary") return visitSummary();
    return visitRoom();
  }

  function waitingRoom() {
    const isPt = state.visitRole === "patient";
    const prov = state.currentProvider || PROVIDER;
    return `<div class="waiting"><div class="waiting__card">
      <div class="waiting__ring"><span class="avatar">${isPt ? (prov.avatar || "EC") : PATIENT.avatar}</span></div>
      <div class="waiting__title">${isPt ? `Connecting you with ${prov.name}` : `Bringing in ${PATIENT.name}`}</div>
      <div class="waiting__sub">${isPt ? "Your clinician will admit you shortly. Please ensure your camera and microphone are ready." : "The patient is in the virtual waiting room and ready to connect."}</div>
      <button class="btn btn--primary" data-visit-connect>${isPt ? "I'm Ready · Enter Call" : "Admit & Start Visit"}</button>
      <div style="margin-top:14px;"><a class="launch__go" style="color:#9fc0c4;cursor:pointer;" data-home>${isPt ? "Back to Front Door" : "Back to Provider Dashboard"}</a></div>
    </div></div>`;
  }

  function visitRoom() {
    const isPt = state.visitRole === "patient";
    const prov = state.currentProvider || PROVIDER;
    const bigName = isPt ? (state.currentSession?.provider_name || prov.name) : `${PATIENT.name} · ${PATIENT.mrn}`;
    const bigAv = isPt ? (prov.avatar || initials(prov.name)) : PATIENT.avatar;
    const selfAv = isPt ? PATIENT.avatar : (prov.avatar || initials(prov.name));

    return `<div class="visit">
      <div class="visit__bar">
        <span class="mark">${I.brandWhite}</span>
        <span class="visit__badge">Virtual Visit · ${isPt ? "Patient View" : "Clinician View"}</span>
        <span class="visit__rec" style="display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,0.12);padding:4px 10px;border-radius:999px;font-size:11.5px;color:#a9f4ed;">
          <i style="width:8px;height:8px;border-radius:50%;background:#ff5252;display:inline-block;animation:pulse-live 1.5s infinite;"></i>
          Recording for EHR · Transcribing to SQLite · HIPAA Consented ✓
        </span>
        <div style="flex:1;"></div>
        <span style="font-size:12px;color:#a8d5db;margin-right:12px;">Session: <code>${esc(state.currentSessionId || "")}</code></span>
      </div>

      <div class="visit__body">
        <!-- Main Video Stage (Real WebRTC Video) -->
        <div class="visit__stage" style="padding:0;display:flex;flex-direction:column;">
          <div class="video-container" id="videoContainer">
            <video id="remoteVideo" class="video-remote" autoplay playsinline style="display:none;"></video>
            <div class="remote-placeholder" id="remotePlaceholder">
              <span class="avatar">${bigAv}</span>
              <div class="ph-title">${esc(bigName)}</div>
              <div class="ph-sub">${isPt ? "Connecting to clinician live feed…" : "Waiting for patient to connect to room…"}</div>
              <div style="margin-top:14px;display:flex;align-items:center;gap:8px;font-size:12px;color:#85c2c9;">
                <span class="dot-live"></span> WebRTC Live Room · Session ID: <code>${esc(state.currentSessionId || "")}</code>
              </div>
            </div>
            <div class="video-self-wrapper">
              <video id="localVideo" class="video-self" autoplay playsinline muted></video>
              <div class="video-self-label">You (${isPt ? "Patient" : "Clinician"})</div>
            </div>
          </div>
        </div>

        <!-- Sidebar: Live SQLite Transcription Panel by Default -->
        <aside class="visit__side" style="display:flex;flex-direction:column;">
          <div class="transcript-panel">
            <div class="transcript-header">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="transcript-status-dot"></span>
                <span>Live SQLite Transcription</span>
              </div>
              <span style="font-size:11px;color:#92b7bc;font-weight:normal;">Auto-saving to EHR</span>
            </div>

            <div class="transcript-feed" id="transcriptFeed">
              ${(state.activeTranscripts || []).length ? (state.activeTranscripts || []).map(t => `
                <div class="tr-item ${t.speaker_role === 'patient' ? 'tr-item--patient' : (t.speaker_role === 'system' ? 'tr-item--system' : '')}">
                  <div class="tr-meta">
                    <span class="tm-speaker">${esc(t.speaker_name || (t.speaker_role === 'provider' ? 'Clinician' : 'Patient'))}</span>
                    <span>${t.timestamp ? new Date(t.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''}</span>
                  </div>
                  <div class="tr-text">${esc(t.text)}</div>
                </div>
              `).join("") : `
                <div style="color:#92b7bc;font-size:12px;text-align:center;padding:20px;">
                  Listening and recording live transcript into SQLite database…
                </div>
              `}
            </div>

            <form class="tr-input-bar" id="transcriptForm">
              <input class="tr-input" id="trManualInput" placeholder="Dictate or type clinical note/utterance..." autocomplete="off">
              <button type="submit" class="btn btn--primary" style="padding:6px 12px;font-size:12px;">Record</button>
            </form>
          </div>

          <!-- Collapsible Patient Summary & Vitals -->
          <div class="vs-info" style="border-top:1px solid rgba(255,255,255,0.1);padding:12px 16px;">
            <div class="vs-info__name" style="font-size:13.5px;">${esc(PATIENT.name)} (${PATIENT.mrn})</div>
            <div class="vs-vitals" style="margin-top:8px;">
              <div class="vs-vital"><div class="vs-vital__n" style="font-size:14px;">${PATIENT.vitals.hr}</div><div class="vs-vital__l" style="font-size:10px;">HR</div></div>
              <div class="vs-vital"><div class="vs-vital__n" style="font-size:14px;">${PATIENT.vitals.bp}</div><div class="vs-vital__l" style="font-size:10px;">BP</div></div>
              <div class="vs-vital"><div class="vs-vital__n" style="font-size:14px;">${PATIENT.vitals.spo2}%</div><div class="vs-vital__l" style="font-size:10px;">SpO₂</div></div>
            </div>
          </div>
        </aside>
      </div>

      <div class="visit__controls">
        <button class="ctrl ${state.mic ? "" : "is-off"}" data-toggle="mic">
          ${state.mic ? I.mic : I.micOff}<span class="ctrl__label">${state.mic ? "Mute" : "Unmute"}</span>
        </button>
        <button class="ctrl ${state.cam ? "" : "is-off"}" data-toggle="cam">
          ${state.cam ? I.cam : I.camOff}<span class="ctrl__label">${state.cam ? "Stop video" : "Start video"}</span>
        </button>
        <button class="ctrl ctrl--end" data-end>
          ${I.endcall}<span class="ctrl__label">End Call</span>
        </button>
      </div>
    </div>`;
  }

  function visitSummary() {
    const isPt = state.visitRole === "patient";
    const prov = state.currentProvider || PROVIDER;
    return `<div class="waiting"><div class="visit-summary">
      <div class="triage-result__icon" style="background:var(--teal);margin:0 auto 18px;width:76px;height:76px;border-radius:22px;display:flex;align-items:center;justify-content:center;">${I.doc}</div>
      <div class="waiting__title">Visit Complete</div>
      <div class="waiting__sub">${isPt ? `${prov.name} has concluded the visit. The audio/video recording and clinical transcription have been stored in your EHR.` : "Session ended. Complete audio/video recording and transcription have been logged to the SQLite database."}</div>
      <div class="panel" style="text-align:left;background:rgba(255,255,255,.06);border:0;color:#dff0f1;margin-bottom:22px;">
        <div class="panel__body" style="padding:16px 20px;">
          <div style="font-weight:600;margin-bottom:6px;">Encounter Summary &amp; HIPAA Audit</div>
          <div style="font-size:13px;line-height:1.7;color:#bcd6d9;">
            • Session status: Completed<br>
            • Audio/Video Recording: Archived to patient EHR (HIPAA Consented)<br>
            • Live Transcription: Saved to SQLite database (<code>call_transcripts</code>)<br>
            • Audit Ledger: Available under Care Team Audit tab
          </div>
        </div>
      </div>
      <button class="btn btn--primary" data-home>${isPt ? "Back to Front Door" : "Back to Provider Dashboard"}</button>
    </div></div>`;
  }

  async function bindVisit() {
    const isPt = state.visitRole === "patient";
    const prov = state.currentProvider || PROVIDER;
    const speakerName = isPt ? (state.pdata.me?.name || "Maria Alvarez") : prov.name;

    app.querySelector("[data-home]")?.addEventListener("click", () => {
      resetVisit();
      teardownCall();
      go(state.visitRole === "provider" ? "provider" : "patient");
    });

    app.querySelector("[data-visit-connect]")?.addEventListener("click", () => {
      state.visitStage = "live";
      render();
    });

    // Mic toggle
    app.querySelector('[data-toggle="mic"]')?.addEventListener("click", () => {
      state.mic = !state.mic;
      if (localStream) {
        localStream.getAudioTracks().forEach(t => { t.enabled = state.mic; });
      }
      render();
    });

    // Cam toggle
    app.querySelector('[data-toggle="cam"]')?.addEventListener("click", () => {
      state.cam = !state.cam;
      if (localStream) {
        localStream.getVideoTracks().forEach(t => { t.enabled = state.cam; });
      }
      render();
    });

    // End call
    app.querySelector("[data-end]")?.addEventListener("click", async () => {
      if (state.currentSessionId) {
        try {
          await PAPI.endSession(state.currentSessionId, { ended_by: speakerName });
        } catch (e) {}
      }
      teardownCall();
      state.visitStage = "summary";
      render();
    });

    // Real video and transcription initialization if in live stage
    if (state.visitStage === "live" && state.currentSessionId) {
      teardownCall();
      try {
        const stream = await getMediaStream(state.visitRole, speakerName);
        localStream = stream;
        const localVid = document.getElementById("localVideo");
        if (localVid) {
          localVid.srcObject = stream;
        }
        await initWebRTC(state.currentSessionId, stream, state.visitRole);
        await setupLiveTranscription(state.currentSessionId, state.visitRole, speakerName);
      } catch (err) {
        console.error("Call setup error:", err);
      }
    }
  }

  function resetVisit() {
    state.visitStage = "live";
    state.chat = [...VISIT_CHAT];
    state.mic = true;
    state.cam = true;
    state.activeTranscripts = [];
  }

  /* ==================== ROUTER & POLLING ==================== */
  async function render() {
    if (state.view === "provider") {
      try { await loadProvider(); }
      catch (e) { console.error(e); }
      app.innerHTML = providerView();
      bindProvider();
    }
    else if (!state.authenticated || state.view === "login") {
      app.innerHTML = loginView();
      bindLogin();
    }
    else if (state.view === "patient") {
      try { await loadPatient(); }
      catch (e) {
        app.innerHTML = `<div class="portal"><div class="portal__main"><div class="card">Couldn't reach the 1VE backend.<br><br><button class="btn btn--ghost" data-logout style="cursor:pointer;">← Return to Sign In</button></div></div></div>`;
        app.querySelector("[data-logout]")?.addEventListener("click", performLogout);
        return;
      }
      app.innerHTML = patientView();
      bindPatient();
    }
    else if (state.view === "visit") {
      app.innerHTML = visitView();
      bindVisit();
    }
    else {
      go("patient");
    }
    window.scrollTo(0, 0);
  }

  // Periodic polling for sync between patient and provider views
  setInterval(async () => {
    try {
      if (state.view === "patient" && !state.hipaaModal) {
        const act = await PAPI.activeSession();
        const newId = act.session ? act.session.id : null;
        const oldId = state.activeSession ? state.activeSession.id : null;
        if (newId !== oldId) {
          state.activeSession = act.session;
          const slot = app.querySelector("#activeSessionSlot");
          if (slot) {
            slot.innerHTML = state.activeSession ? `
              <div class="active-session-banner">
                <div>
                  <span class="asb-badge"><span class="dot-live"></span> Telehealth Room Ready</span>
                  <h2 class="asb-title">${esc(state.activeSession.title)}</h2>
                  <div class="asb-sub"><b>${esc(state.activeSession.provider_name)}</b> has started a video session for you.</div>
                  <div class="asb-meta">Session ID: <code>${esc(state.activeSession.id)}</code> · Please review HIPAA consent before joining.</div>
                </div>
                <div>
                  <button class="btn btn--join-call" data-patient-join="${esc(state.activeSession.id)}">
                    ${I.video} Join Video Visit
                  </button>
                </div>
              </div>` : "";
            slot.querySelector("[data-patient-join]")?.addEventListener("click", e => {
              const id = e.currentTarget.dataset.patientJoin;
              state.hipaaModal = { open: true, session: state.activeSession, agreed: false };
              render();
            });
          }
        }
      } else if (state.view === "provider" && !state.createSessionModalOpen) {
        const fresh = await PAPI.sessions();
        if (JSON.stringify(fresh) !== JSON.stringify(state.sessions)) {
          state.sessions = fresh;
          // Re-render provider view only if user is not typing in a form
          if (!document.activeElement || document.activeElement.tagName !== "INPUT") {
            app.innerHTML = providerView();
            bindProvider();
          }
        }
      }
    } catch (e) {}
  }, 3500);

  window.addEventListener("hashchange", route);
  route();
})();
