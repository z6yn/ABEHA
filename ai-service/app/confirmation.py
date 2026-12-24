"""Identity confirmation assessment (policy strong-identifier-v1).

Kept separate from ranking: match_identity ranks candidates by similarity; this module only decides
whether the supplied evidence *strongly supports* the top-ranked candidate or needs human review.
"strongly_supported" is still not identity verification and never authorizes anything.

A top-ranked candidate is strongly supported only if ALL hold:
  1. the query has a strong identifier: a valid SIM-ABEHA id, or a complete unmasked 10-digit mobile;
  2. every supplied strong identifier exactly equals the candidate's value;
  3. no other candidate in the dataset shares a matching strong identifier value;
  4. the candidate has no conflicting field and every supplied field is matched (no near-match
     exceptions, e.g. a one-day date-of-birth difference stays a conflict);
  5. the ranking itself is neither ambiguous nor low-confidence.
"""
from .schemas import ConfirmationAssessment

STRONG_IDENTIFIERS = ("simulated_abha", "mobile")


def strong_identifiers_in(query):
    """Strong identifiers supplied in a validated query. A masked or short mobile is never strong."""
    strong = []
    if query.simulated_abha is not None:
        strong.append("simulated_abha")
    if query.mobile is not None and len(query.mobile) == 10 and "x" not in query.mobile:
        strong.append("mobile")
    return strong


def assess_confirmation(query, ranking, patients):
    """`ranking` is the IdentityResponse fields from match_identity; `patients` the full candidate set."""
    candidates, reasons = ranking["candidates"], []
    if not candidates:
        return ConfirmationAssessment(status="human_review_required", assessed_candidate_reference=None,
                                      supporting_identifiers=[], review_reasons=["no_candidates"])
    top = candidates[0]
    record = next(p for ref, _name, p in patients if ref == top.candidate_reference)
    supplied = [f for f in ("name", "mobile", "simulated_abha", "date_of_birth", "gender", "city")
                if getattr(query, f) is not None]
    strong = strong_identifiers_in(query)

    if not strong:
        reasons.append("no_strong_identifier_supplied")
    elif any(getattr(query, f) != getattr(record, f) for f in strong):
        reasons.append("strong_identifier_mismatch")
    elif any(ref != top.candidate_reference and any(getattr(query, f) == getattr(p, f) for f in strong)
             for ref, _name, p in patients):
        reasons.append("strong_identifier_not_unique")
    if top.conflicting_fields:
        reasons.append("supplied_field_conflict")
    if any(f not in top.matched_fields and f not in top.conflicting_fields for f in supplied):
        reasons.append("supplied_field_not_matched")
    if ranking["ambiguous"]:
        reasons.append("ranking_ambiguous")
    if ranking["low_confidence"]:
        reasons.append("ranking_low_confidence")

    supported = not reasons
    return ConfirmationAssessment(
        status="strongly_supported" if supported else "human_review_required",
        assessed_candidate_reference=top.candidate_reference,
        supporting_identifiers=strong if supported else [],
        review_reasons=reasons)
