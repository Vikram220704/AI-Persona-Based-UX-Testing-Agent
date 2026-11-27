"""Cache a finished run as the demo that POST /api/runs/start {mock: true} replays (run_id run_mock).

    python -m backend.cache_demo run_20261127_212000
"""
import shutil
import sys

from agent.run import RUNS
from backend.main import MOCK, MOCK_DIR

src = RUNS / sys.argv[1]
shutil.rmtree(MOCK_DIR, ignore_errors=True)
shutil.copytree(src, MOCK_DIR, ignore=shutil.ignore_patterns("workspace"))
for path in MOCK_DIR.glob("*.json*"):  # run_id fields and screenshot URLs
    path.write_text(path.read_text(encoding="utf-8").replace(src.name, MOCK), encoding="utf-8")
print(f"cached {src.name} as {MOCK} in {MOCK_DIR}")
