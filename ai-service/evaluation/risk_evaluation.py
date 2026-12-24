"""Phase 6A evaluation of the existing synthetic risk model (app.risk).

The production model is trained at startup on generate_dataset(seed=42, size=2048), whose labels are
an authored formula (5 + features @ LABEL_WEIGHTS). This harness scores that exact model on an
independent held-out synthetic set (different seed, overlapping feature rows removed), so high
metrics only show that the formula is reproduced, NOT clinical predictive performance.

Run:  .venv\\Scripts\\python.exe -m evaluation.risk_evaluation
"""
import json
import sys
from pathlib import Path

import numpy as np

from app.risk import FEATURE_NAMES, LABEL_WEIGHTS, assess_risk, features, generate_dataset, train_model
from app.schemas import RiskRequest

TRAIN_SEED = 42  # identical to production training
TEST_SEED = 20261102
TEST_SIZE = 4096
RESULTS_PATH = Path(__file__).resolve().parent / "results" / "risk_evaluation.json"
BASE_CASE = dict(dataset="abeha-synthetic-v1", age=40, heart_rate=80, systolic_bp=120, oxygen_saturation=98,
                 unconscious=False, injury_severity=0, history_risk_count=0, context="other")


def regression_metrics(predicted, expected):
    errors = predicted - expected
    ss_res = float(np.sum(errors ** 2))
    ss_tot = float(np.sum((expected - expected.mean()) ** 2))
    return {"mae": float(np.mean(np.abs(errors))), "rmse": float(np.sqrt(np.mean(errors ** 2))),
            "r2": 1 - ss_res / ss_tot if ss_tot else None, "max_abs_error": float(np.max(np.abs(errors)))}


def held_out_split(train_x):
    """Independent seed, then drop any test feature row that also occurs in training (leakage guard)."""
    test_x, test_y = generate_dataset(seed=TEST_SEED, size=TEST_SIZE)
    seen = {row.tobytes() for row in np.round(train_x, 12)}
    keep = np.array([row.tobytes() not in seen for row in np.round(test_x, 12)])
    return test_x[keep], test_y[keep], int((~keep).sum())


def sweep(field, values):
    """Scores for BASE_CASE with one field varied, through the production assess_risk path."""
    model = train_model()
    return [assess_risk(RiskRequest(**{**BASE_CASE, field: v}), model).risk_score for v in values]


def monotonic_checks():
    def nondecreasing(xs):
        return all(b >= a - 1e-9 for a, b in zip(xs, xs[1:]))
    checks = {
        "oxygen_saturation_decreasing": sweep("oxygen_saturation", list(range(100, 49, -1))),
        "systolic_bp_decreasing": sweep("systolic_bp", list(range(250, 39, -5))),
        "heart_rate_above_80_increasing": sweep("heart_rate", list(range(80, 251, 5))),
        "heart_rate_below_80_decreasing": sweep("heart_rate", list(range(80, 19, -5))),
        "age_increasing": sweep("age", list(range(0, 111, 5))),
        "injury_severity_increasing": sweep("injury_severity", [0, 1, 2, 3]),
        "history_risk_increasing": sweep("history_risk_count", [0, 1, 2, 3]),
        "unconscious_false_to_true": sweep("unconscious", [False, True]),
        "context_other_transfer_trauma": sweep("context", ["other", "transfer", "trauma"]),
    }
    return {name: {"nondecreasing": nondecreasing(scores), "min": min(scores), "max": max(scores)}
            for name, scores in checks.items()}


def contribution_consistency(model, test_x, sample=500):
    """baseline + sum(contributions) must reproduce the raw prediction; response factors must be the
    positive per-feature terms of the same linear model."""
    raw = model.predict(test_x[:sample])
    reconstructed = model.intercept_ + test_x[:sample] @ model.coef_
    rng = np.random.default_rng(TEST_SEED)
    max_factor_gap = 0.0
    for _ in range(sample):
        case = RiskRequest(dataset="abeha-synthetic-v1", age=int(rng.integers(0, 111)),
            heart_rate=int(rng.integers(20, 251)), systolic_bp=int(rng.integers(40, 251)),
            oxygen_saturation=int(rng.integers(50, 101)), unconscious=bool(rng.integers(0, 2)),
            injury_severity=int(rng.integers(0, 4)), history_risk_count=int(rng.integers(0, 4)),
            context=str(rng.choice(["trauma", "transfer", "other"])))
        response = assess_risk(case, model)
        explained = response.baseline_score + sum(f.contribution for f in response.factors)
        max_factor_gap = max(max_factor_gap, abs(explained - response.risk_score))
    return {"max_reconstruction_error": float(np.max(np.abs(raw - reconstructed))),
            "max_response_explanation_gap_points": round(max_factor_gap, 4),
            "note": "gap comes from 2-dp rounding and omission of factors <= 0.01 points"}


def priority_band_counts(scores):
    bands = {"low": 0, "moderate": 0, "high": 0, "critical": 0}
    for s in scores:
        bands["critical" if s >= 75 else "high" if s >= 50 else "moderate" if s >= 25 else "low"] += 1
    return bands


def evaluate():
    train_x, train_y = generate_dataset(seed=TRAIN_SEED)
    model = train_model(seed=TRAIN_SEED)
    test_x, test_y, removed = held_out_split(train_x)
    test_pred = model.predict(test_x)
    agreement = np.mean([
        ("critical" if p >= 75 else "high" if p >= 50 else "moderate" if p >= 25 else "low")
        == ("critical" if y >= 75 else "high" if y >= 50 else "moderate" if y >= 25 else "low")
        for p, y in zip(np.round(np.clip(test_pred, 0, 100), 2), test_y)])
    return {
        "evaluation": "abeha-risk-evaluation-v1",
        "model": "sklearn LinearRegression(positive=True)",
        "features": list(FEATURE_NAMES),
        "seeds": {"train": TRAIN_SEED, "test": TEST_SEED},
        "train_rows": int(len(train_y)),
        "test_rows_generated": TEST_SIZE,
        "test_rows_removed_as_duplicates_of_train": removed,
        "test_rows_evaluated": int(len(test_y)),
        "train_metrics": regression_metrics(model.predict(train_x), train_y),
        "held_out_metrics": regression_metrics(test_pred, test_y),
        "priority_band_agreement_held_out": float(agreement),
        "held_out_label_bands": priority_band_counts(test_y),
        "coefficients": {n: round(float(c), 6) for n, c in zip(FEATURE_NAMES, model.coef_)},
        "label_weights": {n: float(w) for n, w in zip(FEATURE_NAMES, LABEL_WEIGHTS)},
        "max_coefficient_deviation": float(np.max(np.abs(model.coef_ - LABEL_WEIGHTS))),
        "intercept": float(model.intercept_),
        "contribution_consistency": contribution_consistency(model, test_x),
        "monotonicity": monotonic_checks(),
        "limitation": "Labels are formula-generated; metrics show formula reproduction, not clinical validity.",
    }


def main():
    report = evaluate()
    RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    json.dump(report, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
