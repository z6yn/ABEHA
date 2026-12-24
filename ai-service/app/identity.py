import json
from pathlib import Path

from rapidfuzz.fuzz import ratio

from .confirmation import assess_confirmation
from .schemas import Candidate, IDENTITY_FIELDS, IdentityRequest, IdentityResponse

DATA_PATH = Path(__file__).resolve().parents[1] / "data/demo.json"
WEIGHTS = {"name": 30, "mobile": 30, "simulated_abha": 45, "date_of_birth": 15, "gender": 5, "city": 5}


def load_patients(path=DATA_PATH):
    document = json.loads(path.read_text(encoding="utf-8"))
    if document["dataset"] != "abeha-synthetic-v1" or not 1 <= len(document["patients"]) <= 100:
        raise ValueError("Invalid synthetic dataset")
    patients = []
    for row in document["patients"]:
        if not row["reference"].startswith("SYN-"):
            raise ValueError("Invalid synthetic candidate reference")
        normalized = IdentityRequest(dataset=document["dataset"], **{f: row[f] for f in IDENTITY_FIELDS})
        patients.append((row["reference"], row["name"], normalized))
    if len({p[0] for p in patients}) != len(patients):
        raise ValueError("Duplicate synthetic references")
    return patients


def match_identity(query, patients):
    provided = [f for f in IDENTITY_FIELDS if getattr(query, f) is not None]
    ranked = []
    for reference, display_name, patient in patients:
        matched, conflicts, evidence = [], [], []
        numerator = denominator = 0.0
        for field in provided:
            value, expected = getattr(query, field), getattr(patient, field)
            weight = WEIGHTS[field]
            if field in ("name", "city"):
                similarity = ratio(value, expected) / 100
            elif field == "mobile":
                known = [(i, c) for i, c in enumerate(value) if c != "x"]
                consistent = all(i < len(expected) and c == expected[i] for i, c in known)
                similarity = len(known) / 10 if consistent else 0
                if not consistent:
                    conflicts.append(field)
            else:
                similarity = float(value == expected)
                if not similarity:
                    conflicts.append(field)
            numerator += weight * similarity
            denominator += weight
            if similarity >= 0.8:
                matched.append(field)
            evidence.append(f"{field}: {similarity * 100:.0f}% field similarity")
        score = 100 * numerator / denominator
        # Sparse/weak evidence must not look like definitive verification.
        if "simulated_abha" not in provided and not (query.mobile and len(query.mobile) == 10 and "x" not in query.mobile):
            score *= 0.85 if len(provided) > 1 else 0.65
        if any(f in conflicts for f in ("simulated_abha", "mobile", "date_of_birth")):
            score = min(score * 0.5, 40)
        ranked.append(Candidate(candidate_reference=reference, display_name=display_name,
            similarity_score=round(score, 2), matched_fields=matched,
            missing_fields=[f for f in IDENTITY_FIELDS if f not in provided], conflicting_fields=conflicts,
            explanation="; ".join(evidence) + ". Similarity is not a probability or identity confirmation.", ambiguous=False))
    ranked.sort(key=lambda c: (-c.similarity_score, c.candidate_reference))
    top = ranked[0].similarity_score
    ambiguous = (len(ranked) > 1 and top - ranked[1].similarity_score <= 8) or bool(ranked[0].conflicting_fields)
    for candidate in ranked:
        candidate.ambiguous = ambiguous and top - candidate.similarity_score <= 8
    ranking = {"candidates": ranked[:5], "ambiguous": ambiguous, "low_confidence": top < 60}
    # Confirmation is assessed after, and independently of, the unchanged ranking above.
    return IdentityResponse(**ranking, confirmation_assessment=assess_confirmation(query, ranking, patients))
