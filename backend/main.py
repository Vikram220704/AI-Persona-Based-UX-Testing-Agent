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
