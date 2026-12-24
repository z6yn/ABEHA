"""Phase 7I: MedGemma adapter selection, strict schema, independent source grounding and labelled fallback.

These are MOCKED-model tests (an injected generator stands in for MedGemma; inference_mode
"injected_test_generator"). They do NOT constitute live MedGemma inference.
"""
import copy
import json
import sys
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app import medgemma_adapter as ma
from app.history import extract_history, load_history
from app.history_summary import rule_based_output, summarize
from app.main import create_app

ALICE = load_history()["SYN-HX-ALICE"]
READY = ma.AdapterStatus(True, True, ma.MODEL_ID, ma.MODEL_REVISION, "injected_test_generator", "test")


class FakeAdapter:
    def __init__(self, output=None, error=None, status=READY):
        self.output, self.error, self._status = output, error, status

    def status(self):
        return self._status

    def generate(self, patient):
        if self.error:
            raise self.error
        return self.output


def valid_output():
    return rule_based_output(ALICE).model_dump(mode="json")


def run(payload):
    return summarize(ALICE, FakeAdapter(output=payload if isinstance(payload, str) else json.dumps(payload)))


def assert_fallback(result, reason):
    assert result.model_metadata.engine == "rule_based_fallback"
    assert result.model_metadata.llm_used is False and result.model_metadata.model_id is None
    assert result.model_metadata.fallback_reason == reason
    assert all(f.verification_status == "source_quote_verified" for f in result.historical_conditions + result.medication_history)


# ---- adapter configuration, loading and access ----

def test_disabled_by_default_and_never_imports_torch():
    adapter = ma.MedGemmaAdapter(env={})
    assert adapter.status().enabled is False
    assert_fallback(summarize(ALICE, adapter), "disabled")
    assert "torch" not in sys.modules and "transformers" not in sys.modules


def test_enabled_without_isolated_dependencies_is_not_ready():
    status = ma.MedGemmaAdapter(env={"ABEHA_MEDGEMMA_ENABLED": "true"}).status()
    assert status.enabled and not status.ready and "dependencies" in status.reason


def test_missing_hf_access_or_weights_is_not_ready(monkeypatch, tmp_path):
    monkeypatch.setattr(ma.importlib.util, "find_spec", lambda name: object())  # pretend deps exist
    adapter = ma.MedGemmaAdapter(env={"ABEHA_MEDGEMMA_ENABLED": "true", "ABEHA_MEDGEMMA_CACHE_DIR": str(tmp_path)})
    status = adapter.status()
    assert status.enabled and not status.ready and "gated" in status.reason
    assert str(tmp_path) not in status.reason  # no paths exposed
    assert_fallback(summarize(ALICE, adapter), "not_ready")


def test_pinned_revision_and_local_only_configuration():
    assert ma.MODEL_ID == "google/medgemma-1.5-4b-it"
    assert len(ma.MODEL_REVISION) == 40 and all(c in "0123456789abcdef" for c in ma.MODEL_REVISION)
    assert "hf-cache" in ma.DEFAULT_CACHE_DIR and "ABEHA_data" in ma.DEFAULT_CACHE_DIR  # outside the Git repository


def test_model_loading_failure_falls_back():
    assert_fallback(summarize(ALICE, FakeAdapter(error=RuntimeError("CUDA out of memory"))), "inference_failed")


# ---- output parsing ----

def test_invalid_json_falls_back():
    assert_fallback(run("Here is the summary: {not json"), "invalid_json")


@pytest.mark.parametrize("mutate", [
    lambda o: o.pop("medication_history"),
    lambda o: o.update(confidence=0.97),  # invented confidence field
    lambda o: o["historical_conditions"][0].pop("quote"),  # missing source reference
    lambda o: o["historical_conditions"][0].pop("source_id"),
    lambda o: o["medication_history"][0].update(status="current"),
    lambda o: o["missing_information"].append("Social history"),  # not an allowed category
])
def test_incorrect_schema_falls_back(mutate):
    out = valid_output(); mutate(out)
    assert_fallback(run(out), "schema_invalid")


# ---- independent grounding ----

