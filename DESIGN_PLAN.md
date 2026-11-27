# AI Persona-Based UX Testing Agent — Design Plan

## Judging Criteria (actual rubric)

| Criterion | Weight |
|---|---|
| AI Awareness & Technical Clarity | **30%** |
| Functionality & UI/UX Completeness | 25% |
| Innovation, Creativity & Business Impact | 25% |
| Presentation & Communication | 20% |

**Implication**: AI sophistication scores highest. Persona perception, prompt engineering, observation-action loop explanation — main event, not bonus.

---

## Decisions Locked

| Decision | Choice |
|---|---|
| Team size | 2 devs + 2 testers |
| Target app | Sauce Demo (saucedemo.com) — no custom demo app |
| Browser automation | browser-use package (Playwright under hood) |
| Orchestration | LangGraph — sequential graph, one agent per persona |
| LLM | Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`, free tier 15 RPM / 500 RPD). Full Flash models are 5 RPM / 20 RPD free — too few for a 3-persona run; switch back to Flash if billing is enabled |
| Personas | First-time user, low-vision user, impatient power user |
| Journey | Full login → browse → add to cart → checkout |
| Persona strategy | System prompt + behavioral rules (B). Upgrade to code constraints (C) if B insufficient |
| Dashboard | React (Vite + Tailwind) + FastAPI backend |
| Live updates | SSE (Server-Sent Events) from FastAPI |
| Dashboard design tool | impeccable (critique/audit/polish) |
| Data storage | Folder-based: `runs/<run_id>/` with JSON + screenshots |
| Findings schema | Minimal: `{step, screenshot, issue, severity, persona}` — extend if needed |
| Report aggregation | Code-merge + LLM synthesis |
| Dashboard layout | Single page: live progress + findings table + screenshot gallery |
| Entry point | URL input + "Start Test" button (Sauce Demo as default value) |
| Stuck detection | Max 30 steps + 5 min timeout per persona. "Abandoned" = valid finding |
| Screenshot strategy | Key moments only (page loads, form submissions, errors, completion) |
| taste/impeccable/hallmark | Dashboard design only — not part of agent pipeline |

---

## Concerns (ranked by kill-risk)

### 1. Scope is 2-week project, not 12-hour hackathon
Ruthlessly cut. See Critical Cuts section.

### 2. browser-use + Gemini Flash navigation is fragile
One persona journey = 8-10 LLM calls = 30-90 seconds. Pre-cache everything, live demo only on short 3-step sub-journey.

### 3. Free-tier Gemini rate limits during demo
Pre-cached runs as primary demo path. Live run is opener, cached replay is proof.

### 4. React + FastAPI takes longer than Streamlit
Trade-off accepted: higher polish for "Functionality & UI/UX" (25%) criterion. Team has strong React experience. Offset by single-page layout.

### 5. browser-use v1.0 is recent (Nov 2026)
RC quality, possible rough edges. Must explicitly pass Gemini LLM — `llm=None` defaults to Browser Use Cloud. Max steps dropped from 500 to 100 in v1.0.

### 6. Integration risk at hour 8-10
Agent output format must match dashboard expectations. Dev 1 and Dev 2 must agree on JSON schema in hour 1 before splitting.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                 Sauce Demo (saucedemo.com)                   │
│           External target app — no setup needed              │
└──────────────────────┬──────────────────────────────────────┘
                       │
            browser-use navigates
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                  Agent Pipeline (Dev 1)                       │
│                                                              │
│  LangGraph Sequential Graph                                  │
│  ┌─────────────────────────────────────────────┐             │
│  │  For each persona in [first-time, low-vision, power]:     │
│  │                                                           │
│  │  1. Load persona system prompt + behavioral rules         │
│  │  2. browser-use Agent(task, llm=Gemini Flash)             │
│  │     - Navigates Sauce Demo as persona                     │
│  │     - Screenshots at key moments                          │
│  │     - Records steps, decisions, friction                  │
│  │  3. Collect findings per persona                          │
│  │  4. Save to runs/<run_id>/persona_<name>.json             │
│  └─────────────────────────────────────────────┘             │
│                        │                                     │
│  Report Node           │                                     │
│  ┌─────────────────────▼───────────────────────┐             │
│  │  Code-merge: deduplicate, sort by severity   │            │
│  │  LLM synthesis: cross-persona narrative      │            │
│  │  Output: runs/<run_id>/report.json           │            │
│  └─────────────────────────────────────────────┘             │
│                        │                                     │
│  SSE events pushed to FastAPI throughout                     │
└──────────────────────┬──────────────────────────────────────┘
                       │
              FastAPI SSE stream
                       │
┌──────────────────────▼──────────────────────────────────────┐
│               FastAPI Backend (Dev 1 + Dev 2)                │
│                                                              │
│  POST /api/runs/start     — trigger new test run             │
│  GET  /api/runs/stream    — SSE: live progress events        │
│  GET  /api/runs           — list completed runs              │
│  GET  /api/runs/<id>      — full run data + findings         │
│  GET  /api/screenshots/<path> — serve screenshot files       │
└──────────────────────┬──────────────────────────────────────┘
                       │
              SSE + REST fetch
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                React Dashboard (Dev 2)                        │
│                                                              │
│  Single page, three sections:                                │
│                                                              │
│  ┌─────────────────────────────────────────────┐             │
│  │  URL Input + "Start Test" button             │            │
│  │  (default: saucedemo.com)                    │            │
│  └─────────────────────────────────────────────┘             │
│  ┌─────────────────────────────────────────────┐             │
│  │  Live Progress Feed (SSE-powered)            │            │
│  │  - Current persona + step                    │            │
│  │  - Action being taken                        │            │
│  │  - Screenshot thumbnails appearing live      │            │
│  └─────────────────────────────────────────────┘             │
│  ┌─────────────────────────────────────────────┐             │
│  │  Findings Table                              │            │
│  │  - Severity-sorted                           │            │
│  │  - Expandable: screenshot + explanation      │            │
│  │  - Persona tags showing who found it         │            │
│  └─────────────────────────────────────────────┘             │
│  ┌─────────────────────────────────────────────┐             │
│  │  Screenshot Gallery                          │            │
│  │  - Per-persona step-by-step replay           │            │
│  │  - Click to expand                           │            │
│  └─────────────────────────────────────────────┘             │
└─────────────────────────────────────────────────────────────┘
```

