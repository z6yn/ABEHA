"""Phase 7: synthetic multi-patient ED queue suggestion.

Scores each fictional arrival with the UNCHANGED existing risk model (`assess_risk`) and orders entries by
that synthetic score, highest first. Ties keep arrival order, then reference, so the ordering is stable.
This is an experimental suggestion: it is not ESI, not clinically validated, never authorizes access and
never replaces a clinician's priority decision (clinician decisions live outside this service).
"""
import json
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import Field

from .risk import assess_risk
from .schemas import RiskRequest, RiskResponse, StrictModel

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
QUEUE_PATH = DATA_DIR / "queue_demo.json"
DEMO_PATH = DATA_DIR / "demo.json"
QUEUE_LABEL = "Experimental AI-assisted queue suggestion — synthetic model, not clinically validated."


class QueueEntry(StrictModel):
    queue_position: int = Field(ge=1)
    reference: str = Field(pattern=r"^SYN-ED-\d{3}$")
    arrival_time: datetime
    chief_complaint: str = Field(max_length=120)
    risk: RiskResponse


class QueueResponse(StrictModel):
    dataset: Literal["abeha-synthetic-queue-v1"] = "abeha-synthetic-queue-v1"
    label: Literal[QUEUE_LABEL] = QUEUE_LABEL
    sort_policy: Literal["synthetic_risk_score_desc_then_arrival_then_reference"] = \
        "synthetic_risk_score_desc_then_arrival_then_reference"
    entries: list[QueueEntry]
    clinician_review_required: Literal[True] = True
    access_authorized: Literal[False] = False


def load_queue(queue_path=QUEUE_PATH, demo_path=DEMO_PATH):
    """Returns (reference, arrival, complaint, RiskRequest) tuples; risk_case reuses demo.json cases."""
    demo_cases = {c["id"]: c["risk"] for c in json.loads(Path(demo_path).read_text(encoding="utf-8"))["cases"]}
    data = json.loads(Path(queue_path).read_text(encoding="utf-8"))
    if data.get("dataset") != "abeha-synthetic-queue-v1":
        raise ValueError("Unexpected queue dataset")
    rows = []
    for entry in data["entries"]:
        risk_input = demo_cases[entry["risk_case"]] if "risk_case" in entry else entry["risk"]
        rows.append((entry["reference"], datetime.fromisoformat(entry["arrival_time"]), entry["chief_complaint"],
                     RiskRequest(dataset="abeha-synthetic-v1", **risk_input)))
    if len({r[0] for r in rows}) != len(rows):
        raise ValueError("Duplicate queue reference")
    return rows


def build_queue(rows, model):
    scored = [(ref, arrival, complaint, assess_risk(request, model)) for ref, arrival, complaint, request in rows]
    scored.sort(key=lambda r: (-r[3].risk_score, r[1], r[0]))
    return QueueResponse(entries=[QueueEntry(queue_position=i + 1, reference=ref, arrival_time=arrival,
                                             chief_complaint=complaint, risk=risk)
                                  for i, (ref, arrival, complaint, risk) in enumerate(scored)])
