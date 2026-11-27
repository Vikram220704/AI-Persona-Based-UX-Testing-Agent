"""API contract check without Gemini or a browser: mock replay, 404s, screenshot path guard, and the real-run
plumbing with run_persona faked.

    python -m backend.check_api
"""
import json
import tempfile
import threading
from pathlib import Path

from fastapi.testclient import TestClient

from agent import run as agent_run
from backend import main

agent_run.RUNS = Path(tempfile.mkdtemp())
main.MOCK_DELAY = 0
client = TestClient(main.app)
release = threading.Event()


def fake_persona(run_id, persona, url, run_dir, emit):
    release.wait(10)
    (run_dir / "screenshots" / f"{persona}_step1.jpg").write_bytes(b"jpeg")
    shot = f"/api/screenshots/{run_id}/{persona}_step1.jpg"
    emit({"event": "step", "persona": persona, "step_num": 1, "action": "click 'Login'", "thought": "Where do I sign in?", "screenshot": shot})
    emit({"event": "step", "persona": persona, "step_num": 2, "action": "click 'Add to cart'", "thought": "Did it work?", "screenshot": None})
    steps = [{"step_num": 1, "screenshot": shot}, {"step_num": 2, "screenshot": None}]
    findings = [{"step": 2, "issue": "no feedback", "severity": "low", "category": "usability"},
                {"step": 1, "issue": "hidden login hints", "severity": "high", "category": "content"}]
    return {"status": "completed", "completed": True, "summary": "", "error": None, "duration_s": 1, "steps": steps, "findings": findings}


def events(run_id):
    with client.stream("GET", f"/api/runs/stream?run_id={run_id}") as r:
        assert r.status_code == 200, r.status_code
        return [json.loads(line[5:]) for line in r.iter_lines() if line.startswith("data:")]


# mock
assert client.post("/api/runs/start", json={"url": "https://www.saucedemo.com", "mock": True}).json() == {"run_id": "run_mock"}
assert events("run_mock") == main.MOCK_EVENTS

# 404s and path guard
assert client.get("/api/runs/stream?run_id=nope").status_code == 404
assert client.get("/api/runs/nope").status_code == 404
for bad in ("..", "..%5C..%5C.env", "..%2F..%2F.env", "%2e%2e"):
    assert client.get(f"/api/screenshots/x/{bad}").status_code == 404, bad
    assert client.get(f"/api/screenshots/{bad}/meta.json").status_code == 404, bad

# real-run plumbing
agent_run.run_persona = fake_persona
run_id = client.post("/api/runs/start", json={"url": "https://www.saucedemo.com"}).json()["run_id"]
assert client.post("/api/runs/start", json={"url": "https://www.saucedemo.com"}).status_code == 409
release.set()
got = events(run_id)
assert [e["event"] for e in got] == ["run_started", "persona_started", "step", "step", "finding", "finding", "persona_complete", "run_complete"], got
assert all(e["run_id"] == run_id for e in got)
f1, f2 = got[4]["finding"], got[5]["finding"]
assert (f1["id"], f1["severity"], f1["screenshot"]) == ("f-001", "high", f"/api/screenshots/{run_id}/first-time_step1.jpg"), f1
assert (f2["severity"], f2["screenshot"]) == ("low", f1["screenshot"]), f2  # step 2 has none: nearest earlier one
assert got[-1]["summary"] == {"personas": 1, "findings": 2, "completed": ["first-time"]}
assert client.get(f1["screenshot"]).content == b"jpeg"

assert client.get("/api/runs").json()[0]["run_id"] == run_id
detail = client.get(f"/api/runs/{run_id}").json()
assert detail["meta"]["status"] == "complete" and [f["id"] for f in detail["findings"]] == ["f-001", "f-002"]
assert len(detail["personas"]["first-time"]["steps"]) == 2

main.live.clear()  # as after a server restart: replayed from runs/<run_id>/events.jsonl
assert events(run_id) == got
print("API contract checks passed")
