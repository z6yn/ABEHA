"""Phase 7: deterministic, source-linked history highlights (not an LLM) and the grounding gate."""
import copy

import pytest
from fastapi.testclient import TestClient

from app.history import UngroundedOutput, extract_history, load_history, validate_extraction
from app.main import create_app

ALICE = load_history()["SYN-HX-ALICE"]


def highlights(patient=ALICE):
    return extract_history(patient)


def all_items(result):
    return (result.documented_conditions + result.previous_diagnoses_and_findings + result.historical_medications
            + result.laboratory_findings + result.allergies)


def test_historical_condition_extracted_with_source_reference():
    result = highlights()
    asthma = [c for c in result.documented_conditions if "asthma" in c.text.lower()]
    assert asthma and all(c.status == "historical_unverified" for c in asthma)
    latest = [c for c in asthma if "outdated" not in c.flags and "persistent" in c.text.lower()]
    assert latest[0].source_id == "SRC-04" and str(latest[0].documented_on) == "2026-10-21"
    assert latest[0].evidence == "Diagnosis: Mild persistent asthma (stepped up from intermittent)."


def test_every_highlight_quotes_its_source_verbatim():
    result = highlights()
    lines = {s["source_id"]: s["lines"] for s in ALICE["sources"]}
    refs = {s.source_id: s for s in result.sources}
    for item in all_items(result):
        assert item.evidence in lines[item.source_id]
        assert refs[item.source_id].page == 1 and refs[item.source_id].file.endswith(".pdf")


def test_only_abnormal_labs_highlighted_and_values_not_invented():
    result = highlights()
    assert [l.text for l in result.laboratory_findings] == ["Total leucocyte count 11.8 H x10^3/uL (reference 4.0-11.0)"]
    assert result.normal_laboratory_results_count == 7


def test_outdated_severity_reported_as_conflict():
    result = highlights()
    kinds = [c.kind for c in result.conflicts_or_outdated]
    assert kinds == ["condition_severity_changed"]
    assert any("outdated" in c.flags for c in result.documented_conditions)


def test_missing_information_listed():
    missing = highlights().missing_information
    assert "Immunisation history" in missing and "Renal function (creatinine / urea)" in missing
    assert "Medication reconciliation (which medicines are current)" in missing


def test_conflicting_investigation_dates_detected():
    patient = copy.deepcopy(ALICE)
    lines = patient["sources"][0]["lines"]
    lines[lines.index("Investigation: 12-lead ECG (12/08/2026): normal sinus rhythm.")] = \
        "Investigation: 12-lead ECG (15/08/2026): normal sinus rhythm."
    conflicts = highlights(patient).conflicts_or_outdated
    assert any(c.kind == "date_mismatch" and set(c.source_ids) == {"SRC-01", "SRC-05"} for c in conflicts)


def test_allergy_mismatch_detected():
    patient = copy.deepcopy(ALICE)
    patient["sources"][1]["lines"][0] = "Allergies: Penicillin"
    assert any(c.kind == "allergy_mismatch" for c in highlights(patient).conflicts_or_outdated)


def test_medications_are_historical_not_current():
    meds = highlights().historical_medications
    assert all(m.status == "historical_unverified" for m in meds)
    paracetamol = next(m for m in meds if m.text.startswith("Paracetamol"))
    assert "time_limited_course" in paracetamol.flags


def test_human_review_required_and_no_recommendations():
    result = highlights()
    assert result.doctor_verification_required is True and result.human_verification_status == "not_verified"
    assert result.historical_only is True and result.llm_used is False and result.treatment_recommendations == []
    assert result.access_authorized is False


@pytest.mark.parametrize("mutate", [
    lambda r: setattr(r.laboratory_findings[0], "text", "Total leucocyte count 19.4 H x10^3/uL"),  # invented value
    lambda r: setattr(r.allergies[0], "evidence", "Allergies: Sulfa"),  # evidence not in source
    lambda r: setattr(r.documented_conditions[0], "source_id", "SRC-99"),  # unknown source
    lambda r: r.historical_medications.append(r.historical_medications[0].model_copy(update={"text": "Warfarin 5 mg daily"})),
    lambda r: setattr(r, "treatment_recommendations", ["Start antibiotics"]),
])
def test_invalid_model_output_rejected(mutate):
    result = highlights()
    mutate(result)
    with pytest.raises(UngroundedOutput):
        validate_extraction(result, ALICE)


def test_history_endpoints():
    with TestClient(create_app()) as c:
        assert c.get("/api/v1/history").json()[0]["reference"] == "SYN-HX-ALICE"
        body = c.get("/api/v1/history/SYN-HX-ALICE").json()
        assert body["method"] == "deterministic-structured-extraction-v1" and body["llm_used"] is False
        assert c.get("/api/v1/history/SYN-HX-UNKNOWN").status_code == 404
        assert c.get("/api/v1/history/not-a-ref").status_code == 404
