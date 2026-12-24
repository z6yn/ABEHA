"""Phase 7: medical-history highlights — deterministic, source-linked STRUCTURED EXTRACTION prototype.

Not MedGemma and not an LLM: rule-based extraction over transcribed lines of synthetic documents. Every
highlight carries the verbatim evidence line, source document, date and page. Everything is historical and
unverified until a doctor verifies it; nothing is presented as a current condition or medication, and no
treatment recommendation is generated. `validate_extraction` is the grounding gate a future model output
(e.g. MedGemma) must pass: every item must quote its source verbatim.
"""
import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from pydantic import Field

from .schemas import StrictModel

HISTORY_PATH = Path(__file__).resolve().parents[1] / "data" / "history_demo.json"
METHOD = "deterministic-structured-extraction-v1"
REFERENCE_PATTERN = r"^SYN-HX-[A-Z]{2,20}$"

Category = Literal["condition", "diagnosis_or_finding", "medication", "laboratory", "allergy"]
Flag = Literal["abnormal", "outdated", "time_limited_course", "repeated_across_sources"]
CONDITIONS = ("asthma", "hypertension", "diabetes", "epilepsy", "chronic kidney disease", "copd",
              "heart failure", "coronary artery disease")
SEVERITY = re.compile(r"\b(mild|moderate|severe)\s+(intermittent|persistent)\s+asthma\b", re.I)
KIND_RANK = {"Diagnosis": 3, "History": 2, "Course": 1}
MISSING_CHECKS = {
    "Immunisation history": r"vaccin|immunis",
    "Surgical history": r"surg",
    "Family history": r"family history",
    "Renal function (creatinine / urea)": r"creatinine|urea",
    "Medication reconciliation (which medicines are current)": r"medication reconciliation|current medication",
}
# Fixed connector words the extractor's own templates add; everything else must come from the evidence line.
TEMPLATE_WORDS = {"reference", "duration", "as", "documented"}
# Investigation mentioned in one record -> title keyword of the document that reports it.
INVESTIGATION_SOURCES = {"NCCT": "Non-Contrast CT", "ECG": "Electrocardiogram", "CBC": "Complete Blood Count"}


class SourceRef(StrictModel):
    source_id: str = Field(pattern=r"^SRC-\d{2}$")
    doc_id: str = Field(max_length=40)
    title: str = Field(max_length=120)
    file: str = Field(max_length=120)
    page: int = Field(ge=1)
    date: date


class Highlight(StrictModel):
    category: Category
    text: str = Field(max_length=300)
    evidence: str = Field(max_length=400)
    source_id: str = Field(pattern=r"^SRC-\d{2}$")
    documented_on: date
    flags: list[Flag] = []
    status: Literal["historical_unverified"] = "historical_unverified"


class Conflict(StrictModel):
    kind: Literal["condition_severity_changed", "allergy_mismatch", "date_mismatch"]
    description: str = Field(max_length=400)
    source_ids: list[str]


class HistoryHighlights(StrictModel):
    dataset: Literal["abeha-synthetic-history-v1"] = "abeha-synthetic-history-v1"
    patient_reference: str = Field(pattern=REFERENCE_PATTERN)
    display_name: str = Field(max_length=80)
    documented_conditions: list[Highlight]
    previous_diagnoses_and_findings: list[Highlight]
    historical_medications: list[Highlight]
    laboratory_findings: list[Highlight]
    normal_laboratory_results_count: int = Field(ge=0)
    allergies: list[Highlight]
    missing_information: list[str]
    conflicts_or_outdated: list[Conflict]
    sources: list[SourceRef]
    method: Literal[METHOD] = METHOD
    llm_used: Literal[False] = False
    historical_only: Literal[True] = True
    human_verification_status: Literal["not_verified"] = "not_verified"
    doctor_verification_required: Literal[True] = True
    treatment_recommendations: list[str] = Field(default_factory=list, max_length=0)
    access_authorized: Literal[False] = False
    disclaimer: str = ("Historical, synthetic information extracted from documents; not confirmed current "
                       "conditions or medications. A doctor must verify against the cited source before use.")


class PatientSummary(StrictModel):
    reference: str = Field(pattern=REFERENCE_PATTERN)
    display_name: str = Field(max_length=80)
    source_count: int = Field(ge=0)


def load_history(path=HISTORY_PATH):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if data.get("dataset") != "abeha-synthetic-history-v1":
        raise ValueError("Unexpected history dataset")
    return {p["reference"]: p for p in data["patients"]}


def _field(line):
    kind, _, value = line.partition(":")
    return kind.strip(), value.strip()


