"""Phase 6C risk-model input safety tests. Synthetic inputs only.
The score calculation is intentionally unchanged; input_assessment is reported separately."""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.risk import FEATURE_NAMES, assess_risk, train_model
from app.schemas import RiskRequest
from evaluation.risk_snapshot import snapshot

BASELINE = json.loads((Path(__file__).resolve().parents[1] / "evaluation/results/risk_baseline_pre_6c.json").read_text())
CASE = {"dataset": "abeha-synthetic-v1", "age": 40, "heart_rate": 80, "systolic_bp": 120, "oxygen_saturation": 98,
        "unconscious": False, "injury_severity": 0, "history_risk_count": 0, "context": "other"}
MODEL = train_model()


def assess(**fields):
    return assess_risk(RiskRequest(**{**CASE, **fields}), MODEL)


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as c:
        yield c


def test_scores_factors_and_parameters_match_pre_6c_baseline():
    after = snapshot()
    for key in ("feature_names", "label_weights", "coefficients", "intercept", "priority_thresholds", "model_version"):
        assert after[key] == BASELINE[key]
    for name, before in BASELINE["cases"].items():
        assert {k: after["cases"][name][k] for k in before} == before, name


def test_same_heart_rate_scores_identically_across_ages_and_young_ages_are_flagged():
    pulse = {age: next(f.contribution for f in assess(age=age, heart_rate=120).factors if f.feature == "pulse_deviation")
             for age in (0, 1, 5, 9, 10, 17, 30, 64)}
    assert set(pulse.values()) == {5.0}  # fixed 80 bpm reference, unchanged (not age-adjusted)
    for age, flagged in ((0, True), (5, True), (9, True), (10, False), (17, False), (64, False)):
        reasons = assess(age=age, heart_rate=120, heart_rate_context="resting").input_assessment.review_reasons
        assert ("heart_rate_reference_not_age_adjusted" in reasons) is flagged


@pytest.mark.parametrize("context, reason", [
    (None, "heart_rate_context_not_provided"), ("unknown", "heart_rate_context_unknown"),
    ("after_activity", "heart_rate_after_activity"), ("resting", None)])
def test_heart_rate_context_is_reported_and_never_changes_the_score(context, reason):
    fields = {} if context is None else {"heart_rate_context": context}
    result = assess(heart_rate=130, **fields)
    assert result.risk_score == assess(heart_rate=130).risk_score
    assessment = result.input_assessment
    assert assessment.heart_rate_context == (context or "not_provided")
    context_reasons = [r for r in assessment.review_reasons if r.startswith("heart_rate_") and "age" not in r]
    assert context_reasons == ([reason] if reason else [])


def test_clean_resting_adult_case_has_no_input_flags_but_still_requires_clinical_assessment():
    a = assess(heart_rate_context="resting").input_assessment
    assert a.status == "no_input_flags" and a.review_reasons == []
    assert a.human_clinical_assessment_required is True and a.access_authorized is False
    assert a.clinical_validation == "none" and "not a diagnosis or probability" in a.note


@pytest.mark.parametrize("fields, saturated", [
    ({"oxygen_saturation": 79}, ["oxygen_deficit"]), ({"oxygen_saturation": 80}, []),
    ({"heart_rate": 161}, ["pulse_deviation"]), ({"heart_rate": 160}, []),
    ({"systolic_bp": 49}, ["pressure_deficit"]), ({"systolic_bp": 50}, []),
    ({"age": 96}, ["age_context"]), ({"age": 95}, [])])
def test_unusual_values_beyond_model_range_are_flagged(fields, saturated):
    a = assess(heart_rate_context="resting", **fields).input_assessment
    assert a.saturated_features == saturated
    assert ("feature_saturated" in a.review_reasons) is bool(saturated)


@pytest.mark.parametrize("fields, at_limit", [
    ({"heart_rate": 20}, ["heart_rate"]), ({"heart_rate": 250}, ["heart_rate"]), ({"systolic_bp": 40}, ["systolic_bp"]),
    ({"systolic_bp": 250}, ["systolic_bp"]), ({"oxygen_saturation": 50}, ["oxygen_saturation"]),
    ({"age": 110}, ["age"]), ({"oxygen_saturation": 100}, []), ({"age": 0}, [])])
def test_values_at_validation_limits_are_flagged(fields, at_limit):
    a = assess(heart_rate_context="resting", **fields).input_assessment
    assert a.fields_at_validation_limit == at_limit
    assert ("value_at_validation_limit" in a.review_reasons) is bool(at_limit)


def test_high_systolic_pressure_contribution_is_visible_as_zero_not_hidden():
    result = assess(systolic_bp=240, heart_rate_context="resting")
    assert "pressure_deficit" in result.input_assessment.zero_contribution_features
    assert "high_systolic_pressure_not_scored" in result.input_assessment.model_limitations
    assert "heart_rate_reference_fixed_80_all_ages" in result.input_assessment.model_limitations


@pytest.mark.parametrize("fields", [CASE, {**CASE, "age": 75, "heart_rate": 160, "systolic_bp": 65, "oxygen_saturation": 80,
                                           "unconscious": True, "injury_severity": 3, "history_risk_count": 3, "context": "trauma"}])
def test_explanations_partition_features_and_reconcile_with_score(fields):
    result = assess_risk(RiskRequest(**fields), MODEL)
    shown = [f.feature for f in result.factors]
    assert sorted(shown + result.input_assessment.zero_contribution_features) == sorted(FEATURE_NAMES)
    assert abs(result.baseline_score + sum(f.contribution for f in result.factors) - result.risk_score) <= 0.05


@pytest.mark.parametrize("field", [f for f in CASE if f != "dataset"])
def test_missing_required_field_is_rejected_not_imputed(client, field):
    body = {**{k: v for k, v in CASE.items() if k != field}, "heart_rate_context": "resting"}
    response = client.post("/api/v1/risk/assess", json=body)
    assert response.status_code == 422 and "risk_score" not in response.text


@pytest.mark.parametrize("value", ["Resting", "after-activity", "", 1, True, "estimated"])
def test_invalid_heart_rate_context_rejected(client, value):
    response = client.post("/api/v1/risk/assess", json={**CASE, "heart_rate_context": value})
    assert response.status_code == 422 and "risk_score" not in response.text


def test_null_heart_rate_context_is_reported_as_not_provided(client):
    body = client.post("/api/v1/risk/assess", json={**CASE, "heart_rate_context": None}).json()
    assert body["input_assessment"]["heart_rate_context"] == "not_provided"


@pytest.mark.parametrize("extra", [{"access_authorized": True}, {"consent": True}, {"emergency_access": True}])
def test_request_cannot_claim_access_or_consent(client, extra):
    assert client.post("/api/v1/risk/assess", json={**CASE, **extra}).status_code == 422


def test_api_response_separates_score_from_input_assessment_and_never_authorizes(client):
    body = client.post("/api/v1/risk/assess", json={**CASE, "age": 3, "heart_rate": 120}).json()
    assert set(body) >= {"risk_score", "priority", "factors", "input_assessment"}
    a = body["input_assessment"]
    assert a["status"] == "input_review_recommended"
    assert a["review_reasons"] == ["heart_rate_context_not_provided", "heart_rate_reference_not_age_adjusted"]
    assert body["access_authorized"] is False and a["access_authorized"] is False
    assert a["human_clinical_assessment_required"] is True
    assert "risk_score" not in a and "priority" not in a
