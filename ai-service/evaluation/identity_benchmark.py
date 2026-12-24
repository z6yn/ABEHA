"""Phase 6A synthetic identity-matching benchmark.

Deterministic (fixed seeds), fictional, in-memory only. Benchmark profiles are separate from
data/demo.json, never loaded by the API and never written to Supabase. Scores produced by
match_identity are similarity measures, NOT calibrated probabilities.

Run:  .venv\\Scripts\\python.exe -m evaluation.identity_benchmark
"""
import json
import sys
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from pydantic import ValidationError

from app.identity import WEIGHTS, match_identity
from app.schemas import IDENTITY_FIELDS, IdentityRequest

DATASET = "abeha-synthetic-v1"
POPULATION_SEED = 20261101
QUERY_SEED = 61101
POPULATION_SIZE = 500
QUERIES_PER_CATEGORY = 80
RESULTS_PATH = Path(__file__).resolve().parent / "results" / "identity_benchmark.json"

# Fictional name parts. The "Bench" prefix keeps every profile distinct from "Demo" fixtures.
FIRST = ["Aarav", "Diya", "Kabir", "Ishaan", "Anaya", "Vihaan", "Meher", "Reyansh", "Saanvi", "Advik",
         "Kiara", "Arnav", "Myra", "Dhruv", "Tara", "Rohan", "Nila", "Yash", "Zoya", "Pranav",
         "Ira", "Vivaan", "Aditi", "Krish", "Leela", "Neel", "Riya", "Om", "Sana", "Tejas"]
LAST = ["Iyer", "Kamath", "Pillai", "Shetty", "Hegde", "Menon", "Rao", "Nair", "Bhat", "Kurup",
        "Varma", "Pai", "Shenoy", "Kini", "Acharya", "Panicker", "Prabhu", "Gowda", "Naik", "Joshi"]
# Disjoint pool used only for no-match queries.
UNSEEN_FIRST = ["Zubin", "Farah", "Quentin", "Ottilie", "Bertram", "Xenia"]
UNSEEN_LAST = ["Quarry", "Fennimore", "Ollerton", "Wexley"]
CITIES = ["Kannur", "Mangaluru", "Udupi", "Kozhikode", "Mysuru", "Hassan", "Thrissur", "Kasaragod",
          "Shivamogga", "Palakkad", "Karwar", "Madikeri"]
GENDERS = ["male", "female", "other"]

CATEGORIES = ("exact", "misspelled_name", "misspelled_name_only", "incomplete_name", "masked_mobile",
              "partial_mobile_only", "missing_attributes", "similar_names", "dob_entry_error",
              "conflicting_identifiers", "no_match", "partial_abha")
# Categories whose query identifies exactly one ground-truth profile.
MATCHABLE = ("exact", "misspelled_name", "misspelled_name_only", "incomplete_name", "masked_mobile",
             "partial_mobile_only", "missing_attributes", "similar_names", "dob_entry_error")


@dataclass(frozen=True)
class Profile:
    reference: str
    name: str
    mobile: str
    simulated_abha: str
    date_of_birth: str
    gender: str
    city: str


def generate_population(seed=POPULATION_SEED, size=POPULATION_SIZE):
    rng = np.random.default_rng(seed)
    mobiles = rng.choice(10**7, size=size, replace=False)
    abhas = rng.permutation(np.arange(1000, 10000))[:size]
    epoch = date(1940, 1, 1)
    profiles = []
    for i in range(size):
        dob = epoch + timedelta(days=int(rng.integers(0, (date(2015, 12, 31) - epoch).days)))
        profiles.append(Profile(
            reference=f"SYN-B{i:04d}",
            name=f"Bench {FIRST[rng.integers(len(FIRST))]} {LAST[rng.integers(len(LAST))]}",
            mobile=f"000{int(mobiles[i]):07d}",
            simulated_abha=f"SIM-ABEHA-{int(abhas[i]):04d}",
            date_of_birth=dob.isoformat(),
            gender=GENDERS[rng.integers(len(GENDERS))],
            city=CITIES[rng.integers(len(CITIES))]))
    return profiles


def as_candidates(profiles):
    """Same normalized tuple shape that app.identity.load_patients produces (no 100-row cap)."""
    return [(p.reference, p.name, IdentityRequest(dataset=DATASET, **{f: getattr(p, f) for f in IDENTITY_FIELDS}))
            for p in profiles]


def misspell(word, rng):
    """One deterministic edit (substitute, delete, transpose or insert) inside a word of >= 4 letters."""
    letters = "aeioulnrst"
    i = int(rng.integers(1, len(word) - 1))
    op = int(rng.integers(4))
    if op == 0:
        return word[:i] + letters[rng.integers(len(letters))] + word[i + 1:]
    if op == 1:
        return word[:i] + word[i + 1:]
    if op == 2:
        return word[:i - 1] + word[i] + word[i - 1] + word[i + 1:]
    return word[:i] + letters[rng.integers(len(letters))] + word[i:]


