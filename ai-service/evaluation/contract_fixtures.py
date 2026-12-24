"""Phase 6D cross-stack contract fixtures.

Calls the real FastAPI app through its HTTP layer (TestClient, response_model serialization) for
synthetic requests and writes the responses to ../tests/fixtures/ai-fastapi-contract.json, where the
Next.js tests parse them with the production zod schemas. The risk timestamp is pinned so the
file is deterministic; everything else is the live output. tests/test_contract_fixtures.py fails if
the committed file drifts from the current API.

Run:  .venv\\Scripts\\python.exe -m evaluation.contract_fixtures
"""
import json
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from app import risk
from app.identity import DATA_PATH
from app.main import create_app

FIXTURE_PATH = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "ai-fastapi-contract.json"
PINNED_TIME = datetime(2026, 11, 1, 0, 0, tzinfo=timezone.utc)
DATASET = {"dataset": "abeha-synthetic-v1"}


class _PinnedDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return PINNED_TIME


def requests():
    cases = {c["id"]: c for c in json.loads(DATA_PATH.read_text())["cases"]}
    identity = {f"demo_{cid}": c["identity"] for cid, c in cases.items()}
    identity["exact_mobile_only"] = {"mobile": "0000001004"}
    identity["abha_dob_one_day_off"] = {"simulated_abha": "SIM-ABEHA-0003", "date_of_birth": "1960-09-04"}
    base = cases["partial"]["risk"]
    risk_requests = {f"demo_{cid}": c["risk"] for cid, c in cases.items()}
    risk_requests.update({
        "partial_resting": {**base, "heart_rate_context": "resting"},
        "partial_unknown": {**base, "heart_rate_context": "unknown"},
        "partial_after_activity": {**base, "heart_rate_context": "after_activity"},
        "no_configured_flags": {**cases["stable"]["risk"], "age": 40, "heart_rate_context": "resting"},
        "child_age_3": {**cases["stable"]["risk"], "age": 3, "heart_rate": 120},
    })
    return identity, risk_requests


def generate():
    identity, risk_requests = requests()
    out = {"generator": "ai-service/evaluation/contract_fixtures.py", "identity": {}, "risk": {}}
    with mock.patch.object(risk, "datetime", _PinnedDatetime), TestClient(create_app()) as client:
        for name, fields in identity.items():
            response = client.post("/api/v1/identity/match", json={**DATASET, **fields})
            assert response.status_code == 200, name
            out["identity"][name] = {"request": fields, "response": response.json()}
        for name, fields in risk_requests.items():
            response = client.post("/api/v1/risk/assess", json={**DATASET, **fields})
            assert response.status_code == 200, name
            out["risk"][name] = {"request": fields, "response": response.json()}
    return out


def serialize(data):
    return json.dumps(data, indent=2, sort_keys=True) + "\n"


def main():
    FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE_PATH.write_text(serialize(generate()), encoding="utf-8")
    print(f"wrote {FIXTURE_PATH}")


if __name__ == "__main__":
    main()
