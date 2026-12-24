"""Phase 7: the Next.js queue/history contract fixture must equal current FastAPI output (drift detection)."""
from evaluation import phase7_contract_fixtures as cf


def test_committed_phase7_fixture_matches_current_api():
    assert cf.FIXTURE_PATH.exists(), "run: python -m evaluation.phase7_contract_fixtures"
    assert cf.FIXTURE_PATH.read_text(encoding="utf-8") == cf.serialize(cf.generate())
