"""Fill slides 3-15 of the hackathon pptx template with project content."""
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.dml.color import RGBColor

SRC = r"C:\Users\2000163781\Documents\12Hrs Hackathon\Hexaware_Mavericks_Hackathon_Template.pptx"
OUT = r"C:\Users\2000163781\Documents\12Hrs Hackathon\Hexaware_Mavericks_Hackathon_Template.pptx"

INK = RGBColor(0x1A, 0x1A, 0x2E)
INK2 = RGBColor(0x44, 0x44, 0x5A)
ACCENT = RGBColor(0xD4, 0x3B, 0x30)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

prs = Presentation(SRC)
slides = list(prs.slides)


def clear_shape(shape):
    if shape.has_text_frame:
        for p in shape.text_frame.paragraphs:
            for r in p.runs:
                r.text = ""


def set_text(shape, text, size=14, color=INK, bold=False, align=PP_ALIGN.LEFT):
    tf = shape.text_frame
    tf.word_wrap = True
    tf.clear()
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.color.rgb = color
    r.font.bold = bold


def add_para(tf, text, size=12, color=INK, bold=False, space_before=Pt(4), bullet=False, indent=0):
    p = tf.add_paragraph()
    p.alignment = PP_ALIGN.LEFT
    if space_before:
        p.space_before = space_before
    if bullet:
        p.level = indent
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.color.rgb = color
    r.font.bold = bold
    return p


def add_textbox(slide, left, top, width, height):
    from pptx.util import Emu
    txBox = slide.shapes.add_textbox(left, top, width, height)
    txBox.text_frame.word_wrap = True
    return txBox


def fill_content_slide(slide, bullets, start_top=Inches(1.6), left=Inches(0.75), width=Inches(10.5)):
    """Add bulleted content to a slide that only has a title placeholder."""
    tb = add_textbox(slide, left, start_top, width, Inches(4.2))
    tf = tb.text_frame
    tf.word_wrap = True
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
                add_para(tf, f"•  {sb}", size=12, color=INK2, space_before=Pt(4))
        else:
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.space_before = Pt(8)
            r = p.add_run()
            r.text = f"•  {item}"
            r.font.size = Pt(13)
            r.font.color.rgb = INK2


# ── Slide 3: Impact / Potential Value ──
s = slides[2]
fill_content_slide(s, [
    ("The Problem", [
        "Manual UX testing is slow, expensive, and subjective — a single usability study costs $5,000–$15,000 and takes weeks.",
        "Accessibility compliance (WCAG 2.2 AA) requires specialized expertise most teams lack.",
        "Real user testing happens too late in the cycle — bugs found post-launch cost 10x more to fix.",
    ]),
    ("Our Impact", [
        "Reduces UX evaluation time from weeks to under 5 minutes per site — a 99% time reduction.",
        "Catches accessibility violations (contrast, focus, labels) with measured evidence, not guesswork.",
        "Three diverse AI personas surface issues that a single tester would miss — accessibility, usability, and efficiency gaps in one run.",
        "Findings come with severity, friction codes, and suggested fixes — actionable from day one.",
        "Enables continuous UX testing in CI/CD pipelines — test every deploy, not just before launch.",
    ]),
    ("Business Value", [
        "Any e-commerce team can run persona-based UX tests without hiring a UX research firm.",
        "Directly applicable to Hexaware's client delivery — QA teams can validate UX alongside functional testing.",
    ]),
])