---

## Data Schema (agree in hour 1)

### SSE Event Types

```json
{"event": "run_started", "run_id": "...", "url": "...", "personas": [...]}
{"event": "persona_started", "run_id": "...", "persona": "first-time"}
{"event": "step", "run_id": "...", "persona": "...", "step_num": 3, "action": "click 'Add to Cart'", "thought": "This button seems obvious", "screenshot": "path/to/img.png"}
{"event": "persona_complete", "run_id": "...", "persona": "...", "completed": true, "steps_taken": 8}
{"event": "finding", "run_id": "...", "finding": {...}}
{"event": "run_complete", "run_id": "...", "summary": {...}}
```

### Finding Object

```json
{
  "id": "f-001",
  "step": 5,
  "screenshot": "runs/run_001/screenshots/first-time_step5.png",
  "issue": "Checkout button has 2.1:1 contrast ratio, fails WCAG AA",
  "severity": "high",
  "persona": "low-vision",
  "category": "accessibility"
}
```

### Run Folder Structure

```
runs/
  run_001/
    meta.json              # run config (url, personas, timestamps)
    persona_first-time.json  # full step log
    persona_low-vision.json
    persona_power-user.json
    report.json            # merged + synthesized findings
    screenshots/
      first-time_step1.png
      first-time_step3.png
      low-vision_step1.png
      ...
```

---

## Persona Definitions

### First-Time User
**Goal**: Complete a purchase for the first time
**Traits**: Reads all text carefully, hesitates before clicking unfamiliar elements, expects clear labels and guidance, looks for help text, confused by jargon
**Behavioral rules**:
- Read all visible text before acting
- Hover over buttons before clicking
- If a label is unclear, express confusion and try to guess
- Expect confirmation after each major action
- Abandon if stuck for more than 3 consecutive confusing steps

### Low-Vision User
**Goal**: Complete a purchase using limited vision
**Traits**: Cannot read text smaller than 16px, relies on high contrast, uses tab navigation frequently, needs clear focus indicators, struggles with icon-only buttons
**Behavioral rules**:
- Ignore text below 14px unless it's a link/button
- Flag any element with contrast ratio below 4.5:1
- Attempt keyboard navigation (Tab) before mouse clicks
- If focus indicator is invisible, report it
- Struggle with icon-only buttons that lack aria-labels

