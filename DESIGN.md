---
name: Persona UX Testing
description: AI personas shop a real site, think aloud at every step and report the UX friction they hit.
colors:
  paper: "oklch(98.5% 0.004 240)"
  paper-2: "oklch(95.5% 0.008 240)"
  paper-3: "oklch(91% 0.012 240)"
  ink: "oklch(21% 0.02 255)"
  ink-2: "oklch(36% 0.02 255)"
  muted: "oklch(47% 0.016 255)"
  rule: "oklch(85% 0.012 250)"
  bar-field: "oklch(29% 0.022 255)"
  bar-rule: "oklch(55% 0.02 255)"
  bar-muted: "oklch(82% 0.012 250)"
  caption: "oklch(94.5% 0.035 215)"
  accent: "oklch(53% 0.21 350)"
  accent-strong: "oklch(46% 0.2 350)"
  accent-ink: "oklch(99% 0.004 350)"
  focus: "oklch(66% 0.2 350)"
  critical: "oklch(50% 0.19 27)"
  high: "oklch(74% 0.16 58)"
  medium: "oklch(88% 0.15 95)"
  low: "oklch(50% 0.13 252)"
  success: "oklch(47% 0.12 150)"
  error: "oklch(47% 0.17 27)"
  error-wash: "oklch(95.5% 0.025 27)"
  notice-wash: "oklch(96% 0.045 90)"
typography:
  heading:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    lineHeight: 1.4
  thought:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.44rem"
    fontWeight: 400
    lineHeight: 1.35
  body:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  meta:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  action:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "3px"
  md: "6px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-strong}"
  button-primary-disabled:
    backgroundColor: "{colors.bar-field}"
    textColor: "{colors.bar-muted}"
  button-line:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
  field-bar:
    backgroundColor: "{colors.bar-field}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    height: "40px"
  segment:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
  segment-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  thought-caption:
    backgroundColor: "{colors.caption}"
    textColor: "{colors.ink}"
    typography: "{typography.thought}"
  severity-critical:
    backgroundColor: "{colors.critical}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
  severity-high:
    backgroundColor: "{colors.high}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  severity-medium:
    backgroundColor: "{colors.medium}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  severity-low:
    backgroundColor: "{colors.low}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
---

# Design System: Persona UX Testing

## Overview

A working dashboard set like a comic strip. Every step a persona takes is a panel at one fixed scale; the persona's thought is the panel's caption; the agent's action is the small print under it. The shell is an ink-black top bar on a cool paper ground, with heavy ink borders around panels and the findings table. Mode: Operate. Tokens live in `dashboard/src/tokens.css` (`@theme static`), consumed through Tailwind utilities.

## Colors

- **Paper and ink** carry the shell: paper ground, paper-2 for quiet regions (status bar, empty states, table head), ink for text, the top bar and 2px panel borders.
- **Caption** (pale cyan) is only for persona thoughts.
- **Accent** (magenta) is reserved for the primary action, the Live label, the running persona and the panel currently on view. Nothing else uses it.
- **Severity** follows the plan: critical red, high orange, medium yellow, low blue, always paired with the severity word.
- **Success / error** for completed and abandoned personas, each with an icon and a word. Error wash backs failure notices, always with a recovery action.
- **Notice wash** (pale yellow) marks attention without failure: the run-in-progress notice and findings rows highlighted from a shared problem (which also move to the top, so colour is never the only cue).

## Typography

One family, Atkinson Hyperlegible Next (self-hosted, variable 200 to 800), chosen because the product tests for low vision. Fixed 1.2 scale. Thoughts are the largest running text (1.44rem, 1.728rem when there is no screenshot). Agent actions use the system mono because they are commands. No tracked capitals, no eyebrows.

## Layout

Capped container (90rem). Top bar with the run form (URL, journey, start), a status line, then a two-thirds / one-third grid: the viewer (screenshot beside the thought) and the persona roster. One viewer serves live and replay: a persona segment picks whose steps to see, Previous / Next and the arrow keys walk them, and a full-width filmstrip of that persona's panels sits under both columns. Below: the report, led by shared problems (a full-width ranked list: n/total personas large, the issue at headline size, a button that highlights its findings), then the narrative beside per-persona outcome rows with a step bar and closing quote; then the findings table with persona filter segments. Everything stacks under 64rem; the table hides persona, category and step columns on narrow screens and folds them under the issue.

## Elevation & Depth

Flat. Depth comes from 2px ink borders and paper steps, never shadows.

## Shapes

Square panels; 6px radius on controls, 3px on severity tags.

## Components

Buttons (primary magenta, bar outline on ink, line outline on paper), the bar URL field and journey select, segments (ink outline, ink fill when pressed, with a muted count; used for persona choice and findings filters), the thought caption, filmstrip panels (whole panel is the hit area), the persona roster, the report's outcome rows (step bar in ink when completed, error red otherwise), severity tags, bordered persona tags, the expandable findings row, and a native `<dialog>` lightbox for screenshots.

## Do's and Don'ts

- Do give the thought the most space in any step view.
- Do keep every strip panel the same width and image ratio.
- Do pair every severity colour with its word.
- Don't use the accent for decoration or for a second meaning.
- Don't nest bordered boxes; captions inside panels are bands, not boxes.
- Don't invent figures; every count shown comes from the event stream.
