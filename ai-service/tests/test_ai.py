import json
import socket

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.identity import DATA_PATH, load_patients
from app.main import create_app
from app.risk import generate_dataset, train_model

FIXTURES = json.loads(DATA_PATH.read_text())


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as c:
        yield c


def identity(client, **fields):
    return client.post("/api/v1/identity/match", json={"dataset": "abeha-synthetic-v1", **fields})


def case_risk(case_id):
    return {"dataset": "abeha-synthetic-v1", **next(c["risk"] for c in FIXTURES["cases"] if c["id"] == case_id)}


def test_health(client):
    assert client.get("/health").json() == {"status": "ready", "synthetic_only": True, "identity_ready": True, "risk_ready": True}


def test_exact_identifier_and_normalization(client):
    result = identity(client, simulated_abha=" sim-abeha-0003 ", name="  DEMO  Meera Rao ").json()
    assert result["candidates"][0]["candidate_reference"] == "SYN-P003"
    assert result["candidates"][0]["similarity_score"] == 100
    assert not result["ambiguous"]
    assert result["human_confirmation_required"] and not result["access_authorized"]


@pytest.mark.parametrize("query", [
    {"name": "Demo Meera Ra"}, {"mobile": "0000001xx3"},
    {"name": "Demo Meera", "city": "Kannur"},
    {"name": "Demo Meera Rao", "date_of_birth": "1960-09-03", "gender": "female"},
])
def test_partial_and_misspelled(client, query):
    result = identity(client, **query).json()
    assert result["candidates"][0]["candidate_reference"] == "SYN-P003"
    assert "simulated_abha" in result["candidates"][0]["missing_fields"]


def test_shared_name_is_ambiguous(client):
    result = identity(client, name="Demo Arjun Nair").json()
    assert result["ambiguous"]
    assert all(c["ambiguous"] for c in result["candidates"][:2])
    assert result["candidates"][0]["similarity_score"] == 65


def test_conflicting_strong_identifiers(client):
    result = identity(client, simulated_abha="SIM-ABEHA-0001", mobile="0000001003").json()
    assert result["ambiguous"] and result["low_confidence"]
    assert all(c["similarity_score"] <= 40 for c in result["candidates"])
    assert all(c["conflicting_fields"] for c in result["candidates"])


def test_conflicting_birth_date_penalized(client):
    result = identity(client, simulated_abha="SIM-ABEHA-0003", date_of_birth="1990-01-01").json()
    candidate = next(c for c in result["candidates"] if c["candidate_reference"] == "SYN-P003")
    assert "date_of_birth" in candidate["conflicting_fields"]
    assert candidate["similarity_score"] <= 40


def test_low_similarity_and_weak_partial_phone(client):
    assert identity(client, name="Zzzzzz Qqqqqq").json()["low_confidence"]
    assert identity(client, mobile="0000").json()["ambiguous"]


@pytest.mark.parametrize("fields", [
    {}, {"name": ""}, {"name": " "}, {"name": "A" * 81}, {"name": "Demo\nName"},
    {"mobile": "9876543210"}, {"mobile": "000xxxxxxx"}, {"simulated_abha": "real-id"},
    {"date_of_birth": "2030-01-01", "name": "Demo Meera"},
    {"date_of_birth": "1990-02-30", "name": "Demo Meera"},
    {"gender": "male"}, {"name": 123}, {"name": "Demo Rao", "private_key": "secret-canary"},
])
def test_identity_malformed(client, fields):
    response = identity(client, **fields)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_INPUT"
    assert "secret-canary" not in response.text


@pytest.mark.parametrize("case_id,expected", [("stable", "low"), ("partial", "moderate"), ("ambiguous", "critical"), ("conflict", "low")])
def test_fixed_risk_cases_are_deterministic(client, case_id, expected):
    first = client.post("/api/v1/risk/assess", json=case_risk(case_id)).json()
    second = client.post("/api/v1/risk/assess", json=case_risk(case_id)).json()
    assert first["risk_score"] == second["risk_score"]
    assert first["priority"] == expected
    assert 0 <= first["risk_score"] <= 100
    assert abs(first["baseline_score"] + sum(f["contribution"] for f in first["factors"]) - first["risk_score"]) <= 0.05
    assert first["model_version"] == "synthetic-linear-v1-seed42"
    assert not first["access_authorized"]
    assert "not validated clinical" in first["disclaimer"]


