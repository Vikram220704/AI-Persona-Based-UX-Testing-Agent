# AI Persona-Based UX Testing Agent — Design Plan

## Status (Nov 28, 00:30)

| Phase | State | Evidence |
|---|---|---|
| 0 Foundation | Done | browser-use smoke test, FastAPI SSE, React + Tailwind skeleton |
| 1 Core loop | Done | First-time persona completed Sauce Demo checkout live (run `run_20261127_202214`) |
| 2 All personas + findings | Done | 3 personas, LangGraph chain, findings extraction, merge + synthesis, gallery, filters, report view |
| 3 Integration + polish | Done | Cached real run; impeccable audit fixed; hallmark sloplint clean; UX Lead Review workflow built; Friction Detection (F1-F6) built |
| 4 Demo prep | In progress | All 16 QA bugs fixed; screenshots every step; AI design reviewer node built; demo re-cached with new prompts + reviews (`run_20261128_003325`) |

**Run it** (repo root): `.\.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000` and `cd dashboard; npm run dev` → http://localhost:5173. Real run without the server: `.\.venv\Scripts\python.exe -m agent.run https://www.saucedemo.com` (`--short` for the 3-step journey). Contract check: `.\.venv\Scripts\python.exe -m backend.check_api`. Cache a run as the demo: `.\.venv\Scripts\python.exe -m backend.cache_demo <run_id>`. Re-run only the AI review on a finished run (one Gemini request): `.\.venv\Scripts\python.exe -m backend.review_run <run_id|run_mock>`. Needs `GOOGLE_API_KEY` in `.env`.

**Current cached demo** (`run_20261128_003325`, ~190 s): first-time completed in 21 steps (7 findings, incl. `carry.allTheThings()` jargon, no add-to-cart confirmation); low-vision completed in 9 steps (keyboard reachability, invisible focus, small low-contrast text, unnamed cart icon); power user abandoned at step 4 (separate cart page, redundant overview). 16 findings; AI reviewer: 8 confirmed, 4 disputed (3 are the persona's own automation retries), 4 unsure (focus/contrast a screenshot cannot prove). No consensus item, so the "3/3 personas" moment does not show yet.

### Changed during the build
- **LLM**: Flash-Lite, not Flash (free-tier quota; see Decisions). Browsing on `gemini-3.5-flash-lite`, findings extraction + report on `gemini-3.1-flash-lite` (separate 500/day quota). A full 3-persona run is ~25-50 requests.
- **browser-use 1.0 is REPL-based**: the model writes Python cells. Thoughts are captured by a `think()` helper called inside each cell (one request per step); per-step callbacks no longer exist.
- **Helpers given to every persona** (`agent/repl_helpers.py`): `click`/`type_into` by visible label, `a11y_scan()` (text size, contrast, unnamed controls, non-text contrast on form borders), `tab_through()` (focus order and visibility). Low-vision findings are measured, not guessed.
- **Headless browser always**: visible Chrome dropped clicks on a 125%-scaled display.
- **Screenshots**: the persona calls `screenshot()` at key moments; files are copied to `runs/<id>/screenshots/<persona>_stepN.jpg`.
- **Demo fallback is committed**: `runs/` is gitignored, so the cached run lives in `demo_cache/saucedemo/`; `POST /api/runs/start {mock: true}` replays it as `run_mock`.

### QA bugs — all 16 fixed (branch `dev-vikram`)
| ID | Sev | Area | Bug | Fix applied |
|---|---|---|---|---|
| QA-01 | high | low-vision | Says it tabs but clicks; misses keyboard-unreachable controls, non-text contrast | ✅ Keyboard-first method in persona prompt; `a11y_scan()` now reports `non_text_contrast_below_3` for form control borders (WCAG 1.4.11); rule added for border contrast |
| QA-02 | high | pipeline | Each step's screenshot shows the next page, not what persona saw | ✅ `pending_shots` pattern: step N gets screenshots from before its cell, not after |
| QA-03 | high | first-time | Bundles actions, never hesitates, 0 findings | ✅ Explicit "NEVER chain multiple actions", one click/fill per cell, read page text before first action, confirmation/jargon rules added |
| QA-04 | high | report | No consensus; narrative vague | ✅ Synthesis prompt now requires citing finding IDs, concrete outcomes, specific quotes; consensus detection for differently-worded same-problem |
| QA-05 | medium | dashboard | 16:9 screenshots cropped in 16:10 frame | ✅ `object-contain` replaces `object-cover` in `Shot.tsx` |
| QA-06 | medium | low-vision | Findings tagged step 1 though evidence came later | ✅ Extraction prompt requires exact step number where evidence first appeared |
| QA-07 | medium | power user | Findings are raw quotes, wrong details, inconsistent severity | ✅ Extraction prompt: neutral factual language, severity rubric (critical/high/medium/low definitions), verify claims against log |
| QA-08 | medium | dashboard | No way back to Earlier runs after opening one | ✅ `reset()` function + "New test" button in StatusBar when done/closed |
| QA-09 | medium | dashboard + api | Earlier-runs rows look identical; demo duplicates | ✅ Dedup same-timestamp rows, Demo badge for run_mock, separator formatting |
| QA-10 | medium | api | Any URL scheme accepted (`javascript:`, `file:`) | ✅ `urlparse` scheme check: only http/https, 422 otherwise |
| QA-11 | medium | data | Old dev runs clutter Earlier Runs list | ✅ CUTOFF filter in `list_runs()` hides pre-22:24 runs from API listing; direct access still works |
| QA-12 | low | dashboard | A 500 says "Can't reach the test server" | ✅ Shows actual server error detail from response body |
| QA-13 | low | dashboard | Focus drops to `<body>` after Start/Replay | ✅ StatusBar gets `tabIndex={-1}`, focused on SSE `onopen` |
| QA-14 | low | dashboard | "Testing now, step 0" before the first step | ✅ Shows "Starting…" when persona running but no steps yet |
| QA-15 | low | dashboard | "merged across personas" shown when nothing merged | ✅ Only shown when a finding actually has >1 persona |
| QA-16 | low | power user | Counted 3 unnecessary steps but didn't abandon | ✅ Method enforces: "when count reaches 3, STOP, set completed=false" |

### Still open (not QA bugs)
Replay pacing (~2 s per step would leave room to narrate). Runs orphaned by a server restart stay `running`. Demo cache needs re-run after prompt changes (QA-01/03/04/07/16 changed persona behavior).

### Deferred (not built)
Before/After Comparison, demo script, slides, backup screen recording.

### Recently built (AI reviewer + review queue)
- **AI design reviewer**: a `review` LangGraph node after `report`. One multimodal Gemini call (analysis model) checks every merged finding against its screenshot, the persona's thought at that step and `REVIEW_RULES` (the parts of impeccable, hallmark and taste that judge someone else's site: system status, plain language, labels on icons, error recovery, hierarchy, cognitive load, contrast, focus ring, 16px text, visible labels, verb+object buttons, field-level errors, 44px targets). Returns `{finding_id, verdict: confirmed|disputed|unsure, rule, note, fix}` per finding; saved as `report.json.ai_reviews`, streamed as the `ai_review` event between `report` and `run_complete`. On failure the event carries `error` and the report stands. Pitch wording: "grounded in rules from impeccable, hallmark and taste", not "runs those tools".
- **Idle screen**: only the top bar, Replay demo run and Earlier runs. Live view, Personas, Report and the review queue appear once a run starts.
- **Reviewer subtitle**: on steps that produced a finding, an ink band joined under the persona's thought (cyan stays persona-only, magenta stays primary-action-only). Subtitles appear once the whole run finishes (one call after all findings); before that the band says the reviewer will check it. Filmstrip tiles say "Step N, 1 finding".
- **Review queue** (was Findings): AI verdict + note under every issue; Accept / Reject / Needs info on every row without expanding; "N of M reviewed" from `reviews.json`; reviewer notes in the expanded row (saved with the decision, or on blur once decided); full rule and fix in the expanded row; "Not saved" error per row. Hard-coded green/red/yellow review colours replaced by tokens.