# ── Slide 4: Solution Proposed ──
s = slides[3]
# Left side: Solution Highlights (shape "Content area 1" / "Heading 1")
for shape in s.shapes:
    if shape.name == "Heading 1":
        set_text(shape, "Solution Highlights", size=18, bold=True, color=INK)
    elif shape.name == "Content area 1":
        tf = shape.text_frame
        tf.word_wrap = True
        tf.clear()
        items = [
            "AI personas (First-Time User, Low-Vision User, Impatient Power User) navigate a real website using browser automation.",
            "Each persona has distinct behavioral rules — the low-vision user tests with keyboard-first navigation and flags contrast failures; the power user abandons after too many redundant steps.",
            "Personas think aloud at every step, producing a natural-language trail of UX observations grounded in what they actually see on screen.",
            "An AI design reviewer cross-checks every finding against established UX and accessibility rules, grading evidence as measured, observed, or inferred.",
            "A human UX lead reviews AI-validated findings: Accept, Reject, or Needs Info — combining AI speed with human judgment.",
        ]
        for i, item in enumerate(items):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.space_before = Pt(8)
            r = p.add_run()
            r.text = f"•  {item}"
            r.font.size = Pt(10)
            r.font.color.rgb = INK2

    elif shape.name == "Heading 2":
        set_text(shape, "Key Features", size=18, bold=True, color=INK)
    elif shape.name == "Content area 2":
        tf = shape.text_frame
        tf.word_wrap = True
        tf.clear()
        items = [
            "Live Dashboard — watch personas navigate in real time via Server-Sent Events; see thoughts, actions, and screenshots appear step by step.",
            "Severity-Sorted Findings — every issue ranked critical / high / medium / low with friction codes (F1–F6: dead end, confusing label, too many steps, unclear error, abandonment, missing feedback).",
            "Accessibility Scanning — built-in a11y_scan() measures text contrast ratios, font sizes, unnamed controls, and form-border contrast (WCAG 1.4.11) on every page.",
            "Cross-Persona Consensus — when multiple personas hit the same problem, the report highlights it as a shared issue with elevated confidence.",
            "Before/After Comparison — re-run after fixes and compare KPIs (completion rate, step count, finding count) side by side.",
            "Export to CSV or Jira-ready JSON — findings flow directly into bug trackers.",
        ]
        for i, item in enumerate(items):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.space_before = Pt(8)
            r = p.add_run()
            r.text = f"•  {item}"
            r.font.size = Pt(10)
            r.font.color.rgb = INK2


# ── Slide 5: Technologies Used ──
s = slides[4]
fill_content_slide(s, [
    ("AI & Automation", [
        "Azure OpenAI (GPT) — powers persona simulation, findings extraction, report synthesis, and AI design review",
        "browser-use v1.0 — LLM-driven browser automation framework built on Playwright; personas navigate via REPL cells",
        "LangGraph — orchestrates the sequential persona pipeline (persona nodes → report node → review node)",
    ]),
    ("Backend", [
        "FastAPI (Python) — REST API + SSE streaming for live run updates",
        "Pydantic — structured output schemas for findings, reviews, and reports",
        "SSE (Server-Sent Events) — real-time event streaming from agent to dashboard",
        "Playwright — headless Chromium browser for persona navigation",
    ]),
    ("Frontend", [
        "React 19 + TypeScript — single-page dashboard with live updates",
        "Vite — fast dev server and build tool",
        "Tailwind CSS v4 — utility-first styling with custom design tokens",
        "Atkinson Hyperlegible Next — accessible font (the product tests for low vision, so the dashboard meets WCAG AA itself)",
    ]),
])


