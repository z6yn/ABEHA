"""Risk input-suitability assessment (Phase 6C). Never changes the score.

Flags describe limits of the synthetic model, not clinical thresholds:
- heart-rate context: optional input; absence is reported, never imputed, and the score ignores it.
- age < 10: MedlinePlus "Pulse" (reviewed 1 Jan 2025) lists separate resting ranges below age 10 and
  60-100 bpm for ages 10+ and adults. The model uses a fixed 80 bpm reference for every age, so
  younger ages are flagged instead of being re-scored (see docs/PHASE_6C_RISK_MODEL_SAFETY_REPORT.md).
- saturation: values beyond the clip points in app.risk.features add no further score.
- validation limits: values equal to a schema bound may be clamped or mis-entered upstream.
"""
from .schemas import InputAssessment

AGE_WITH_SEPARATE_PAEDIATRIC_RESTING_RANGES = 10  # MedlinePlus Pulse: separate ranges below age 10
MODEL_LIMITATIONS = ["synthetic_formula_labels", "no_clinical_validation", "heart_rate_reference_fixed_80_all_ages",
                     "heart_rate_context_not_used_in_score", "high_systolic_pressure_not_scored"]
# Derived from the clip points in app.risk.features (model-technical, not clinical).
SATURATION = {
    "oxygen_deficit": lambda c: c.oxygen_saturation < 80,
    "pulse_deviation": lambda c: abs(c.heart_rate - 80) > 80,
    "pressure_deficit": lambda c: c.systolic_bp < 50,
    "age_context": lambda c: c.age > 95,
}
# Schema bounds that are plausible entry/clamping artefacts. SpO2 100 % is the physical ceiling and
# age 0 is a valid newborn, so those bounds are not flagged.
VALIDATION_LIMITS = {
    "heart_rate": (20, 250), "systolic_bp": (40, 250), "oxygen_saturation": (50, None), "age": (None, 110),
}


def assess_inputs(case, contributions):
    """`contributions` maps feature name to the model's coef * feature value."""
    reasons = []
    hr_context = case.heart_rate_context or "not_provided"
    if hr_context == "not_provided":
        reasons.append("heart_rate_context_not_provided")
    elif hr_context == "unknown":
        reasons.append("heart_rate_context_unknown")
    elif hr_context == "after_activity":
        reasons.append("heart_rate_after_activity")
    if case.age < AGE_WITH_SEPARATE_PAEDIATRIC_RESTING_RANGES:
        reasons.append("heart_rate_reference_not_age_adjusted")
    saturated = [name for name, test in SATURATION.items() if test(case)]
    if saturated:
        reasons.append("feature_saturated")
    at_limit = [field for field, (low, high) in VALIDATION_LIMITS.items()
                if getattr(case, field) in (low, high)]
    if at_limit:
        reasons.append("value_at_validation_limit")
    return InputAssessment(
        status="input_review_recommended" if reasons else "no_input_flags",
        review_reasons=reasons, heart_rate_context=hr_context, saturated_features=saturated,
        fields_at_validation_limit=at_limit,
        zero_contribution_features=[name for name, value in contributions.items() if value <= 0.01],
        model_limitations=MODEL_LIMITATIONS)
