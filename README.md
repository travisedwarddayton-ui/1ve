# 1VE — 1Virtual Experience admin UI

Rebuild of the Andor Health virtual-care collaboration platform admin console,
styled after the product screenshots in the "Andor Health OH Slides" deck
(extracted at `~/andor-dbc/slides/ppt/media/`, slides 64–77).

Dependency-free static SPA — no build step.

```
index.html       shell: top bar (ANDOR brand), left icon rail, stage
css/style.css    design tokens + all component styles (palette in header comment)
js/data.js       mock data (sites, departments, roles, users, teams, triggers)
js/app.js        views + interactions (hash-routed)
```

Run: `python3 -m http.server 8112` in this directory → http://localhost:8112

Routes (also used by headless screenshot checks):
- `#roles` — Sites → Departments → Roles drill-down; Add opens the New Role modal
- `#roles/modal` — New Role modal open (test hook)
- `#teams` — Created/Dynamic Teams card grid
- `#messaging` — New Message panel + trigger → configure → outreach escalation flow
- `#messaging/trigger` — trigger dropdown open (test hook)

Design tokens (from the screenshots): brand teal `#19b8b0`, ink `#0d4f5c`,
roles blue `#2f7ee0`, teams orange `#f4791f`, messaging green `#5cb850`,
success `#6abf4b`, warn `#f4552e`, canvas `#f1f1f4`, chrome `#d9d9de`.

Reference checks live in `~/1ve-shots/` (headless Firefox,
`--profile ~/1ve-shots/ffprof`, snap-safe output paths under $HOME).
