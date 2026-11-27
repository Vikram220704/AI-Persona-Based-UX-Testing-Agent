"""Update slides 4-14 with latest project changes (Azure OpenAI, 5 personas, fix impact)."""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor

SRC = r"C:\Users\2000163781\Documents\12Hrs Hackathon\Hexaware_Mavericks_Hackathon_Template.pptx"
prs = Presentation(SRC)
slides = list(prs.slides)

INK = RGBColor(0x1A, 0x1A, 0x2E)
INK2 = RGBColor(0x44, 0x44, 0x5A)


def add_para(tf, text, size=12, color=INK, bold=False, space_before=Pt(4)):
    p = tf.add_paragraph()
    p.space_before = space_before
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.color.rgb = color
    r.font.bold = bold


def is_placeholder(shape):
    try:
        return shape.placeholder_format is not None
    except ValueError:
        return False


def find_content_box(slide, start_top_emu=1400000):
    for shape in slide.shapes:
        if shape.has_text_frame and shape.top >= start_top_emu:
            if not is_placeholder(shape):
                return shape
    return None


def clear_and_refill(slide, bullets, start_top_emu=1400000):
    box = find_content_box(slide, start_top_emu)
    if not box:
        print(f"  WARNING: no content box found")
        return
    tf = box.text_frame
    tf.clear()
    first = True
    for item in bullets:
        if isinstance(item, tuple):
            heading, sub_bullets = item
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.space_before = Pt(14)
            r = p.add_run()
            r.text = heading
            r.font.size = Pt(16)
            r.font.color.rgb = INK
            r.font.bold = True
            for sb in sub_bullets:
                add_para(tf, f"\u2022  {sb}", size=12, color=INK2, space_before=Pt(4))
        else:
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.space_before = Pt(8)
            r = p.add_run()
            r.text = f"\u2022  {item}"
            r.font.size = Pt(13)
            r.font.color.rgb = INK2


# ── Slide 4: Solution Proposed (index 3) — update to 5 personas + fix impact ──
print("Updating Slide 4: Solution Proposed")
for shape in slides[3].shapes:
    if shape.name == "Content area 1":
        tf = shape.text_frame
        tf.clear()
        items = [
            "AI personas (First-Time User, Low-Vision User, Impatient Power User, Elderly User, Non-Native English Speaker) navigate a real website using browser automation.",
            "Each persona has distinct behavioral rules \u2014 the low-vision user tests with keyboard-first navigation and flags contrast failures; the power user abandons after too many redundant steps.",
            "Personas think aloud at every step, producing a natural-language trail of UX observations grounded in what they actually see on screen.",
            "An AI design reviewer cross-checks every finding against established UX and accessibility rules, grading evidence as measured, observed, or inferred.",
            "A human UX lead reviews AI-validated findings: Accept, Reject, or Needs Info \u2014 combining AI speed with human judgment.",
            "Fix Impact Projection: for accepted findings, the AI projects what each persona's journey would have looked like with the fix \u2014 grounding improvement claims in actual session logs.",
        ]
        for i, item in enumerate(items):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.space_before = Pt(8)
            r = p.add_run()
            r.text = f"\u2022  {item}"
            r.font.size = Pt(10)
            r.font.color.rgb = INK2

# ── Slide 5: Technologies Used (index 4) ──
print("Updating Slide 5: Technologies Used")
clear_and_refill(slides[4], [
    ("AI & Automation", [
        "Azure OpenAI (GPT) \u2014 powers persona simulation, findings extraction, report synthesis, and AI design review via structured outputs",
        "browser-use v1.0 \u2014 LLM-driven browser automation framework built on Playwright; personas navigate via REPL cells",
        "LangGraph \u2014 orchestrates the sequential persona pipeline (persona nodes \u2192 report node \u2192 review node)",
        "Pydantic AI \u2014 structured output parsing for findings, reviews, impact projections",
    ]),
    ("Backend", [
        "FastAPI (Python) \u2014 REST API + SSE streaming for live run updates",
        "Pydantic \u2014 typed data schemas for all API contracts",
        "SSE (Server-Sent Events) \u2014 real-time event streaming from agent to dashboard",
        "Playwright \u2014 headless Chromium browser for persona navigation",
    ]),
    ("Frontend", [
        "React 19 + TypeScript \u2014 single-page dashboard with live updates",
        "Vite \u2014 fast dev server and build tool",
        "Tailwind CSS v4 \u2014 utility-first styling with custom design tokens",
        "Atkinson Hyperlegible Next \u2014 accessible font (the product tests for low vision, so the dashboard meets WCAG AA itself)",
    ]),
])

