"""API contract check without a model or a browser: cached mock replay, 404s, screenshot path guard, and the real-run
plumbing (LangGraph chain, findings extraction, merge, report, AI review) with run_persona and the LLM calls faked.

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
journeys = []
HIGH = {"first-time": "Login hints are hidden at the bottom", "low-vision": "Focus ring on the username field is invisible",
        "power-user": "No keyboard shortcut to log in"}


def fake_persona(run_id, persona, url, journey, account, run_dir, emit):
    release.wait(10)
    journeys.append(journey)
    (run_dir / "screenshots" / f"{persona}_step1.jpg").write_bytes(b"jpeg")
    shot = f"/api/screenshots/{run_id}/{persona}_step1.jpg"
    steps = [{"step_num": 1, "action": "click 'Login'", "thought": f"{persona}: where do I sign in?", "screenshot": shot},
             {"step_num": 2, "action": "click 'Add to cart'", "thought": f"{persona}: did it work?", "screenshot": None}]
    for s in steps:
        emit({"event": "step", "persona": persona, **s})
    findings = [{"step": 2, "issue": "No feedback after adding to cart", "severity": "low", "category": "usability"},
                {"step": 1, "issue": HIGH[persona], "severity": "high", "category": "content"},
                {"step": 1, "issue": "js() click on #login-button failed", "severity": "high", "category": "usability"}]
    done = persona != "low-vision"
    return {"status": "completed", "outcome": "completed" if done else "abandoned", "completed": done, "summary": "",
            "error": None, "steps": steps, "findings": findings}


review_prompts = []


def fake_ask(prompt, schema):
    if schema is agent_run.Reviews:
        review_prompts.append(prompt)
        review = {"verdict": "confirmed", "evidence_grade": "observed", "rule": "hallmark, focus",
                  "note": "No ring on the field.", "fix": "Add one."}
        return schema(reviews=[{"finding_id": "f-001", **review}, {"finding_id": "f-001", **review, "verdict": "disputed"},
                               {"finding_id": "f-404", **review}])
    if schema is agent_run.Extracted:
        return schema(findings=[{"step": 2, "issue": "Extracted: tiny badge", "severity": "medium", "category": "usability"}],
                      tooling=[2])
    return schema(narrative="Two finished, one gave up.", quotes=[{"persona": "power-user", "step": 2}],
                  consensus=[{"issue": "No add-to-cart feedback", "severity": "low", "finding_ids": ["f-003", "f-002", "f-404"]},
                             {"issue": "single persona", "severity": "high", "finding_ids": ["f-001"]},
                             {"issue": "merged-away ids", "severity": "low", "finding_ids": ["f-007", "f-010"]}],
                  neutral=[{"finding_id": "f-002", "issue": "Adding to cart only shows a tiny badge"},
                           {"finding_id": "f-001", "issue": "not shared: keeps its wording"}])


def events(run_id):
    with client.stream("GET", f"/api/runs/stream?run_id={run_id}") as r:
        assert r.status_code == 200, r.status_code
        return [json.loads(line[5:]) for line in r.iter_lines() if line.startswith("data:")]


# mock: the cached demo run replayed, all three personas and a report, screenshots served from the cache
assert client.post("/api/runs/start", json={"url": "https://www.saucedemo.com", "mock": True}).json() == {"run_id": "run_mock"}
mock = events("run_mock")
cached = [json.loads(line) for line in (main.MOCK_DIR / "events.jsonl").read_text(encoding="utf-8").splitlines()]
assert mock == cached and [e["event"] for e in mock][-3:] == ["report", "ai_review", "run_complete"]
assert all(e["run_id"] == "run_mock" for e in mock)
assert {e["persona"] for e in mock if e["event"] == "persona_complete"} == {"first-time", "low-vision", "power-user"}
shots = [e["screenshot"] for e in mock if e["event"] == "step" and e["screenshot"]]
assert shots and all(client.get(s).status_code == 200 for s in shots)
mock_detail = client.get("/api/runs/run_mock").json()
mock_report, mock_reviews = mock[-3]["report"], mock[-2]["reviews"]
assert mock_detail["meta"]["run_id"] == "run_mock" and mock_detail["report"] == {**mock_report, "ai_reviews": mock_reviews}
assert mock[0]["journey"] in ("full", "short")
assert all(e["outcome"] for e in mock if e["event"] == "persona_complete")
assert all(e["thought"] for e in mock if e["event"] == "step")
mock_ids = {f["id"] for f in mock_report["findings"]}
assert all(set(c["finding_ids"]) <= mock_ids for c in mock_report["consensus"])
assert mock_reviews and {r["finding_id"] for r in mock_reviews} <= mock_ids
assert all(r["verdict"] in ("confirmed", "disputed", "unsure") and r["rule"] in agent_run.REVIEW_RULES for r in mock_reviews)

# 404s, 422s and path guard
assert client.get("/api/runs/stream?run_id=nope").status_code == 404
assert client.get("/api/runs/nope").status_code == 404
for bad in ("..", "..%5C..%5C.env", "..%2F..%2F.env", "%2e%2e"):
    assert client.get(f"/api/screenshots/x/{bad}").status_code == 404, bad
    assert client.get(f"/api/screenshots/{bad}/meta.json").status_code == 404, bad
assert client.post("/api/runs/start", json={"url": "x", "personas": ["robot"]}).status_code == 422
assert client.post("/api/runs/start", json={"url": "x", "journey": "long"}).status_code == 422

# real-run plumbing: default personas, LangGraph chain, extraction, merge, report
agent_run.run_persona, agent_run.ask = fake_persona, fake_ask
assert main.ALL_PERSONAS[0] == "baseline"
run_id = client.post("/api/runs/start", json={"url": "https://www.saucedemo.com", "journey": "short",
                                              "personas": ["first-time", "low-vision", "power-user"]}).json()["run_id"]
assert client.post("/api/runs/start", json={"url": "https://www.saucedemo.com"}).status_code == 409
release.set()
got = events(run_id)
persona = ["persona_started", "step", "step", "finding", "finding", "finding", "persona_complete"]
abandoned = [*persona[:-1], "finding", "persona_complete"]
assert [e["event"] for e in got] == ["run_started", *persona, *abandoned, *persona, "report", "ai_review", "run_complete"], [e["event"] for e in got]
assert got[0]["personas"] == ["first-time", "low-vision", "power-user"] and journeys == ["short"] * 3
assert got[0]["journey"] == "short"
assert [e["outcome"] for e in got if e["event"] == "persona_complete"] == ["completed", "abandoned", "completed"]
assert all(e["run_id"] == run_id for e in got)
found = [e["finding"] for e in got if e["event"] == "finding"]
assert [f["id"] for f in found] == [f"f-{i:03d}" for i in range(1, 11)]
assert not any(f["issue"].startswith("js()") for f in found)  # flagged as tooling by extraction
assert [f["severity"] for f in found[:3]] == ["high", "medium", "low"]  # severity-sorted per persona, extracted one included
assert found[3]["issue"].startswith("Low-Vision User did not complete the journey") and found[3]["severity"] == "critical"
assert found[2]["screenshot"] == f"/api/screenshots/{run_id}/first-time_step1.jpg"  # step 2 has none: nearest earlier one
assert client.get(found[2]["screenshot"]).content == b"jpeg"

report = got[-3]["report"]
# AI review: one call with the screenshots attached; unknown and repeated ids dropped; rule names resolved to the rule
focus_rule = next(r for r in agent_run.REVIEW_RULES if r.startswith("hallmark, focus"))
assert got[-2]["reviews"] == [{"finding_id": "f-001", "verdict": "confirmed", "evidence_grade": "observed",
                               "rule": focus_rule, "note": "No ring on the field.", "fix": "Add one."}], got[-2]
assert len(review_prompts) == 1 and any(not isinstance(p, str) for p in review_prompts[0])
lows = [f for f in report["findings"] if f["issue"] == "No feedback after adding to cart"]
assert len(lows) == 1 and lows[0]["personas"] == ["first-time", "low-vision", "power-user"], lows  # merged across personas
assert len(report["findings"]) == 10 - 2 - 2  # 3 identical lows -> 1, 3 identical extracted -> 1
merged_ids = {f["id"] for f in report["findings"]}
assert merged_ids == {"f-001", "f-002", "f-003", "f-004", "f-005", "f-008"}, merged_ids
everyone = ["first-time", "low-vision", "power-user"]
assert report["consensus"] == [{"issue": "No add-to-cart feedback", "severity": "low",
                                "personas": everyone, "finding_ids": ["f-003", "f-002"]}], report["consensus"]
assert all(set(c["finding_ids"]) <= merged_ids for c in report["consensus"])  # links to rows of the merged table
by_id = {f["id"]: f for f in report["findings"]}
assert by_id["f-002"]["issue"] == "Adding to cart only shows a tiny badge" and by_id["f-002"]["personas"] == everyone
assert by_id["f-001"]["issue"] == HIGH["first-time"] and "personas" not in by_id["f-001"]
gave_up = agent_run.merge([
    {"id": "f-1", "step": 3, "persona": "first-time", "severity": "critical", "category": "usability",
     "issue": "First-Time User did not complete the journey: ran out of time or steps"},
    {"id": "f-2", "step": 9, "persona": "power-user", "severity": "critical", "category": "usability",
     "issue": "Impatient Power User did not complete the journey: ran out of time or steps"}])
assert len(gave_up) == 1 and gave_up[0]["personas"] == ["first-time", "power-user"], gave_up
assert gave_up[0]["issue"].startswith("First-Time User and Impatient Power User did not complete"), gave_up
assert report["personas"]["low-vision"] == {"completed": False, "steps_taken": 2, "outcome": "abandoned",
                                            "quote": "low-vision: where do I sign in?"}
assert report["personas"]["power-user"]["quote"] == "power-user: did it work?"
assert got[-1]["summary"] == {"personas": 3, "findings": 10, "completed": ["first-time", "power-user"]}

listed = [r["run_id"] for r in client.get("/api/runs").json()]
assert listed[0] == run_id and "run_mock" in listed, listed
detail = client.get(f"/api/runs/{run_id}").json()
assert detail["meta"]["status"] == "complete", detail["meta"]
assert detail["report"] == {**report, "ai_reviews": got[-2]["reviews"]}
assert len(detail["findings"]) == 10, detail["findings"]
assert len(detail["personas"]["first-time"]["steps"]) == 2

main.live.clear()  # as after a server restart: replayed from runs/<run_id>/events.jsonl
assert events(run_id) == got
print("API contract checks passed")
