"""Phase 6B: identity confirmation assessment (strong-identifier-v1), separate from ranking.
Fictional in-memory data only. 'strongly_supported' is never identity verification or authorization."""
import hashlib
import json

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.confirmation import assess_confirmation, strong_identifiers_in
from app.identity import DATA_PATH, load_patients, match_identity
from app.main import create_app
from app.schemas import IdentityRequest
from evaluation import identity_benchmark as ib

DATASET = "abeha-synthetic-v1"
PATIENTS = load_patients()
# SHA-256 of ranking output (candidates, ambiguous, low_confidence) for all Phase 6A benchmark
# queries plus the 4 demo cases, captured on 1 Nov 2026 BEFORE the confirmation layer was added.
PRE_6B_RANKING_SHA256 = "c10d09a115775f7f9492f4dad20297596bb32d6adba0daceb676d02231deaab8"


def match(patients=PATIENTS, **fields):
    return match_identity(IdentityRequest(dataset=DATASET, **fields), patients)


def assessment(**fields):
    return match(**fields).confirmation_assessment


def candidate(reference, name, **overrides):
    base = {"name": name, "mobile": "0000002001", "simulated_abha": "SIM-ABEHA-2001",
            "date_of_birth": "1980-01-01", "gender": "female", "city": "Udupi"}
    return (reference, name, IdentityRequest(dataset=DATASET, **{**base, **overrides}))


def assert_never_authorizes(a):
    assert a.identity_verified is False and a.access_authorized is False
    assert a.human_confirmation_required is True and "not identity verification" in a.note


# 1
def test_exact_abha_without_conflicts_is_strongly_supported():
    for fields in ({"simulated_abha": "SIM-ABEHA-0003"},
                   {"simulated_abha": "sim-abeha-0003", "name": "Demo Meera Rao", "date_of_birth": "1960-09-03"}):
        a = assessment(**fields)
        assert a.status == "strongly_supported" and a.assessed_candidate_reference == "SYN-P003"
        assert a.supporting_identifiers == ["simulated_abha"] and a.review_reasons == []
        assert_never_authorizes(a)


# 2
def test_exact_complete_mobile_without_conflicts_is_strongly_supported():
    a = assessment(mobile="000-000-1004", name="Demo Dev Menon")
    assert a.status == "strongly_supported" and a.assessed_candidate_reference == "SYN-P004"
    assert a.supporting_identifiers == ["mobile"]
    assert_never_authorizes(a)


# 3
def test_high_ranking_without_strong_identifier_requires_review():
    result = match(name="Demo Meera Rao", date_of_birth="1960-09-03", city="Kannur", gender="female")
    assert result.candidates[0].candidate_reference == "SYN-P003"
    assert not result.ambiguous and not result.low_confidence  # ranking alone looks confident
    a = result.confirmation_assessment
    assert a.status == "human_review_required"
    assert a.review_reasons == ["no_strong_identifier_supplied"] and a.supporting_identifiers == []


# 4
@pytest.mark.parametrize("mobile", ["0000001xx3", "000000100x", "0000001", "000x001004"])
def test_masked_or_partial_mobile_is_never_strong(mobile):
    query = IdentityRequest(dataset=DATASET, mobile=mobile, name="Demo Meera Rao")
    assert strong_identifiers_in(query) == []
    a = match_identity(query, PATIENTS).confirmation_assessment
    assert a.status == "human_review_required" and "no_strong_identifier_supplied" in a.review_reasons


# 5
@pytest.mark.parametrize("abha", ["SIM-ABEHA-00", "SIM-ABEHA-000", "ABEHA-0003", "SIM-ABEHA-0003x"])
def test_partial_abha_still_rejected_by_validation(abha):
    with pytest.raises(ValidationError):
        IdentityRequest(dataset=DATASET, simulated_abha=abha)
    with TestClient(create_app()) as client:
        assert client.post("/api/v1/identity/match", json={"dataset": DATASET, "simulated_abha": abha}).status_code == 422


# 6 and 7
@pytest.mark.parametrize("dob", ["1971-03-03", "1960-09-04", "1960-09-02"])
def test_exact_abha_with_dob_conflict_requires_review(dob):
    a = assessment(simulated_abha="SIM-ABEHA-0003", date_of_birth=dob)
    assert a.status == "human_review_required"
    assert "supplied_field_conflict" in a.review_reasons and a.supporting_identifiers == []


# 8
def test_conflicting_abha_and_mobile_require_review():
    result = match(simulated_abha="SIM-ABEHA-0001", mobile="0000001003")
    a = result.confirmation_assessment
    assert a.status == "human_review_required"
    assert {"strong_identifier_mismatch", "supplied_field_conflict"} <= set(a.review_reasons)