# ── Slide 6: Gen AI Tool Utilization ──
s = slides[5]
fill_content_slide(s, [
    ("Azure OpenAI — Core Intelligence (4 distinct uses)", [
        "Persona Simulation: each persona is a GPT-driven agent with a system prompt encoding traits, behavioral rules, and voice — the LLM decides what to click, what to type, and what to think, like a real user",
        "Findings Extraction: a second LLM pass reviews the step log, filters automation artifacts, and extracts UX issues the persona noticed but didn't formally report",
        "Report Synthesis: a third LLM call compares all personas' sessions, identifies consensus issues, picks the most vivid quotes, and writes a cross-persona narrative",
        "AI Design Review: a multimodal call sends each finding's screenshot + persona thought to a reviewer prompt grounded in UX heuristics (Nielsen, WCAG, accessibility rules) — returns confirmed / disputed / unsure verdicts with evidence grades",
    ]),
    ("browser-use — LLM-to-Browser Bridge", [
        "The LLM writes Python cells; browser-use executes them against a live Chromium instance",
        "Pre-loaded helpers (click, type_into, a11y_scan, tab_through, screenshot) let the LLM interact by visible label, not CSS selectors",
        "The persona never sees code — it thinks and acts like a human, using the helpers as natural extensions of mouse and keyboard",
    ]),
    ("Claude Code — Development Accelerator", [
        "Used throughout the hackathon for code generation, debugging, architecture design, dashboard styling (impeccable/hallmark/taste design tools), and QA bug triage",
    ]),
])


# ── Slide 7: System Architecture ──
s = slides[6]
# Remove the guidance text
for shape in s.shapes:
    if shape.name == "Guidance":
        clear_shape(shape)
        tf = shape.text_frame
        tf.clear()
# Insert architecture diagram
s.shapes.add_picture(
    r"C:\Users\2000163781\Documents\12Hrs Hackathon\docs\architecture.png",
    Inches(0.5), Inches(1.5), Inches(11.3), Inches(4.8),
)


# ── Slide 8: Solution Alignment with Hexaware's Objective ──
s = slides[7]
fill_content_slide(s, [
    ("Quality Engineering & Test Automation", [
        "Automates a traditionally manual UX/accessibility testing process — aligns with Hexaware's QA transformation practice.",
        "AI personas act as virtual usability testers, reducing dependency on manual test cycles.",
        "Findings are structured, severity-ranked, and exportable — ready for integration into existing QA workflows.",
    ]),
    ("AI-First Innovation", [
        "Demonstrates practical Gen AI beyond chatbots — LLMs driving browser automation with persona-specific behavior.",
        "Multi-agent orchestration (LangGraph) shows enterprise-grade AI pipeline architecture.",
        "AI reviewer validates AI findings — a layered AI approach that builds trust in automated results.",
    ]),
    ("Client Delivery Value", [
        "Any Hexaware client with a web application can run persona-based UX tests as part of delivery QA.",
        "Accessibility compliance checking (WCAG 2.2 AA) supports clients in regulated industries (banking, healthcare, government).",
        "Before/After comparison enables measurable proof of UX improvement across releases.",
    ]),
])


# ── Slide 9: How it works — Functional Architecture ──
s = slides[8]
for shape in s.shapes:
    if shape.name == "Functional Architecture":
        set_text(shape, "Functional Architecture", size=16, bold=True, color=INK)

tb = add_textbox(s, Inches(0.75), Inches(2.2), Inches(10.5), Inches(4.0))
tf = tb.text_frame
tf.word_wrap = True

steps = [
    ("1. Test Configuration", "User enters a target URL and selects which personas to run (First-Time, Low-Vision, Power User). Chooses full checkout journey or short browse-to-cart journey."),
    ("2. Persona Navigation", "Each AI persona navigates the site in a real headless browser. It reads the page, thinks aloud about what it sees, takes screenshots, and interacts using visible labels — exactly as a human tester would."),
    ("3. Friction Detection", "The persona's behavioral rules trigger friction detection: a first-time user flags jargon and missing confirmations; a low-vision user measures contrast and tests keyboard navigation; a power user counts unnecessary steps and abandons if too many."),
    ("4. Findings Extraction", "An AI researcher reviews the full step log, removes automation artifacts, and extracts additional issues the persona experienced but didn't formally report. Each finding gets a severity level and friction code (F1–F6)."),
    ("5. Cross-Persona Report", "A synthesis pass compares all personas' journeys, identifies consensus issues (same problem hit by multiple personas), picks the most telling quotes, and writes a narrative summary."),
    ("6. AI Design Review", "A multimodal reviewer checks every finding against its screenshot and UX/accessibility rules. Each finding gets a verdict (confirmed/disputed/unsure) with an evidence grade and a suggested fix."),
    ("7. Human Review & Export", "The UX lead reviews AI-validated findings in the dashboard: Accept, Reject, or Needs Info. Accepted findings export to CSV or Jira-ready JSON."),
]
for i, (title, desc) in enumerate(steps):
    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
    p.space_before = Pt(6)
    r = p.add_run()
    r.text = title
    r.font.size = Pt(11)
    r.font.color.rgb = INK
    r.font.bold = True
    r2 = p.add_run()
    r2.text = f"  —  {desc}"
    r2.font.size = Pt(10)
    r2.font.color.rgb = INK2


