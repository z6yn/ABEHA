from datetime import datetime, timezone

import numpy as np
from sklearn.linear_model import LinearRegression

from .risk_inputs import assess_inputs
from .schemas import Factor, RiskRequest, RiskResponse

MODEL_VERSION = "synthetic-linear-v1-seed42"
FEATURE_NAMES = ("oxygen_deficit", "pulse_deviation", "pressure_deficit", "unconscious",
                 "injury_severity", "history_risk_count", "context", "age_context")
# Authored TOY label weights, not clinical thresholds or validated clinical evidence.
LABEL_WEIGHTS = np.array([25, 10, 15, 20, 10, 5, 5, 5], dtype=float)


def features(case):
    return np.array([
        np.clip((95 - case.oxygen_saturation) / 15, 0, 1),
        np.clip(abs(case.heart_rate - 80) / 80, 0, 1),
        np.clip((100 - case.systolic_bp) / 50, 0, 1),
        float(case.unconscious), case.injury_severity / 3, case.history_risk_count / 3,
        {"trauma": 1, "transfer": 0.5, "other": 0}[case.context],
        np.clip((case.age - 65) / 30, 0, 1),
    ], dtype=float)


def generate_dataset(seed=42, size=2048):
    rng = np.random.default_rng(seed)
    rows = []
    for _ in range(size):
        case = RiskRequest(dataset="abeha-synthetic-v1", age=int(rng.integers(0, 111)),
            heart_rate=int(rng.integers(20, 251)), systolic_bp=int(rng.integers(40, 251)),
            oxygen_saturation=int(rng.integers(50, 101)), unconscious=bool(rng.integers(0, 2)),
            injury_severity=int(rng.integers(0, 4)), history_risk_count=int(rng.integers(0, 4)),
            context=str(rng.choice(["trauma", "transfer", "other"])))
        rows.append(features(case))
    matrix = np.array(rows)
    return matrix, 5 + matrix @ LABEL_WEIGHTS


def train_model(seed=42):
    matrix, labels = generate_dataset(seed)
    model = LinearRegression(positive=True).fit(matrix, labels)
    validate_model(model)
    return model


def validate_model(model):
    if (getattr(model, "n_features_in_", None) != len(FEATURE_NAMES)
        or np.shape(getattr(model, "coef_", None)) != (len(FEATURE_NAMES),)
        or not np.isfinite(model.coef_).all() or not np.isfinite(model.intercept_)
        or not callable(getattr(model, "predict", None))):
        raise ValueError("Invalid trained model")


def assess_risk(case, model):
    validate_model(model)
    vector = features(case)
    score = float(model.predict(vector.reshape(1, -1))[0])
    if not np.isfinite(score):
        raise ValueError("Invalid model prediction")
    score = round(float(np.clip(score, 0, 100)), 2)
    points = vector * model.coef_
    descriptions = [f"Synthetic oxygen saturation {case.oxygen_saturation}%",
        f"Synthetic heart rate {case.heart_rate}/min", f"Synthetic systolic pressure {case.systolic_bp} mmHg",
        "Synthetic consciousness indicator: unresponsive", f"Synthetic injury severity {case.injury_severity}/3",
        f"Synthetic history risk indicators {case.history_risk_count}/3", f"Synthetic context: {case.context}",
        f"Synthetic age context {case.age} years"]
    factors = [Factor(feature=name, contribution=round(float(point), 2), explanation=description)
        for name, point, description in zip(FEATURE_NAMES, points, descriptions) if point > 0.01]
    factors.sort(key=lambda f: -f.contribution)
    return RiskResponse(risk_score=score, priority="critical" if score >= 75 else "high" if score >= 50 else "moderate" if score >= 25 else "low",
        factors=factors, baseline_score=round(float(model.intercept_), 2), model_version=MODEL_VERSION,
        assessed_at=datetime.now(timezone.utc),
        # Separate from the score above, which this assessment never changes.
        input_assessment=assess_inputs(case, dict(zip(FEATURE_NAMES, points.tolist()))))