# ── Slide 6: Gen AI Tool Utilization (index 5) ──
print("Updating Slide 6: Gen AI Tool Utilization")
clear_and_refill(slides[5], [
    ("Azure OpenAI \u2014 Core Intelligence (5 distinct uses)", [
        "Persona Simulation: each persona is a GPT-driven agent with a system prompt encoding traits, behavioral rules, and voice \u2014 the LLM decides what to click, what to type, and what to think, like a real user",
        "Findings Extraction: a second LLM pass reviews the step log, filters automation artifacts, and extracts UX issues the persona noticed but did not formally report \u2014 including WCAG scan results",
        "Report Synthesis: a third LLM call compares all personas' sessions, identifies consensus issues, picks the most vivid quotes, and writes a cross-persona narrative",
        "AI Design Review: a multimodal call sends each finding's screenshot + persona thought to a reviewer prompt grounded in UX heuristics (Nielsen, WCAG, accessibility rules) \u2014 returns confirmed / disputed / unsure verdicts with evidence grades",
        "Fix Impact Projection: for accepted findings, an LLM projects what each persona's journey would have looked like with the fix in place \u2014 grounded in the actual step log, counting steps saved and unblocked journeys",
    ]),
    ("browser-use \u2014 LLM-to-Browser Bridge", [
        "The LLM writes Python cells; browser-use executes them against a live Chromium instance",
        "Pre-loaded helpers (click, type_into, a11y_scan, tab_through, screenshot) let the LLM interact by visible label, not CSS selectors",
        "The persona never sees code \u2014 it thinks and acts like a human, using the helpers as natural extensions of mouse and keyboard",
    ]),
    ("Claude Code \u2014 Development Accelerator", [
        "Used throughout the hackathon for code generation, debugging, architecture design, dashboard styling (impeccable/hallmark/taste design tools), and QA bug triage",
    ]),
])

# ── Slide 7: Architecture diagram (index 6) — replace with updated image ──
print("Updating Slide 7: Architecture diagram")
s = slides[6]
to_remove = [shape for shape in s.shapes if shape.shape_type == 13]
for shape in to_remove:
    sp = shape._element
    sp.getparent().remove(sp)
s.shapes.add_picture(
    r"C:\Users\2000163781\Documents\12Hrs Hackathon\docs\architecture.png",
    Inches(0.5), Inches(1.5), Inches(11.3), Inches(4.8),
)

# ── Slide 11: Innovation (index 10) ──
print("Updating Slide 11: Innovation and Creativity")
clear_and_refill(slides[10], [
    ("Persona-Based Testing (not just automation)", [
        "Unlike Selenium scripts that check if elements exist, our personas perceive the page as humans do \u2014 a low-vision user squints at small text, a first-timer hesitates at jargon, a power user counts wasted clicks, an elderly user worries about trust, a non-native speaker stumbles on idioms.",
        "The think-aloud protocol comes from real UX research methodology, now automated with LLMs.",
    ]),
    ("Five Perspectives, One Run", [
        "Five personas find fundamentally different issues on the same page: accessibility barriers, usability confusion, efficiency friction, trust concerns, and language clarity \u2014 one run covers what would take five separate test sessions.",
    ]),
    ("Measured, Not Guessed", [
        "Built-in a11y_scan() measures actual contrast ratios, font sizes, focus visibility, and form-border contrast against WCAG thresholds \u2014 findings cite numbers, not opinions.",
        "The low-vision persona uses tab_through() to test real keyboard navigation order, exposing controls that never receive focus.",
    ]),
    ("Layered AI Validation + Impact Projection", [
        "AI generates findings \u2192 AI validates findings against UX rules \u2192 human reviews validated findings \u2192 AI projects fix impact. This four-layer approach produces higher-quality, actionable results.",
        "Fix Impact Projection grounds improvement claims in actual session data: steps saved, journeys unblocked \u2014 not theoretical estimates.",
    ]),
])

