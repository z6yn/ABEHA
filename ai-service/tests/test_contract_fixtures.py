"""Phase 6D: the Next.js contract fixture must equal current FastAPI output (drift detection)."""
import json

from evaluation import contract_fixtures as cf


def test_committed_contract_fixture_matches_current_api():
    assert cf.FIXTURE_PATH.exists(), "run: python -m evaluation.contract_fixtures"
    assert cf.FIXTURE_PATH.read_text(encoding="utf-8") == cf.serialize(cf.generate())


def test_fixture_covers_required_statuses():
    data = json.loads(cf.FIXTURE_PATH.read_text(encoding="utf-8"))
    identity = {k: v["response"]["confirmation_assessment"]["status"] for k, v in data["identity"].items()}
    assert identity["demo_stable"] == "strongly_supported" and identity["exact_mobile_only"] == "strongly_supported"
    assert identity["demo_ambiguous"] == identity["demo_conflict"] == "human_review_required"
    assert len(data["identity"]["demo_ambiguous"]["response"]["candidates"]) > 1
    contexts = {k: v["response"]["input_assessment"]["heart_rate_context"] for k, v in data["risk"].items()}
    assert {"not_provided", "resting", "unknown", "after_activity"} <= set(contexts.values())
    assert data["risk"]["no_configured_flags"]["response"]["input_assessment"]["status"] == "no_input_flags"
    for section in ("identity", "risk"):
        for entry in data[section].values():
            assert entry["response"]["access_authorized"] is False