def extract_history(patient):
    sources = [SourceRef(source_id=s["source_id"], doc_id=s["doc_id"], title=s["title"], file=s["file"],
                         page=s["page"], date=date.fromisoformat(s["date"])) for s in patient["sources"]]
    by_id = {s.source_id: s for s in sources}
    conditions, diagnoses, medications, labs, allergies = [], [], [], [], []
    conflicts, normal_labs, all_text = [], 0, []
    allergy_values = {}

    for raw in patient["sources"]:
        sid, documented = raw["source_id"], by_id[raw["source_id"]].date
        for line in raw["lines"]:
            all_text.append(line)
            kind, value = _field(line)
            item = dict(evidence=line, source_id=sid, documented_on=documented)
            if kind in KIND_RANK:
                for condition in CONDITIONS:
                    if re.search(rf"\b{re.escape(condition)}\b", value, re.I):
                        severity = SEVERITY.search(value)
                        text = severity.group(0) if severity else condition
                        conditions.append((KIND_RANK[kind], Highlight(category="condition", text=text, **item)))
            if kind in ("Diagnosis", "Impression", "Interpretation", "Reason for admission"):
                diagnoses.append(Highlight(category="diagnosis_or_finding", text=value, **item))
            elif kind == "Medication":
                name, dose, frequency, duration = [p.strip() for p in value.split("|")]
                flags = ["time_limited_course"] if re.fullmatch(r"\d+\s*days", duration, re.I) else []
                medications.append(Highlight(category="medication", flags=flags,
                                             text=f"{name}, {dose}, {frequency}, duration as documented: {duration}", **item))
            elif kind == "Lab":
                test, result, unit, reference = [p.strip() for p in value.split("|")]
                if re.search(r"\s[HL]$", result):
                    labs.append(Highlight(category="laboratory", flags=["abnormal"],
                                          text=f"{test} {result} {unit} (reference {reference})", **item))
                else:
                    normal_labs += 1
            elif kind == "Allergies":
                allergy_values.setdefault(value, []).append(Highlight(category="allergy", text=value, **item))
            elif kind == "Investigation":
                mentioned = re.search(r"\((\d{2})/(\d{2})/(\d{4})\)", value)
                for keyword, title in INVESTIGATION_SOURCES.items():
                    target = next((s for s in sources if title in s.title), None)
                    if mentioned and keyword in value and target:
                        cited = date(int(mentioned.group(3)), int(mentioned.group(2)), int(mentioned.group(1)))
                        if cited != target.date:
                            conflicts.append(Conflict(kind="date_mismatch", source_ids=[sid, target.source_id],
                                description=f"{keyword} dated {cited.isoformat()} in {sid} but {target.date.isoformat()} in {target.source_id}"))

    # Conditions: the latest-dated, most specific statement is the reference; differing severities are outdated.
    for name in {c.text.split()[-1].lower() for _, c in conditions}:
        same = [(rank, c) for rank, c in conditions if c.text.lower().endswith(name)]
        latest_rank, latest = max(same, key=lambda rc: (rc[1].documented_on, rc[0]))
        for _, c in same:
            if c is not latest and SEVERITY.search(c.text) and c.text.lower() != latest.text.lower():
                c.flags.append("outdated")
                conflicts.append(Conflict(kind="condition_severity_changed", source_ids=[c.source_id, latest.source_id],
                    description=f"'{c.text}' ({c.source_id}, {c.documented_on}) differs from the most recent "
                                f"statement '{latest.text}' ({latest.source_id}, {latest.documented_on}); "
                                f"doctor to confirm which applies"))
    names = [m.text.split(",")[0].split(" (")[0].lower() for m in medications]
    for m, n in zip(medications, names):
        if names.count(n) > 1:
            m.flags.append("repeated_across_sources")

    for value, items in allergy_values.items():
        allergies.append(max(items, key=lambda i: (i.documented_on, i.source_id)))  # most recent citation
    if len(allergy_values) > 1:
        conflicts.append(Conflict(kind="allergy_mismatch", description="Sources record different allergy lists",
                                  source_ids=sorted({i.source_id for items in allergy_values.values() for i in items})))

    joined = "\n".join(all_text)
    missing = [label for label, pattern in MISSING_CHECKS.items() if not re.search(pattern, joined, re.I)]
    result = HistoryHighlights(
        patient_reference=patient["reference"], display_name=patient["display_name"],
        documented_conditions=[c for _, c in conditions], previous_diagnoses_and_findings=diagnoses,
        historical_medications=medications, laboratory_findings=labs, normal_laboratory_results_count=normal_labs,
        allergies=allergies, missing_information=missing, conflicts_or_outdated=conflicts,
        sources=sorted(sources, key=lambda s: (s.date, s.source_id)))
    validate_extraction(result, patient)
    return result


class UngroundedOutput(ValueError):
    """Raised when an extraction (rule-based or a future model) is not supported by its cited source."""


def validate_extraction(result, patient):
    """Grounding gate: each highlight must quote a real source line verbatim, its text must come from that
    line (labels/separators excepted), and its date must equal the source's date. Rejects invented values."""
    lines = {s["source_id"]: s["lines"] for s in patient["sources"]}
    dates = {s["source_id"]: date.fromisoformat(s["date"]) for s in patient["sources"]}
    groups = (result.documented_conditions, result.previous_diagnoses_and_findings, result.historical_medications,
              result.laboratory_findings, result.allergies)
    if result.treatment_recommendations:
        raise UngroundedOutput("Treatment recommendations are not permitted")
    for item in (i for group in groups for i in group):
        if item.source_id not in lines or item.evidence not in lines[item.source_id]:
            raise UngroundedOutput(f"Evidence not found in {item.source_id}")
        if item.documented_on != dates[item.source_id]:
            raise UngroundedOutput("Highlight date differs from its source date")
        tokens = re.findall(r"[a-z0-9.]+", item.text.lower())
        evidence = item.evidence.lower()
        if any(t not in evidence and t not in TEMPLATE_WORDS for t in tokens):
            raise UngroundedOutput(f"Highlight text is not supported by its evidence in {item.source_id}")
    return True


def list_patients(patients):
    return [PatientSummary(reference=p["reference"], display_name=p["display_name"], source_count=len(p["sources"]))
            for p in patients.values()]
