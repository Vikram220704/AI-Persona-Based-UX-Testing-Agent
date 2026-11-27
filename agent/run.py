"""Run personas against a URL with browser-use + Azure OpenAI as a LangGraph chain (one node per persona, then a
report node, then an AI design review node). Emits the DESIGN_PLAN.md SSE events and persists runs/<run_id>/.

    python -m agent.run [url] [persona ...] [--short] [--account=problem_user]
"""
import asyncio
import itertools
import json
import logging
import operator
import os
import re
import shutil
import sys
import threading
import time
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Annotated, Literal, TypedDict

import base64

from browser_use import Agent, Browser
from dotenv import load_dotenv
from langgraph.graph import END, START, StateGraph
from openai import AzureOpenAI
from pydantic import BaseModel, Field
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider

from agent.personas import BASELINE, DEFAULT_ACCOUNT, DEFAULT_PERSONAS, PERSONAS, TASKS, system_message

ROOT = Path(__file__).resolve().parent.parent
RUNS = ROOT / "runs"
load_dotenv(ROOT / ".env")
MODEL = os.getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-5.6-luna")
ANALYSIS_MODEL = os.getenv("AZURE_OPENAI_ANALYSIS_DEPLOYMENT", MODEL)
MAX_STEPS = int(os.getenv("MAX_STEPS", "50"))
TIMEOUT_S = int(os.getenv("TIMEOUT_S", "420"))
SEVERITY = ["critical", "high", "medium", "low"]
STEP_LINE = re.compile(r"step \d+: (.*)", re.S)
TOOL_NOISE = re.compile(
    r"(require[sd]? (multiple|redundant) (interaction|input|click)"
    r"|did not register|multiple.* to register"
    r"|re-?enter.* (field|input)|re-?type)", re.I)
log = logging.getLogger(__name__)

Severity = Literal["critical", "high", "medium", "low"]
EvidenceGrade = Literal["measured", "observed", "inferred"]
FrictionCode = Literal["F1", "F2", "F3", "F4", "F5", "F6"]


class Finding(BaseModel):
    step: int = Field(description="step number think() printed when the issue happened")
    issue: str = Field(description="what went wrong, from the persona's point of view")
    severity: Severity
    category: Literal["accessibility", "usability", "content", "navigation", "performance"]
    friction_code: FrictionCode | None = Field(None, description=(
        "F1=dead end, F2=confusing label, F3=too many steps, F4=unclear error, F5=abandonment, F6=missing feedback"))
    suggested_fix: str = Field("", description="one concrete change to the site that would fix this issue, naming the element")


class PersonaResult(BaseModel):
    completed: bool = Field(description="true only if you reached the end of the journey described in the task")
    findings: list[Finding]
    summary: str = Field(description="two or three sentences, in character, on how the journey went")


class Extracted(BaseModel):
    findings: list[Finding]
    tooling: list[int] = Field(default_factory=list, description=(
        "0-based indexes of already-reported issues that describe the participant's own automation (selectors, "
        "js(), typing helpers, input events, CDP) rather than the site"))


class Consensus(BaseModel):
    issue: str
    severity: Severity
    finding_ids: list[str]


class Quote(BaseModel):
    persona: str
    step: int = Field(description="step whose thought is the most telling one for this persona")


class Reword(BaseModel):
    finding_id: str
    issue: str = Field(description="one neutral sentence about the site, not in any one persona's voice")


class Synthesis(BaseModel):
    narrative: str = Field(description="3-6 sentences comparing how the personas experienced the site")
    consensus: list[Consensus] = Field(description="the same underlying issue hit by two or more personas")
    quotes: list[Quote]
    neutral: list[Reword] = Field(default_factory=list, description="a rewording of each finding shared by several personas")