@pytest.mark.parametrize("mutate,expect", [
    (lambda o: o["allergies"][0].update(quote="Allergies: Sulfa drugs"), "verbatim"),
    (lambda o: o["historical_conditions"][0].update(source_doc_id="SYN-DS-2099-0001"), "document id"),
    (lambda o: o["historical_conditions"][0].update(source_id="SRC-09"), "unknown source"),
    (lambda o: o["medication_history"][0].update(source_page=2), "page"),
    (lambda o: o["important_findings"][0].update(document_date="2026-09-01"), "date"),
    (lambda o: o["medication_history"][0].update(detail="Paracetamol 650 mg plus warfarin 5 mg daily"), "not supported"),
    (lambda o: o["medication_history"][3].update(status="current_verified"), "current"),
    (lambda o: o["medication_history"][3].update(status="conflicting"), "medication status"),
    (lambda o: o["conflicting_information"][0]["quotes"].__setitem__(1, o["conflicting_information"][0]["quotes"][0]), "two different"),
    (lambda o: o["document_summary"][0]["key_points"][0].update(source_id="SRC-02"), "another source"),
])
def test_ungrounded_model_output_is_rejected_and_never_returned(mutate, expect):
    out = valid_output(); mutate(out)
    result = run(out)
    assert_fallback(result, "grounding_failed")
    assert any(expect in r for r in result.model_metadata.rejected_reasons)
    text = result.model_dump_json()
    assert "Sulfa" not in text and "warfarin" not in text.lower() and "SYN-DS-2099" not in text


def test_invented_missing_information_is_rejected():
    patient = copy.deepcopy(ALICE)
    patient["sources"][0]["lines"].append("Vaccination: Tetanus toxoid booster given 12/08/2026")
    out = rule_based_output(ALICE).model_dump(mode="json")  # still claims immunisation history is missing
    result = summarize(patient, FakeAdapter(output=json.dumps(out)))
    assert result.model_metadata.fallback_reason == "grounding_failed"
    assert "Immunisation history" not in result.missing_information


# ---- accepted (mocked) output ----

def test_fully_grounded_mocked_output_is_accepted_and_labelled_as_injected():
    result = run(valid_output())
    meta = result.model_metadata
    assert meta.engine == "medgemma" and meta.llm_used is True and meta.inference_mode == "injected_test_generator"
    assert meta.revision == ma.MODEL_REVISION and meta.fallback_reason is None
    assert result.human_review_required is True and result.treatment_recommendations == []
    assert "doctor verification" in result.disclaimer


def test_conflicting_historical_conditions_are_reported_with_both_quotes():
    result = run(valid_output())
    conflict = result.conflicting_information[0]
    assert {q.quote for q in conflict.quotes} == {"History: Known case of mild intermittent asthma since childhood.",
                                                 "Diagnosis: Mild persistent asthma (stepped up from intermittent)."}
    assert any(c.status == "conflicting" for c in result.historical_conditions)


def test_historical_medications_are_never_current():
    for result in (run(valid_output()), summarize(ALICE, FakeAdapter(status=replace(READY, enabled=False)))):
        assert {m.status for m in result.medication_history} <= {"historical", "unknown"}
        assert not any(f.status == "current_verified" for f in result.historical_conditions + result.important_findings)


def test_missing_information_not_invented_in_fallback():
    joined = "\n".join(line for s in ALICE["sources"] for line in s["lines"]).lower()
    result = summarize(ALICE, ma.MedGemmaAdapter(env={}))
    assert "allergies" not in " ".join(result.missing_information).lower()
    assert "creatinine" not in joined and "Renal function (creatinine / urea)" in result.missing_information


def test_existing_rule_based_extraction_unchanged():
    fixture = json.loads((__import__("pathlib").Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "phase7-ai-contracts.json")
                         .read_text(encoding="utf-8"))["history_alice"]
    assert extract_history(ALICE).model_dump(mode="json") == fixture


# ---- endpoints ----

def test_endpoints_status_has_no_paths_and_summary_falls_back_by_default():
    with TestClient(create_app()) as c:
        status = c.get("/api/v1/history-model/status").json()
        assert status["enabled"] is False and status["local_only"] is True
        assert "ABEHA_data" not in json.dumps(status) and "hf-cache" not in json.dumps(status)
        body = c.get("/api/v1/history/SYN-HX-ALICE/summary").json()
        assert body["model_metadata"]["engine"] == "rule_based_fallback"
        assert c.get("/api/v1/history/SYN-HX-NOBODY/summary").status_code == 404
        assert c.get("/api/v1/history/SYN-HX-ALICE").status_code == 200  # existing endpoint intact
