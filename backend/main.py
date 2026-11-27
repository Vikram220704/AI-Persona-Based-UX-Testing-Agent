"""FastAPI backend: starts persona runs, streams their DESIGN_PLAN.md events over SSE, serves saved runs and screenshots.

    uvicorn backend.main:app --port 8000
"""
import asyncio
import json
import re
import threading

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from agent import run as agent_run

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

MVP_PERSONAS = ["first-time"]
NAME = re.compile(r"[\w.-]+")
MOCK = "run_mock"
MOCK_DELAY = 1.0
MOCK_EVENTS = [
    {"event": "run_started", "run_id": MOCK, "url": "https://www.saucedemo.com", "personas": ["first-time"]},
    {"event": "persona_started", "run_id": MOCK, "persona": "first-time"},
    {"event": "step", "run_id": MOCK, "persona": "first-time", "step_num": 1, "action": "type 'standard_user' into Username", "thought": "The login hints are at the bottom, I almost missed them", "screenshot": None},
    {"event": "step", "run_id": MOCK, "persona": "first-time", "step_num": 2, "action": "click 'Login'", "thought": "Big green button, easy to find", "screenshot": None},
    {"event": "step", "run_id": MOCK, "persona": "first-time", "step_num": 3, "action": "click 'Add to cart'", "thought": "Did that work? The button text changed but nothing else told me", "screenshot": None},
    {"event": "finding", "run_id": MOCK, "finding": {"id": "f-001", "step": 3, "screenshot": None, "issue": "No confirmation after adding to cart beyond a small badge", "severity": "medium", "persona": "first-time", "category": "usability"}},
    {"event": "persona_complete", "run_id": MOCK, "persona": "first-time", "completed": True, "steps_taken": 3},
    {"event": "run_complete", "run_id": MOCK, "summary": {"personas": 1, "findings": 1, "completed": ["first-time"]}},
]

live: dict[str, list[dict]] = {}  # run_id -> events so far, appended by the run's worker thread


class StartRun(BaseModel):
    url: str
    mock: bool = False


def run_dir(run_id: str):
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
    if any(not events or events[-1]["event"] != "run_complete" for events in live.values()):
        raise HTTPException(409, "a run is already in progress")
    run_id = agent_run.new_run_id()
    events = live[run_id] = []
    # a thread with its own event loop: browser-use spawns subprocesses, which uvicorn's loop may not support on Windows
    threading.Thread(target=agent_run.run, args=(run_id, body.url, MVP_PERSONAS, events.append), daemon=True).start()
    return {"run_id": run_id}


@app.get("/api/runs/stream")
async def stream(run_id: str = MOCK):
    if run_id == MOCK:
        events, delay, ongoing = MOCK_EVENTS, MOCK_DELAY, False
    elif run_id in live:
        events, delay, ongoing = live[run_id], 0, True
    else:  # a finished run from an earlier server process: replay its log
        log = run_dir(run_id) / "events.jsonl"
        events = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()] if log.is_file() else []
        delay, ongoing = 0, False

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
    metas = [read_json(p / "meta.json") for p in agent_run.RUNS.glob("*/")] if agent_run.RUNS.is_dir() else []
    return sorted(
        ({k: m.get(k) for k in ("run_id", "url", "started_at", "status")} for m in metas if m),
        key=lambda m: m["started_at"] or "",
        reverse=True,
    )


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    path = run_dir(run_id)
    personas = {p.stem.removeprefix("persona_"): read_json(p) for p in path.glob("persona_*.json")}
    return {"meta": read_json(path / "meta.json", {}), "personas": personas,
            "findings": read_json(path / "report.json", {}).get("findings", [])}


@app.get("/api/screenshots/{run_id}/{filename}")
def screenshot(run_id: str, filename: str):
    folder = run_dir(run_id) / "screenshots"
    path = folder / filename
    if not NAME.fullmatch(filename) or path.resolve().parent != folder.resolve() or not path.is_file():
        raise HTTPException(404, "screenshot not found")
    return FileResponse(path)
