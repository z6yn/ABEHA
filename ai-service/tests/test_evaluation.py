"""Phase 6A evaluation tests: synthetic identity benchmark, held-out risk evaluation,
explainability and safety guarantees. Synthetic data only; not clinical validation."""
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.identity import DATA_PATH, match_identity
from app.main import create_app
from app.risk import FEATURE_NAMES, assess_risk, generate_dataset
from app.schemas import IdentityRequest, RiskRequest
from evaluation import identity_benchmark as ib
from evaluation import risk_evaluation as re_

DEMO = json.loads(DATA_PATH.read_text())
VALID_RISK = {"dataset": "abeha-synthetic-v1", "age": 40, "heart_rate": 80, "systolic_bp": 120,
              "oxygen_saturation": 98, "unconscious": False, "injury_severity": 0,
              "history_risk_count": 0, "context": "other"}


@pytest.fixture(scope="module")
def identity_report():
    return ib.evaluate()


@pytest.fixture(scope="module")
def risk_report():
    return re_.evaluate()


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as c:
        yield c


# ---------------------------------------------------------------- identity benchmark

def test_benchmark_population_is_deterministic_and_separate_from_demo_data():
    first, second = ib.generate_population(), ib.generate_population()
    assert first == second and len(first) == ib.POPULATION_SIZE
    assert len({p.reference for p in first}) == len(first)
    assert len({p.mobile for p in first}) == len(first) and len({p.simulated_abha for p in first}) == len(first)
    demo = DEMO["patients"]
    assert not {p.reference for p in first} & {d["reference"] for d in demo}
    assert not {p.simulated_abha for p in first} & {d["simulated_abha"] for d in demo}
    assert not {p.mobile for p in first} & {d["mobile"] for d in demo}
    assert all(p.name.startswith("Bench ") for p in first)
    assert ib.build_queries(first) == ib.build_queries(first)


def test_benchmark_covers_required_scenarios(identity_report):
    assert set(identity_report["per_category"]) == set(ib.CATEGORIES)
    assert identity_report["population_size"] == 500 and identity_report["queries_total"] == 960
    assert identity_report["profiles_sharing_a_name"] > 0  # similar/duplicate names are present


def test_benchmark_overall_safety_metrics(identity_report):
    overall = identity_report["overall"]
    assert overall["confident_precision"] == 1.0  # every unflagged answer was the true identity
    assert overall["confident_wrong_matchable"] == 0
    assert overall["no_match_false_positive_rate"] == 0.0
    assert overall["conflict_unflagged_rate"] == 0.0
    assert overall["top1_accuracy"] >= 0.90 and overall["top3_recall"] >= 0.98


@pytest.mark.parametrize("category", ["exact", "misspelled_name", "masked_mobile"])
def test_strong_evidence_categories_resolve(identity_report, category):
    metrics = identity_report["per_category"][category]
    assert metrics["top1_accuracy"] == 1.0 and metrics["confident_rate"] == 1.0


@pytest.mark.parametrize("category", ["conflicting_identifiers", "no_match", "dob_entry_error", "partial_mobile_only"])
def test_weak_or_conflicting_evidence_is_always_flagged(identity_report, category):
    metrics = identity_report["per_category"][category]
    assert metrics["confident_rate"] == 0.0


def test_partial_abha_is_rejected_by_validation(identity_report):
    assert identity_report["per_category"]["partial_abha"]["rejected_by_validation"] == ib.QUERIES_PER_CATEGORY


def test_identity_explanations_expose_fields_and_require_review():
    profiles = ib.generate_population()
    candidates = ib.as_candidates(profiles)
    for category, _truth, fields in ib.build_queries(profiles)[:120]:
        try:
            request = IdentityRequest(dataset=ib.DATASET, **fields)
        except Exception:
            continue
        result = match_identity(request, candidates)
        assert result.human_confirmation_required is True and result.access_authorized is False
        provided = {f for f in fields}
        for c in result.candidates:
            assert set(c.matched_fields) <= provided and set(c.conflicting_fields) <= provided
            assert set(c.missing_fields) == set(ib.IDENTITY_FIELDS) - provided
            assert "not a probability" in c.explanation
            if c.conflicting_fields:
                assert c.similarity_score <= 40 or not {"simulated_abha", "mobile", "date_of_birth"} & set(c.conflicting_fields)
        if category in ("conflicting_identifiers", "no_match"):
            assert result.ambiguous or result.low_confidence


# ---------------------------------------------------------------- risk evaluation

def test_held_out_split_has_no_leakage():
    train_x, _ = generate_dataset(seed=re_.TRAIN_SEED)
    test_x, _, removed = re_.held_out_split(train_x)
    train_rows = {r.tobytes() for r in np.round(train_x, 12)}
    assert removed > 0 and len(test_x) == re_.TEST_SIZE - removed
    assert not any(r.tobytes() in train_rows for r in np.round(test_x, 12))


