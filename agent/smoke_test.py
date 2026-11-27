"""Proof of life: Azure OpenAI answers, then browser-use logs into Sauce Demo and screenshots it.

    python -m agent.smoke_test
"""
import os
from pathlib import Path

from browser_use import Agent, Browser
from dotenv import load_dotenv
from openai import AsyncAzureOpenAI, AzureOpenAI
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
MODEL = os.getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-5.6-luna")
AZURE = dict(azure_endpoint=os.environ["AZURE_OPENAI_ENDPOINT"], api_key=os.environ["AZURE_OPENAI_KEY"],
             api_version="2025-04-01-preview")

reply = AzureOpenAI(**AZURE).chat.completions.create(
    model=MODEL, messages=[{"role": "user", "content": "Reply with exactly: pong"}])
print("Azure OpenAI:", reply.choices[0].message.content.strip())

workspace = ROOT / "runs" / "smoke"
agent = Agent(
    "Go to https://www.saucedemo.com, log in as standard_user / secret_sauce, "
    "then call screenshot() on the products page and finish.",
    OpenAIChatModel(MODEL, provider=OpenAIProvider(openai_client=AsyncAzureOpenAI(**AZURE))),
    browser=Browser("chromium", headless=True),
    workspace=workspace,
    judge=False,
)
history = agent.run_sync(max_steps=10)
shots = sorted(workspace.glob(".browser-use/screenshots/*.jpg"))
print("Status:", history.status, "| steps:", history.steps, "| screenshots:", [str(s) for s in shots])
assert history.status == "completed" and shots, "smoke test failed"