### Impatient Power User
**Goal**: Complete a purchase as fast as possible
**Traits**: Skips help text, uses keyboard shortcuts, expects autofill, frustrated by unnecessary steps, wants minimal clicks to goal
**Behavioral rules**:
- Skip any instructional/help text
- Look for keyboard shortcuts first
- Express frustration at multi-step processes that could be single-step
- Abandon if more than 2 unnecessary steps detected
- Flag redundant form fields or confirmation screens

---

## Phased Plan (12 Hours)

### Phase 0: Foundation (Hours 0-2)

**Dev 1 (Agent Pipeline)**:
| Task | Output |
|---|---|
| Python environment: `pip install browser-use langgraph langchain-google-genai playwright` | Dependencies |
| `playwright install` | Browser ready |
| `.env` with `GOOGLE_API_KEY` — **test Gemini call** | Confirmed access |
| Minimal browser-use test: navigate Sauce Demo, take screenshot | Proof of life |
| **Agree on JSON schema with Dev 2** | Contract locked |

**Dev 2 (Dashboard)**:
| Task | Output |
|---|---|
| React scaffold: `npm create vite@latest` + Tailwind setup | Frontend skeleton |
| FastAPI scaffold: basic server with SSE endpoint | Backend skeleton |
| Mock SSE stream sending fake events | Dashboard can render before agent exists |
| **Agree on JSON schema with Dev 1** | Contract locked |

**Gate: browser-use navigates Sauce Demo. React renders mock SSE events. Schema agreed.**

---

### Phase 1: Core Loop (Hours 2-5)

**Dev 1 — Get one persona through full journey**:
| Task | Priority | Output |
|---|---|---|
| First-time user persona prompt (system prompt + behavioral rules) | P0 | Persona definition |
| browser-use Agent with persona prompt, navigate login → checkout | P0 | End-to-end journey |
| Capture screenshots at key moments, save to `runs/` folder | P0 | Screenshot files |
| Step log: record each action, thought, screenshot path | P0 | `persona_first-time.json` |
| SSE event emission at each step | P0 | Live updates flowing |
| Max 30 steps + 5 min timeout | P0 | Safety net |

**Dev 2 — Dashboard against mock/live SSE**:
| Task | Priority | Output |
|---|---|---|
| Design pass with impeccable (`init` → PRODUCT.md, then build) + hallmark app-screen floor/sloplint; taste for any landing/slide visuals | P0 | Dashboard looks designed, not generated |
| URL input + Start button (fires POST to FastAPI) | P0 | Entry point |
| Live progress section: render SSE step events, show persona + action + thought | P0 | Real-time feed |
| Screenshot thumbnails appearing as events arrive | P0 | Visual feedback |
| Findings table: severity-sorted, expandable rows | P0 | Report view |

**Gate: First-time user persona completes Sauce Demo checkout. Dashboard shows live progress.**

---

### Phase 2: All Personas + Findings (Hours 5-7)

**Dev 1 — Expand to 3 personas + report generation**:
| Task | Priority | Output |
|---|---|---|
| Low-vision persona prompt + behavioral rules | P0 | Second persona |
| Power user persona prompt + behavioral rules | P0 | Third persona |
| LangGraph sequential graph: run 3 personas in sequence | P0 | Orchestrated pipeline |
| Findings extraction: LLM analyzes step logs for friction/accessibility issues | P0 | Raw findings per persona |
| Report node: code-merge + LLM synthesis across personas | P0 | `report.json` |
| Save complete run to `runs/<run_id>/` | P0 | Persistent results |

**Dev 2 — Dashboard data integration**:
| Task | Priority | Output |
|---|---|---|
| Connect to real FastAPI SSE (swap mock) | P0 | Live data flowing |
| Screenshot gallery: per-persona step-by-step replay | P0 | Visual replay |
| Persona tabs/filters on findings table | P1 | Filter by persona |
| Severity color coding (critical=red, high=orange, medium=yellow, low=blue) | P1 | Visual hierarchy |

**Gate: 3 personas produce different findings. Dashboard shows real run data with screenshots.**

---

### Phase 3: Integration + Polish (Hours 7-9)

