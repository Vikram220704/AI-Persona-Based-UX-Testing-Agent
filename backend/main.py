"""FastAPI backend. Phase 0: /api/runs/stream replays mock events in the DESIGN_PLAN.md schema.

    uvicorn backend.main:app --reload
"""
import asyncio
import json

from fastapi import FastAPI
from sse_starlette.sse import EventSourceResponse

app = FastAPI()

RUN = "run_mock"
MOCK_EVENTS = [
    {"event": "run_started", "run_id": RUN, "url": "https://www.saucedemo.com", "personas": ["first-time", "low-vision", "power-user"]},
    {"event": "persona_started", "run_id": RUN, "persona": "first-time"},
    {"event": "step", "run_id": RUN, "persona": "first-time", "step_num": 1, "action": "type 'standard_user' into Username", "thought": "The login hints are at the bottom, I almost missed them", "screenshot": None},
    {"event": "step", "run_id": RUN, "persona": "first-time", "step_num": 2, "action": "click 'Login'", "thought": "Big green button, easy to find", "screenshot": None},
    {"event": "step", "run_id": RUN, "persona": "first-time", "step_num": 3, "action": "click 'Add to cart'", "thought": "Did that work? The button text changed but nothing else told me", "screenshot": None},
    {"event": "finding", "run_id": RUN, "finding": {"id": "f-001", "step": 3, "screenshot": None, "issue": "No confirmation after adding to cart beyond a small badge", "severity": "medium", "persona": "first-time", "category": "usability"}},
    {"event": "persona_complete", "run_id": RUN, "persona": "first-time", "completed": True, "steps_taken": 3},
    {"event": "run_complete", "run_id": RUN, "summary": {"personas": 1, "findings": 1}},
]


@app.get("/api/runs/stream")
async def stream():
    async def events():
        for e in MOCK_EVENTS:
            yield json.dumps(e)
            await asyncio.sleep(1)

    return EventSourceResponse(events())