@pytest.mark.parametrize("field,value", [("age", -1), ("age", 111), ("heart_rate", 0),
    ("systolic_bp", 300), ("oxygen_saturation", 101), ("unconscious", "yes"),
    ("injury_severity", 4), ("history_risk_count", -1), ("context", "diagnosis"), ("age", True)])
def test_risk_malformed(client, field, value):
    query = case_risk("stable"); query[field] = value
    assert client.post("/api/v1/risk/assess", json=query).status_code == 422


@pytest.mark.parametrize("field", list(case_risk("stable")))
def test_missing_risk_field(client, field):
    query = case_risk("stable"); del query[field]
    assert client.post("/api/v1/risk/assess", json=query).status_code == 422


def test_risk_extremes(client):
    query = case_risk("ambiguous")
    query.update(age=110, heart_rate=250, systolic_bp=40, oxygen_saturation=50)
    assert client.post("/api/v1/risk/assess", json=query).json()["risk_score"] == 100


def test_dataset_and_training_reproducible():
    x1, y1 = generate_dataset(); x2, y2 = generate_dataset()
    np.testing.assert_array_equal(x1, x2); np.testing.assert_array_equal(y1, y2)
    assert x1.shape == (2048, 8) and y1.min() >= 0 and y1.max() <= 100
    np.testing.assert_allclose(train_model().coef_, train_model().coef_)


@pytest.mark.parametrize("factory", [lambda: None, lambda: object()])
def test_missing_or_invalid_model_fails_closed(factory):
    with TestClient(create_app(model_factory=factory)) as c:
        assert c.get("/health").status_code == 503
        response = c.post("/api/v1/risk/assess", json=case_risk("stable"))
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "MODEL_UNAVAILABLE"
        assert identity(c, name="Demo Meera").status_code == 200


def test_training_failure_sanitized():
    def fail(): raise RuntimeError("secret-canary/private-path")
    with TestClient(create_app(model_factory=fail)) as c:
        assert c.get("/health").status_code == 503
        response = c.post("/api/v1/risk/assess", json=case_risk("stable"))
        assert response.status_code == 503 and "secret-canary" not in response.text


def test_prediction_failure_and_corrupt_model(client):
    model = client.app.state.model
    client.app.state.model = object()
    try:
        assert client.post("/api/v1/risk/assess", json=case_risk("stable")).status_code == 503
    finally: client.app.state.model = model


def test_missing_and_invalid_fixture_configuration(tmp_path):
    with pytest.raises(FileNotFoundError): load_patients(tmp_path / "absent.json")
    path = tmp_path / "bad.json"; path.write_text('{"dataset":"real","patients":[]}')
    with pytest.raises(ValueError): load_patients(path)
    with TestClient(create_app(patient_loader=lambda: load_patients(path))) as c:
        assert c.get("/health").status_code == 503
        assert identity(c, name="Demo Meera").status_code == 503


def test_request_limits_and_sanitized_errors(client):
    assert client.post("/api/v1/identity/match", content="x" * 4097).status_code == 413
    response = client.post("/api/v1/identity/match", content='{"secret-canary":', headers={"Content-Type": "application/json"})
    assert response.status_code == 422 and "secret-canary" not in response.text
    assert response.headers["cache-control"] == "no-store"


def test_no_external_network_and_no_authorization_endpoints(monkeypatch):
    def deny(*args, **kwargs): raise AssertionError("External network is forbidden")
    with TestClient(create_app()) as c:
        # Enter first: Windows asyncio creates its own local socketpair for the test harness.
        monkeypatch.setattr(socket.socket, "connect", deny)
        train_model()
        load_patients()
        assert identity(c, name="Demo Meera").status_code == 200
        assert c.post("/api/v1/risk/assess", json=case_risk("stable")).status_code == 200
        assert c.post("/api/emergency/request", json={}).status_code == 404
        assert c.get("/api/records").status_code == 404
