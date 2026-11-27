---
version: 1
slug: "dashboard-src-app-tsx"
primary_target: "dashboard/src/App.tsx"
related_targets: []
---

## Scope

Dashboard single page (`dashboard/src/App.tsx`). Mode: Operate. Audience: hackathon judges watching a live demo; QA/UX teams. Task: start a test on a URL, watch personas move through the site and think aloud, read severity-sorted findings. States: idle (no run), connecting, running, persona completed / abandoned, run complete, error, backend down, run already in progress (409).

This round: the idle home screen and the shared header only (user's scope). The live, report and findings views keep their layout and inherit the new tokens; a later round restyles them.

## Direction contract

THESIS: The home screen is a recorded session you can scrub. The cached demo run plays inside a product window and the visitor drags a playhead through every persona step. Refuses the grey intro card with a paragraph and a list.

OWN-WORLD: Dayclose. Near-white ground with a soft cool grey wash, near-black ink, light grey 1px rules, white product window with a sidebar and 10px radius, black primary buttons, outline secondary buttons, a single red reserved for the playhead and "now", soft amber chips for warnings, tabular mono for step numbers and durations, a large tight grotesk headline (Atkinson Hyperlegible Next at 600, -0.03em).

STORY: Visitor reads what the tool does in one headline, sees a real persona's screenshot and thought already playing, drags the playhead or picks another persona, jumps to steps that produced findings, then starts their own test from the header or replays the demo live.

FIRST VIEWPORT: Light header: mark, product name, URL field, journey select, Start test (black), Replay demo run (outline). Hero: headline at about 4.5rem, one sentence, two buttons. Below: persona tabs with mono step counts, then the product window (sidebar of personas and run facts; main area with breadcrumb, persona title, step chip, screenshot beside the thought). Under the window: play/pause, mono step counter, red playhead track with ticks, chapter row of finding steps.

FORM: seed: none (pinned) "https://designprompts.dev/showcase/dayclose can we have UI similar to this?" plus the user's Dayclose rota screenshot.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

Live, report and findings views still carry the comic-strip layout (heavy ink borders) under the new palette. Persona selection on start is supported by the API but not yet exposed.
