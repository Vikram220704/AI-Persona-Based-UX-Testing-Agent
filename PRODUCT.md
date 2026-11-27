# Product

<!-- impeccable:product-schema 1 -->

> Written by a build subagent with no answer mechanism. Facts come from DESIGN_PLAN.md and the parent brief; lines marked *(inferred)* are assumptions to confirm.

## Platform

web

## Users

- **Hackathon judges** watching a 5-minute live demo on a projector or laptop. They score AI awareness (30%), functionality and UI/UX completeness (25%), innovation and business impact (25%), presentation (20%). *(inferred: they see the dashboard for minutes, mostly at desktop width)*
- **QA and UX teams** who would use the tool for real: start a test against a site, watch the AI personas move through it, then read the friction findings and act on them. *(inferred)*

## Product Purpose

An AI persona-based UX testing agent. AI personas (a first-time user, a low-vision user, an impatient power user) navigate a real e-commerce site (Sauce Demo) through browser automation driven by Gemini, think aloud at every step, and report UX friction findings with severity, category and a screenshot. The dashboard is where a test is started, watched live and read afterwards.

Success: a viewer understands within seconds which persona is acting, what it did, and what it thought; and can then read a severity-sorted list of the problems it hit.

## Positioning

Personas perceive the page differently and say so out loud. The think-aloud stream (the persona's own words at each step) is the product's mechanism and its proof; the findings table is the result.

## Operating Context

- One run tests one URL (default `https://www.saucedemo.com`) with up to three personas run in sequence, journey login → browse → add to cart → checkout.
- Live updates arrive over Server-Sent Events; a persona journey takes 30–90 seconds; a persona can finish or abandon (max 30 steps / 5 minutes). Abandoning is a valid finding.
- Cached/mock replays are the primary demo path because of Gemini rate limits; a live run is the opener.
- Demo is presented on a laptop or projector in a room. *(inferred)*

## Capabilities and Constraints

- API: `POST /api/runs/start` (409 when a run is in progress, `mock: true` replays a canned run), `GET /api/runs/stream?run_id=` (SSE, replays then live), `GET /api/runs`, `GET /api/runs/{id}`, screenshots served at `/api/screenshots/<run_id>/<file>`.
- Persona ids: `first-time`, `low-vision`, `power-user`.
- Finding: `{id, step, screenshot, issue, severity: critical|high|medium|low, persona, category: accessibility|usability|content|navigation|performance}`.
- Severity colour coding is specified: critical red, high orange, medium yellow, low blue.
- Single page, no routing. React + Vite + Tailwind.
- Out of scope for MVP: full replay gallery, persona filters, cross-persona consensus, export.

## Evidence on Hand

- Real screenshots of Sauce Demo captured by the agent during runs (none in mock mode).
- No customers, metrics, benchmarks or testimonials exist; never fabricate them.

## Product Principles

1. The persona's thought is the headline of every step; the action is its caption.
2. Show what the agent saw: screenshots sit next to the words they explain.
3. Severity first: the worst problem is always at the top.
4. Honest states: connecting, running, abandoned, failed and empty are each shown plainly.

## Accessibility & Inclusion

The product tests for accessibility (one persona is low-vision), so the dashboard must meet WCAG 2.2 AA itself: contrast, visible focus, keyboard operation, severity never conveyed by colour alone, reduced-motion support. *(inferred as a credibility requirement)*
