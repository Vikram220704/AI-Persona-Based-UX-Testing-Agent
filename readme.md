# WhoClicks

AI personas shop your website in a real browser, think aloud at every step, and report what got in their way. A
human reviewer then accepts or rejects each finding, and the dashboard projects how fixing the accepted issues would
change each persona's journey.

Built for the Hexaware Mavericks 12-hour hackathon. The default target is [Sauce Demo](https://www.saucedemo.com), an
open-source practice shop, but any `http(s)` URL with a login, product list, cart and checkout can be tested.

![Architecture](docs/architecture.png)

---

## Contents

1. [The problem](#the-problem)
2. [What it does, end to end](#what-it-does-end-to-end)
3. [The persona library](#the-persona-library)
4. [How a persona sees and acts](#how-a-persona-sees-and-acts)
5. [From session to findings](#from-session-to-findings)
6. [The dashboard](#the-dashboard)
7. [Architecture and tech stack](#architecture-and-tech-stack)
8. [Setup and running](#setup-and-running)
9. [Configuration](#configuration)
10. [API reference](#api-reference)
11. [Data on disk](#data-on-disk)
12. [Testing and maintenance scripts](#testing-and-maintenance-scripts)
13. [Repository map](#repository-map)
14. [Known limits](#known-limits)

---

## The problem

Usability testing with real people is slow and expensive, so it happens rarely and late. Automated checks
(linters, Lighthouse, axe) catch rule violations but cannot tell you that a first-time shopper did not understand a
label, that a low-vision user could not reach the cart by keyboard, or that an impatient buyer quit because checkout
had one screen too many.

This project puts **AI personas with different abilities and goals** in front of a live site. Each one perceives the
page the way its persona would, says what it thinks at every step, and reports friction with evidence: the step, a
screenshot, its own words and, for accessibility, measured numbers.

## What it does, end to end

```mermaid
flowchart LR
    A[Pick site, journey<br/>and personas] --> B[Each persona shops<br/>in a headless browser]
    B --> C[Findings extracted<br/>from its session]
    C --> D[Report: narrative,<br/>consensus, quotes]
    D --> E[AI design reviewer<br/>checks every finding]
    D --> I[Baseline vs personas:<br/>what a scripted test misses]
    E --> F[Human reviewer<br/>accepts / rejects]
    F --> G[Fix impact:<br/>before vs projected after]
    F --> H[Export CSV /<br/>Jira JSON]
```

1. **Start a test** in the dashboard: a URL, a journey (`full` checkout, or `short`: login to cart) and the personas
   to include. Or replay the cached demo run, which needs no API key.
2. **Personas run one after another.** Each drives its own headless Chromium through
   [browser-use](https://github.com/browser-use/browser-use), writing one small Python cell per step. The first line of
   every cell is `think(thought, action)`: the persona's in-character inner monologue and a plain-English description
   of what it is about to do. Every step is streamed live to the dashboard with a screenshot.
3. **Findings are extracted.** After each persona finishes (completed, abandoned or timed out), an LLM pass reads the
   whole step log, keeps the persona's own findings, drops ones about its own automation, and adds issues it lived
   through but did not report, including measured accessibility problems. A persona that did not finish adds a
   critical "did not complete the journey" finding.
4. **A report is synthesised** across personas: a narrative citing finding ids, consensus items (the same problem hit
   by two or more personas), the most telling quote per persona, and near-duplicate findings merged.
   **Baseline vs personas** sets the Baseline tester, which does the checkout like a scripted functional test and
   reports only what breaks, against the personas on the same run: everything the personas found that the baseline
   did not is what a normal test pass would miss.
5. **An AI design reviewer** checks every finding against its screenshot, the persona's thought at that step and a
   fixed rule set, and gives a verdict (confirmed, disputed, unsure), an evidence grade (measured, observed, inferred),
   the rule it applies and a concrete fix.
6. **A human reviewer** accepts, rejects or asks for more information on each finding, with notes.
7. **Fix impact** puts every accepted finding side by side: *before*, what it cost the persona; *after*, what that
   persona would most likely have done at that step with the fix in place, with steps saved and whether it unblocks
   the journey.
8. **Export** the findings as CSV or as Jira-ready JSON.

## The persona library

Personas are defined once, in [`agent/personas.py`](agent/personas.py), and served to the dashboard by
`GET /api/personas`. Each has a **goal**, **traits** (its abilities and limits), **behavioural rules**, a **method**
(how it uses the site) and a **voice** (how it talks). The agent receives these word for word, so they decide when a
persona slows down, complains or gives up. Adding a persona means adding one entry to that dictionary.

| Id | Persona | Goal | Shops like this | Gives up when |
|---|---|---|---|---|
| `baseline` | Baseline tester (no persona) | Check that the checkout works, like a scripted functional test | Happy path, one action per step, ignores design, copy and accessibility; reports only what stops the journey. Its findings skip the extraction pass | Something blocks the journey |
| `first-time` | First-time user | Complete a first purchase | Reads all text before acting, hovers before clicking, one action per step, expects confirmation after every major action, flags jargon and code-like text | Stuck for 3 consecutive confusing steps |
| `low-vision` | Low-vision user | Complete a purchase with limited vision | Keyboard first (Tab and Enter), checks focus order and focus rings on each page, flags contrast below 4.5:1, borders below 3:1, unnamed icon buttons | A needed control cannot be found or operated after 3 attempts |
| `power-user` | Impatient power user | Complete a purchase as fast as possible | Skips help text, chains actions, counts unnecessary steps aloud | Its unnecessary-step count reaches 4 |
| `elderly` | Elderly user | Buy carefully, as someone in their seventies | Reads slowly, struggles below 16px, unsure about unlabelled icons, looks for trust signals before typing personal details, double-checks forms | Does not understand what to do for 3 consecutive steps |
| `non-native` | Non-native English speaker (B1) | Buy on an English-language shop | Reads literally, flags idioms, puns, jargon and abbreviations, ambiguous labels, vague errors, fields with no format hint | Cannot understand what to do for 3 consecutive steps |

The Baseline tester and the first three personas are selected by default (`DEFAULT_PERSONAS`) to keep demo runs short; the other two can be included
from the Persona library on the home screen. Personas run in sequence, so each extra one lengthens the run.

## How a persona sees and acts

browser-use 1.0 is REPL-based: the model writes Python cells that run against a real browser. Every persona gets the
same helpers, copied into its workspace from [`agent/repl_helpers.py`](agent/repl_helpers.py):

| Helper | What it does |
|---|---|
| `think(thought, action)` | Records the step's thought and action, prints the step number, takes the screenshot of what the persona sees now, and runs the automatic accessibility scan on each new page. Its first call opens the site and shows the page text, so the persona's first recorded thought is about the real page, not a blank tab. |
| `click(text, near=None)` | Clicks the visible control whose text, label or placeholder matches, with a real mouse event; `near` disambiguates ("Add to cart" near "Sauce Labs Bike Light"). Errors list everything clickable on screen. |
| `type_into(field, text)` | Types into the input whose label or placeholder matches, with real key events. |
| `press_key(key)` | Presses a key, e.g. `Tab` or `Enter`. |
| `a11y_scan()` | Visible text below 16px, text contrast below 4.5:1 (with ratios), controls with no accessible name, form-control borders below 3:1 (WCAG 1.4.11). |
| `tab_through(n)` | Presses Tab `n` times and reports what got focus each time and whether its focus ring was visible. |

Acting by what is visible, rather than by selectors, keeps the personas behaving like people and stops the model
from spending its steps on fragile DOM code. The system prompt forbids clicking, typing or navigating through
JavaScript and forbids typing URLs to skip ahead.

**Accessibility evidence for every persona.** `think()` runs the scan once per new page for all personas, prints it
to the persona and stores it on the step. Findings then quote measured numbers ("Login button border contrast 1:1")
instead of guesses. The extraction pass reports small text only for personas whose traits involve reading or vision.

**Outcomes.** A persona ends `completed` (reached the end of the journey), `abandoned` (its rules told it to give up,
which is a valid result), `timeout` (hit `MAX_STEPS` or `TIMEOUT_S`) or `error`.

## From session to findings

### Finding

```json
{
  "id": "f-004",
  "step": 6,
  "screenshot": "/api/screenshots/<run_id>/first-time_step6.jpg",
  "issue": "No confirmation appears after clicking 'Add to cart'; the only change is the button label",
  "severity": "medium",
  "persona": "first-time",
  "personas": ["first-time", "elderly"],
  "category": "usability",
  "friction_code": "F6",
  "suggested_fix": "Show an 'Added to cart' message next to the button and animate the cart badge"
}
```

- **Severity**: `critical` blocks completing the journey; `high` is significant friction or an accessibility
  barrier; `medium` is a noticeable problem with a workaround; `low` is minor or cosmetic.
- **Category**: `accessibility`, `usability`, `content`, `navigation`, `performance`.
- **Friction codes**: F1 dead end, F2 confusing label, F3 too many steps, F4 unclear error, F5 abandonment,
  F6 missing feedback.
- `personas` appears when near-identical findings from several personas were merged.

### Filtering out the AI's own noise

The personas are AIs driving a browser with code, so some of what they report is about their automation, not the
site (a click that needed a retry, a value that did not register). The extraction prompt lists those patterns, steps
that errored and were retried are tagged `[TOOL_RETRY]`, and a regex drops "required multiple interactions"-style
issues. The AI reviewer disputes anything that still slips through.

### AI design reviewer

One multimodal call reviews every merged finding with its screenshot and the persona's thought, against rules drawn
from the impeccable, hallmark and taste design skills: visible system status, plain language, labels on icons, error
recovery, visual hierarchy, cognitive load, contrast (4.5:1 text, 3:1 borders), visible focus, 16px body text,
visible labels, verb-plus-object buttons, field-level errors, 44px tap targets. Each review returns:

| Field | Meaning |
|---|---|
| `verdict` | `confirmed`, `disputed` (evidence contradicts it, or it is about the automation) or `unsure` |
| `evidence_grade` | `measured` (cites scan numbers), `observed` (the persona experienced it), `inferred` (screenshot only) |
| `rule`, `note`, `fix` | The rule applied, a one-sentence judgement naming the element, one concrete change |

If the reviewer fails, the report stands without it and the error is shown.

### Human review and fix impact

Each finding gets **Accept**, **Reject** or **Needs info**, with notes, saved to `reviews.json`. Accepted findings
flow into **Before and after the accepted fixes**:

- **Before**: the issue, persona, step, and what it cost the persona there, from its session log.
- **After the fix**: the fix, and what that persona would most likely have done at that step with it in place.
- **Saves N steps** when the log shows retries or detours caused by the issue; **Unblocks the journey** when the
  issue is why the persona gave up.
- A one-line total, shown only when it says something: the steps the fixes save, and which personas who gave up
  would get past that point.

The projection is one LLM call over the affected personas' full logs. It counts only steps it can point to and does
not promise the rest of the journey would succeed. It is cached per set of accepted findings in `fix_impact.json`.
It is a projection, not a measurement: re-run the test on the fixed site to confirm.

## The dashboard

Single-page React app at `http://localhost:5173`.

**Home**
- Headline, **Test your site** (focuses the URL field) and **Replay the demo live**.
- **Persona library**: every persona's goal, abilities and behaviours, with an *Include in test* / *Included* toggle.
  A status line says which personas Start test will run.
- **Earlier runs**: date, site, status (Complete, Running, Errored) and Open.
- The top bar holds the URL field, the journey picker, **Start test** and **Replay demo run**.

**Run view** (live or reopened), with a section nav: Replay, Report, Baseline, Review, Fix impact, Export.
- **Status bar**: connection state and a *Back to home* button (a live test keeps running on the server).
- **Pipeline**: each persona, then Report, then AI Review, each waiting, running or done.
- **Summary**: completion (personas finished out of total), average steps, findings (critical and high counts), AI
  confirmed.
- **Live feed**: the persona roster with status, the current screenshot with the persona's thought and action,
  and a filmstrip of every step; steps with findings are marked and can be pinned.
- **Report**: narrative, consensus items, one quote per persona, per-persona outcomes.
- **Baseline vs personas**: whether the Baseline tester passed and what it reported, next to how many issues each
  persona found that it missed, by category, with the list. A persona finding the report grouped with a baseline
  finding counts as caught by the baseline too.
- **Review queue**: severity-sorted findings with persona filter chips, AI verdict and evidence grade, friction
  code, *Show step* links back to the screenshot, Accept / Reject / Needs info, notes, "N of M reviewed".
- **Fix impact**: described above.
- **Export**: CSV, or JSON shaped for Jira import (summary, description, priority from severity, labels).

Design: a light "product window" look (paper and ink with a red accent, mono numerals, chips), Atkinson Hyperlegible
Next. Because the product tests accessibility, the dashboard aims at WCAG 2.2 AA itself: contrast, visible focus,
keyboard operation, severity never by colour alone, reduced-motion support. Design notes live in `DESIGN.md` and
`PRODUCT.md`.

## Architecture and tech stack

```
dashboard (React 19, Vite 8, Tailwind 4, TypeScript)
   │  /api proxied to :8000, live updates over Server-Sent Events
backend  (FastAPI + sse-starlette)            backend/main.py
   │  starts a run on a worker thread, buffers its events, serves runs, screenshots, reviews, exports
agent    (LangGraph chain)                    agent/run.py
   │  persona_1 → persona_2 → … → report → review
   ├─ browser-use 1.0 Agent per persona, headless Chromium, REPL helpers   agent/repl_helpers.py
   ├─ Azure OpenAI via pydantic-ai for browsing                            agent/personas.py (prompts)
   └─ Azure OpenAI structured outputs for extraction, report, review, fix impact
runs/<run_id>/   JSON + screenshots per run (gitignored)
demo_cache/saucedemo/   the committed demo run, replayed as run_mock
```

- **Orchestration**: [LangGraph](https://github.com/langchain-ai/langgraph), a sequential graph with one node per
  persona, then `report`, then `review`. Personas run one at a time, each in a fresh browser.
- **Browsing model**: `AZURE_OPENAI_DEPLOYMENT` through pydantic-ai's OpenAI provider.
- **Analysis model**: `AZURE_OPENAI_ANALYSIS_DEPLOYMENT` (defaults to the browsing model) through
  `client.beta.chat.completions.parse` with Pydantic schemas, so every analysis result is typed.
- **Live updates**: the run thread appends events to an in-memory list and `events.jsonl`; the SSE endpoint replays
  what exists and then follows. A reopened run replays from `events.jsonl`; the demo replays at 1.2 s per event.
- **One run at a time**: starting a second run while one is live returns `409`.

## Setup and running

**Requirements**: Windows, macOS or Linux; Python 3.12+ (developed on 3.14); Node 20+; a Chromium-based browser
(if browser-use cannot find one, run `playwright install chromium`); an Azure OpenAI resource with a chat deployment
that supports structured outputs and images.

```powershell
# 1. Python environment (repo root)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Secrets: copy the template, then fill in AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY and AZURE_OPENAI_DEPLOYMENT
Copy-Item .env.example .env

# Optional: check the model and the browser before a real run
.\.venv\Scripts\python.exe -m agent.smoke_test

# 3. Backend (port 8000)
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000

# 4. Dashboard (second terminal, port 5173)
cd dashboard
npm install
npm run dev
```

Open `http://localhost:5173`. **Replay demo run** works without any key. On macOS and Linux use
`.venv/bin/python` instead of `.\.venv\Scripts\python.exe`.

The backend runs without `--reload` on purpose (a reload would kill a live run), so restart it after changing
`backend/` or `agent/run.py`. The REPL helpers are copied into each persona's workspace when that persona starts,
so changes to `agent/repl_helpers.py` apply to the next persona without a restart.

**Run from the command line**, without the server; events print as JSON lines:

```powershell
.\.venv\Scripts\python.exe -m agent.run https://www.saucedemo.com                  # default personas, full checkout
.\.venv\Scripts\python.exe -m agent.run https://www.saucedemo.com baseline first-time  # baseline vs one persona
.\.venv\Scripts\python.exe -m agent.run https://www.saucedemo.com elderly --short  # one persona, login to cart
```

## Configuration

Read from `.env` in the repo root.

| Variable | Default | Purpose |
|---|---|---|
| `AZURE_OPENAI_ENDPOINT` | required | Azure OpenAI resource endpoint |
| `AZURE_OPENAI_KEY` | required | API key |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-5.6-luna` | Model the personas browse with |
| `AZURE_OPENAI_ANALYSIS_DEPLOYMENT` | same as above | Model for extraction, report, AI review and fix impact |
| `MAX_STEPS` | `50` | Model requests per persona before it is stopped |
| `TIMEOUT_S` | `420` | Seconds per persona before it is stopped |

Persona definitions and journey task texts (`TASKS`: `full`, `short`) are in `agent/personas.py`. On
saucedemo.com the task tells personas to log in as `standard_user`. Sauce Demo's intentionally broken accounts
(`problem_user`, `error_user`, `visual_user`, `performance_glitch_user`) stand in for a broken version of the site:
pass `--account=problem_user` on the command line.

## API reference

All endpoints are under `/api` on port 8000.

| Method and path | Purpose |
|---|---|
| `GET /api/personas` | The persona library: `id`, `name`, `goal`, `traits`, `rules`, `default` |
| `POST /api/runs/start` | Body `{url, journey?: "full"\|"short", personas?: string[], mock?: bool}`. Returns `{run_id}`. `mock: true` returns `run_mock`. `422` for a non-http(s) URL or unknown persona, `409` while a run is live |
| `GET /api/runs/stream?run_id=` | Server-Sent Events for a run: replays what exists, then follows a live run |
| `GET /api/runs` | Run list: `run_id`, `url`, `started_at`, `status` |
| `GET /api/runs/{run_id}` | `meta`, per-persona results, severity-sorted findings with review status, report |
| `GET /api/runs/{run_id}/reviews` | Human review decisions by finding id |
| `PUT /api/runs/{run_id}/findings/{finding_id}/review` | Body `{status: "accepted"\|"rejected"\|"needs_info", notes}` |
| `GET /api/runs/{run_id}/fix-impact` | Accepted finding ids and the cached projection, or `null` if the accepted set changed |
| `POST /api/runs/{run_id}/fix-impact` | Projects the accepted fixes (one LLM call) and caches it; `502` if the call fails |
| `GET /api/runs/{run_id}/export?fmt=csv\|json` | Findings as CSV, or as Jira-shaped JSON |
| `GET /api/screenshots/{run_id}/{file}` | A step screenshot (path-guarded) |
**Stream events** (each carries `run_id`), in order:

| Event | Payload |
|---|---|
| `run_started` | `url`, `personas`, `journey` |
| `persona_started` | `persona` |
| `step` | `persona`, `step_num`, `action`, `thought`, `screenshot` |
| `finding` | `finding` (schema above) |
| `persona_complete` | `persona`, `completed`, `outcome`, `steps_taken` |
| `report` | `report`: `narrative`, `consensus`, `personas`, `findings` (merged) |
| `ai_review` | `reviews`, optional `error` |
| `error` | `message` |
| `run_complete` | `summary`: `personas`, `findings`, `completed` |

## Data on disk

```
runs/<run_id>/                     one folder per run (gitignored); run_id = run_YYYYMMDD_HHMMSS
  meta.json                        url, personas, journey, started_at, finished_at, status (running|complete|error)
  events.jsonl                     every stream event, for replay
  persona_<id>.json                outcome, summary, duration, steps (thought, action, screenshots, a11y scans), findings
  report.json                      narrative, consensus, quotes, merged findings, ai_reviews
  reviews.json                     human decisions and notes
  fix_impact.json                  cached projection for the current accepted set
  screenshots/<persona>_stepN.jpg  what the persona saw at each step
  workspace/<persona>/             browser-use's own state: cells, thoughts.jsonl, raw screenshots, downloads
demo_cache/saucedemo/              a finished run copied by cache_demo.py, served as run_mock (committed)
```

## Testing and maintenance scripts

| Command | What it does |
|---|---|
| `python -m agent.smoke_test` | Proof of life: one Azure OpenAI reply, then a browser-use login to Sauce Demo with a screenshot |
| `python -m backend.check_api` | API contract check with no model or browser: mock replay, 404s, screenshot path guard, and the full LangGraph chain with the persona run and LLM calls faked |
| `python -m backend.cache_demo <run_id>` | Makes a finished run the demo replayed by *Replay demo run* |
| `python -m backend.review_run <run_id\|run_mock>` | Re-runs only the AI design review on a finished run |
| `npm run build` / `npm run lint` (in `dashboard/`) | Type-check and build; oxlint |

Re-cache the demo after changing persona prompts or helpers, so the replay shows current behaviour.

## Repository map

```
agent/
  personas.py         persona library, journey tasks, the shared system prompt
  repl_helpers.py     think, click, type_into, a11y_scan, tab_through; auto-open and auto-scan
  run.py              persona runner, findings extraction, merge, report, AI review, fix impact, LangGraph chain, CLI
  smoke_test.py       proof of life: model reply, then a browser-use login
backend/
  main.py             FastAPI app: runs, stream, personas, reviews, fix impact, exports, screenshots
  check_api.py        contract test
  cache_demo.py       cache a run as the demo
  review_run.py       re-run the AI review
dashboard/src/
  App.tsx             app shell, top bar, run state from the event stream, run view sections
  Home.tsx            home: hero, persona library, earlier runs
  Feed.tsx            live feed, persona roster, filmstrip
  Report.tsx          narrative, consensus, quotes
  Baseline.tsx        baseline vs personas: what a scripted test misses
  Findings.tsx        review queue with AI verdicts and Accept / Reject / Needs info
  FixImpact.tsx       before and after the accepted fixes
  Shot.tsx            screenshot with enlarge
  types.ts            event, finding and run types; persona display names
  tokens.css, index.css, base.css   design tokens and component classes
demo_cache/saucedemo/ committed demo run
docs/                 architecture diagram
DESIGN_PLAN.md        build plan, decisions, QA log
DESIGN.md, PRODUCT.md design system and product context for the dashboard
```

## Known limits

- **Personas are models, not people.** They reveal likely friction quickly and repeatably; they do not replace
  testing with real users. The AI reviewer and the human review step exist to keep false positives out.
- **Fix impact is a projection** from the session log. Confirm a fix by re-running the personas on the fixed site.
- **Sequential runs**: one persona at a time and one run at a time; five personas on the full journey take several
  minutes.
- **Visible-text actions** suit conventional e-commerce flows. Canvas-heavy pages, CAPTCHAs and multi-factor logins
  are out of scope.
- **Server restarts orphan live runs**: a run interrupted by a backend restart stays `running` in its `meta.json`.
- **History**: the project started on Gemini Flash-Lite and moved to Azure OpenAI; `DESIGN_PLAN.md` still records
  the Gemini-era decisions and rate-limit notes.
