/* 1VE admin SPA — API-driven. Views: Roles / Teams / Messaging.
   Data comes from the backend (js/api.js); STATIC (js/data.js) only seeds
   dropdowns before the first round-trip. */
(() => {
  const stage = document.getElementById("stage");
  const modalRoot = document.getElementById("modalRoot");

  // client-side cache, filled from the API
  const cache = { sites: [], departments: [], users: [], teams: [], messages: [], roles: {} };

  const hashParts = location.hash.slice(1).split("/");
  const state = {
    view: ["roles", "teams", "messaging"].includes(hashParts[0]) ? hashParts[0] : "roles",
    site: null,            // no preselection — guided empty state
    dept: null,
    teamsTab: "created",
    teamsSub: "list",
    msgTab: "configure",
    triggerOpen: false,
    triggers: [],
    escalation: true,
    escRows: [
      { role: "MICU Fellow", times: 3, gap: "15 Minutes" },
      { role: "MICU Resident", times: 1, gap: "15 Minutes" },
      { role: "MICU Fellow", times: 3, gap: "5 Minutes" },
    ],
    newRole: null,
    newTeam: {
      name: "Medical Critical Care", desc: "", enable: true, ms: true,
      cat: "role", search: "", depts: ["MICU"],
      roles: ["MICU Attending", "MICU Resident", "MICU Fellow", "Charge RN - MICU"],
      members: ["ALL"],
    },
    fireDept: "MICU",
  };

  /* ---------- svg helpers ---------- */
  const svgSearch = `<svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l5.5 5.5"/></svg>`;
  const svgUserBadge = `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.6" fill="#f4791f"/><path d="M13.5 10h5M13.5 13h5" stroke="#f4791f" stroke-width="1.6"/></svg>`;
  const svgRoleBadge = `<svg viewBox="0 0 24 24"><circle cx="15" cy="8" r="4"/><path d="M15 14c-3.5 0-7 1.8-7 4v2h14v-2c0-2.2-3.5-4-7-4z"/></svg>`;
  const check = on => `<span class="pick ${on ? "is-on" : ""}"></span>`;
  const secheadIconRoles = `<svg class="sechead__icon" viewBox="0 0 64 64"><circle cx="38" cy="20" r="10" fill="#2f7ee0"/><path d="M38 34c-9.5 0-19 4.8-19 11v7h38v-7c0-6.2-9.5-11-19-11z" fill="#2f7ee0"/><path d="M8 18h12M13 12v12" stroke="#2f7ee0" stroke-width="5" stroke-linecap="round"/></svg>`;
  const secheadIconTeams = `<svg class="sechead__icon" viewBox="0 0 64 64"><circle cx="24" cy="18" r="9" fill="#f4791f"/><circle cx="44" cy="20" r="7.5" fill="#f4791f"/><path d="M24 31c-9 0-17 4.4-17 10v7h34v-7c0-5.6-8-10-17-10z" fill="#f4791f"/><path d="M44 32c-2.4 0-4.7.4-6.7 1.2 3.6 2.4 5.7 5.5 5.7 8.8v6H61v-6c0-5.2-7.6-10-17-10z" fill="#f4791f"/></svg>`;
  const secheadIconMsg = `<svg class="sechead__icon" viewBox="0 0 64 64"><path d="M10 8h44a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H26l-12 10V46H10a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" fill="#5cb850"/><g fill="#fff"><path d="M32 18l1.3 3 3.2-.4.5 3.2 3 1.2-1.1 3 2.2 2.4-2.4 2.1.7 3.2-3.2.6-1.5 2.9-2.7-1.8-2.7 1.8-1.5-2.9-3.2-.6.7-3.2-2.4-2.1 2.2-2.4-1.1-3 3-1.2.5-3.2 3.2.4z"/><circle cx="32" cy="27" r="3" fill="#5cb850"/></g></svg>`;

  /* ---------- shell ---------- */
  document.getElementById("rail").addEventListener("click", e => {
    const btn = e.target.closest(".rail__item");
    if (!btn) return;
    state.view = btn.dataset.view;
    render();
  });
  document.getElementById("saveBtn").addEventListener("click", () => toast("Configuration saved"));
  document.getElementById("backBtn").addEventListener("click", () => history.back());

  function toast(msg) {
    let t = document.querySelector(".toast");
    if (!t) {
      t = document.createElement("div");
      t.className = "toast";
      t.style.cssText = "position:fixed;bottom:26px;left:50%;transform:translateX(-50%);background:#0d4f5c;color:#fff;padding:12px 26px;border-radius:8px;box-shadow:var(--shadow-lg);z-index:99;font-size:14px;";
      document.body.appendChild(t);
    }
    t.textContent = msg; t.style.opacity = 1;
    clearTimeout(t._h); t._h = setTimeout(() => (t.style.opacity = 0), 2000);
  }

  const esc = s => (s == null ? "" : String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])));

  /* ==================== ROLES ==================== */
  async function loadRoles() {
    if (!state.site || !state.dept) return [];
    const key = `${state.site}|${state.dept}`;
    cache.roles[key] = await API.roles(state.site, state.dept);
    return cache.roles[key];
  }

  function rolesView(roles) {
    const hasSite = !!state.site, hasDept = !!state.dept;
    const siteName = (cache.sites.find(s => s.id === state.site) || {}).name || "";
    return `
      <div class="sechead">
        ${secheadIconRoles}
        <div class="sechead__row"><div class="sechead__title">Roles</div></div>
        <div class="sechead__copy">
          <div class="sechead__lead">Create and configure your user roles for your organization.</div>
          <div class="sechead__desc">User roles can be tied to either a site or even further, a department.
          Users can be added to these roles, and certain settings of the role can be modified such as the role
          capacity or if the role needs to be always occupied. Roles can be assigned to groups and can further
          configure messages</div>
        </div>
      </div>
      <div class="cols">
        <div class="col">
          <div class="col__title">Sites</div>
          <div class="col__bar"><div class="search">${svgSearch}<input placeholder="Search" data-filter="sites"><button class="clear">&times;</button></div></div>
          <div class="listcard" id="siteList">
            ${cache.sites.map(s => `<div class="listcard__row" data-site="${s.id}"><span class="listcard__name">${esc(s.name)}</span>${check(state.site === s.id)}</div>`).join("")}
          </div>
        </div>
        <div class="col ${hasSite ? "" : "col--dim"}">
          <div class="col__title">Departments ${hasSite ? "" : `<span class="col__prompt">Select a site to begin</span>`}</div>
          <div class="col__bar"><div class="search">${svgSearch}<input placeholder="Search" data-filter="depts" ${hasSite ? "" : "disabled"}><button class="clear">&times;</button></div></div>
          <div class="listcard" id="deptList">
            ${cache.departments.map(d => `<div class="listcard__row" data-dept="${esc(d.name)}"><span class="listcard__name">${esc(d.name)}</span>${check(state.dept === d.name)}</div>`).join("")}
          </div>
        </div>
        <div class="col col--roles ${hasDept ? "" : "col--dim"}">
          <div class="col__title" style="display:flex;justify-content:space-between;align-items:baseline;">
            <span>${hasDept ? `Roles &ndash; ${esc(state.dept)}` : "Roles"}</span>
            ${hasDept ? `<button class="col__add" id="addRole">Add</button>` : ""}
          </div>
          ${hasDept ? `<div class="col__bar"><div class="search">${svgSearch}<input placeholder="Search" data-filter="roles"><button class="clear">&times;</button></div></div>` : ""}
          ${!hasDept ? emptyRolesState(hasSite) : `
            <div class="cardgrid" id="roleGrid">
              ${roles.length ? roles.map(r => `
                <div class="rcard">
                  <div class="rcard__top"><span class="rcard__name">${esc(r.name)}</span><button class="rcard__edit">Edit</button></div>
                  <div class="rcard__desc">${esc(r.description)}</div>
                  <div class="rcard__foot">
                    <span class="badge badge--user">${svgUserBadge}</span><span class="rcard__count">${r.users}</span>
                    ${r.always_occupied ? `<span class="spacer"></span><span class="tag-occupied">Always occupied</span>` : ""}
                  </div>
                </div>`).join("")
              : `<div class="empty-cta"><div class="empty-cta__icon">${secheadIconRoles}</div>
                   <div class="empty-cta__title">No roles in ${esc(state.dept)} yet</div>
                   <div class="empty-cta__sub">Define the first role for this department.</div>
                   <button class="btn-cta" id="createFirstRole" style="max-width:220px;">Create Role</button></div>`}
            </div>`}
        </div>
      </div>`;
  }

  function emptyRolesState(hasSite) {
    return `<div class="empty-cta">
      <div class="empty-cta__icon">${secheadIconRoles}</div>
      <div class="empty-cta__title">${hasSite ? "Choose a department" : "Choose a site, then a department"}</div>
      <div class="empty-cta__sub">Roles are defined at a scope — a site, or further, a department.
      ${hasSite ? "Pick a department to see or create its roles." : "Start by selecting a site on the left."}</div>
    </div>`;
  }

  function bindRoles() {
    stage.querySelector("#siteList").addEventListener("click", e => {
      const row = e.target.closest("[data-site]");
      if (row) { state.site = row.dataset.site; state.dept = null; render(); }
    });
    const dl = stage.querySelector("#deptList");
    if (state.site) dl.addEventListener("click", e => {
      const row = e.target.closest("[data-dept]");
      if (row) { state.dept = row.dataset.dept; render(); }
    });
    const add = stage.querySelector("#addRole"); if (add) add.addEventListener("click", openNewRole);
    const first = stage.querySelector("#createFirstRole"); if (first) first.addEventListener("click", openNewRole);
    stage.querySelectorAll("[data-filter]").forEach(inp => inp.addEventListener("input", onFilter));
    stage.querySelectorAll(".rcard__edit").forEach(b => b.addEventListener("click", openNewRole));
  }

  function onFilter(e) {
    const q = e.target.value.toLowerCase(), scope = e.target.dataset.filter;
    const sel = scope === "sites" ? "#siteList .listcard__row"
      : scope === "depts" ? "#deptList .listcard__row" : "#roleGrid .rcard";
    stage.querySelectorAll(sel).forEach(el => el.style.display = el.textContent.toLowerCase().includes(q) ? "" : "none");
  }

  /* ---------- New Role modal ---------- */
  function openNewRole() {
    state.newRole = { name: "", desc: "", alwaysOccupied: true, minCap: 1, enabled: true, members: [], search: "" };
    renderModal(); modalRoot.hidden = false;
  }

  function renderModal() {
    const nr = state.newRole;
    const atCap = nr.members.length >= nr.minCap && nr.members.length > 0;
    const matches = cache.users.filter(u => u.name.toLowerCase().includes(nr.search.toLowerCase()));
    modalRoot.innerHTML = `
      <div class="modal">
        <div class="modal__bar">
          <svg class="modal__icon" viewBox="0 0 64 64"><path d="M14 10l4.5 9.5L28 21l-7 6.8 1.7 9.7L14 33l-8.7 4.5L7 27.8 0 21l9.5-1.5z" transform="translate(4 6) scale(.72)" fill="#2f7ee0"/><circle cx="40" cy="22" r="9" fill="#2f7ee0"/><path d="M40 34c-8.6 0-17 4.3-17 10v6h34v-6c0-5.7-8.4-10-17-10z" fill="#2f7ee0"/></svg>
          <span class="modal__title">New Role</span>
          <span class="modal__cap ${atCap ? "is-on" : ""}">*At Capacity</span>
          <button class="modal__save" id="mSave">Save</button>
        </div>
        <div class="modal__body">
          <div class="modal__col modal__col--form">
            <div class="field"><div class="field__label">Name</div><input type="text" id="mName" value="${esc(nr.name)}" placeholder="e.g. MICU Clinical Pharmacist"></div>
            <div class="field"><div class="field__label">Description:</div><textarea id="mDesc" rows="6" placeholder="Describe the role's coverage, membership, and messaging behavior">${esc(nr.desc)}</textarea></div>
            <div class="field"><div class="field__label">Role settings:</div>
              <div class="settings-card">
                <div class="setting"><span class="setting__label">Always needs occupied</span><button data-tgl="alwaysOccupied">${check(nr.alwaysOccupied)}</button></div>
                <div class="setting"><span class="setting__label">Role Minimum User Capacity</span><input type="text" id="mCap" value="${nr.minCap}" style="width:52px;border:1px solid var(--line);border-radius:5px;padding:6px;text-align:center;"></div>
                <div class="setting"><span class="setting__label">Role is enabled</span><button data-tgl="enabled">${check(nr.enabled)}</button></div>
              </div></div>
          </div>
          <div class="modal__col modal__col--users">
            <div class="field__label" style="font-size:19px;margin-bottom:16px;">Users</div>
            <div class="userbox"><div class="userbox__label">Users</div>
              ${nr.members.map(m => `<div class="userbox__row">${esc(m)}</div>`).join("") || `<div class="hint">No users assigned yet</div>`}
            </div>
          </div>
          <div class="modal__col modal__col--pick">
            <div class="search">${svgSearch}<input id="mSearch" value="${esc(nr.search)}" placeholder="Search users"><button class="clear" id="mSearchClear">&times;</button></div>
            <div class="pickcard">
              ${matches.map(u => `<div class="listcard__row" data-user="${esc(u.name)}"><span class="listcard__name">${esc(u.name)}</span>${check(nr.members.includes(u.name))}</div>`).join("") || `<div class="hint" style="padding:14px 2px;">No matches</div>`}
            </div>
          </div>
        </div>
      </div>`;

    const sync = () => {
      nr.name = modalRoot.querySelector("#mName").value;
      nr.desc = modalRoot.querySelector("#mDesc").value;
      nr.minCap = parseInt(modalRoot.querySelector("#mCap").value, 10) || 1;
    };
    modalRoot.querySelector("#mSave").onclick = async () => {
      sync();
      if (!nr.name.trim()) { toast("Give the role a name"); return; }
      const memberIds = nr.members.map(name => (cache.users.find(u => u.name === name) || {}).id).filter(Boolean);
      await API.createRole({ site_id: state.site, department: state.dept, name: nr.name,
        description: nr.desc, always_occupied: nr.alwaysOccupied, min_capacity: nr.minCap,
        enabled: nr.enabled, members: memberIds });
      closeModal(); render(); toast(`Role "${nr.name}" saved`);
    };
    modalRoot.querySelectorAll("[data-tgl]").forEach(b => b.onclick = () => { sync(); nr[b.dataset.tgl] = !nr[b.dataset.tgl]; renderModal(); });
    modalRoot.querySelector("#mSearch").oninput = e => { sync(); nr.search = e.target.value; renderModal(); focusSearch(); };
    modalRoot.querySelector("#mSearchClear").onclick = () => { sync(); nr.search = ""; renderModal(); focusSearch(); };
    modalRoot.querySelectorAll("[data-user]").forEach(row => row.onclick = () => {
      sync(); const u = row.dataset.user;
      nr.members = nr.members.includes(u) ? nr.members.filter(x => x !== u) : [...nr.members, u];
      renderModal();
    });
    modalRoot.onclick = e => { if (e.target === modalRoot) closeModal(); };
    function focusSearch() { const s = modalRoot.querySelector("#mSearch"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
  function closeModal() { modalRoot.hidden = true; modalRoot.innerHTML = ""; }

  /* ==================== TEAMS ==================== */
  function newTeamView() {
    const nt = state.newTeam;
    const roleNames = [...new Set([].concat(...Object.values(cache.roles).map(rs => rs.map(r => r.name))))];
    const memberNames = ["ALL", ...cache.users.map(u => u.name)];
    const pick = (v, list) => `<div class="listcard__row" data-ntpick="${esc(v)}"><span class="listcard__name">${esc(v)}</span>${check(list.includes(v))}</div>`;
    let picker = "";
    if (nt.cat === "department") picker = cache.departments.map(d => pick(d.name, nt.depts)).join("");
    else if (nt.cat === "role") {
      const rn = roleNames.length ? roleNames : nt.roles;
      picker = `<div class="nt-group">${esc((cache.sites[0] || {}).name || "Site 1")}</div>` + rn.map(r => pick(r, nt.roles)).join("");
    } else picker = memberNames.filter(m => m.toLowerCase().includes(nt.search.toLowerCase())).map(m => pick(m, nt.members)).join("");
    return `
      <div class="sechead">${secheadIconTeams}
        <div class="sechead__row"><div class="sechead__title">Teams</div></div>
        <div class="sechead__copy"><div class="sechead__lead">Create and configure your Teams.</div>
          <div class="sechead__desc">Based off of a combination of users and roles, Teams can be added as distribution groups for messages. These Teams can be toggled on / off and be enabled within Microsoft Teams through configuration.</div></div>
      </div>
      <div class="nt-layout">
        <aside class="nt-side">
          <div class="msg-side__head">
            <svg viewBox="0 0 64 48" style="width:74px;height:56px;flex-shrink:0;"><path d="M6 18h12M12 12v12" stroke="#f4791f" stroke-width="6" stroke-linecap="round"/><circle cx="36" cy="12" r="8" fill="#f4791f"/><circle cx="52" cy="15" r="6.4" fill="#f4791f"/><path d="M36 24c-8 0-15 4-15 9v6h30v-6c0-5-7-9-15-9z" fill="#f4791f"/><path d="M52 26c-2 0-4 .3-5.7 1 3.2 2.1 5 4.9 5 7.9V40H63v-5c0-4.6-5.4-9-11-9z" fill="#f4791f"/></svg>
            <div class="msg-side__title">New Team</div>
          </div>
          <div class="field"><div class="field__label">Name</div><input type="text" id="ntName" value="${esc(nt.name)}"></div>
          <div class="field"><div class="field__label">Description:</div><textarea id="ntDesc" rows="6" placeholder="What does this team coordinate, and which sites does it span?">${esc(nt.desc)}</textarea></div>
          <div class="field"><div class="field__label">Team settings:</div>
            <div class="settings-card">
              <div class="setting"><span class="setting__label">Enable Team</span><button data-nttgl="enable">${check(nt.enable)}</button></div>
              <div class="setting"><span class="setting__label">Enable Team within Microsoft Teams</span><button data-nttgl="ms">${check(nt.ms)}</button></div>
            </div></div>
          <button class="btn-cta" id="ntSave" style="margin-top:8px;">Save Team</button>
        </aside>
        <section class="nt-pane"><div class="col__title">Team</div>
          <div class="listcard nt-tree">
            <div class="nt-tree__head"><svg viewBox="0 0 24 24" style="width:22px;height:22px;fill:#f4791f;"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.6" r="2.8"/><path d="M8 13c-3.2 0-6 1.6-6 3.6V19h12v-2.4C14 14.6 11.2 13 8 13z"/><path d="M16.5 13.4c-.8 0-1.6.1-2.3.4 1.4.9 2.3 2 2.3 3.2V19H22v-1.8c0-1.9-2.6-3.8-5.5-3.8z"/></svg><span>Team Members</span></div>
            <div class="nt-tree__grp">SITES</div><div class="nt-tree__item">${esc((cache.sites[0] || {}).name || "Site 1")}</div>
            <div class="nt-tree__grp">Departments</div>${nt.depts.map(d => `<div class="nt-tree__item">${esc(d)}</div>`).join("") || `<div class="nt-tree__item hint">none selected</div>`}
            <div class="nt-tree__grp">Roles</div>${nt.roles.map(r => `<div class="nt-tree__item">${esc(r)}</div>`).join("") || `<div class="nt-tree__item hint">none selected</div>`}
            <div class="nt-tree__grp">Members</div>${nt.members.map(m => `<div class="nt-tree__item">${esc(m)}</div>`).join("") || `<div class="nt-tree__item hint">none selected</div>`}
          </div>
        </section>
        <section class="nt-pane nt-pane--cat">
          <div class="search" style="visibility:hidden;">${svgSearch}<input></div>
          <div class="listcard" style="margin-top:14px;">
            ${["department", "role", "member"].map(cN => `<div class="listcard__row nt-cat ${nt.cat === cN ? "is-sel" : ""}" data-ntcat="${cN}"><span class="listcard__name">${cN[0].toUpperCase() + cN.slice(1)}</span></div>`).join("")}
          </div>
        </section>
        <section class="nt-pane">
          <div class="search">${svgSearch}<input id="ntSearch" placeholder="Search" value="${esc(nt.search)}"><button class="clear" id="ntSearchClear">&times;</button></div>
          <div class="listcard" style="margin-top:14px;">${picker}</div>
        </section>
      </div>`;
  }

  function bindNewTeam() {
    const nt = state.newTeam;
    const sync = () => { nt.name = stage.querySelector("#ntName").value; nt.desc = stage.querySelector("#ntDesc").value; const s = stage.querySelector("#ntSearch"); if (s) nt.search = s.value; };
    stage.querySelectorAll("[data-nttgl]").forEach(b => b.onclick = () => { sync(); nt[b.dataset.nttgl] = !nt[b.dataset.nttgl]; render(); });
    stage.querySelectorAll("[data-ntcat]").forEach(r => r.onclick = () => { sync(); nt.cat = r.dataset.ntcat; render(); });
    stage.querySelectorAll("[data-ntpick]").forEach(r => r.onclick = () => {
      sync(); const v = r.dataset.ntpick;
      const list = nt.cat === "department" ? nt.depts : nt.cat === "role" ? nt.roles : nt.members;
      const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else list.push(v);
      render();
    });
    const search = stage.querySelector("#ntSearch");
    if (search) search.oninput = () => { sync(); render(); const s2 = stage.querySelector("#ntSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); };
    const clr = stage.querySelector("#ntSearchClear"); if (clr) clr.onclick = () => { sync(); nt.search = ""; render(); };
    stage.querySelector("#ntSave").onclick = async () => {
      sync();
      await API.createTeam({ name: nt.name, description: nt.desc, enabled: nt.enable,
        ms_enabled: nt.ms, departments: nt.depts, roles: nt.roles, members: nt.members });
      state.teamsSub = "list"; render(); toast(`Team "${nt.name}" saved`);
    };
  }

  function teamsView() {
    if (state.teamsSub === "new") return newTeamView();
    const teams = state.teamsTab === "created" ? cache.teams : cache.teams.slice(0, 3);
    return `
      <div class="sechead">${secheadIconTeams}
        <div class="sechead__row"><div class="sechead__title">Teams</div></div>
        <div class="sechead__copy"><div class="sechead__lead">Create and configure your Teams.</div>
          <div class="sechead__desc">Based off of a combination of users and roles, Teams can be added as distribution groups for messages. These Teams can be toggled on / off and be enabled within Microsoft Teams through configuration. View the Teams dynamically created in Microsoft Teams and their audit trail.</div></div>
      </div>
      <div class="toolbar">
        <div class="search">${svgSearch}<input placeholder="Search" id="teamSearch"></div>
        <button class="toolbar__btn" title="Clear">&times;</button>
        <div class="toolbar__divider"></div>
        <button class="toolbar__btn" title="Filter"><svg viewBox="0 0 24 24" style="width:19px;height:19px;fill:#2b2c31;"><path d="M3 5h18l-7 8v5l-4 2v-7L3 5z"/></svg></button>
        <button class="iconbtn--add" title="New team">+</button>
      </div>
      <div class="teams-wrap">
        <div class="tabs tabs--teams">
          <button class="tab ${state.teamsTab === "created" ? "is-active" : ""}" data-ttab="created">Created Teams</button>
          <button class="tab ${state.teamsTab === "dynamic" ? "is-active" : ""}" data-ttab="dynamic">Dynamic Teams</button>
        </div>
        <div class="cardgrid" id="teamGrid">
          ${teams.map(t => `
            <div class="rcard">
              <div class="rcard__top"><span class="rcard__name">${esc(t.name)}</span><button class="rcard__edit">Edit</button></div>
              <div class="rcard__desc">${esc(t.description)}</div>
              <div class="rcard__foot">
                <span class="rcard__count">${t.roles}</span><span class="badge badge--role">${svgRoleBadge}</span>
                <span class="rcard__count" style="margin-left:10px;">${t.users}</span><span class="badge badge--user">${svgUserBadge}</span>
                <span class="spacer"></span>
                <span class="enabled">${t.enabled ? "Enabled" : "Disabled"} ${check(t.enabled)}</span>
              </div>
            </div>`).join("") || `<div class="hint" style="padding:20px;">No teams yet.</div>`}
        </div>
      </div>`;
  }

  function bindTeams() {
    if (state.teamsSub === "new") { bindNewTeam(); return; }
    stage.querySelector(".iconbtn--add").addEventListener("click", () => { state.teamsSub = "new"; render(); });
    stage.querySelectorAll("[data-ttab]").forEach(b => b.addEventListener("click", () => { state.teamsTab = b.dataset.ttab; render(); }));
    stage.querySelector("#teamSearch").addEventListener("input", e => {
      const q = e.target.value.toLowerCase();
      stage.querySelectorAll("#teamGrid .rcard").forEach(c => c.style.display = c.textContent.toLowerCase().includes(q) ? "" : "none");
    });
  }

  /* ==================== MESSAGING ==================== */
  function messagingView() {
    return `
      <div class="sechead">${secheadIconMsg}
        <div class="sechead__row"><div class="sechead__title">Messaging</div></div>
        <div class="sechead__copy"><div class="sechead__lead">Create and configure messages.</div>
          <div class="sechead__desc">Manage and configure the messages to be delivered to all of the organization's Teams.</div></div>
      </div>
      <div class="msg-layout">
        <aside class="msg-side">
          <div class="msg-side__head"><div class="msg-side__plus"></div><div class="msg-side__title">New<br>Message</div></div>
          <div class="field"><div class="field__label">Name</div><input type="text" id="msgName" value="COVID-19 Labs Alert"></div>
          <div class="field"><div class="field__label">Description:</div><textarea id="msgDesc" rows="6">Critical lab-result alert for COVID-19 PCR results. Routes to the MICU team with escalating outreach until acknowledged.</textarea></div>
          <div class="field"><div class="field__label">Message settings:</div>
            <div class="settings-card">
              <div class="setting"><span class="setting__label">Purge Messages</span>${check(true)}</div>
              <div class="setting setting--sub"><span class="setting__label">How often?</span><span class="chip"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></svg><select id="msgPurge"><option>3 Days</option><option>7 Days</option><option>30 Days</option></select></span></div>
              <div class="setting setting--sub"><span class="setting__label">Prioritization</span><span class="chip"><select id="msgPrio"><option>Urgent</option><option>High</option><option>Routine</option></select></span></div>
            </div></div>
        </aside>
        <section class="msg-main">
          <div class="tabs tabs--msg">
            <button class="tab ${state.msgTab === "configure" ? "is-active" : ""}" data-mtab="configure">Configure Message</button>
            <button class="tab ${state.msgTab === "history" ? "is-active" : ""}" data-mtab="history">Message History</button>
          </div>
          ${state.msgTab === "configure" ? configureFlow() : `<div id="histMount" class="flow"><div class="hint" style="padding:20px;">Loading history&hellip;</div></div>`}
        </section>
      </div>`;
  }

  function configureFlow() {
    return `
      <div class="flow">
        <div class="flowcard">
          <div class="flowcard__title">Choose Triggers</div>
          <div>${state.triggers.map(t => `<span class="trigger-tag">${esc(t)}<button data-untrigger="${esc(t)}">&times;</button></span>`).join("")}</div>
          <div class="trigger-box">
            <button class="trigger-btn" id="trigBtn">Select Trigger Type</button>
            ${state.triggerOpen ? `<div class="trigger-pop"><div class="search">${svgSearch}<input placeholder="Search.." id="trigSearch"></div>
              ${STATIC.triggerTypes.map(t => `<button class="trigger-opt" data-trigger="${t.label}">${triggerIcon(t.key)}<span>${t.label}</span></button>`).join("")}</div>` : ""}
          </div>
          <button class="btn-cta" id="trigContinue" ${state.triggers.length ? "" : "disabled"}>Continue</button>
        </div>
        ${flowArrow()}
        <div class="flowcard flowcard--collapsed"><div class="flowcard__title">Configure Message</div></div>
        ${flowArrow()}
        <div class="flowcard">
          <div class="flowcard__title" style="margin-bottom:6px;">Assign Outreach</div>
          <div class="esc-head" style="margin-top:14px;">
            <div><div class="flowcard__title" style="font-size:17px;">Escalation Prioritization</div>
              <div class="esc-q">Does this message contain a heirarchy of outreach escalation based off the Teams you selected?</div></div>
            <div class="yn"><button class="yn__btn ${state.escalation ? "is-on" : ""}" data-esc="1">Yes</button><button class="yn__btn ${!state.escalation ? "is-on" : ""}" data-esc="0">No</button></div>
          </div>
          ${state.escalation ? `
            <div class="esc-label">Select Team</div>
            <div class="select select--team"><select id="escTeam"><option>MICU</option>${cache.teams.map(t => `<option>${esc(t.name)}</option>`).join("")}</select></div>
            <div class="esc-grid">
              ${state.escRows.map((r, i) => `
                <div class="esc-row">
                  <div><div class="esc-label">Select ${i === 0 ? "First " : ""}Role For Outreach</div>
                    <div class="select"><select data-escrole="${i}">${escRoleOptions(r.role)}</select></div></div>
                  <div><div class="esc-label">How many times for outreach?</div>
                    <div class="select"><select data-esctimes="${i}">${[1, 2, 3, 4, 5].map(n => `<option ${n === r.times ? "selected" : ""}>${n}</option>`).join("")}</select></div></div>
                  <div><div class="esc-label">Time between each outreach?</div>
                    <span class="chip chip--time"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg><select data-escgap="${i}">${STATIC.intervals.map(x => `<option ${x === r.gap ? "selected" : ""}>${x}</option>`).join("")}</select></span></div>
                  <button class="esc-remove" data-escdel="${i}" title="Remove step">&times;</button>
                </div>`).join("")}
            </div>
            <div class="esc-add-wrap"><button class="iconbtn--add" id="escAdd" title="Add escalation step">+</button></div>
            <button class="btn-cta" id="escFinish">Finish Configuration</button>` : `<button class="btn-cta" id="escFinish" style="margin-top:18px;">Finish Configuration</button>`}
        </div>
      </div>`;
  }

  function escRoleOptions(sel) {
    const roleNames = [...new Set([].concat(...Object.values(cache.roles).map(rs => rs.map(r => r.name))))];
    const opts = roleNames.length ? roleNames : ["MICU Fellow", "MICU Resident", "MICU Attending", "Charge RN - MICU"];
    if (!opts.includes(sel)) opts.unshift(sel);
    return opts.map(x => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");
  }

  async function mountHistory() {
    const mount = stage.querySelector("#histMount"); if (!mount) return;
    const [escs, hist] = await Promise.all([API.escalations(), API.history()]);
    mount.innerHTML = `
      <div class="flowcard" style="margin-bottom:22px;">
        <div class="flowcard__title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>Live Escalations</span>
          <span style="display:flex;gap:10px;align-items:center;">
            <select id="fireDept" class="fire-dept">${cache.departments.map(d => `<option ${d.name === state.fireDept ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select>
            <button class="btn-fire" id="fireTrigger">Fire Labs trigger</button>
          </span>
        </div>
        <div class="hint" style="margin-bottom:10px;">A trigger event starts a real escalation run through the message's ladder. Outreach is recorded; delivery is fail-closed unless a channel is connected.</div>
        ${escs.length ? escs.map(e => `
          <div class="esc-item">
            <div class="esc-item__main">
              <div><span class="esc-item__name">${esc(e.message_name)}</span> <span class="esc-status esc-status--${e.status}">${e.status}</span></div>
              <div class="hint">${esc(e.trigger_type)} &middot; ${esc(e.patient_ref)} &middot; step ${e.current_step} &middot; ${e.outreach_count} outreach${e.acknowledged_by ? " &middot; ack by " + esc(e.acknowledged_by) : ""}</div>
            </div>
            ${e.status === "running" ? `<button class="btn-ack" data-ack="${e.id}">Acknowledge</button>` : `<span class="esc-done">${e.status === "acknowledged" ? "✓" : "—"}</span>`}
          </div>`).join("") : `<div class="hint" style="padding:8px 0;">No escalations yet — fire a trigger to start one.</div>`}
      </div>
      <div class="flowcard">
        <div class="flowcard__title">Outreach Audit Trail</div>
        ${hist.length ? hist.map(h => `
          <div class="setting"><div><div style="font-weight:600;">${esc(h.message_name)} &middot; ${esc(h.role)}${h.attempt ? " · outreach " + h.attempt : ""}</div>
            <div class="hint">${esc(h.target_user || "—")} &middot; <span class="hstat hstat--${h.status}">${esc(h.status)}</span> &middot; ${esc(h.detail)}</div></div>
            <span class="hint">${new Date(h.at * 1000).toLocaleTimeString()}</span></div>`).join("") : `<div class="hint" style="padding:8px 0;">No outreach recorded yet.</div>`}
      </div>`;
    mount.querySelector("#fireDept").onchange = e => state.fireDept = e.target.value;
    mount.querySelector("#fireTrigger").onclick = async () => {
      await API.trigger({ type: "Labs", patient_ref: "MRN " + Math.floor(1000 + Math.random() * 9000), site_id: (cache.sites[0] || {}).id, department: state.fireDept });
      toast("Labs trigger fired — escalation started"); setTimeout(mountHistory, 600);
    };
    mount.querySelectorAll("[data-ack]").forEach(b => b.onclick = async () => { await API.ack(b.dataset.ack, "clinician (console)"); toast("Acknowledged"); setTimeout(mountHistory, 400); });
  }

  const flowArrow = () => `<div class="flow__arrow"><svg viewBox="0 0 20 74"><line x1="10" y1="0" x2="10" y2="58" stroke="#17181c" stroke-width="2"/><path d="M2 56l8 14 8-14z" fill="#17181c"/></svg></div>`;

  function triggerIcon(key) {
    const p = {
      labs: `<path d="M9 3h6M10 3v6l-5 9a2.4 2.4 0 0 0 2.1 3.6h9.8A2.4 2.4 0 0 0 19 18l-5-9V3" fill="none" stroke="#3d3f45" stroke-width="1.8"/>`,
      scheduling: `<circle cx="9" cy="8" r="3.4"/><path d="M9 13c-3.4 0-6.5 1.7-6.5 3.8V19H14v-2.2C14 14.7 12.4 13 9 13z"/><path d="M16 6v6M13 9h6" stroke="#3d3f45" stroke-width="1.8" fill="none"/>`,
      admission: `<rect x="5" y="3" width="14" height="18" fill="none" stroke="#3d3f45" stroke-width="1.8"/><path d="M9 7h2v2H9zM13 7h2v2h-2zM9 11h2v2H9zM13 11h2v2h-2zM11 17h2v4h-2z"/>`,
      discharge: `<path d="M4 12l8-8 8 8" fill="none" stroke="#3d3f45" stroke-width="1.9"/><path d="M6 11v9h5v-5h2v5h5v-9" fill="none" stroke="#3d3f45" stroke-width="1.9"/>`,
    };
    return `<svg viewBox="0 0 24 24">${p[key] || ""}</svg>`;
  }

  function bindMessaging() {
    stage.querySelectorAll("[data-mtab]").forEach(b => b.addEventListener("click", () => { state.msgTab = b.dataset.mtab; render(); }));
    if (state.msgTab === "history") { mountHistory(); return; }
    const tb = stage.querySelector("#trigBtn"); if (tb) tb.addEventListener("click", () => { state.triggerOpen = !state.triggerOpen; render(); });
    stage.querySelectorAll("[data-trigger]").forEach(b => b.addEventListener("click", () => { if (!state.triggers.includes(b.dataset.trigger)) state.triggers.push(b.dataset.trigger); state.triggerOpen = false; render(); }));
    stage.querySelectorAll("[data-untrigger]").forEach(b => b.addEventListener("click", () => { state.triggers = state.triggers.filter(t => t !== b.dataset.untrigger); render(); }));
    const cont = stage.querySelector("#trigContinue"); if (cont) cont.addEventListener("click", () => toast(`Triggers saved: ${state.triggers.join(", ")}`));
    stage.querySelectorAll("[data-esc]").forEach(b => b.addEventListener("click", () => { state.escalation = b.dataset.esc === "1"; render(); }));
    stage.querySelectorAll("[data-escrole]").forEach(s => s.addEventListener("change", () => state.escRows[+s.dataset.escrole].role = s.value));
    stage.querySelectorAll("[data-esctimes]").forEach(s => s.addEventListener("change", () => state.escRows[+s.dataset.esctimes].times = +s.value));
    stage.querySelectorAll("[data-escgap]").forEach(s => s.addEventListener("change", () => state.escRows[+s.dataset.escgap].gap = s.value));
    stage.querySelectorAll("[data-escdel]").forEach(b => b.addEventListener("click", () => { state.escRows.splice(+b.dataset.escdel, 1); render(); }));
    const add = stage.querySelector("#escAdd"); if (add) add.addEventListener("click", () => { state.escRows.push({ role: "MICU Fellow", times: 1, gap: "15 Minutes" }); render(); });
    const fin = stage.querySelector("#escFinish"); if (fin) fin.addEventListener("click", saveMessage);
  }

  async function saveMessage() {
    const gapMin = g => parseInt(g, 10) || 15;
    const steps = state.escalation ? state.escRows.map(r => ({ role: r.role, times: r.times, gap_minutes: gapMin(r.gap) })) : [];
    const name = stage.querySelector("#msgName").value;
    await API.createMessage({
      name, description: stage.querySelector("#msgDesc").value,
      priority: stage.querySelector("#msgPrio").value,
      purge_enabled: true, purge_days: gapMin(stage.querySelector("#msgPurge").value),
      enabled: true, triggers: state.triggers.length ? state.triggers : ["Labs"], steps,
    });
    await refreshMessages();
    toast(`Message "${name}" saved with ${steps.length}-step ladder`);
  }

  /* ---------- data refresh ---------- */
  async function refreshCore() {
    [cache.sites, cache.departments, cache.users] = await Promise.all([API.sites(), API.departments(), API.users()]);
  }
  async function refreshTeams() { cache.teams = await API.teams(); }
  async function refreshMessages() { cache.messages = await API.messages(); }

  /* ---------- render ---------- */
  async function render() {
    document.querySelectorAll(".rail__item").forEach(b => b.classList.toggle("is-active", b.dataset.view === state.view));
    if (state.view === "roles") {
      const roles = await loadRoles();
      stage.innerHTML = rolesView(roles); bindRoles();
    } else if (state.view === "teams") {
      await refreshTeams(); stage.innerHTML = teamsView(); bindTeams();
    } else {
      await Promise.all([refreshTeams(), refreshMessages()]);
      stage.innerHTML = messagingView(); bindMessaging();
    }
  }

  async function boot() {
    stage.innerHTML = `<div class="hint" style="padding:40px;">Connecting to 1VE backend&hellip;</div>`;
    try { await refreshCore(); }
    catch (e) { stage.innerHTML = `<div class="hint" style="padding:40px;">Backend unreachable (${esc(e.message)}). Start it with <code>uvicorn backend.app.main:app</code>.</div>`; return; }
    if (hashParts[1] === "trigger") state.triggerOpen = true;
    if (hashParts[1] === "new") state.teamsSub = "new";
    if (hashParts[1] === "history") state.msgTab = "history";
    // For the guided empty state, preselect nothing. Deep-links may set scope:
    if (hashParts[0] === "roles" && hashParts[1] === "micu") { state.site = "site_1"; state.dept = "MICU"; }
    await render();
    if (hashParts[1] === "modal") { state.site = state.site || "site_1"; state.dept = state.dept || "MICU"; await render(); openNewRole(); }
  }
  boot();
})();