# ── Slide 12: Scalability (index 11) ──
print("Updating Slide 12: Scalability")
clear_and_refill(slides[11], [
    ("Scalability", [
        "Persona definitions are data-driven (personas.py): adding a new persona = adding one dictionary entry. Currently 5 personas defined (3 default + elderly + non-native English speaker), selectable from the dashboard.",
        "Journey types are configurable (full checkout vs. short browse-to-cart) \u2014 extendable to any user flow.",
        "File-based run storage (runs/<run_id>/) scales horizontally \u2014 each run is self-contained with its own JSON + screenshots.",
        "Architecture supports parallel persona runs (LangGraph fan-out) for faster execution when rate limits allow.",
    ]),
    ("Performance", [
        "A full 3-persona run completes in under 4 minutes (~25\u201350 LLM requests total).",
        "SSE streaming delivers real-time updates \u2014 no polling, no WebSocket complexity.",
        "Cached demo runs replay instantly with configurable pacing for presentations.",
        "Headless Chromium minimizes resource usage \u2014 no GPU needed for rendering.",
    ]),
    ("Security", [
        "URL validation: only http:// and https:// schemes accepted \u2014 blocks javascript:, file:, and data: injection.",
        "Run isolation: each run operates in its own directory with sanitized path traversal checks.",
        "Screenshot filenames validated with regex allowlist before serving.",
        "No user credentials stored \u2014 demo credentials are public (Sauce Demo standard_user).",
        "API keys loaded from .env, never committed to the repository.",
    ]),
])

# ── Slide 14: User Experience (index 13) ──
print("Updating Slide 14: User Experience")
clear_and_refill(slides[13], [
    ("Dashboard Design", [
        "Single-page layout with progressive disclosure \u2014 idle state shows only the URL input, persona picker, and earlier runs; live view, personas, report, and review queue appear once a run starts.",
        "Persona picker lets users choose which of the 5 personas to include before starting a test.",
        "Live status bar shows current persona and step number during a run, with a 'Back to home' button.",
    ]),
    ("Real-Time Feedback", [
        "SSE-powered live feed: watch each persona's thoughts, actions, and screenshots appear in real time as the test runs.",
        "Step-by-step viewer with filmstrip navigation \u2014 click any step to see its screenshot and the persona's inner monologue.",
        "Findings appear immediately as each persona completes, severity-sorted with expandable detail rows.",
    ]),
    ("Review Workflow + Fix Impact", [
        "AI design review verdicts (confirmed / disputed / unsure) displayed inline with evidence grades and rule citations.",
        "One-click Accept / Reject / Needs Info for each finding \u2014 reviewer notes saved per finding.",
        "Fix Impact Projection: after accepting findings, see what each persona's journey would have looked like with fixes applied \u2014 steps saved and journeys unblocked.",
    ]),
    ("Accessibility of the Dashboard Itself", [
        "Atkinson Hyperlegible Next font \u2014 designed for readability at all sizes.",
        "Severity badges always pair color with text label (critical, high, medium, low).",
        "Full keyboard navigation, visible focus rings, respects prefers-reduced-motion.",
        "Light and dark mode with carefully tuned oklch color tokens for consistent contrast.",
    ]),
])

prs.save(SRC)
print("All slides updated successfully.")