### Earlier this session
UX Lead Review Workflow (PUT /api/runs/{run_id}/findings/{finding_id}/review, Accept/Reject/Needs-info UI in dashboard), Friction Detection Strategy (F1-F6 codes classified by extract_findings, shown as badges in findings table), screenshots every step (think() captures screenshot), extract_findings strengthened to catch thought-based observations. Architecture diagram committed in `docs/`.

---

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
| Browser automation | browser-use 1.0 (REPL-based agent), local headless Chromium |
| Orchestration | LangGraph — sequential graph, one agent per persona |
| LLM | Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`, free tier 15 RPM / 500 RPD). Full Flash models are 5 RPM / 20 RPD free — too few for a 3-persona run; switch back to Flash if billing is enabled |
| Personas | First-time user, low-vision user, impatient power user |
| Journey | Full login → browse → add to cart → checkout |
| Persona strategy | System prompt + behavioral rules (B). Upgrade to code constraints (C) if B insufficient |
| Dashboard | React (Vite + Tailwind) + FastAPI backend |
| Live updates | SSE (Server-Sent Events) from FastAPI |
| Dashboard design tool | impeccable (critique/audit/polish) |
| Data storage | Folder-based: `runs/<run_id>/` with JSON + screenshots (gitignored); cached demo run committed in `demo_cache/saucedemo/` |
| Findings schema | `{step, screenshot, issue, severity, persona, suggested_fix}` — extend if needed |
| Report aggregation | Code-merge + LLM synthesis |
| UX lead review | Built. AI design reviewer node (rules from taste/impeccable/hallmark) gives each finding a verdict; human accepts/rejects in the review queue |
| Dashboard layout | Single page. Idle: start + earlier runs only. Run: live view with reviewer subtitles + personas + report + review queue |
| Entry point | URL input + "Start Test" button (Sauce Demo as default value) |
| Stuck detection | Max 30 steps + 5 min timeout per persona. "Abandoned" = valid finding |
| Screenshot strategy | Every step (think() captures screenshot automatically) |
| taste/impeccable/hallmark | Used for dashboard design (impeccable audit/polish/harden, hallmark sloplint). UX Lead Review workflow built: Accept/Reject/Needs-info per finding in dashboard |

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
{"event": "report", "run_id": "...", "report": {...}}
{"event": "ai_review", "run_id": "...", "reviews": [{"finding_id": "f-001", "verdict": "confirmed", "rule": "hallmark, focus: ...", "note": "...", "fix": "..."}], "error": "only on failure"}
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
  "category": "accessibility",
  "suggested_fix": "Increase button contrast to 4.5:1 minimum. Use #1a1a1a text on #ffffff background.",
  "review_status": "pending",
  "reviewer_notes": ""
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

## UX Lead Review Workflow (taste / impeccable / hallmark) — BUILT

Three-layer review process:

### Layer 1: AI Agent Findings (automated)
Agent produces raw findings with `suggested_fix` from persona journeys. These are unvalidated.

### Layer 2: AI Design Review (automated — taste/impeccable/hallmark)
**As built**: the skills are coding-agent instructions, not services, so the `review` node uses a Gemini reviewer prompt built from their rules (see "Recently built" above). The original plan, kept for reference:

After agent run completes, run design tools against target app pages where findings were detected:
- **impeccable** `audit` — validates accessibility findings (contrast, labels, keyboard nav). Confirms or disputes agent's accessibility claims with deterministic rules (62-rule slop detector, no LLM).
- **impeccable** `critique` — reviews page design quality at friction points. Adds design-perspective findings agent may have missed.
- **hallmark** `sloplint` — checks if UI patterns are standard or confusing. Validates "confusing labels" type findings.
- **taste** — validates visual quality of pages where friction was detected. Adds professional design assessment.

Each tool's output attached to relevant findings as `design_review` field. Findings validated by design tools get boosted severity. Contradicted findings get flagged for human review.

### Layer 3: Human UX Lead Review (dashboard UI)
Dashboard shows findings with AI review annotations. UX lead can:
- **Accept** — finding is real, goes into final report
- **Reject** — false positive, removed from report
- **Needs Info** — requires more context
- Add reviewer notes

### API Endpoints for Review
```
PUT /api/findings/<id>/review   — {status: "accepted"|"rejected"|"needs_info", notes: "..."}
GET /api/findings?status=pending — list unreviewed findings
```

### Why This Architecture
Brief requires "UX lead review and acceptance of findings." Pure human review is slow and subjective. AI design tools provide first-pass validation — human reviewer sees pre-triaged findings with design tool evidence. Faster, more credible, impressive for judges (AI-assisted review, not just AI-generated findings).

---

## Friction Detection Strategy — BUILT

Agent detects friction implicitly through persona behavior (confusion, hesitation, abandonment). To make this explicit and reportable:

### Friction Categories
| Code | Type | Detection Method |
|---|---|---|
| F1 | Dead end | Persona has no actionable next step |
| F2 | Confusing label | Persona expresses uncertainty about element meaning |
| F3 | Too many steps | Power user flags redundant steps |
| F4 | Unclear error | Persona encounters error with no clear resolution |
| F5 | Abandonment | Persona exceeds confusion threshold and quits |
| F6 | Missing feedback | Action produces no visible response |

Each friction event tagged in step log with category code. Report aggregates friction by type across personas.

---

## Before/After Comparison (Bonus — if time permits)

### How it works
1. Run agent on target URL (v1) — produces `run_v1/`
2. User provides second URL (v2 — fixed version)
3. Run agent on v2 — produces `run_v2/`
4. Compare node: diff findings, completion rates, step counts

### Dashboard view
Side-by-side KPIs: v1 vs v2 completion rate, step count, finding count. Findings diff: resolved, new, persistent.

### Why bonus, not core
Requires two versions of target app. Sauce Demo has one version. Would need custom demo app for v2 — contradicts "no custom demo app" decision. Include if team builds a modified Sauce Demo fork, otherwise skip.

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

**Dev 1 — UX lead review layer (after personas done)**:
| Task | Priority | Output |
|---|---|---|
| Run impeccable `audit` on pages where findings detected | P0 | Design validation |
| Attach design tool results to findings as `design_review` | P0 | Enriched findings |
| `PUT /api/findings/<id>/review` endpoint | P0 | Review API |

**Dev 2 — Dashboard data integration + review UI**:
| Task | Priority | Output |
|---|---|---|
| Connect to real FastAPI SSE (swap mock) | P0 | Live data flowing |
| Screenshot gallery: per-persona step-by-step replay | P0 | Visual replay |
| Accept/Reject/Needs Info buttons per finding | P0 | Reviewer workflow |
| Reviewer notes text field per finding | P0 | Human input |
| Design review badge on findings (validated by impeccable/taste) | P1 | AI review visibility |
| Persona tabs/filters on findings table | P1 | Filter by persona |
| Severity color coding (critical=red, high=orange, medium=yellow, low=blue) | P1 | Visual hierarchy |

**Gate: 3 personas produce different findings. Dashboard shows real run data with screenshots. Review workflow works (deferred).**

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
| Before/after comparison | Requires 2 target app versions. Bonus if team forks Sauce Demo with fixes. |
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
