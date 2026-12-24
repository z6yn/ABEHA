"""Phase 7: identity ranking and risk predictions must equal the baseline recorded before Phase 7 edits."""
import json
from pathlib import Path

import pytest

from app.identity import load_patients, match_identity
from app.risk import assess_risk, train_model
from app.schemas import IdentityRequest, RiskRequest

BASELINE = json.loads((Path(__file__).parent / "fixtures" / "phase7_baseline.json").read_text(encoding="utf-8"))
CASES = {c["id"]: c for c in json.loads((Path(__file__).parents[1] / "data" / "demo.json").read_text(encoding="utf-8"))["cases"]}


@pytest.fixture(scope="module")
def model():
    return train_model()


def test_model_parameters_unchanged(model):
    assert [round(float(c), 10) for c in model.coef_] == BASELINE["model"]["coef"]
    assert round(float(model.intercept_), 10) == BASELINE["model"]["intercept"]


@pytest.mark.parametrize("case_id", sorted(BASELINE["cases"]))
def test_identity_and_risk_outputs_unchanged(case_id, model):
    case = CASES[case_id]
    identity = match_identity(IdentityRequest(dataset="abeha-synthetic-v1", **case["identity"]), load_patients())
    risk = assess_risk(RiskRequest(dataset="abeha-synthetic-v1", **case["risk"]), model).model_dump(mode="json")
    risk.pop("assessed_at")
    assert identity.model_dump(mode="json") == BASELINE["cases"][case_id]["identity"]
    assert risk == BASELINE["cases"][case_id]["risk"]