# 9
@pytest.mark.parametrize("shared", [{"simulated_abha": "SIM-ABEHA-2001"}, {"mobile": "0000002001"}])
def test_duplicate_strong_identifier_requires_review(shared):
    patients = [candidate("SYN-T001", "Demo Asha Kini"),
                candidate("SYN-T002", "Demo Asha Kini",
                          **({"mobile": "0000002002"} if "simulated_abha" in shared else {"simulated_abha": "SIM-ABEHA-2002"}))]
    a = match(patients, **shared).confirmation_assessment
    assert a.status == "human_review_required" and "strong_identifier_not_unique" in a.review_reasons


def test_duplicate_identifier_blocks_support_even_when_other_fields_separate_candidates():
    patients = [candidate("SYN-T001", "Demo Asha Kini"),
                candidate("SYN-T002", "Demo Ravi Pai", mobile="0000002002", gender="male", city="Karwar")]
    result = match(patients, simulated_abha="SIM-ABEHA-2001", name="Demo Asha Kini", gender="female", city="Udupi")
    assert result.candidates[0].candidate_reference == "SYN-T001"
    assert result.confirmation_assessment.review_reasons == ["strong_identifier_not_unique"]


# 10
@pytest.mark.parametrize("fields", [{"simulated_abha": "SIM-ABEHA-0999"}, {"mobile": "0000009999"},
                                    {"name": "Demo Zubin Quarry", "city": "Karwar"}])
def test_no_match_is_never_supported(fields):
    a = assessment(**fields)
    assert a.status == "human_review_required" and a.supporting_identifiers == []


# 11
def test_ambiguous_or_low_confidence_ranking_requires_review():
    ambiguous = assessment(name="Demo Arjun Nair")
    assert ambiguous.status == "human_review_required" and "ranking_ambiguous" in ambiguous.review_reasons
    low = assessment(name="Demo Zubin Quarry")
    assert low.status == "human_review_required" and "ranking_low_confidence" in low.review_reasons


def test_exact_abha_with_unmatched_name_or_city_requires_review():
    a = assessment(simulated_abha="SIM-ABEHA-0003", name="Demo Dev Menon")
    assert a.status == "human_review_required" and a.review_reasons == ["supplied_field_not_matched"]
    b = assessment(simulated_abha="SIM-ABEHA-0003", city="Mangaluru")
    assert b.status == "human_review_required" and "supplied_field_not_matched" in b.review_reasons


def test_no_candidates_requires_review():
    query = IdentityRequest(dataset=DATASET, simulated_abha="SIM-ABEHA-0003")
    a = assess_confirmation(query, {"candidates": [], "ambiguous": False, "low_confidence": True}, [])
    assert a.status == "human_review_required" and a.review_reasons == ["no_candidates"]
    assert a.assessed_candidate_reference is None


# 12
def ranking_digest():
    population = ib.generate_population()
    candidates, digest = ib.as_candidates(population), hashlib.sha256()
    for _category, _truth, fields in ib.build_queries(population):
        try:
            request = IdentityRequest(dataset=DATASET, **fields)
        except ValidationError:
            digest.update(b"rejected")
            continue
        result = match_identity(request, candidates)
        digest.update(json.dumps([c.model_dump() for c in result.candidates] + [result.ambiguous, result.low_confidence],
                                 sort_keys=True).encode())
    for case in json.loads(DATA_PATH.read_text())["cases"]:
        result = match(**case["identity"])
        digest.update(json.dumps([c.model_dump() for c in result.candidates] + [result.ambiguous, result.low_confidence],
                                 sort_keys=True).encode())
    return digest.hexdigest()


def test_ranking_order_and_scores_unchanged_by_assessment_layer():
    assert ranking_digest() == PRE_6B_RANKING_SHA256


def test_assessment_does_not_mutate_ranking():
    result = match(simulated_abha="SIM-ABEHA-0001", mobile="0000001003")
    before = [c.model_dump() for c in result.candidates]
    assess_confirmation(IdentityRequest(dataset=DATASET, simulated_abha="SIM-ABEHA-0001", mobile="0000001003"),
                        {"candidates": result.candidates, "ambiguous": result.ambiguous,
                         "low_confidence": result.low_confidence}, PATIENTS)
    assert [c.model_dump() for c in result.candidates] == before


def test_api_exposes_assessment_separately_and_never_authorizes():
    with TestClient(create_app()) as client:
        body = client.post("/api/v1/identity/match",
                           json={"dataset": DATASET, "simulated_abha": "SIM-ABEHA-0004", "mobile": "0000001004"}).json()
    a = body["confirmation_assessment"]
    assert a["status"] == "strongly_supported" and a["supporting_identifiers"] == ["simulated_abha", "mobile"]
    assert a["identity_verified"] is False and a["access_authorized"] is False and a["human_confirmation_required"] is True
    assert body["access_authorized"] is False and body["human_confirmation_required"] is True
    assert "confirmation_assessment" not in body["candidates"][0]
    assert "probab" not in json.dumps(a).replace("not a probability", "")
