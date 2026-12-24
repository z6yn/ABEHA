"""Phase 7I: source-grounded medical-history SUMMARY (optional MedGemma, deterministic rule-based fallback).

Selection: if the MedGemma adapter is enabled and healthy, its JSON output is parsed into the strict contract
below, then every finding is independently checked against the original synthetic source lines. Any parse,
schema or grounding failure rejects the WHOLE model output and the rule-based extractor (Phase 7, unchanged)
is used instead, labelled `rule_based_fallback`. An ungrounded model statement is never returned as a finding,
and rule-based output is never labelled as MedGemma output. No free-text summary exists outside findings:
every statement carries its own verbatim quote. No confidence percentages; no treatment recommendations.
"""
import re
from datetime import date
from typing import Literal

from pydantic import Field, ValidationError

from .history import MISSING_CHECKS, TEMPLATE_WORDS, extract_history
from .schemas import StrictModel

DISCLAIMER = ("Historical information from synthetic source documents. It requires doctor verification and is not "
              "a confirmed current diagnosis, medication list or treatment advice.")
MissingCategory = Literal[tuple(MISSING_CHECKS)]  # type: ignore[valid-type]
Status = Literal["historical", "current_verified", "unknown", "conflicting"]
MAX_FINDINGS = 40


class Finding(StrictModel):
    finding: str = Field(min_length=2, max_length=120)
    detail: str = Field(min_length=2, max_length=300)
    status: Status
    source_id: str = Field(pattern=r"^SRC-\d{2}$")
    source_doc_id: str = Field(max_length=40)
    source_page: int = Field(ge=1, le=500)
    document_date: date
    quote: str = Field(min_length=8, max_length=400)
    verification_status: Literal["source_quote_verified", "unverified"] = "unverified"


class ConflictItem(StrictModel):
    description: str = Field(min_length=5, max_length=300)
    quotes: list[Finding] = Field(min_length=2, max_length=6)


class DocumentSummary(StrictModel):
    source_id: str = Field(pattern=r"^SRC-\d{2}$")
    key_points: list[Finding] = Field(max_length=10)


class ModelOutput(StrictModel):
    """What the model must return (parsed from its JSON). Server-owned fields are added afterwards."""
    document_summary: list[DocumentSummary] = Field(max_length=10)
    historical_conditions: list[Finding] = Field(max_length=MAX_FINDINGS)
    medication_history: list[Finding] = Field(max_length=MAX_FINDINGS)
    allergies: list[Finding] = Field(max_length=10)
    important_findings: list[Finding] = Field(max_length=MAX_FINDINGS)
    missing_information: list[MissingCategory] = Field(max_length=len(MISSING_CHECKS))
    conflicting_information: list[ConflictItem] = Field(max_length=10)


class SourceReference(StrictModel):
    source_id: str
    doc_id: str
    title: str
    file: str
    page: int
    date: date


class ModelMetadata(StrictModel):
    engine: Literal["medgemma", "rule_based_fallback"]
    llm_used: bool
    model_id: str | None
    revision: str | None
    inference_mode: Literal["local_transformers_cpu", "local_transformers_cuda", "injected_test_generator", "none"]
    fallback_reason: Literal["disabled", "not_ready", "inference_failed", "invalid_json", "schema_invalid",
                             "grounding_failed"] | None
    rejected_reasons: list[str] = Field(default_factory=list, max_length=20)


class HistorySummary(ModelOutput):
    dataset: Literal["abeha-synthetic-history-v1"] = "abeha-synthetic-history-v1"
    patient_reference: str
    display_name: str
    source_references: list[SourceReference]
    human_review_required: Literal[True] = True
    treatment_recommendations: list[str] = Field(default_factory=list, max_length=0)
    model_metadata: ModelMetadata
    access_authorized: Literal[False] = False
    disclaimer: Literal[DISCLAIMER] = DISCLAIMER


class GroundingError(ValueError):
    def __init__(self, reasons):
        super().__init__("; ".join(reasons))
        self.reasons = reasons


def _sources(patient):
    return {s["source_id"]: s for s in patient["sources"]}


def _check_finding(f, sources, section, reasons):
    src = sources.get(f.source_id)
    where = f"{section}:{f.source_id}"
    if src is None:
        reasons.append(f"{where}: unknown source"); return
    if f.source_doc_id != src["doc_id"]:
        reasons.append(f"{where}: document id does not match source")
    if f.source_page != src["page"]:
        reasons.append(f"{where}: page does not match source")
    if f.document_date != date.fromisoformat(src["date"]):
        reasons.append(f"{where}: date does not match source")
    if not any(f.quote in line for line in src["lines"]):
        reasons.append(f"{where}: quote not found verbatim in source")
        return
    supported = (f.quote + " " + " ".join(l for l in src["lines"] if f.quote in l)).lower()
    for text in (f.finding, f.detail):
        unsupported = [t for t in re.findall(r"[a-z0-9.]+", text.lower()) if t not in supported and t not in TEMPLATE_WORDS
                       and t not in {"historical", "documented", "in", "on", "of", "the", "a", "and", "with", "to", "for"}]
        if unsupported:
            # Never echo the unsupported words: rejected model text must not reach the response.
            reasons.append(f"{where}: claim not supported by quote")
            break
    if f.status == "current_verified":
        reasons.append(f"{where}: historical documents cannot verify a current status")
    if section == "medication_history" and f.status not in ("historical", "unknown"):
        reasons.append(f"{where}: medication status must be historical or unknown")