# ── Slide 10: How It Works — Technical Architecture ──
s = slides[9]
for shape in s.shapes:
    if shape.name == "Technical Architecture":
        set_text(shape, "Technical Architecture", size=16, bold=True, color=INK)

tb = add_textbox(s, Inches(0.75), Inches(2.2), Inches(10.5), Inches(4.0))
tf = tb.text_frame
tf.word_wrap = True

sections = [
    ("Agent Layer (Python)", [
        "browser-use v1.0 Agent: receives a task prompt + persona system message, writes Python REPL cells to navigate",
        "Pre-loaded helpers: click(), type_into(), a11y_scan(), tab_through(), screenshot() — interact by visible label",
        "think() helper: captures persona's inner monologue + action description at each step, writes to thoughts.jsonl",
        "StepHandler: monitors browser-use logs, collects screenshots, and emits SSE events per step",
    ]),
    ("Orchestration Layer (LangGraph)", [
        "Sequential StateGraph: persona_1 → persona_2 → persona_3 → report → review → END",
        "Each persona node runs the full browser session, extracts findings, and emits events",
        "Report node: code-merges findings (dedup by similarity), then LLM synthesis for narrative + consensus",
        "Review node: multimodal Azure OpenAI call with screenshots + UX rules → verdict per finding",
    ]),
    ("API Layer (FastAPI)", [
        "POST /api/runs/start — spawns a worker thread with its own event loop for browser-use",
        "GET /api/runs/stream — SSE endpoint replaying events (live for active runs, paced for demo cache)",
        "REST endpoints: list runs, get run details, review findings, compare runs, export findings",
        "File-based storage: runs/<run_id>/ with meta.json, persona_*.json, report.json, screenshots/",
    ]),
    ("Dashboard Layer (React + Vite + Tailwind)", [
        "Single-page app consuming SSE stream — renders steps, findings, and report as events arrive",
        "Persona picker, journey selector, live status bar, step-by-step viewer with screenshots + thoughts",
        "Review queue: AI verdict + human Accept/Reject/Needs Info per finding",
        "Custom design tokens (oklch colors, Atkinson Hyperlegible font) — WCAG AA compliant dashboard",
    ]),
]
for i, (heading, items) in enumerate(sections):
    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
    p.space_before = Pt(10)
    r = p.add_run()
    r.text = heading
    r.font.size = Pt(12)
    r.font.color.rgb = INK
    r.font.bold = True
    for item in items:
        add_para(tf, f"•  {item}", size=9, color=INK2, space_before=Pt(2))