# The parts of the impeccable, hallmark and taste skills that judge someone else's site rather than build our own.
REVIEW_RULES = [
    "impeccable, visibility of system status: every action confirms what happened (added to cart, saved, submitted)",
    "impeccable, match with the real world: plain language, no developer text or unexplained jargon in the UI",
    "impeccable, recognition over recall: icons carry text labels; options are visible, not hidden",
    "impeccable, error recovery: an error names what failed and how to fix it, next to the field",
    "impeccable, visual hierarchy: one primary action per screen, two or three secondary, the rest muted",
    "impeccable, cognitive load: four options or fewer at a decision point; no step between intent and result that adds nothing",
    "impeccable, contrast: body text at least 4.5:1, large text and control borders at least 3:1",
    "hallmark, focus: every interactive element shows a visible focus ring, instantly",
    "hallmark, readable type: body text 16px or more",
    "taste, labels: every control has a name and a visible label; pictures have alt text",
    "taste, copy: buttons name a verb and an object; headings name a thing",
    "taste, forms: each error sits under its own field; a confirmation appears only after a real send",
    "taste, tap size: every control outside running text is at least 44px tall",
]
Verdict = Literal["confirmed", "disputed", "unsure"]


class AIReview(BaseModel):
    finding_id: str
    verdict: Verdict = Field(description=(
        "confirmed = the screenshot and thought support the finding; disputed = the evidence contradicts it or it is "
        "about the participant's automation, not the site; unsure = the evidence cannot settle it"))
    evidence_grade: EvidenceGrade = Field(description=(
        "measured = the step thought cites numbers from a11y_scan or tab_through (contrast ratios, px sizes, "
        "focus-visible results); observed = the persona directly experienced and described the issue; "
        "inferred = only the screenshot, no direct evidence in the thought"))
    rule: str = Field(description="the one rule from the list that applies, by the name before its colon, e.g. 'hallmark, focus'")
    note: str = Field(description="one sentence under 25 words: the reviewer's judgement, naming the actual element")
    fix: str = Field(description="one concrete change to the site, naming the element")


class Reviews(BaseModel):
    reviews: list[AIReview]


class Impact(BaseModel):
    finding_id: str
    before: str = Field(description="what the issue cost this persona at that action, from the log, one sentence")
    after: str = Field(description=(
        "what this persona would most likely have done at that action with the fix in place, one concrete sentence "
        "in the past conditional, e.g. 'would have seen \"Added to cart\" and gone straight to checkout'"))
    steps_saved: int = Field(description="steps in the log spent only because of this issue, which the fix removes; 0 if none")
    unblocks: bool = Field(description="true only if this issue is the reason the persona abandoned, timed out or failed")


class Impacts(BaseModel):
    impacts: list[Impact]



def _azure_client() -> AzureOpenAI:
    return AzureOpenAI(
        azure_endpoint=os.environ["AZURE_OPENAI_ENDPOINT"],
        api_key=os.environ["AZURE_OPENAI_KEY"],
        api_version="2025-04-01-preview",
        max_retries=7,
    )