def validate_summary(output: ModelOutput, patient):
    """Independent grounding check of every finding against the original synthetic source lines.
    Returns the same object with verification_status set; raises GroundingError listing every problem."""
    sources = _sources(patient)
    reasons = []
    sections = {"historical_conditions": output.historical_conditions, "medication_history": output.medication_history,
                "allergies": output.allergies, "important_findings": output.important_findings}
    for name, findings in sections.items():
        for f in findings:
            _check_finding(f, sources, name, reasons)
    for doc in output.document_summary:
        if doc.source_id not in sources:
            reasons.append(f"document_summary:{doc.source_id}: unknown source")
        for f in doc.key_points:
            if f.source_id != doc.source_id:
                reasons.append(f"document_summary:{doc.source_id}: key point cites another source")
            _check_finding(f, sources, "document_summary", reasons)
    for c in output.conflicting_information:
        for f in c.quotes:
            _check_finding(f, sources, "conflicting_information", reasons)
        if len({f.quote for f in c.quotes}) < 2:
            reasons.append("conflicting_information: a conflict needs two different supporting quotes")
    joined = "\n".join(line for s in patient["sources"] for line in s["lines"])
    for category in output.missing_information:
        if re.search(MISSING_CHECKS[category], joined, re.I):
            reasons.append(f"missing_information: '{category}' is documented in the sources")
    if reasons:
        raise GroundingError(reasons)
    for f in _all_findings(output):
        f.verification_status = "source_quote_verified"
    return output


def _all_findings(output):
    yield from output.historical_conditions
    yield from output.medication_history
    yield from output.allergies
    yield from output.important_findings
    for doc in output.document_summary:
        yield from doc.key_points
    for c in output.conflicting_information:
        yield from c.quotes


def _from_highlight(h, src, status="historical", finding=None):
    return Finding(finding=finding or h.text[:120], detail=h.text, status=status, source_id=h.source_id,
                   source_doc_id=src["doc_id"], source_page=src["page"], document_date=h.documented_on, quote=h.evidence)


def rule_based_output(patient) -> ModelOutput:
    """Deterministic fallback built ONLY from the unchanged Phase 7 extractor's grounded highlights."""
    hx = extract_history(patient)
    sources = _sources(patient)
    conditions = [_from_highlight(c, sources[c.source_id], "conflicting" if "outdated" in c.flags else "historical",
                                  finding=c.text) for c in hx.documented_conditions]
    meds = [_from_highlight(m, sources[m.source_id], finding=m.text.split(",")[0]) for m in hx.historical_medications]
    allergies = [_from_highlight(a, sources[a.source_id], finding="Allergies") for a in hx.allergies]
    important = ([_from_highlight(l, sources[l.source_id], finding=re.match(r"(.+?)\s\d", l.text).group(1))
                  for l in hx.laboratory_findings]
                 + [_from_highlight(d, sources[d.source_id], finding=d.text[:60]) for d in hx.previous_diagnoses_and_findings])
    by_source = {}
    for f in conditions + meds + important:
        by_source.setdefault(f.source_id, []).append(f)
    documents = [DocumentSummary(source_id=sid, key_points=by_source.get(sid, [])[:10]) for sid in sorted(sources)]
    conflicts = []
    severity = [c for c in conditions if re.search(r"(intermittent|persistent)", c.finding, re.I)]
    if len({c.finding.lower() for c in severity}) > 1:
        conflicts.append(ConflictItem(description="Asthma severity differs between statements; doctor to confirm which applies",
                                      quotes=severity[:6]))
    return ModelOutput(document_summary=documents, historical_conditions=conditions, medication_history=meds,
                       allergies=allergies, important_findings=important,
                       missing_information=list(hx.missing_information), conflicting_information=conflicts)


def _source_references(patient):
    return [SourceReference(source_id=s["source_id"], doc_id=s["doc_id"], title=s["title"], file=s["file"], page=s["page"],
                            date=date.fromisoformat(s["date"])) for s in sorted(patient["sources"], key=lambda s: s["date"])]


def _assemble(patient, output, metadata):
    return HistorySummary(**output.model_dump(), patient_reference=patient["reference"],
                          display_name=patient["display_name"], source_references=_source_references(patient),
                          model_metadata=metadata)


def summarize(patient, adapter):
    """Selection logic: MedGemma (if enabled+healthy and fully grounded) else labelled rule-based fallback."""
    reason, rejected = None, []
    status = adapter.status()
    if not status.enabled:
        reason = "disabled"
    elif not status.ready:
        reason = "not_ready"
    else:
        try:
            raw = adapter.generate(patient)
        except Exception:
            raw, reason = None, "inference_failed"
        if raw is not None:
            try:
                candidate = ModelOutput.model_validate_json(raw)  # strict JSON parsing: no coercion, no extra fields
            except ValidationError as e:
                reason = "invalid_json" if any(err["type"] == "json_invalid" for err in e.errors()) else "schema_invalid"
            else:
                try:
                    accepted = validate_summary(candidate, patient)
                    return _assemble(patient, accepted, ModelMetadata(
                        engine="medgemma", llm_used=True, model_id=status.model_id, revision=status.revision,
                        inference_mode=status.inference_mode, fallback_reason=None))
                except GroundingError as e:
                    reason, rejected = "grounding_failed", e.reasons[:20]
    fallback = validate_summary(rule_based_output(patient), patient)
    return _assemble(patient, fallback, ModelMetadata(
        engine="rule_based_fallback", llm_used=False, model_id=None, revision=None, inference_mode="none",
        fallback_reason=reason, rejected_reasons=[r[:200] for r in rejected]))