# ── Slide 11: Innovation and Creativity ──
s = slides[10]
fill_content_slide(s, [
    ("Persona-Based Testing (not just automation)", [
        "Unlike Selenium scripts that check if elements exist, our personas perceive the page as humans do — a low-vision user squints at small text, a first-timer hesitates at jargon, a power user counts wasted clicks.",
        "The think-aloud protocol comes from real UX research methodology, now automated with LLMs.",
    ]),
    ("Multi-Perspective Discovery", [
        "Three personas find fundamentally different issues on the same page: accessibility barriers, usability confusion, and efficiency friction — one run covers what would take three separate test sessions.",
    ]),
    ("Measured, Not Guessed", [
        "Built-in a11y_scan() measures actual contrast ratios, font sizes, focus visibility, and form-border contrast against WCAG thresholds — findings cite numbers, not opinions.",
        "The low-vision persona uses tab_through() to test real keyboard navigation order, exposing controls that never receive focus.",
    ]),
    ("Layered AI Validation", [
        "AI generates findings → AI validates findings against UX rules → human reviews validated findings. This three-layer approach (agent → reviewer → human) produces higher-quality results than any single layer alone.",
        "Evidence grading (measured / observed / inferred) lets the reviewer trust measured accessibility violations while scrutinizing inferred ones.",
    ]),
])


# ── Slide 12: Scalability, Performance and Security ──
s = slides[11]
fill_content_slide(s, [
    ("Scalability", [
        "Persona definitions are data-driven (personas.py): adding a new persona = adding one dictionary entry. Currently 5 personas defined (3 default + elderly + non-native English speaker).",
        "Journey types are configurable (full checkout vs. short browse-to-cart) — extendable to any user flow.",
        "File-based run storage (runs/<run_id>/) scales horizontally — each run is self-contained with its own JSON + screenshots.",
        "Architecture supports parallel persona runs (LangGraph fan-out) for faster execution when rate limits allow.",
    ]),
    ("Performance", [
        "A full 3-persona run completes in under 4 minutes (~25–50 LLM requests total).",
        "SSE streaming delivers real-time updates — no polling, no WebSocket complexity.",
        "Cached demo runs replay instantly with configurable pacing for presentations.",
        "Headless Chromium minimizes resource usage — no GPU needed for rendering.",
    ]),
    ("Security", [
        "URL validation: only http:// and https:// schemes accepted — blocks javascript:, file:, and data: injection.",
        "Run isolation: each run operates in its own directory with sanitized path traversal checks.",
        "Screenshot filenames validated with regex allowlist before serving.",
        "No user credentials stored — demo credentials are public (Sauce Demo's standard_user).",
        "API keys loaded from .env, never committed to the repository.",
    ]),
])


# ── Slide 13: Best practices and industry standards ──
s = slides[12]
fill_content_slide(s, [
    ("WCAG 2.2 AA Compliance", [
        "Built-in accessibility scanning checks text contrast (≥4.5:1), non-text contrast on form controls (≥3:1 per WCAG 1.4.11), minimum text size (16px for body), visible focus indicators, and accessible names on interactive elements.",
        "The dashboard itself meets WCAG AA: severity is never conveyed by color alone (always paired with text), visible focus rings on all controls, keyboard-operable, and reduced-motion support.",
    ]),
    ("Nielsen's Usability Heuristics", [
        "AI design reviewer checks findings against visibility of system status, match with real world (plain language), recognition over recall (labels on icons), error recovery, and cognitive load — grounded in established UX heuristics.",
    ]),
    ("Think-Aloud Protocol", [
        "Standard UX research methodology: participants verbalize thoughts while completing tasks. Our AI personas do the same — their think() output produces a natural-language trail that is both evidence and narrative.",
    ]),
    ("Structured Friction Detection", [
        "Six friction codes (F1–F6) classify UX issues by type: dead end, confusing label, too many steps, unclear error, abandonment, missing feedback. This taxonomy enables systematic tracking and prioritization across runs.",
    ]),
    ("Software Engineering Practices", [
        "Typed data schemas (Pydantic models + TypeScript interfaces) for all API contracts.",
        "Event-driven architecture: SSE events are the single source of truth for run state.",
        "Separation of concerns: agent (persona logic), backend (API + orchestration), dashboard (presentation).",
    ]),
])


