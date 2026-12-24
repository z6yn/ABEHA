"""Phase 6C deterministic risk-model snapshot (synthetic inputs only).

Records model parameters plus scores, priorities and factor explanations for the demo cases and
representative inputs (including one heart rate across ages). `assessed_at` is excluded so
snapshots are byte-comparable. The pre-6C baseline lives in results/risk_baseline_pre_6c.json.

Run:  .venv\\Scripts\\python.exe -m evaluation.risk_snapshot [output.json]
"""
import json
import sys
from pathlib import Path

from app.identity import DATA_PATH
from app.risk import FEATURE_NAMES, LABEL_WEIGHTS, MODEL_VERSION, assess_risk, features, train_model
from app.schemas import RiskRequest

BASE = {"dataset": "abeha-synthetic-v1", "age": 40, "heart_rate": 80, "systolic_bp": 120, "oxygen_saturation": 98,
        "unconscious": False, "injury_severity": 0, "history_risk_count": 0, "context": "other"}
REPRESENTATIVE = {
    **{f"hr120_age{a}": {"age": a, "heart_rate": 120} for a in (0, 1, 5, 10, 17, 30, 70, 100)},
    **{f"hr60_age{a}": {"age": a, "heart_rate": 60} for a in (0, 10, 40, 80)},
    "validation_minimums": {"age": 0, "heart_rate": 20, "systolic_bp": 40, "oxygen_saturation": 50},
    "validation_maximums": {"age": 110, "heart_rate": 250, "systolic_bp": 250, "oxygen_saturation": 100,
                            "unconscious": True, "injury_severity": 3, "history_risk_count": 3, "context": "trauma"},
    "spo2_79_saturated": {"oxygen_saturation": 79},
    "sbp_50_saturated": {"systolic_bp": 50},
}


def snapshot():
    model = train_model()
    cases = {f"demo_{c['id']}": c["risk"] for c in json.loads(DATA_PATH.read_text())["cases"]}
    cases.update({name: {**{k: v for k, v in BASE.items() if k != "dataset"}, **fields}
                  for name, fields in REPRESENTATIVE.items()})
    out = {}
    for name, fields in cases.items():
        request = RiskRequest(dataset="abeha-synthetic-v1", **fields)
        result = assess_risk(request, model).model_dump(mode="json", exclude={"assessed_at"})
        out[name] = {"input": fields, "features": [round(float(x), 6) for x in features(request)], **result}
    return {
        "model_version": MODEL_VERSION,
        "feature_names": list(FEATURE_NAMES),
        "label_weights": [float(w) for w in LABEL_WEIGHTS],
        "coefficients": [round(float(c), 9) for c in model.coef_],
        "intercept": round(float(model.intercept_), 9),
        "priority_thresholds": {"moderate": 25, "high": 50, "critical": 75},
        "cases": out,
    }


def main():
    report = snapshot()
    text = json.dumps(report, indent=2, sort_keys=True) + "\n"
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(text, encoding="utf-8")
    else:
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
