"""Phase 7H: validation of the rule-based history extraction against the five synthetic Alice sources."""
import json
import re

import pytest

from app.history import MISSING_CHECKS, UngroundedOutput, extract_history, load_history, validate_extraction

ALICE = load_history()["SYN-HX-ALICE"]
SOURCES = {s["source_id"]: s for s in ALICE["sources"]}
RESULT = extract_history(ALICE)
ITEMS = (RESULT.documented_conditions + RESULT.previous_diagnoses_and_findings + RESULT.historical_medications
         + RESULT.laboratory_findings + RESULT.allergies)
EXPECTED_FILES = {"SRC-01": ("01_Alice_Discharge_Summary_Trauma_Observation.pdf", "2026-08-14", "SYN-DS-2026-0814"),
                  "SRC-02": ("02_Alice_CBC_LFT_Lab_Report.pdf", "2026-08-13", "SYN-LAB-2026-5521"),
                  "SRC-03": ("03_Alice_NCCT_Head_CSpine_Report.pdf", "2026-08-13", "SYN-RAD-2026-3307"),
                  "SRC-04": ("04_Alice_Asthma_OPD_Prescription.pdf", "2026-10-21", "SYN-OPD-2026-1042"),
                  "SRC-05": ("05_Alice_12-Lead_ECG_Report.pdf", "2026-08-12", "SYN-ECG-2026-0812")}


def test_every_item_has_a_listed_source_with_correct_page_date_and_document():
    refs = {s.source_id: s for s in RESULT.sources}
    assert set(refs) == set(EXPECTED_FILES)
    for sid, (file, day, doc_id) in EXPECTED_FILES.items():
        assert (refs[sid].file, str(refs[sid].date), refs[sid].doc_id, refs[sid].page) == (file, day, doc_id, 1)
    for item in ITEMS:
        assert item.source_id in refs
        assert str(item.documented_on) == SOURCES[item.source_id]["date"]


def test_every_quote_is_verbatim_from_its_own_source():
    for item in ITEMS:
        assert item.evidence in SOURCES[item.source_id]["lines"], item


def test_quote_from_a_different_real_source_is_rejected():
    result = extract_history(ALICE)
    item = result.laboratory_findings[0]  # evidence is from SRC-02
    result.laboratory_findings[0] = item.model_copy(update={"source_id": "SRC-01", "documented_on": item.documented_on})
    with pytest.raises(UngroundedOutput):
        validate_extraction(result, ALICE)


def test_items_are_historical_never_current_or_confirmed():
    assert all(i.status == "historical_unverified" for i in ITEMS)
    assert RESULT.historical_only is True and RESULT.human_verification_status == "not_verified"
    body = json.loads(RESULT.model_dump_json())
    assert not [k for k in body if "current" in k or "confirmed" in k]
    assert not any(re.search(r"\bcurrent(ly)?\b", i.text, re.I) for i in ITEMS)


def test_old_medications_are_not_presented_as_current():
    meds = RESULT.historical_medications
    assert all(m.status == "historical_unverified" for m in meds)
    august = [m for m in meds if str(m.documented_on) == "2026-08-14"]
    assert {m.text.split(",")[0] for m in august if "time_limited_course" in m.flags} == {"Paracetamol", "Povidone-iodine dressing"}
    assert "Medication reconciliation (which medicines are current)" in RESULT.missing_information


def test_contradiction_is_flagged():
    outdated = [c for c in RESULT.documented_conditions if "outdated" in c.flags]
    assert [c.text for c in outdated] == ["mild intermittent asthma"]
    assert any(c.kind == "condition_severity_changed" and "doctor to confirm" in c.description for c in RESULT.conflicts_or_outdated)


def test_missing_information_is_not_invented():
    all_lines = "\n".join(line for s in ALICE["sources"] for line in s["lines"])
    for label in RESULT.missing_information:
        assert not re.search(MISSING_CHECKS[label], all_lines, re.I), f"{label} is actually documented"
    assert set(RESULT.missing_information) <= set(MISSING_CHECKS)


def test_allergy_cites_the_latest_source():
    assert len(RESULT.allergies) == 1
    allergy = RESULT.allergies[0]
    latest = max(SOURCES.values(), key=lambda s: s["date"])
    assert allergy.source_id == latest["source_id"] == "SRC-04" and str(allergy.documented_on) == "2026-10-21"


def test_no_unsupported_clinical_recommendations():
    assert RESULT.treatment_recommendations == []
    generated = [i.text for i in ITEMS] + [c.description for c in RESULT.conflicts_or_outdated]
    for text in generated:
        evidence_words = text.lower()
        assert not re.search(r"\b(recommend|should (start|stop|take)|prescribe|advise[sd]?)\b", evidence_words), text


def test_conflicting_dates_reported_when_records_disagree():
    import copy
    patient = copy.deepcopy(ALICE)
    lines = patient["sources"][0]["lines"]
    idx = lines.index("Investigation: NCCT Head & Cervical Spine (13/08/2026): no acute intracranial abnormality; no fracture.")
    lines[idx] = lines[idx].replace("13/08/2026", "10/08/2026")
    conflicts = extract_history(patient).conflicts_or_outdated
    assert any(c.kind == "date_mismatch" and set(c.source_ids) == {"SRC-01", "SRC-03"} for c in conflicts)
    assert not any(c.kind == "date_mismatch" for c in RESULT.conflicts_or_outdated)  # original records agree