# ── Slide 14: User Experience ──
s = slides[13]
fill_content_slide(s, [
    ("Dashboard Design", [
        "Single-page layout with progressive disclosure — idle state shows only the URL input and earlier runs; live view, personas, report, and review queue appear once a run starts.",
        "Persona picker lets users choose which personas to include before starting a test.",
        "Live status bar shows current persona and step number during a run, with a 'Back to home' button.",
    ]),
    ("Real-Time Feedback", [
        "SSE-powered live feed: watch each persona's thoughts, actions, and screenshots appear in real time as the test runs.",
        "Step-by-step viewer with filmstrip navigation — click any step to see its screenshot and the persona's inner monologue.",
        "Findings appear immediately as each persona completes, severity-sorted with expandable detail rows.",
    ]),
    ("Review Workflow", [
        "AI design review verdicts (confirmed / disputed / unsure) displayed inline with evidence grades and rule citations.",
        "One-click Accept / Reject / Needs Info for each finding — reviewer notes saved per finding.",
        "Progress indicator shows 'N of M reviewed' for the current run.",
    ]),
    ("Accessibility of the Dashboard Itself", [
        "Atkinson Hyperlegible Next font — designed for readability at all sizes.",
        "Severity badges always pair color with text label (critical, high, medium, low).",
        "Full keyboard navigation, visible focus rings, respects prefers-reduced-motion.",
        "Light and dark mode with carefully tuned oklch color tokens for consistent contrast.",
    ]),
])


# ── Slide 15: Console Output Details ──
s = slides[14]
for shape in s.shapes:
    if shape.name == "Guidance":
        clear_shape(shape)
        tf = shape.text_frame
        tf.clear()

tb = add_textbox(s, Inches(0.75), Inches(1.6), Inches(10.5), Inches(4.5))
tf = tb.text_frame
tf.word_wrap = True

p = tf.paragraphs[0]
r = p.add_run()
r.text = "GitHub Repository"
r.font.size = Pt(16)
r.font.color.rgb = INK
r.font.bold = True

add_para(tf, "https://github.com/Vikram220704/AI-Persona-Based-UX-Testing-Agent", size=13, color=ACCENT, bold=False, space_before=Pt(6))
add_para(tf, "Branch: dev-vikram", size=11, color=INK2, space_before=Pt(4))

p2 = tf.add_paragraph()
p2.space_before = Pt(20)
r2 = p2.add_run()
r2.text = "Working Prototype"
r2.font.size = Pt(16)
r2.font.color.rgb = INK
r2.font.bold = True

add_para(tf, "To run the application:", size=12, color=INK2, space_before=Pt(8))
add_para(tf, "1.  Clone the repo and install dependencies:  pip install -r requirements.txt  &&  playwright install", size=11, color=INK2, space_before=Pt(4))
add_para(tf, "2.  Add Azure OpenAI credentials to .env (AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY, AZURE_OPENAI_DEPLOYMENT)", size=11, color=INK2, space_before=Pt(4))
add_para(tf, "3.  Start backend:  python -m uvicorn backend.main:app --port 8000", size=11, color=INK2, space_before=Pt(4))
add_para(tf, "4.  Start frontend:  cd dashboard && npm install && npm run dev", size=11, color=INK2, space_before=Pt(4))
add_para(tf, "5.  Open http://localhost:5173 — click 'Replay demo run' for cached demo, or enter a URL and click 'Start test'", size=11, color=INK2, space_before=Pt(4))

p3 = tf.add_paragraph()
p3.space_before = Pt(20)
r3 = p3.add_run()
r3.text = "Demo"
r3.font.size = Pt(16)
r3.font.color.rgb = INK
r3.font.bold = True

add_para(tf, "A pre-cached demo run (3 personas testing saucedemo.com) is included — no API key needed for the replay.", size=12, color=INK2, space_before=Pt(8))
add_para(tf, "Live runs require Azure OpenAI API access.", size=12, color=INK2, space_before=Pt(4))


prs.save(OUT)
print(f"Saved to {OUT}")
