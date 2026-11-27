---
version: 1
slug: "dashboard-src-app-tsx"
primary_target: "dashboard/src/App.tsx"
related_targets: []
---

## Scope

Dashboard single page (`dashboard/src/App.tsx`). Mode: Operate. Audience: hackathon judges watching a live demo; QA/UX teams. Task: start a test on a URL, watch personas move through the site and think aloud, read severity-sorted findings. States: idle (no run), connecting, running, persona completed / abandoned, run complete, error, backend down, run already in progress (409).

## Direction contract

THESIS: The run reads as a strip: each step is a panel, the persona's thought is its caption, the action is the small print under it. Refuses the category default of a log console with timestamps and a grey card grid of stats.

OWN-WORLD: Comic-strip print translated to a precise tool. Cool paper ground, ink-black header band and heavy ink panel borders with white gutters; thought captions in a pale cyan caption box with an ink rule; one magenta ink reserved for "now" (the live panel, the primary action); severity in safety-sign order red, orange, yellow, blue, always with its word. Atkinson Hyperlegible Next throughout; agent actions in the system mono because they are commands.

STORY: Visitor sees what is being tested and which persona is acting, reads the current thought in large type next to what the persona saw, scans earlier panels per persona, then reads findings worst first and opens one to see the screenshot.

FIRST VIEWPORT: Ink top bar: product name, URL field, Start test (magenta, primary), Replay demo run (secondary). Below, left two thirds: the Now panel (latest screenshot at 16:10 beside the thought set at 1.44rem, action in mono under it). Right third: persona roster, three rows with state and step count. Under it the per-persona strips at fixed panel scale on one baseline. Findings table follows.

FORM: Sequential panel strip (comic) fused with a working dashboard shell; assigned candidate 4 of 7 grounded; seed: 1de5a4387f63877b. Raises: from the botanical folio, every panel at one exact scale and ratio on a shared baseline; from the orienteering map, one ink (magenta) reserved for the active step and nothing else; from Japanese high-density web, the findings table packs tight rows rather than cards.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

Assumed rather than confirmed: audience weighting, projector use (light ground chosen for lit rooms), tone technical/utilitarian.
