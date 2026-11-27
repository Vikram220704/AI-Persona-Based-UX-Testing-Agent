"""Phase 0 proof of life: Gemini answers, then browser-use logs into Sauce Demo and screenshots it.

    python agent/smoke_test.py
"""
import os
from pathlib import Path

from browser_use import Agent, Browser, ChatGoogle
from dotenv import load_dotenv
from google import genai

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

reply = genai.Client().models.generate_content(model=MODEL, contents="Reply with exactly: pong")
print("Gemini:", reply.text.strip())

workspace = ROOT / "runs" / "smoke"
agent = Agent(
    "Go to https://www.saucedemo.com, log in as standard_user / secret_sauce, "
    "then call screenshot() on the products page and finish.",
    llm=ChatGoogle(MODEL),  # llm=None would fall back to Browser Use Cloud
    browser=Browser("chromium"),
    workspace=workspace,
    judge=False,
)
history = agent.run_sync(max_steps=10)
shots = sorted(workspace.glob(".browser-use/screenshots/*.jpg"))
print("Done:", history.is_done(), "| steps:", history.number_of_steps(), "| screenshots:", [str(s) for s in shots])
assert history.is_done() and shots, "smoke test failed"