| Task | Owner | Output |
|---|---|---|
| Cache full 3-persona run as demo fallback | Dev 1 | Demo safety net |
| Tune persona prompts based on tester feedback | Dev 1 | Better findings |
| Test live 3-step sub-journey (login → browse → add to cart) for live demo | Dev 1 | Live demo ready |
| impeccable audit on dashboard | Dev 2 | Design polish |
| Loading states, error handling, empty states | Dev 2 | Polished UX |
| Cross-persona finding dedup highlighting ("3/3 personas struggled with X") | Dev 2 | Consensus insight |
| Architecture diagram for slides | Dev 2 | 30% criterion visual |

**Gate: Everything works end-to-end. Cached fallback ready. Dashboard polished.**

---

### Phase 4: Polish + Demo Prep (Hours 9-12)

| Task | Owner | Output |
|---|---|---|
| Pre-run all scenarios, verify cached data loads cleanly | Dev 1 | Safety net |
| Record backup screen recording | Dev 1 | Insurance |
| Testers: validate 3 personas on Sauce Demo, file bugs | Testers | Quality check |
| Testers: validate dashboard rendering, edge cases | Testers | UI quality |
| Write 5-minute demo script | All | Narrative |
| Prepare slides: problem, architecture, results | Dev 2 | Presentation |
| Rehearse demo twice | All | Confidence |
| Test live 3-step run 3 times in a row | Dev 1 | Live demo confidence |

---

## Critical Cuts

| Spec Item | Why Skip |
|---|---|
| Custom demo app | Sauce Demo already exists, zero setup time |
| Planted bugs | Sauce Demo has real UX quirks — finding real issues is more impressive |
| Before/after comparison | Requires 2 target apps. Bonus if time. |
| Journey abandonment heatmap | Bonus. Single-page dashboard first. |
| Jira export | Bonus. CSV at most. |
| Multiple journeys | One journey done well > two half-broken |
| Code-level persona constraints (C) | Start with prompt-level (B). Upgrade only if B fails. |
| Annotated screenshots | Red-box overlays need image processing. Bonus. |
| Multi-page dashboard | Single page with sections. Routing is wasted time. |
| axe-core injection | browser-use + Gemini vision can spot accessibility issues via screenshots. Skip dedicated a11y engine. |

---

## Demo Script (5 minutes)

1. **Problem statement** (30s): "UX testing is manual, subjective, and expensive. We simulate real users with AI personas that perceive the page differently."
2. **Architecture diagram** (30s): Show pipeline. Emphasize persona prompts, browser-use vision, sequential graph. *(30% criterion visual)*
3. **Live 3-step run** (60s): First-time user navigates Sauce Demo: login → browse → add to cart. Thoughts appear live in dashboard. *(AI Awareness wow moment)*
4. **Cached full replay** (60s): Show full checkout journey for all 3 personas. Pause at friction point — low-vision user's quote: *"I can't tell if this is clickable."* *(Emotional hook)*
5. **Findings report** (60s): Severity-sorted table. Highlight cross-persona consensus finding. Show persona tags. *(Quantitative proof)*
6. **Persona comparison** (30s): Side-by-side: power user finished in 6 steps, first-timer took 12, low-vision abandoned at step 8. *(Behavioral diversity)*
7. **Close** (30s): "Three personas, real browser navigation, vision-based friction detection, live dashboard. Zero manual testing." *(USPs)*

---

## Tech Stack Summary

| Component | Technology |
|---|---|
| Target app | Sauce Demo (saucedemo.com) |
| Browser automation | browser-use v1.0 (Playwright) |
| LLM | Gemini 3.5 Flash-Lite (via browser-use `ChatGoogle`) |
| Orchestration | LangGraph (sequential graph) |
| Backend | FastAPI (Python) |
| Live updates | Server-Sent Events (SSE) |
| Frontend | React (Vite + Tailwind CSS) |
| Data storage | File-based: `runs/<run_id>/` JSON + screenshots |
| Design polish | impeccable (audit/critique) |
| Language | Python (agent + backend), TypeScript (dashboard) |

---

## Key Dependencies

```
# Python (agent + backend)
browser-use>=1.0.0
langgraph
langchain-google-genai
fastapi
uvicorn
sse-starlette
playwright

# Node (dashboard)
react
vite
tailwindcss
```
