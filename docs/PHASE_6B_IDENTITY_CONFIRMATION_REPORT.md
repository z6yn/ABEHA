# Phase 6B — Identity Matching Safety Enhancement

1 November 2026. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. No stage, commit or push.

> Synthetic, in-memory evaluation only. `strongly_supported` is **not identity verification**, and
> similarity scores are **not probabilities**. No result grants consent, record access or emergency
> access. A human must review identity results before consequential action.

## 1. Starting point

- `docs/PHASE_6A_AI_EVALUATION_REPORT.md` was read as evaluation evidence.
- The current code was re-inspected. `ai-service/app/*` was last modified on 28 Oct, so it was
  unchanged by 6A (md5 recorded).
- Next.js consumes the response through **strict** zod schemas (`lib/ai-demo.ts`). Any new response
  field therefore had to be added there too, or the demo would reject every identity result.

## 2. Design: ranking vs confirmation assessment

**Ranking (unchanged).** `match_identity` keeps the same weights, normalization, penalties,
conflict handling, ambiguity and low-confidence rules, ordering and `algorithm_version:
weighted-indel-v1`. The only edit is at the end of `match_identity`: it builds the same ranking
values, then attaches the assessment.

**Confirmation assessment (new, `app/confirmation.py`, `policy_version: strong-identifier-v1`).**
This is a separate top-level `confirmation_assessment` object. It evaluates only the top-ranked
candidate.

| Field | Meaning |
|---|---|
| `status` | `strongly_supported` or `human_review_required` |
| `assessed_candidate_reference` | top-ranked candidate (or `null`); this is the candidate assessed, not a selection |
| `supporting_identifiers` | `simulated_abha` and/or `mobile`, only when strongly supported |
| `review_reasons` | every failed condition, in a fixed order |
| `identity_verified` / `human_confirmation_required` / `access_authorized` | literals `false` / `true` / `false` |
| `note` | "Strong identifier support is not identity verification…" |

`strongly_supported` requires **all** of these:

1. A strong identifier was supplied: a valid `SIM-ABEHA-NNNN`, or a complete, unmasked 10-digit
   mobile.
2. Every supplied strong identifier exactly equals the candidate's value.
3. No other candidate in the dataset shares a matching strong identifier value.
4. There are no conflicting fields, and every supplied field is matched (≥ 0.8 field similarity).
   There are no near-match exceptions, so a ±1-day DOB is still a conflict.
5. The ranking is neither ambiguous nor low-confidence.

Review reasons: `no_strong_identifier_supplied`, `strong_identifier_mismatch`,
`strong_identifier_not_unique`, `supplied_field_conflict`, `supplied_field_not_matched`,
`ranking_ambiguous`, `ranking_low_confidence`, `no_candidates`.

Condition 4 is deliberately conservative. For example, an exact ABHA with a city that differs, or
with a consistent but masked mobile, still requires review.

**Backward compatibility.** Existing response fields are unchanged; one field was added. The
FastAPI endpoint description now states that human review is required. Next.js `lib/ai-demo.ts`
validates the new object strictly, including the literal `false`/`true` guards. The demo UI shows
a separate "Confirmation assessment (separate from ranking)" panel above "Candidate ranking by
similarity".

Demo cases: `stable` (exact ABHA and mobile) is strongly supported for SYN-P004 by
`simulated_abha` and `mobile`. `partial` needs review (`no_strong_identifier_supplied`).
`ambiguous` needs review (no strong identifier, ambiguous ranking). `conflict` needs review
(identifier mismatch, field conflict, ambiguous, low confidence).

## 3. Tests (`ai-service/tests/test_confirmation.py`, 27 tests, fictional in-memory data)

| # | Scenario | Result |
|---|---|---|
| 1 | Exact ABHA, no conflicts (alone; and with exact name and DOB) | strongly_supported, `simulated_abha` |
| 2 | Exact complete mobile + name | strongly_supported, `mobile` |
| 3 | Name + DOB + city + gender, ranking confident | review: `no_strong_identifier_supplied` |
| 4 | Masked or short mobiles (`0000001xx3`, `000000100x`, `0000001`, `000x001004`) | never strong |
| 5 | Partial ABHA (4 forms) | `ValidationError` and API 422, unchanged |
| 6 | Exact ABHA + different DOB | review: `supplied_field_conflict` |
| 7 | Exact ABHA + DOB ±1 day | review: `supplied_field_conflict` |
| 8 | ABHA of P001 + mobile of P003 | review: `strong_identifier_mismatch`, `supplied_field_conflict` |
| 9 | Shared ABHA or shared mobile across candidates, including when other fields separate them | review: `strong_identifier_not_unique` |
| 10 | Unassigned ABHA, unassigned mobile, unseen name | review |
| 11 | Ambiguous name; low-confidence name | review: `ranking_ambiguous` / `ranking_low_confidence` |
| 12 | Ranking unchanged | SHA-256 over ranking output for all 960 benchmark queries + 4 demo cases equals the hash captured **before** the change (`c10d09a1…eaab8`); assessment doesn't mutate candidates |
| + | Exact ABHA with an unmatched name or city; empty candidate list; API contract (`identity_verified=false`, no per-candidate leakage, no "probability" wording) | as designed |

