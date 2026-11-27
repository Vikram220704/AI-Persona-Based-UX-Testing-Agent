"""Run personas against a URL with browser-use + Gemini. Emits the DESIGN_PLAN.md SSE events and persists runs/<run_id>/.

    python -m agent.run [url]
"""
import asyncio
import itertools
import json
import logging
import os
import re
import shutil
import sys
import threading
from datetime import datetime
from pathlib import Path
from typing import Literal

from browser_use import Agent, Browser, ChatGoogle, Tools
from dotenv import load_dotenv
from pydantic import BaseModel, Field

from agent.personas import PERSONAS, TASK, system_message

ROOT = Path(__file__).resolve().parent.parent
RUNS = ROOT / "runs"
load_dotenv(ROOT / ".env")
MODEL = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview")  # gemini-2.5-flash 404s for new API keys
MAX_STEPS, TIMEOUT_S = 30, 300  # stuck detection: model requests, seconds
SEVERITY = ["critical", "high", "medium", "low"]
STEP_LINE = re.compile(r"step \d+: (.*)", re.S)


class Finding(BaseModel):
    step: int = Field(description="step number think_aloud gave you when the issue happened")
    issue: str = Field(description="what went wrong, from your point of view as this persona")
    severity: Literal["critical", "high", "medium", "low"]
    category: Literal["accessibility", "usability", "content", "navigation", "performance"]


class PersonaResult(BaseModel):
    completed: bool = Field(description="true only if you saw the order confirmation page")
    findings: list[Finding]
    summary: str = Field(description="two or three sentences, in character, on how the journey went")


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


def run_persona(run_id: str, persona: str, url: str, run_dir: Path, emit) -> dict:
    workspace = run_dir / "workspace" / persona
    shots = workspace / ".browser-use" / "screenshots"
    steps, thoughts, seen = [], [], set()

    def on_step(code, error=""):
        n = len(steps) + 1
        urls = []
        for src in sorted(shots.glob("*.jpg")):
            if src.name not in seen:
                seen.add(src.name)
                name = f"{persona}_step{n}.jpg" if not urls else f"{persona}_step{n}_{len(urls) + 1}.jpg"
                shutil.copy(src, run_dir / "screenshots" / name)
                urls.append(f"/api/screenshots/{run_id}/{name}")
        said, thoughts[:] = thoughts[:], []
        step = {
            "step_num": n,
            "action": said[-1]["action"] if said else code,
            "thought": " ".join(t["thought"] for t in said),
            "screenshot": urls[0] if urls else None,
            "screenshots": urls,
            "code": code,
            "error": error or None,
        }
        steps.append(step)
        emit({"event": "step", "persona": persona, **{k: step[k] for k in ("step_num", "action", "thought", "screenshot")}})

    tools = Tools()

    @tools.action(
        "Say your in-character thought and the action you are about to take. "
        "Call it before every python cell, in the same response."
    )
    async def think_aloud(thought: str, action: str) -> str:
        thoughts.append({"thought": thought, "action": action})
        return f"noted as step {len(steps) + 1}"

    agent = Agent(
        TASK.format(url=url),
        ChatGoogle(MODEL),  # never None: that falls back to Browser Use Cloud
        browser=Browser("chromium"),
        tools=tools,
        workspace=workspace,
        extend_system_message=system_message(persona),
        output_model_schema=PersonaResult,
        judge=False,
    )
    handler, log = StepHandler(on_step), logging.getLogger("browser_use")
    log.addHandler(handler)
    try:
        history = asyncio.run(agent.run(max_steps=MAX_STEPS, timeout=TIMEOUT_S))
    finally:
        log.removeHandler(handler)
    if thoughts:  # thought aloud right before finishing, with no cell after it
        on_step("finish")

    out = history.structured_output
    findings = [f.model_dump() for f in out.findings] if out else []
    completed = bool(out and out.completed)
    if not completed and steps:  # abandoned / timed out is itself a finding
        reason = out.summary if out else f"ran out of {'time' if history.status == 'timeout' else 'steps'}"
        findings.append({
            "step": len(steps),
            "issue": f"{PERSONAS[persona]['name']} did not complete the journey: {reason}",
            "severity": "critical",
            "category": "usability",
        })
    return {
        "status": history.status,  # completed | timeout | max_steps | error
        "completed": completed,
        "summary": out.summary if out else history.text,
        "error": history.error,
        "duration_s": round(history.duration_s, 1),
        "steps": steps,
        "findings": findings,
    }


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


def run(run_id: str, url: str, personas: list[str], on_event=lambda e: None) -> None:
    run_dir = RUNS / run_id
    (run_dir / "screenshots").mkdir(parents=True, exist_ok=True)
    meta = {"run_id": run_id, "url": url, "personas": personas, "started_at": now(), "finished_at": None, "status": "running"}
    write_json(run_dir / "meta.json", meta)

    with (run_dir / "events.jsonl").open("a", encoding="utf-8") as events:

        def emit(event):
            event = {"event": event.pop("event"), "run_id": run_id, **event}
            events.write(json.dumps(event) + "\n")
            events.flush()
            on_event(event)

        emit({"event": "run_started", "url": url, "personas": personas})
        findings, completed, failed = [], [], False
        for persona in personas:
            emit({"event": "persona_started", "persona": persona})
            try:
                result = run_persona(run_id, persona, url, run_dir, emit)
            except Exception as e:
                result = {"status": "error", "completed": False, "summary": "", "error": f"{type(e).__name__}: {e}",
                          "steps": [], "findings": []}
            if result["status"] == "error":
                failed = True
                emit({"event": "error", "message": f"{persona}: {result['error']}"})

            shots = {s["step_num"]: s["screenshot"] for s in result["steps"] if s["screenshot"]}
            mine = []
            for f in sorted(result["findings"], key=lambda f: SEVERITY.index(f["severity"])):
                shot = max((n for n in shots if n <= f["step"]), default=None)  # nearest screenshot at or before
                mine.append({"id": f"f-{len(findings) + len(mine) + 1:03d}", "step": f["step"],
                             "screenshot": shots.get(shot), "issue": f["issue"], "severity": f["severity"],
                             "persona": persona, "category": f["category"]})
                emit({"event": "finding", "finding": mine[-1]})
            findings += mine
            write_json(run_dir / f"persona_{persona}.json", {"persona": persona, "url": url, **result, "findings": mine})
            if result["completed"]:
                completed.append(persona)
            emit({"event": "persona_complete", "persona": persona, "completed": result["completed"],
                  "steps_taken": len(result["steps"])})

        findings.sort(key=lambda f: SEVERITY.index(f["severity"]))
        write_json(run_dir / "report.json", {"run_id": run_id, "findings": findings})
        meta.update(finished_at=now(), status="error" if failed else "complete")
        write_json(run_dir / "meta.json", meta)
        emit({"event": "run_complete", "summary": {"personas": len(personas), "findings": len(findings), "completed": completed}})


if __name__ == "__main__":
    run(new_run_id(), sys.argv[1] if len(sys.argv) > 1 else "https://www.saucedemo.com", ["first-time"],
        lambda e: print(json.dumps(e), flush=True))
