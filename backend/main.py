"""FastAPI backend: starts persona runs, streams their DESIGN_PLAN.md events over SSE, serves saved runs and screenshots.

    uvicorn backend.main:app --port 8000
"""
import asyncio
import json
import re
import threading
from typing import Literal
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from agent import run as agent_run

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

ALL_PERSONAS = list(agent_run.PERSONAS)
NAME = re.compile(r"[\w.-]+")
MOCK = "run_mock"
MOCK_DIR = agent_run.ROOT / "demo_cache" / "saucedemo"  # a real run, cached by backend/cache_demo.py
MOCK_DELAY = 1.2
CUTOFF = "2026-11-27T22:24"

live: dict[str, list[dict]] = {}  # run_id -> events so far, appended by the run's worker thread


class StartRun(BaseModel):
    url: str
    mock: bool = False
    personas: list[str] | None = None
    journey: Literal["full", "short"] = "full"


class ReviewFinding(BaseModel):
    status: Literal["accepted", "rejected", "needs_info"]
    notes: str = ""


def run_dir(run_id: str):
    if run_id == MOCK:
        return MOCK_DIR
    path = agent_run.RUNS / run_id
    if not NAME.fullmatch(run_id) or path.resolve().parent != agent_run.RUNS.resolve() or not path.is_dir():
        raise HTTPException(404, "run not found")
    return path


def read_json(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


@app.post("/api/runs/start")
def start(body: StartRun):
    if body.mock:
        return {"run_id": MOCK}
    if urlparse(body.url).scheme not in ("http", "https"):
        raise HTTPException(422, "Only http:// and https:// URLs are supported")
    personas = body.personas or ALL_PERSONAS
    if unknown := [p for p in personas if p not in agent_run.PERSONAS]:
        raise HTTPException(422, f"unknown personas: {unknown}")
    if any(not events or events[-1]["event"] != "run_complete" for events in live.values()):
        raise HTTPException(409, "a run is already in progress")
    run_id = agent_run.new_run_id()
    events = live[run_id] = []
    # a thread with its own event loop: browser-use spawns subprocesses, which uvicorn's loop may not support on Windows
    threading.Thread(target=agent_run.run, args=(run_id, body.url, personas, events.append, body.journey), daemon=True).start()
    return {"run_id": run_id}


@app.get("/api/runs/stream")
async def stream(run_id: str = MOCK):
    if run_id in live:
        events, delay, ongoing = live[run_id], 0, True
    else:  # the cached demo run, paced like a live one, or a finished run from an earlier server process
        log = run_dir(run_id) / "events.jsonl"
        events = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()] if log.is_file() else []
        delay, ongoing = MOCK_DELAY if run_id == MOCK else 0, False

    async def gen():
        i = 0
        while i < len(events) or ongoing:
            if i == len(events):
                await asyncio.sleep(0.25)
                continue
            event, i = events[i], i + 1
            yield json.dumps(event)
            if event["event"] == "run_complete":
                return
            await asyncio.sleep(delay)

    return EventSourceResponse(gen())


@app.get("/api/runs")
def list_runs():
    metas = [read_json(p / "meta.json") for p in [*agent_run.RUNS.glob("*/"), MOCK_DIR]]
    return sorted(
        ({k: m.get(k) for k in ("run_id", "url", "started_at", "status")}
         for m in metas if m and (m.get("started_at") or "") >= CUTOFF),
        key=lambda m: m["started_at"] or "",
        reverse=True,
    )


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    path = run_dir(run_id)
    personas = {p.stem.removeprefix("persona_"): read_json(p) for p in path.glob("persona_*.json")}
    findings = sorted((f for p in personas.values() for f in p.get("findings", [])),
                      key=lambda f: agent_run.SEVERITY.index(f["severity"]))
    reviews = read_json(path / "reviews.json", {})
    for f in findings:
        r = reviews.get(f["id"])
        f["review_status"] = r["status"] if r else "pending"
        f["review_notes"] = r.get("notes", "") if r else ""
    report = read_json(path / "report.json")
    return {"meta": read_json(path / "meta.json", {}), "personas": personas, "findings": findings,
            "report": report if report and "narrative" in report else None}  # MVP runs wrote only a findings list


@app.get("/api/runs/{run_id}/reviews")
def get_reviews(run_id: str):
    return read_json(run_dir(run_id) / "reviews.json", {})


@app.put("/api/runs/{run_id}/findings/{finding_id}/review")
def review_finding(run_id: str, finding_id: str, body: ReviewFinding):
    path = run_dir(run_id)
    if not NAME.fullmatch(finding_id):
        raise HTTPException(400, "invalid finding id")
    reviews = read_json(path / "reviews.json", {})
    reviews[finding_id] = {"status": body.status, "notes": body.notes}
    (path / "reviews.json").write_text(json.dumps(reviews, indent=2), encoding="utf-8")
    return reviews[finding_id]