Next.js:
- `tests/integration/ai-demo-api.test.ts`: the identity fixture was updated to the new contract.
  Added 4 rejection cases for upstream `identity_verified=true`, `access_authorized=true`,
  `human_confirmation_required=false` and `status='verified'`.
- `tests/unit/ai-demo-ui.test.tsx`: added 2 tests. The strongly-supported panel says "— not
  identity verification" and sits apart from the ranking. The review panel lists reasons in plain
  language.

## 4. Benchmark (Phase 6A harness, same seeds 20261101 / 61101, 500 profiles, 960 queries)

**Ranking metrics. Identical to Phase 6A, so ranking is unchanged:**

| Metric | Value |
|---|---|
| Top-1 accuracy | 0.9208 |
| Top-3 recall | 0.9944 |
| Precision / recall when not flagged | 1.000 / 0.5667 |
| Ambiguous / low-confidence rate | 0.3236 / 0.2333 |
| No-match FPR; conflicts unflagged | 0.0; 0.0 |

**Confirmation-policy metrics (new, reported separately):**

| Metric | Value |
|---|---|
| Strongly supported rate (720 matchable) | 0.1111 (80, all in `exact`) |
| Strongly supported precision | 1.000 (80/80 assessed the true identity) |
| Strongly supported, wrong | 0 |
| Strongly supported on no-match / conflicting queries | 0 / 0 |
| Human review required (matchable) | 0.8889 |

Only the `exact` category supplies a matching strong identifier with no conflicts. Every other
category, including `masked_mobile` and `dob_entry_error`, needs review, as the policy intends.
This is synthetic benchmark behaviour, **not real-world identity accuracy**. Results are in
`ai-service/evaluation/results/identity_benchmark.json`, with a `confirmation_policy` block and
per-category `strongly_supported_*` fields.

## 5. Commands and results

| Command | Result |
|---|---|
| `ai-service: python -m pytest -q tests/test_confirmation.py` (scratchpad `--basetemp`) | **27 passed** |
| `ai-service: python -m pytest -q -p no:cacheprovider --basetemp=<scratchpad>` (full) | **130 passed** (55 original + 48 Phase 6A + 27 Phase 6B) |
| `python -m evaluation.identity_benchmark` | ranking metrics unchanged; policy metrics above |
| `npx jest --runInBand tests/integration/ai-demo-api.test.ts tests/unit/ai-demo-ui.test.tsx tests/unit/ai-demo-page-auth.test.tsx` | **59 passed** (3 suites) |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | exit 0 |
| `npx jest --runInBand` (full) | 499 passed, **14 failed** (513). The failures are only `supabase-auth-flow` and `outbox-postgres-persistence`, which need local Supabase at `127.0.0.1:44321`. Docker Desktop was not running (`docker` engine pipe absent, health 000). Environmental, the same pattern as Phase 5.7C; Docker was not started (out of scope). All other 24 suites pass |
| Browser walkthrough of the new panel | NOT RUN: sign-in needs local Supabase, which is down. Covered by the jsdom UI tests |

## 6. Files

Changed:
- `ai-service/app/schemas.py`: `ConfirmationAssessment`, `ReviewReason` and the response field.
- `ai-service/app/identity.py`: attaches the assessment; ranking code is untouched.
- `ai-service/app/main.py`: endpoint description only.
- `ai-service/evaluation/identity_benchmark.py`: policy metrics.
- `ai-service/evaluation/results/identity_benchmark.json`.
- `ai-service/README.md`: confirmation section.
- `lib/ai-demo.ts`, `components/ai/EmergencyIntelligenceDemo.tsx`.
- `tests/integration/ai-demo-api.test.ts`, `tests/unit/ai-demo-ui.test.tsx`.

Added:
- `ai-service/app/confirmation.py`
- `ai-service/tests/test_confirmation.py`
- `docs/PHASE_6B_IDENTITY_CONFIRMATION_REPORT.md`

All of these paths were already untracked work. They were edited in place and existing content
was preserved. The only new `git status` line is `?? ai-service/app/confirmation.py`.

Unchanged (verified): `ai-service/app/risk.py` (md5 `07fec8a2…`), `ai-service/data/demo.json`
(md5 `a06134ef…`), Supabase policies, RPCs and migrations, Besu and blockchain, Pinata and
storage, emergency access, medical-record authorization.

## 7. Limitations

1. Strong-identifier uniqueness is checked only within the loaded synthetic candidate set.
2. Condition 4 is strict. Legitimate data-entry differences (moved city, masked phone next to an
   exact ABHA, a DOB typo) always go to human review by design.
3. The policy has no calibrated error rates. The benchmark is synthetic and does not reflect
   real-world transliteration, shared phones or record quality.
4. The Next.js full suite needs local Supabase, which was unavailable during this run.

## 8. Confirmations

- No real patient data and no external identity services.
- No Pinata calls. No Docker, Supabase or Besu start, stop or reset. No migrations.
- No users or permissions created or changed. Risk model untouched.
- No staging, commit or push.