def _image_part(data: bytes, mime_type: str = "image/jpeg") -> dict:
    return {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{base64.b64encode(data).decode()}"}}


def ask(prompt: str | list, schema):
    """One structured Azure OpenAI call; a list prompt mixes text and image parts."""
    client = _azure_client()
    if isinstance(prompt, list):
        content = []
        for part in prompt:
            if isinstance(part, str):
                content.append({"type": "text", "text": part})
            elif isinstance(part, dict):
                content.append(part)
        messages = [{"role": "user", "content": content}]
    else:
        messages = [{"role": "user", "content": prompt}]
    return client.beta.chat.completions.parse(
        model=ANALYSIS_MODEL, messages=messages, response_format=schema,
    ).choices[0].message.parsed


class StepHandler(logging.Handler):
    """browser-use 1.0 logs one INFO line per REPL cell: 'step N: <first code line>[ -> <error>]'."""

    def __init__(self, on_step):
        super().__init__()
        self.thread, self.on_step = threading.get_ident(), on_step

    def emit(self, record):
        m = STEP_LINE.match(record.getMessage())
        if m and record.thread == self.thread:  # only this run's event loop thread
            code, _, error = m[1].partition(" -> ")
            self.on_step(code, error)


def run_persona(run_id: str, persona: str, url: str, journey: str, account: str, run_dir: Path, emit) -> dict:
    workspace = run_dir / "workspace" / persona
    state = workspace / ".browser-use"
    shots, thoughts_log = state / "screenshots", state / "thoughts.jsonl"
    (state / "agent-workspace").mkdir(parents=True, exist_ok=True)
    # think() carries the thought inside its cell, so one step costs one model request
    shutil.copy(Path(__file__).with_name("repl_helpers.py"), state / "agent-workspace" / "agent_helpers.py")
    (state / "start_url.txt").write_text(url, encoding="utf-8")
    steps, seen, read = [], set(), [0]

    def _collect_new_shots(n: int) -> list[str]:
        """Copy new screenshots from browser-use's folder, return their API URLs."""
        urls = []
        for src in sorted(shots.glob("*.jpg")):
            if src.name not in seen:
                seen.add(src.name)
                name = f"{persona}_step{n}.jpg" if not urls else f"{persona}_step{n}_{len(urls) + 1}.jpg"
                shutil.copy(src, run_dir / "screenshots" / name)
                urls.append(f"/api/screenshots/{run_id}/{name}")
        return urls

    def on_step(code, error=""):
        lines = thoughts_log.read_text(encoding="utf-8").splitlines() if thoughts_log.exists() else []
        said, read[0] = [json.loads(line) for line in lines[read[0]:]], len(lines)
        if not said:
            return  # a cell without think() is the agent poking at its own code, not a user step
        n = len(steps) + 1
        # think() captures a screenshot at the start of every cell (what the persona sees NOW),
        # so all new screenshots belong to this step
        urls = _collect_new_shots(n)
        step = {
            "step_num": n,
            "action": said[-1]["action"] if said else code,
            "thought": " ".join(t["thought"] for t in said),
            "screenshot": urls[0] if urls else None,
            "screenshots": urls,
            "code": code,
            "error": error or None,
        }
        scans = [t["a11y"] for t in said if t.get("a11y")]
        if scans:
            step["a11y"] = scans
        steps.append(step)
        emit({"event": "step", "persona": persona, **{k: step[k] for k in ("step_num", "action", "thought", "screenshot")}})

    from openai import AsyncAzureOpenAI
    azure_async = AsyncAzureOpenAI(
        azure_endpoint=os.environ["AZURE_OPENAI_ENDPOINT"],
        api_key=os.environ["AZURE_OPENAI_KEY"],
        api_version="2025-04-01-preview",
        max_retries=6,
    )
    agent = Agent(
        TASKS[journey].format(url=url, account=account),
        OpenAIChatModel(MODEL, provider=OpenAIProvider(openai_client=azure_async)),
        browser=Browser("chromium", headless=True),
        workspace=workspace,
        extend_system_message=system_message(persona),
        output_model_schema=PersonaResult,
        judge=False,
    )
    handler, bu_log = StepHandler(on_step), logging.getLogger("browser_use")
    bu_log.addHandler(handler)
    try:
        history = asyncio.run(agent.run(max_steps=MAX_STEPS, timeout=TIMEOUT_S))
    finally:
        bu_log.removeHandler(handler)

    out = history.structured_output
    completed = bool(out and out.completed)
    if history.status == "error":
        outcome = "error"
    elif completed:
        outcome = "completed"
    elif history.status != "completed" or history.steps >= MAX_STEPS or history.duration_s >= 0.9 * TIMEOUT_S:
        outcome = "timeout"  # budget hit: browser-use still returns 'completed' after its forced delivery turn
    else:
        outcome = "abandoned"
    findings = [f.model_dump() for f in out.findings] if out else []
    return {
        "status": history.status,  # browser-use: completed | timeout | max_steps | error
        "outcome": outcome,
        "completed": completed,
        "summary": out.summary if out else history.text,
        "error": history.error,
        "duration_s": round(history.duration_s, 1),
        "model_requests": history.steps,
        "steps": steps,
        "findings": findings,
    }


def extract_findings(persona: str, result: dict) -> list[dict]:
    """LLM pass over the step log: the persona's own findings minus automation artifacts, plus issues it lived
    through but did not report itself."""
    if not result["steps"]:
        return result["findings"]
    p = PERSONAS[persona]
    trail = "\n".join(
        f"step {s['step_num']}: action={s['action']!r} thought={s['thought']!r}"
        + (f" error={s['error']!r}" if s.get("error") else "")
        + (" [TOOL_RETRY]" if s.get("tool_retry") else "")
        + "".join(f" a11y_scan={json.dumps(a)}" for a in s.get("a11y", []))
        for s in result["steps"])
    prompt = (
        f"You are a senior UX researcher reviewing a usability session.\nParticipant: {p['name']} ({p['traits']}).\n"
        f"Outcome: {result['outcome']}. Participant's summary: {result['summary']}\n\nSession log:\n{trail}\n\n"
        "Issues the participant already reported:\n"
        + "\n".join(f"[{i}] {json.dumps(f)}" for i, f in enumerate(result["findings"])) + "\n\n"
        "The participant is an AI driving the browser with code, so some reported issues are about its own automation "
        "rather than the site, e.g. values not registering when set via property assignment / type_text / input "
        "events, selectors or elements not found, coordinates, a scripted click needing a retry, script syntax "
        "errors, accessibility-tree or screenshot problems, or anything about the participant's own instructions, "
        "helpers or tools. Steps marked [TOOL_RETRY] had an error and were retried with the same action — findings "
        "about those steps are almost certainly about the automation, not the site. Also exclude findings that "
        "describe 'requiring multiple interactions', 'redundant input for submission', or 'did not register' — "
        "these are retry artifacts, not site problems. List the indexes of such issues in `tooling`. In "
        "`findings`, list ADDITIONAL issues about the site itself (labels, copy, feedback, contrast, focus, layout, "
        "number of steps) that the participant clearly noticed in its thoughts and that the reported list does not "
        "already cover, even reworded. Never add automation issues or generic advice.\n\n"
        "LOOK BEYOND EXPLICIT COMPLAINTS: Scan every thought for usability observations the participant noticed but "
        "did not formally report — jargon or developer-facing language in user-visible text (e.g. function names, "
        "camelCase, code snippets in product descriptions), missing or unclear feedback after actions, confusing "
        "navigation, unexpected page transitions, or unclear labels. If a thought comments on something problematic "
        "and the participant simply moved on, that is STILL a finding — the participant adapted, but a real user "
        "might not. Extract it.\n\n"
        "ACCESSIBILITY SCANS: Steps carrying a11y_scan include an automatic WCAG scan of the page the participant "
        "saw at that step. For every participant, report each distinct measured problem it shows that the reported "
        "list does not already cover, as category accessibility at the step where that page was first scanned, "
        "quoting the measured numbers: text contrast below 4.5:1 (quote the text and ratio), controls without an "
        "accessible name, form-control borders below 3:1. Report text below 16px only when it is body copy, prices "
        "or form labels and only for participants whose traits mention reading or vision. One finding per problem "
        "type per page, listing up to three examples; skip decorative or hidden text.\n\n"
        "STEP NUMBERS: For each finding, cite the EXACT step number from the session log where the evidence first "
        "appeared (the step whose thought or action first shows the problem). Do NOT default to step 1 unless the "
        "problem truly appeared at login. Cross-check with the log.\n\n"
        "LANGUAGE: Write each issue in neutral, factual language — NOT in-character quotes or first-person. "
        "Example: 'Cart icon has no accessible name (aria-label missing)' — not 'I couldn't tell what that icon was'. "
        "Verify factual claims against the log: use the actual labels, field names, and page elements mentioned in "
        "the session, not paraphrases.\n\n"
        "SEVERITY RUBRIC: critical = blocks journey completion entirely; high = significant friction or accessibility "
        "barrier; medium = noticeable problem but workaround exists; low = minor annoyance or cosmetic issue. "
        "Apply consistently.\n\n"
        "FRICTION CODE: Classify each finding with a friction code if one fits: "
        "F1=dead end (no actionable next step), F2=confusing label (uncertainty about element meaning), "
        "F3=too many steps (redundant steps flagged), F4=unclear error (error with no clear resolution), "
        "F5=abandonment (persona gave up), F6=missing feedback (action produced no visible response). "
        "Set friction_code to null if none fits.\n\n"
        "Use an empty list where nothing applies."
    )
    x = ask(prompt, Extracted)
    kept = [f for i, f in enumerate(result["findings"]) if i not in x.tooling and not TOOL_NOISE.search(f.get("issue", ""))]
    added = [f.model_dump() for f in x.findings if not TOOL_NOISE.search(f.issue)]
    return kept + added


def similar(a: str, b: str) -> bool:
    return SequenceMatcher(None, a.lower(), b.lower()).ratio() >= 0.8


def merge(findings: list[dict]) -> list[dict]:
    """Severity-sorted findings with near-identical issues folded into the most severe one."""
    merged = []
    for f in sorted(findings, key=lambda f: SEVERITY.index(f["severity"])):
        twin = next((m for m in merged if m["category"] == f["category"] and similar(m["issue"], f["issue"])), None)
        if twin is None:
            merged.append(dict(f))
        elif f["persona"] != twin["persona"]:
            twin["personas"] = sorted({*twin.get("personas", [twin["persona"]]), f["persona"]})
    for m in merged:  # "First-Time User did not..." -> "First-Time User and Power User did not..."
        if "personas" in m:
            names = " and ".join(PERSONAS[p]["name"] for p in m["personas"])
            m["issue"] = m["issue"].replace(PERSONAS[m["persona"]]["name"], names)
    return merged


def build_report(results: dict[str, dict]) -> dict:
    findings = [f for r in results.values() for f in r["findings"]]
    merged = merge(findings)
    by_id = {m["id"]: m for m in merged}
    personas = {
        pid: {"completed": r["completed"], "steps_taken": len(r["steps"]), "outcome": r["outcome"],
              "quote": next((s["thought"] for s in r["steps"] if s["thought"]), "")}
        for pid, r in results.items()
    }
    report = {"narrative": "", "consensus": [], "personas": personas, "findings": merged}
    try:
        sessions = "\n\n".join(
            f"## {pid} ({PERSONAS[pid]['name']}): outcome={r['outcome']}, steps={len(r['steps'])}\n"
            f"summary: {r['summary']}\n"
            + "\n".join(f"step {s['step_num']} thought: {s['thought']}" for s in r["steps"] if s["thought"])
            for pid, r in results.items()
        )
        listed = "\n".join(f"{m['id']} [{m['severity']}] ({', '.join(m.get('personas', [m['persona']]))}): {m['issue']}"
                           for m in merged)
        s = ask(
            "You are a UX research lead. Several AI personas each tried the same shopping journey; their sessions are "
            "below.\n\n" + sessions + "\n\nFindings (id [severity] (personas): issue):\n" + listed + "\n\n"
            "NARRATIVE (3-6 sentences): For each persona, state whether they completed or abandoned and in how many "
            "steps. Cite specific finding IDs (e.g. 'f-003') when explaining what blocked or slowed them. Use "
            "concrete details from the session (actual labels, text, contrast ratios) — never vague statements like "
            "'some issues were found'. Talk only about the site, never the personas' automation code.\n\n"
            "CONSENSUS: Two findings describe the same underlying site problem if they affect the same element, "
            "feature, or user flow, even if the symptoms and wording differ. Examples of matches: 'icon-only cart "
            "button has no label' and 'cart link has no accessible name' (same element); 'no confirmation after adding "
            "to cart' and 'must navigate to cart to verify item was added' (same missing feedback); 'too many checkout "
            "steps' and 'separate cart page before checkout' (same redundant flow). Group aggressively: if two "
            "findings from different personas touch the same part of the site, they are probably about the same "
            "problem. Two out of three personas is a strong signal — do not require unanimous agreement.\n\n"
            "QUOTES: For each persona, pick the step whose thought is the most vivid, specific, in-character reaction "
            "to a real problem on the site. Avoid generic thoughts like 'looks good' or 'let me continue'.\n\n"
            "NEUTRAL: For each finding listed with several personas, give a neutral, factual rewording.",
            Synthesis,
        )
        report["narrative"] = s.narrative
        for c in s.consensus:
            ids = [i for i in dict.fromkeys(c.finding_ids) if i in by_id]
            who = sorted({p for i in ids for p in by_id[i].get("personas", [by_id[i]["persona"]])})
            if len(who) > 1:
                report["consensus"].append({"issue": c.issue, "severity": c.severity, "personas": who, "finding_ids": ids})
        for r in s.neutral:
            if "personas" in by_id.get(r.finding_id, {}):
                by_id[r.finding_id]["issue"] = r.issue
        for q in s.quotes:
            thought = next((st["thought"] for st in results.get(q.persona, {"steps": []})["steps"] if st["step_num"] == q.step), "")
            if thought:
                personas[q.persona]["quote"] = thought
    except Exception as e:  # the merged findings still make a report
        log.warning("report synthesis failed: %s", e)
        done = sum(p["completed"] for p in personas.values())
        report["narrative"] = f"{done} of {len(personas)} personas completed the journey; {len(findings)} findings."
    report["consensus"].sort(key=lambda c: SEVERITY.index(c["severity"]))
    return report


def review_findings(findings: list[dict], results: dict[str, dict], run_dir: Path) -> list[dict]:
    """One multimodal call: a design reviewer checks every finding against its screenshot, the persona's thought and
    REVIEW_RULES."""
    if not findings:
        return []
    thoughts = {(pid, s["step_num"]): s["thought"] for pid, r in results.items() for s in r["steps"]}
    parts: list = [
        "You are a senior UX and accessibility reviewer checking findings from AI personas who shopped a website. "
        "For each finding, look at its screenshot and the persona's thought at that step, decide whether the evidence "
        "supports it, and judge it against exactly one of these rules:\n- " + "\n- ".join(REVIEW_RULES) + "\n\n"
        "Be strict: dispute a finding that the screenshot contradicts or that describes the persona's own automation "
        "(selectors, scripts, retries) instead of the site. Name real elements you can see. Review every finding once.\n\n"
        "EVIDENCE GRADING: The persona's thought is PRIMARY EVIDENCE alongside the screenshot. When a thought cites "
        "specific numbers from a11y_scan() or tab_through() (contrast ratios, pixel sizes, focus-visible results), "
        "grade as 'measured' and prefer 'confirmed' over 'unsure' — the measurement already proves it, the screenshot "
        "does not need to. When the thought describes a direct experience with the site (not measurements but clear "
        "observation), grade as 'observed'. Only use 'inferred' when neither thought nor screenshot gives direct "
        "evidence. Do NOT say 'unsure' when the thought text already describes the problem clearly with specifics.\n"
    ]
    attached: dict[str, str] = {}  # screenshot file -> first finding id that attached it
    for f in findings:
        name = (f.get("screenshot") or "").rsplit("/", 1)[-1]
        thought = thoughts.get((f["persona"], f["step"]), "")
        parts.append(f"\n{f['id']} [{f['severity']}, {f['category']}] {f['persona']} at step {f['step']}: {f['issue']}\n"
                     f"Persona's thought at that step: {thought!r}")
        path = run_dir / "screenshots" / name
        if name in attached:
            parts.append(f"Screenshot: the same one as {attached[name]}.")
        elif name and path.is_file() and len(attached) < 12:
            attached[name] = f["id"]
            parts += ["Screenshot:", _image_part(path.read_bytes())]
        else:
            parts.append("No screenshot.")
    known = {f["id"] for f in findings}
    out = {}
    for r in ask(parts, Reviews).reviews:
        if r.finding_id in known and r.finding_id not in out:
            name = r.rule.split(":")[0].strip().lower()
            r.rule = next((rule for rule in REVIEW_RULES if rule.startswith(name)), r.rule)
            out[r.finding_id] = r.model_dump()
    return list(out.values())


def project_fixes(findings: list[dict], results: dict[str, dict]) -> list[dict]:
    """For the findings a human reviewer accepted: what each persona's journey would have looked like with the fix,
    grounded in that persona's own step log. A projection, not a re-run."""
    if not findings:
        return []
    involved = {p for f in findings for p in (f.get("personas") or [f["persona"]]) if p in results}
    logs = "\n\n".join(
        f"{PERSONAS[p]['name']} ({p}), outcome {results[p].get('outcome')}, summary: {results[p].get('summary')!r}\n"
        + "\n".join(f"step {s['step_num']}: action={s['action']!r} thought={s['thought']!r}" for s in results[p]["steps"])
        for p in sorted(involved))
    issues = "\n".join(
        f"{f['id']} [{f['severity']}] {', '.join(f.get('personas') or [f['persona']])} at step {f['step']}: {f['issue']}"
        f" | fix: {f.get('suggested_fix') or 'not given'}" for f in findings)
    prompt = (
        "You are a senior UX researcher. A reviewer accepted these usability issues and the team will fix them. For "
        "each one, project what the affected persona would have experienced at that action if the fix had been in "
        "place. Ground every projection in that persona's own log: count steps_saved only from steps you can point "
        "to (retries, detours, re-checks caused by this issue), and set unblocks only when the log shows this issue "
        "is why the journey stopped. Stay within the action; do not promise the rest of the journey would succeed.\n\n"
        f"Session logs:\n{logs}\n\nAccepted issues:\n{issues}")
    known = {f["id"] for f in findings}
    out = {}
    for i in ask(prompt, Impacts).impacts:
        if i.finding_id in known and i.finding_id not in out:
            out[i.finding_id] = {**i.model_dump(), "steps_saved": max(0, i.steps_saved)}
    return list(out.values())


class RunState(TypedDict):
    results: Annotated[dict[str, dict], operator.or_]
    report: dict


def build_graph(run_id: str, url: str, journey: str, account: str, personas: list[str], run_dir: Path, emit):
    """persona_1 -> persona_2 -> ... -> report -> review."""

    def persona_node(persona: str):
        def node(state: RunState) -> dict:
            emit({"event": "persona_started", "persona": persona})
            try:
                result = run_persona(run_id, persona, url, journey, account, run_dir, emit)
            except Exception as e:
                result = {"status": "error", "outcome": "error", "completed": False, "summary": "",
                          "error": f"{type(e).__name__}: {e}", "steps": [], "findings": []}
            if result["outcome"] == "error":
                emit({"event": "error", "message": f"{persona}: {result['error']}"})
            for i in range(1, len(result["steps"])):
                if result["steps"][i - 1].get("error") and result["steps"][i]["action"] == result["steps"][i - 1]["action"]:
                    result["steps"][i - 1]["tool_retry"] = True
            try:
                if persona != BASELINE:  # the baseline stands for a scripted test, which sees only what breaks
                    result["findings"] = extract_findings(persona, result)
            except Exception as e:
                log.warning("findings extraction failed for %s: %s", persona, e)
            if result["outcome"] in ("abandoned", "timeout") and result["steps"]:  # not finishing is itself a finding
                reason = result["summary"] if result["outcome"] == "abandoned" else "ran out of time or steps"
                result["findings"].append({"step": len(result["steps"]), "severity": "critical", "category": "usability",
                                           "issue": f"{PERSONAS[persona]['name']} did not complete the journey: {reason}"})

            shots = {s["step_num"]: s["screenshot"] for s in result["steps"] if s["screenshot"]}
            first_id = sum(len(r["findings"]) for r in state["results"].values()) + 1
            mine = []
            for f in sorted(result["findings"], key=lambda f: SEVERITY.index(f["severity"])):
                shot = max((n for n in shots if n <= f["step"]), default=None)  # nearest screenshot at or before
                mine.append({"id": f"f-{first_id + len(mine):03d}", "step": f["step"], "screenshot": shots.get(shot),
                             "issue": f["issue"], "severity": f["severity"], "persona": persona,
                             "category": f["category"], "friction_code": f.get("friction_code"),
                             "suggested_fix": f.get("suggested_fix", "")})
                emit({"event": "finding", "finding": mine[-1]})
            result["findings"] = mine
            write_json(run_dir / f"persona_{persona}.json", {"persona": persona, "url": url, **result})
            emit({"event": "persona_complete", "persona": persona, "completed": result["completed"],
                  "outcome": result["outcome"], "steps_taken": len(result["steps"])})
            return {"results": {persona: result}}

        return node

    def report_node(state: RunState) -> dict:
        report = build_report(state["results"])
        write_json(run_dir / "report.json", report)
        emit({"event": "report", "report": report})
        return {"report": report}

    def review_node(state: RunState) -> dict:
        event = {"event": "ai_review", "reviews": []}
        try:
            event["reviews"] = review_findings(state["report"]["findings"], state["results"], run_dir)
        except Exception as e:  # the report stands without the reviewer
            log.warning("AI review failed: %s", e)
            event["error"] = f"{type(e).__name__}: {e}"
        report = {**state["report"], "ai_reviews": event["reviews"]}  # the emitted report event stays as sent
        write_json(run_dir / "report.json", report)
        emit(event)
        return {"report": report}

    graph = StateGraph(RunState)
    chain = [*personas, "report", "review"]
    for persona in personas:
        graph.add_node(persona, persona_node(persona))
    graph.add_node("report", report_node)
    graph.add_node("review", review_node)
    for a, b in zip([START, *chain], [*chain, END]):
        graph.add_edge(a, b)
    return graph.compile()


def write_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def new_run_id() -> str:
    """Reserves runs/<run_id>/ so two starts in the same second get different ids."""
    base = datetime.now().strftime("run_%Y%m%d_%H%M%S")
    for i in itertools.count(1):
        run_id = base if i == 1 else f"{base}_{i}"
        try:
            (RUNS / run_id).mkdir(parents=True)
            return run_id
        except FileExistsError:
            pass


def run(run_id: str, url: str, personas: list[str], on_event=lambda e: None, journey: str = "full",
        account: str = DEFAULT_ACCOUNT) -> None:
    run_dir = RUNS / run_id
    (run_dir / "screenshots").mkdir(parents=True, exist_ok=True)
    meta = {"run_id": run_id, "url": url, "personas": personas, "journey": journey, "account": account,
            "started_at": now(), "finished_at": None, "status": "running"}
    write_json(run_dir / "meta.json", meta)

    with (run_dir / "events.jsonl").open("a", encoding="utf-8") as events:

        def emit(event):
            event = {"event": event.pop("event"), "run_id": run_id, **event}
            events.write(json.dumps(event) + "\n")
            events.flush()
            on_event(event)

        emit({"event": "run_started", "url": url, "personas": personas, "journey": journey})
        results = {}
        try:
            results = build_graph(run_id, url, journey, account, personas, run_dir, emit).invoke({"results": {}})["results"]
        except Exception as e:
            emit({"event": "error", "message": f"{type(e).__name__}: {e}"})
        failed = len(results) < len(personas) or any(r["outcome"] == "error" for r in results.values())
        meta.update(finished_at=now(), status="error" if failed else "complete")
        write_json(run_dir / "meta.json", meta)
        emit({"event": "run_complete", "summary": {
            "personas": len(personas),
            "findings": sum(len(r["findings"]) for r in results.values()),
            "completed": [p for p, r in results.items() if r["completed"]],
        }})


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    account = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--account=")), DEFAULT_ACCOUNT)
    run(new_run_id(), args[0] if args else "https://www.saucedemo.com", args[1:] or DEFAULT_PERSONAS,
        lambda e: print(json.dumps(e), flush=True), "short" if "--short" in sys.argv else "full", account)
