import re
import unicodedata
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DISCLAIMER = "Academic prototype trained/tested on synthetic data only; not validated clinical decision support. No diagnosis, treatment advice, identity verification or access authorization."
IDENTITY_FIELDS = ("name", "mobile", "simulated_abha", "date_of_birth", "gender", "city")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class IdentityRequest(StrictModel):
    dataset: Literal["abeha-synthetic-v1"]
    name: str | None = Field(default=None, min_length=2, max_length=80)
    mobile: str | None = Field(default=None, min_length=4, max_length=20)
    simulated_abha: str | None = Field(default=None, max_length=24)
    date_of_birth: str | None = Field(default=None, max_length=10)
    gender: Literal["male", "female", "other", "prefer_not_to_say"] | None = None
    city: str | None = Field(default=None, min_length=2, max_length=60)

    @field_validator("name", "city")
    @classmethod
    def normalize_text(cls, value):
        if value is None:
            return value
        if any(unicodedata.category(c).startswith("C") for c in value):
            raise ValueError("Control characters are not allowed")
        value = " ".join(unicodedata.normalize("NFKC", value).casefold().split())
        if len(value) < 2 or not all(c.isalpha() or c in " '-" for c in value):
            raise ValueError("Use a synthetic name or city")
        return value

    @field_validator("mobile")
    @classmethod
    def normalize_mobile(cls, value):
        if value is None:
            return value
        value = re.sub(r"[ ()-]", "", value.lower())
        if not re.fullmatch(r"000[0-9x]{1,7}", value) or sum(c.isdigit() for c in value) < 4:
            raise ValueError("Use only non-dialable synthetic 000-prefixed digits and x masks")
        return value

    @field_validator("simulated_abha")
    @classmethod
    def normalize_abha(cls, value):
        if value is None:
            return value
        value = value.strip().upper()
        if not re.fullmatch(r"SIM-ABEHA-[0-9]{4}", value):
            raise ValueError("Use a simulated SIM-ABEHA identifier")
        return value

    @field_validator("date_of_birth")
    @classmethod
    def valid_birth_date(cls, value):
        if value is not None:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise ValueError("Expected ISO date")
            parsed = date.fromisoformat(value)
            if not date(1900, 1, 1) <= parsed <= date.today():
                raise ValueError("Date outside demo range")
        return value

    @model_validator(mode="after")
    def identifiers_required(self):
        if not any(getattr(self, f) for f in ("name", "mobile", "simulated_abha")):
            raise ValueError("Provide a name, synthetic mobile or simulated identifier")
        return self


class Candidate(StrictModel):
    candidate_reference: str
    display_name: str
    similarity_score: float = Field(ge=0, le=100)
    matched_fields: list[str]
    missing_fields: list[str]
    conflicting_fields: list[str]
    explanation: str
    ambiguous: bool


CONFIRMATION_NOTE = ("Strong identifier support is not identity verification. A human must confirm identity "
                     "before any consequential action; no consent, record access or emergency access is granted.")
ReviewReason = Literal[
    "no_strong_identifier_supplied", "strong_identifier_mismatch", "strong_identifier_not_unique",
    "supplied_field_conflict", "supplied_field_not_matched", "ranking_ambiguous", "ranking_low_confidence",
    "no_candidates"]


class ConfirmationAssessment(StrictModel):
    """Separate from ranking: whether supplied evidence strongly supports the top-ranked candidate."""
    status: Literal["strongly_supported", "human_review_required"]
    assessed_candidate_reference: str | None  # always the top-ranked candidate, if any
    supporting_identifiers: list[Literal["simulated_abha", "mobile"]]
    review_reasons: list[ReviewReason]
    policy_version: Literal["strong-identifier-v1"] = "strong-identifier-v1"
    identity_verified: Literal[False] = False
    human_confirmation_required: Literal[True] = True
    access_authorized: Literal[False] = False
    note: str = CONFIRMATION_NOTE


class IdentityResponse(StrictModel):
    dataset: str = "abeha-synthetic-v1"
    candidates: list[Candidate]
    ambiguous: bool
    low_confidence: bool
    confirmation_assessment: ConfirmationAssessment
    human_confirmation_required: Literal[True] = True
    access_authorized: Literal[False] = False
    algorithm_version: str = "weighted-indel-v1"
    disclaimer: str = DISCLAIMER


class RiskRequest(StrictModel):
    dataset: Literal["abeha-synthetic-v1"]
    age: int = Field(ge=0, le=110)
    heart_rate: int = Field(ge=20, le=250)
    systolic_bp: int = Field(ge=40, le=250)
    oxygen_saturation: int = Field(ge=50, le=100)
    unconscious: bool
    injury_severity: int = Field(ge=0, le=3)
    history_risk_count: int = Field(ge=0, le=3)
    context: Literal["trauma", "transfer", "other"]
    # Optional and never imputed: absence is reported as "not_provided". Not used in the score.
    heart_rate_context: Literal["resting", "after_activity", "unknown"] | None = None


InputReviewReason = Literal[
    "heart_rate_context_not_provided", "heart_rate_context_unknown", "heart_rate_after_activity",
    "heart_rate_reference_not_age_adjusted", "feature_saturated", "value_at_validation_limit"]
ModelLimitation = Literal[
    "synthetic_formula_labels", "no_clinical_validation", "heart_rate_reference_fixed_80_all_ages",
    "heart_rate_context_not_used_in_score", "high_systolic_pressure_not_scored"]
RISK_ASSESSMENT_NOTE = ("The score is a synthetic-model output, not a diagnosis or probability. Missing or uncertain "
                        "inputs limit interpretation; human clinical assessment is always required. No consent, "
                        "record access or emergency access is granted.")


class InputAssessment(StrictModel):
    """Separate from the score: whether the inputs are within what the synthetic model can represent."""
    status: Literal["no_input_flags", "input_review_recommended"]
    review_reasons: list[InputReviewReason]
    heart_rate_context: Literal["resting", "after_activity", "unknown", "not_provided"]
    heart_rate_reference: Literal["fixed_80_bpm_all_ages"] = "fixed_80_bpm_all_ages"
    saturated_features: list[str]
    fields_at_validation_limit: list[str]
    zero_contribution_features: list[str]
    model_limitations: list[ModelLimitation]
    clinical_validation: Literal["none"] = "none"
    human_clinical_assessment_required: Literal[True] = True
    access_authorized: Literal[False] = False
    note: str = RISK_ASSESSMENT_NOTE


class Factor(StrictModel):
    feature: str
    contribution: float
    explanation: str


class RiskResponse(StrictModel):
    risk_score: float = Field(ge=0, le=100)
    priority: Literal["low", "moderate", "high", "critical"]
    factors: list[Factor]
    baseline_score: float
    model_version: str
    assessed_at: datetime
    input_assessment: InputAssessment
    access_authorized: Literal[False] = False
    disclaimer: str = DISCLAIMER