@app.get("/api/screenshots/{run_id}/{filename}")
def screenshot(run_id: str, filename: str):
    folder = run_dir(run_id) / "screenshots"
    path = folder / filename
    if not NAME.fullmatch(filename) or path.resolve().parent != folder.resolve() or not path.is_file():
        raise HTTPException(404, "screenshot not found")
    return FileResponse(path)


def _run_findings(rid: str) -> list[dict]:
    path = run_dir(rid)
    personas = {p.stem.removeprefix("persona_"): read_json(p) for p in path.glob("persona_*.json")}
    return sorted((f for p in personas.values() for f in p.get("findings", [])),
                  key=lambda f: agent_run.SEVERITY.index(f["severity"]))


@app.get("/api/runs/compare")
def compare_runs(before: str, after: str):
    """Side-by-side comparison of two runs: KPI deltas and findings diff."""
    b_meta, a_meta = read_json(run_dir(before) / "meta.json", {}), read_json(run_dir(after) / "meta.json", {})
    b_report, a_report = read_json(run_dir(before) / "report.json", {}), read_json(run_dir(after) / "report.json", {})
    b_findings, a_findings = _run_findings(before), _run_findings(after)

    def kpis(meta, report, findings):
        personas = report.get("personas", {})
        completed = sum(1 for p in personas.values() if p.get("completed")) if personas else 0
        total = len(personas) if personas else len(meta.get("personas", []))
        steps = [p.get("steps_taken", 0) for p in personas.values()] if personas else []
        return {
            "completion_rate": completed / max(total, 1),
            "total_personas": total,
            "completed": completed,
            "avg_steps": round(sum(steps) / max(len(steps), 1), 1),
            "finding_count": len(findings),
            "critical": sum(1 for f in findings if f["severity"] == "critical"),
            "high": sum(1 for f in findings if f["severity"] == "high"),
        }

    b_issues = {f["issue"].lower().strip() for f in b_findings}
    a_issues = {f["issue"].lower().strip() for f in a_findings}
    resolved = [f for f in b_findings if f["issue"].lower().strip() not in a_issues]
    new = [f for f in a_findings if f["issue"].lower().strip() not in b_issues]
    persistent = [f for f in a_findings if f["issue"].lower().strip() in b_issues]

    return {
        "before": {"run_id": before, "meta": b_meta, "kpis": kpis(b_meta, b_report, b_findings)},
        "after": {"run_id": after, "meta": a_meta, "kpis": kpis(a_meta, a_report, a_findings)},
        "diff": {"resolved": resolved, "new": new, "persistent": persistent},
    }


@app.get("/api/runs/{run_id}/export")
def export_findings(run_id: str, fmt: str = "csv"):
    """Export findings as CSV (default) or JSON for Jira import."""
    findings = _run_findings(run_id)
    reviews = read_json(run_dir(run_id) / "reviews.json", {})
    report = read_json(run_dir(run_id) / "report.json", {})
    ai_reviews = {r["finding_id"]: r for r in report.get("ai_reviews", [])} if report else {}

    SEVERITY_TO_PRIORITY = {"critical": "Highest", "high": "High", "medium": "Medium", "low": "Low"}

    rows = []
    for f in findings:
        r = reviews.get(f["id"])
        ai = ai_reviews.get(f["id"])
        fix = f.get("suggested_fix") or (ai["fix"] if ai else "")
        rows.append({
            "id": f["id"],
            "severity": f["severity"],
            "category": f["category"],
            "issue": f["issue"],
            "suggested_fix": fix,
            "persona": f["persona"],
            "step": f["step"],
            "friction_code": f.get("friction_code", ""),
            "ai_verdict": ai["verdict"] if ai else "",
            "review_status": r["status"] if r else "pending",
            "reviewer_notes": r.get("notes", "") if r else "",
        })

    if fmt == "json":
        return [{
            "summary": f"[UX] {row['issue'][:200]}",
            "description": (
                f"*Finding:* {row['issue']}\n"
                f"*Persona:* {row['persona']} (step {row['step']})\n"
                f"*Category:* {row['category']}\n"
                f"*AI Verdict:* {row['ai_verdict'] or 'not reviewed'}\n"
                f"*Friction Code:* {row['friction_code'] or 'none'}\n\n"
                f"*Suggested Fix:*\n{row['suggested_fix'] or 'No suggestion'}\n\n"
                f"*Reviewer Notes:* {row['reviewer_notes'] or 'none'}"
            ),
            "issuetype": {"name": "Bug"},
            "priority": {"name": SEVERITY_TO_PRIORITY.get(row["severity"], "Medium")},
            "labels": ["ux-testing", f"persona-{row['persona']}", row["category"]],
        } for row in rows]

    import csv
    import io
    from fastapi.responses import StreamingResponse
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    buf.seek(0)
    return StreamingResponse(buf, media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename={run_id}_findings.csv"})
