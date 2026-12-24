"""Phase 7: writes real FastAPI queue/history responses to tests/fixtures for the Next.js contract tests.

Run from ai-service: python -m evaluation.phase7_contract_fixtures
`assessed_at` is fixed so the committed fixture is deterministic; everything else is the live API output.
"""
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app

FIXTURE_PATH = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "phase7-ai-contracts.json"
FIXED_TIME = "2026-11-10T04:45:00Z"


def generate():
    with TestClient(create_app()) as client:
        queue = client.get("/api/v1/queue/synthetic").json()
        for entry in queue["entries"]:
            entry["risk"]["assessed_at"] = FIXED_TIME
        return {"queue": queue, "history_patients": client.get("/api/v1/history").json(),
                "history_alice": client.get("/api/v1/history/SYN-HX-ALICE").json(),
                # Phase 7I: default (MedGemma disabled) summary = labelled rule-based fallback.
                "history_alice_summary": client.get("/api/v1/history/SYN-HX-ALICE/summary").json(),
                "history_model_status": client.get("/api/v1/history-model/status").json()}


def serialize(data):
    return json.dumps(data, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    FIXTURE_PATH.write_text(serialize(generate()), encoding="utf-8")
    print("wrote", FIXTURE_PATH)
