"""Phase 7: synthetic multi-patient queue reuses the unchanged risk model and orders deterministically."""
import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.queue import QUEUE_LABEL, build_queue, load_queue
from app.risk import assess_risk, train_model


@pytest.fixture(scope="module")
def model():
    return train_model()


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as c:
        yield c


def test_multiple_patients_ordered_by_score_desc(model):
    entries = build_queue(load_queue(), model).entries
    assert len(entries) == 6
    scores = [e.risk.risk_score for e in entries]
    assert scores == sorted(scores, reverse=True)
    assert [e.queue_position for e in entries] == list(range(1, 7))
    assert entries[0].reference == "SYN-ED-004" and entries[0].risk.priority == "critical"


def test_ties_keep_arrival_then_reference_order(model):
    entries = build_queue(load_queue(), model).entries
    tied = [e for e in entries if e.risk.risk_score == 5.0]
    assert [e.reference for e in tied] == ["SYN-ED-001", "SYN-ED-006"]
    # Order does not depend on fixture order.
    reversed_rows = list(reversed(load_queue()))
    assert [e.reference for e in build_queue(reversed_rows, model).entries] == [e.reference for e in entries]


def test_queue_scores_equal_direct_risk_model_output(model):
    for (ref, _arrival, _complaint, request), entry in zip(
            sorted(load_queue(), key=lambda r: r[0]),
            sorted(build_queue(load_queue(), model).entries, key=lambda e: e.reference)):
        direct = assess_risk(request, model).model_dump(mode="json")
        queued = entry.risk.model_dump(mode="json")
        direct.pop("assessed_at"), queued.pop("assessed_at")
        assert entry.reference == ref and queued == direct


def test_queue_endpoint_contract(client):
    body = client.get("/api/v1/queue/synthetic").json()
    assert body["label"] == QUEUE_LABEL
    assert body["clinician_review_required"] is True and body["access_authorized"] is False
    assert "esi" not in json.dumps(body).lower()
    for entry in body["entries"]:
        assert entry["risk"]["access_authorized"] is False
        assert entry["risk"]["model_version"] == "synthetic-linear-v1-seed42"


def test_queue_unavailable_without_model():
    def broken():
        raise RuntimeError("no model")
    with TestClient(create_app(model_factory=broken)) as c:
        response = c.get("/api/v1/queue/synthetic")
    assert response.status_code == 503 and response.json()["error"]["code"] == "QUEUE_UNAVAILABLE"


def test_duplicate_reference_rejected(tmp_path):
    path = tmp_path / "q.json"
    path.write_text(json.dumps({"dataset": "abeha-synthetic-queue-v1", "entries": [
        {"reference": "SYN-ED-001", "arrival_time": "2026-11-10T09:00:00+05:30", "chief_complaint": "x", "risk_case": "stable"},
        {"reference": "SYN-ED-001", "arrival_time": "2026-11-10T09:05:00+05:30", "chief_complaint": "y", "risk_case": "stable"},
    ]}), encoding="utf-8")
    with pytest.raises(ValueError):
        load_queue(path)