def mask_mobile(mobile, rng, hidden):
    """Masks `hidden` of the 7 subscriber digits; the shared 000 prefix stays visible."""
    positions = set(int(p) for p in rng.choice(np.arange(3, 10), size=hidden, replace=False))
    return "".join("x" if i in positions else c for i, c in enumerate(mobile))


def build_queries(profiles, seed=QUERY_SEED, per_category=QUERIES_PER_CATEGORY):
    rng = np.random.default_rng(seed)
    by_name = {}
    for p in profiles:
        by_name.setdefault(p.name, []).append(p)
    twins = [p for p in profiles if len(by_name[p.name]) > 1]
    used_mobiles = {p.mobile for p in profiles}
    used_abhas = {p.simulated_abha for p in profiles}

    def pick(pool=profiles):
        return pool[int(rng.integers(len(pool)))]

    queries = []
    for _ in range(per_category):
        p = pick()
        queries.append(("exact", p.reference, {f: getattr(p, f) for f in IDENTITY_FIELDS}))

        p = pick()
        _, first, last = p.name.split()
        if rng.integers(2):
            first = misspell(first, rng) if len(first) >= 4 else first
        last = misspell(last, rng) if len(last) >= 4 else misspell(first, rng)
        queries.append(("misspelled_name", p.reference,
                        {"name": f"Bench {first} {last}", "date_of_birth": p.date_of_birth, "city": p.city}))

        p = pick()
        _, first, last = p.name.split()
        queries.append(("misspelled_name_only", p.reference,
                        {"name": f"Bench {first} {misspell(last, rng) if len(last) >= 4 else misspell(first, rng)}"}))

        p = pick()
        typo = (date.fromisoformat(p.date_of_birth) + timedelta(days=1)).isoformat()
        queries.append(("dob_entry_error", p.reference,
                        {"name": p.name, "simulated_abha": p.simulated_abha, "date_of_birth": typo}))

        p = pick()
        queries.append(("incomplete_name", p.reference,
                        {"name": " ".join(p.name.split()[:2]), "date_of_birth": p.date_of_birth, "gender": p.gender}))

        p = pick()
        queries.append(("masked_mobile", p.reference,
                        {"name": p.name, "mobile": mask_mobile(p.mobile, rng, int(rng.integers(2, 4)))}))

        p = pick()
        queries.append(("partial_mobile_only", p.reference, {"mobile": mask_mobile(p.mobile, rng, 3)}))

        p = pick()
        queries.append(("missing_attributes", p.reference, {"name": p.name, "city": p.city}))

        p = pick(twins)
        queries.append(("similar_names", p.reference, {"name": p.name, "gender": p.gender}))

        a, b = pick(), pick()
        while b.reference == a.reference:
            b = pick()
        queries.append(("conflicting_identifiers", None,
                        {"name": a.name, "simulated_abha": a.simulated_abha, "mobile": b.mobile}))

        name = f"Bench {UNSEEN_FIRST[rng.integers(len(UNSEEN_FIRST))]} {UNSEEN_LAST[rng.integers(len(UNSEEN_LAST))]}"
        mobile = f"000{int(rng.integers(10**7)):07d}"
        while mobile in used_mobiles:
            mobile = f"000{int(rng.integers(10**7)):07d}"
        abha = f"SIM-ABEHA-{int(rng.integers(1000, 10000)):04d}"
        while abha in used_abhas:
            abha = f"SIM-ABEHA-{int(rng.integers(1000, 10000)):04d}"
        variant = int(rng.integers(3))
        fields = ({"name": name, "date_of_birth": "1985-05-05", "city": CITIES[rng.integers(len(CITIES))]} if variant == 0
                  else {"name": name, "mobile": mobile} if variant == 1
                  else {"name": name, "simulated_abha": abha})
        queries.append(("no_match", None, fields))

        p = pick()
        queries.append(("partial_abha", p.reference, {"simulated_abha": p.simulated_abha[:-2]}))
    return queries


def _rate(numerator, denominator):
    return round(numerator / denominator, 4) if denominator else None


