"""Run only the AI design review on a finished run: rewrites report.json and puts the ai_review event before
run_complete in events.jsonl. One Azure OpenAI request.

    python -m backend.review_run run_20261127_222406
    python -m backend.review_run run_mock
"""
import json
import sys

from agent.run import review_findings, write_json
from backend.main import read_json, run_dir

path = run_dir(sys.argv[1])
report = read_json(path / "report.json")
results = {p.stem.removeprefix("persona_"): read_json(p) for p in path.glob("persona_*.json")}
reviews = review_findings(report["findings"], results, path)
report["ai_reviews"] = reviews
write_json(path / "report.json", report)

log = path / "events.jsonl"
events = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]
events = [e for e in events if e["event"] != "ai_review"]
done = next((i for i, e in enumerate(events) if e["event"] == "run_complete"), len(events))
events.insert(done, {"event": "ai_review", "run_id": sys.argv[1], "reviews": reviews})
log.write_text("".join(json.dumps(e) + "\n" for e in events), encoding="utf-8")
print(f"{len(reviews)} of {len(report['findings'])} findings reviewed in {sys.argv[1]}")