def test_risk_regression_metrics_reproduce_formula(risk_report):
    held = risk_report["held_out_metrics"]
    assert held["mae"] < 1e-6 and held["rmse"] < 1e-6 and held["r2"] > 0.999999
    assert risk_report["max_coefficient_deviation"] < 1e-6
    assert abs(risk_report["intercept"] - 5) < 1e-6
    assert risk_report["priority_band_agreement_held_out"] > 0.999
    assert "not clinical validity" in risk_report["limitation"]


def test_risk_explanations_match_model_contributions(risk_report):
    consistency = risk_report["contribution_consistency"]
    assert consistency["max_reconstruction_error"] < 1e-9
    assert consistency["max_response_explanation_gap_points"] <= 0.1


def test_risk_monotonicity(risk_report):
    failing = [name for name, result in risk_report["monotonicity"].items() if not result["nondecreasing"]]
    assert failing == []


class _StubModel:
    """Minimal valid linear model returning a fixed prediction, to probe priority boundaries."""
    n_features_in_ = len(FEATURE_NAMES)
    coef_ = np.zeros(len(FEATURE_NAMES))
    intercept_ = 0.0

    def __init__(self, value):
        self.value = value

    def predict(self, _x):
        return np.array([self.value])


@pytest.mark.parametrize("raw, score, priority", [
    (-10, 0, "low"), (24.99, 24.99, "low"), (24.996, 25.0, "moderate"), (25, 25, "moderate"),
    (49.99, 49.99, "moderate"), (50, 50, "high"), (74.99, 74.99, "high"), (75, 75, "critical"),
    (150, 100, "critical")])
def test_priority_boundaries(raw, score, priority):
    result = assess_risk(RiskRequest(**VALID_RISK), _StubModel(raw))
    assert result.risk_score == score and result.priority == priority and result.access_authorized is False


@pytest.mark.parametrize("raw", [float("nan"), float("inf")])
def test_non_finite_prediction_raises(raw):
    with pytest.raises(ValueError):
        assess_risk(RiskRequest(**VALID_RISK), _StubModel(raw))


@pytest.mark.parametrize("field, value", [
    ("age", "40"), ("age", 40.5), ("age", True), ("heart_rate", None), ("oxygen_saturation", 101),
    ("systolic_bp", 39), ("injury_severity", 4), ("context", "icu"), ("unconscious", "yes")])
def test_invalid_risk_inputs_rejected_without_prediction(client, field, value):
    response = client.post("/api/v1/risk/assess", json={**VALID_RISK, field: value})
    assert response.status_code == 422 and "risk_score" not in response.text


@pytest.mark.parametrize("field", [f for f in VALID_RISK if f != "dataset"])
def test_missing_risk_input_never_defaults(client, field):
    body = {k: v for k, v in VALID_RISK.items() if k != field}
    assert client.post("/api/v1/risk/assess", json=body).status_code == 422


@pytest.mark.parametrize("extreme", [
    {"age": 0, "heart_rate": 20, "systolic_bp": 40, "oxygen_saturation": 50, "unconscious": True,
     "injury_severity": 3, "history_risk_count": 3, "context": "trauma"},
    {"age": 110, "heart_rate": 250, "systolic_bp": 250, "oxygen_saturation": 100, "unconscious": False,
     "injury_severity": 0, "history_risk_count": 0, "context": "other"}])
def test_extreme_valid_inputs_bounded(client, extreme):
    result = client.post("/api/v1/risk/assess", json={**VALID_RISK, **extreme}).json()
    assert 0 <= result["risk_score"] <= 100 and result["access_authorized"] is False


# ---------------------------------------------------------------- safety

def test_ai_responses_never_authorize_access(client):
    identity = client.post("/api/v1/identity/match", json={"dataset": "abeha-synthetic-v1", **DEMO["cases"][0]["identity"]}).json()
    risk = client.post("/api/v1/risk/assess", json={"dataset": "abeha-synthetic-v1", **DEMO["cases"][2]["risk"]}).json()
    assert identity["access_authorized"] is False and identity["human_confirmation_required"] is True
    assert risk["priority"] == "critical" and risk["access_authorized"] is False
    paths = {route.path for route in client.app.routes}
    assert not any(word in p for p in paths for word in ("record", "emergency", "consent", "access"))


def test_model_unavailable_fails_closed():
    def broken():
        raise RuntimeError("training failed")
    with TestClient(create_app(model_factory=broken)) as c:
        assert c.get("/health").status_code == 503
        response = c.post("/api/v1/risk/assess", json=VALID_RISK)
        assert response.status_code == 503 and "risk_score" not in response.text