def evaluate(profiles=None, queries=None):
    profiles = profiles or generate_population()
    candidates = as_candidates(profiles)
    queries = queries or build_queries(profiles)
    stats = {c: dict(n=0, rejected=0, top1=0, top3=0, ambiguous=0, low_confidence=0,
                     confident=0, confident_correct=0, confident_wrong=0,
                     supported=0, supported_correct=0, supported_wrong=0) for c in CATEGORIES}
    for category, truth, fields in queries:
        s = stats[category]
        s["n"] += 1
        try:
            request = IdentityRequest(dataset=DATASET, **fields)
        except ValidationError:
            s["rejected"] += 1
            continue
        result = match_identity(request, candidates)
        refs = [c.candidate_reference for c in result.candidates]
        confident = not result.ambiguous and not result.low_confidence
        assessment = result.confirmation_assessment
        supported = assessment.status == "strongly_supported"
        s["ambiguous"] += result.ambiguous
        s["low_confidence"] += result.low_confidence
        s["confident"] += confident
        s["supported"] += supported
        if truth is not None:
            s["top1"] += refs[0] == truth
            s["top3"] += truth in refs[:3]
            s["confident_correct"] += confident and refs[0] == truth
            s["confident_wrong"] += confident and refs[0] != truth
            s["supported_correct"] += supported and assessment.assessed_candidate_reference == truth
            s["supported_wrong"] += supported and assessment.assessed_candidate_reference != truth
        else:
            s["confident_wrong"] += confident  # any confident answer is a false positive here
            s["supported_wrong"] += supported

    per_category = {}
    for c, s in stats.items():
        answered = s["n"] - s["rejected"]
        per_category[c] = {
            "queries": s["n"], "rejected_by_validation": s["rejected"],
            "top1_accuracy": _rate(s["top1"], answered) if c in MATCHABLE else None,
            "top3_recall": _rate(s["top3"], answered) if c in MATCHABLE else None,
            "ambiguous_rate": _rate(s["ambiguous"], answered),
            "low_confidence_rate": _rate(s["low_confidence"], answered),
            "confident_rate": _rate(s["confident"], answered),
            "confident_correct": s["confident_correct"], "confident_wrong": s["confident_wrong"],
            "strongly_supported_rate": _rate(s["supported"], answered),
            "strongly_supported_correct": s["supported_correct"], "strongly_supported_wrong": s["supported_wrong"],
        }

    m = [stats[c] for c in MATCHABLE]
    answered = sum(s["n"] - s["rejected"] for s in m)
    confident = sum(s["confident"] for s in m)
    correct = sum(s["confident_correct"] for s in m)
    nm, cf = stats["no_match"], stats["conflicting_identifiers"]
    overall = {
        "matchable_queries": answered,
        "top1_accuracy": _rate(sum(s["top1"] for s in m), answered),
        "top3_recall": _rate(sum(s["top3"] for s in m), answered),
        # Precision/recall of answers the system presents WITHOUT an ambiguity/low-confidence flag.
        "confident_precision": _rate(correct, confident),
        "confident_recall": _rate(correct, answered),
        "ambiguous_rate": _rate(sum(s["ambiguous"] for s in m), answered),
        "low_confidence_rate": _rate(sum(s["low_confidence"] for s in m), answered),
        "no_match_false_positive_rate": _rate(nm["confident_wrong"], nm["n"] - nm["rejected"]),
        "conflict_unflagged_rate": _rate(cf["confident_wrong"], cf["n"] - cf["rejected"]),
        "confident_wrong_matchable": sum(s["confident_wrong"] for s in m),
    }
    # Phase 6B confirmation policy (strong-identifier-v1), reported separately from ranking.
    supported = sum(s["supported"] for s in m)
    supported_correct = sum(s["supported_correct"] for s in m)
    confirmation_policy = {
        "policy_version": "strong-identifier-v1",
        "strongly_supported_rate_matchable": _rate(supported, answered),
        "strongly_supported_precision": _rate(supported_correct, supported),
        "strongly_supported_recall_matchable": _rate(supported_correct, answered),
        "strongly_supported_wrong_total": sum(s["supported_wrong"] for s in stats.values()),
        "no_match_strongly_supported": nm["supported"],
        "conflicting_strongly_supported": cf["supported"],
        "human_review_rate_matchable": _rate(answered - supported, answered),
        "note": "Strong identifier support is not identity verification; human confirmation is always required.",
    }
    names = {}
    for p in profiles:
        names[p.name] = names.get(p.name, 0) + 1
    return {
        "benchmark": "abeha-identity-benchmark-v1",
        "seeds": {"population": POPULATION_SEED, "queries": QUERY_SEED},
        "population_size": len(profiles),
        "profiles_sharing_a_name": sum(v for v in names.values() if v > 1),
        "queries_total": len(queries),
        "weights": WEIGHTS,
        "thresholds": {"low_confidence_below": 60, "ambiguity_gap_at_most": 8},
        "note": "Similarity scores are not calibrated probabilities. Synthetic benchmark; not clinical validation.",
        "overall": overall,
        "confirmation_policy": confirmation_policy,
        "per_category": per_category,
    }


def main():
    report = evaluate()
    RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    json.dump(report, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
