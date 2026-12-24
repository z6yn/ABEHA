# Phase 6A — AI Model Evaluation (synthetic)

1 November 2026. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. No commit or push.

> **Synthetic evaluation, not clinical validation.** Every number below comes from fictional data
> generated with fixed seeds. Identity scores are similarity measures, **not calibrated
> probabilities**. Risk metrics show that the model reproduces a **hand-written labelling
> formula**. They say nothing about clinical predictive performance.

## 1. Preservation

| Item | Value |
|---|---|
| Branch / HEAD | `dev/besu-phase2-verification` / `8e45870`, unchanged |
| Staged | 0 before, 0 after |
| `git status --short` | 126 entries before. The only new line is `?? ai-service/evaluation/`. `tests/test_evaluation.py` sits under the already-untracked `ai-service/tests/` |
| Runtime AI code (`ai-service/app/*`, `data/demo.json`) | **not modified** |
| Besu, blockchain, Pinata, storage, Supabase migrations, Next.js app | not modified |

## 2. Existing architecture (inspected)

**Identity** (`app/identity.py`, algorithm `weighted-indel-v1`). This is rules-based scoring, not a trained model.
- Field weights: name 30, mobile 30, simulated_abha 45, date_of_birth 15, gender 5, city 5. Only
  the fields the query provides count.
- Similarity: RapidFuzz `ratio` for name and city. Masked mobile scores as known digits / 10 if
  consistent, otherwise 0 plus a conflict. ABHA, DOB and gender need an exact match.
- Penalties: with no ABHA and no full mobile, the score is ×0.85 (more than one field) or ×0.65
  (one field). A conflict on ABHA, mobile or DOB caps the score at min(score×0.5, 40).
- Flags: `ambiguous` when the gap from the top score is ≤ 8 points or the top candidate has
  conflicts. `low_confidence` when the top score is < 60. The response always carries
  `human_confirmation_required=true` and `access_authorized=false`.
- Data: 4 demo candidates in `data/demo.json`. `load_patients` caps the list at 100.

**Risk** (`app/risk.py`, `synthetic-linear-v1-seed42`).
- `LinearRegression(positive=True)` on 8 clipped features (oxygen deficit, pulse deviation,
  pressure deficit, unconscious, injury/3, history/3, context, age context).
- Trained at FastAPI startup on 2,048 rows from `generate_dataset(seed=42)`, with labels
  `5 + features @ [25,10,15,20,10,5,5,5]`.
- Output: score clipped to 0–100 and rounded to 2 dp. Priority is low < 25 ≤ moderate < 50 ≤
  high < 75 ≤ critical. Factors are coef × feature for terms > 0.01 points.
- A failed model load gives `/health` 503 and risk 503, with no rule-based fallback.

## 3. Identity benchmark (`ai-service/evaluation/identity_benchmark.py`)

**Method.**
- 500 fictional profiles, population seed `20261101`. Names follow `Bench <first> <last>` from
  30×20 pools, so 292 profiles share a name with at least one other.
- Mobiles (`000…`) and `SIM-ABEHA-NNNN` IDs are unique and disjoint from `demo.json`.
- Profiles exist in memory only. They are never loaded by the API and never written to Supabase.
- Query seed `61101`: 12 categories × 80 queries = 960.
- Queries call the production `match_identity` directly, bypassing only the 100-row loader cap.

| Category | Query construction |
|---|---|
| exact | all 6 fields |
| misspelled_name | name with 1–2 single-character edits + DOB + city |
| misspelled_name_only | name with 1 edit, nothing else |
| incomplete_name | `Bench <first>` + DOB + gender |
| masked_mobile | exact name + mobile with 2–3 subscriber digits masked |
| partial_mobile_only | mobile with 3 digits masked, nothing else |
| missing_attributes | name + city only |
| similar_names | name shared with ≥ 1 other profile + gender |
| dob_entry_error | exact name + exact ABHA + DOB off by one day |
| conflicting_identifiers | name + ABHA of profile A, mobile of profile B |
| no_match | unseen name (disjoint pool) with DOB+city, or with an unassigned mobile, or with an unassigned ABHA |
| partial_abha | truncated `SIM-ABEHA-NN` |

**Definitions.**
- *Confident* means neither `ambiguous` nor `low_confidence`.
- *Confident precision* is confident-and-correct ÷ confident.
- *Confident recall* is confident-and-correct ÷ matchable.
- *No-match FPR* is confident answers ÷ no-match queries.
- Matchable means the 9 categories with a single true identity (720 queries).

**Overall (seeds 20261101/61101).**

| Metric | Value |
|---|---|
| Top-1 accuracy (matchable) | **0.9208** |
| Top-3 recall (matchable) | **0.9944** |
| Confident precision | **1.0000** (0 confident-wrong answers) |
| Confident recall | 0.5667 |
| Ambiguous rate (matchable) | 0.3236 |
| Low-confidence rate (matchable) | 0.2333 |
| No-match false-positive rate | **0.0000** |
| Conflicting identifiers left unflagged | **0.0000** |

**Per category** (top-1 / top-3 / ambiguous / low-confidence / confident):

| Category | Top-1 | Top-3 | Ambig. | Low-conf. | Confident |
|---|---|---|---|---|---|
| exact | 1.000 | 1.000 | 0.000 | 0.000 | 1.000 |
| misspelled_name | 1.000 | 1.000 | 0.000 | 0.000 | 1.000 |
| misspelled_name_only | 0.538 | 0.950 | 0.925 | 0.100 | 0.075 |
| incomplete_name | 1.000 | 1.000 | 0.000 | 0.000 | 1.000 |
| masked_mobile | 1.000 | 1.000 | 0.000 | 0.000 | 1.000 |
| partial_mobile_only | 1.000 | 1.000 | 0.013 | 1.000 | 0.000 |
| missing_attributes | 0.963 | 1.000 | 0.288 | 0.000 | 0.713 |
| similar_names | 0.788 | 1.000 | 0.688 | 0.000 | 0.313 |
| dob_entry_error | 1.000 | 1.000 | 1.000 | 1.000 | 0.000 |
| conflicting_identifiers | n/a | n/a | 1.000 | 1.000 | 0.000 |
| no_match | n/a | n/a | 1.000 | 1.000 | 0.000 |
| partial_abha | 80/80 rejected by input validation (422), never scored | | | | |

**Seed robustness.** Three more population/query seed pairs (7/70, 1234/4321, 99/909) gave top-1
0.903–0.925, top-3 0.988–0.994 and confident recall 0.560–0.585. Confident precision stayed
**1.0**, no-match FPR **0** and unflagged conflicts **0** in every run.

**Findings.**
- The matcher is conservative. It never gave an unflagged wrong identity, and weak, conflicting
  or no-match evidence was always flagged for human review.
- The cost is recall: 43% of matchable queries are flagged even when the true identity ranks
  first, and top-3 recall is high.
- A single DOB typo next to an exact ABHA is forced to ≤ 40 and flagged (`dob_entry_error`). This
  is safe but strict.
- Partial ABHA input is not supported by the schema, so it is rejected, not fuzzily matched.
- In `similar_names`, 31% of queries resolve confidently only because gender separates the twins
  (5-point weight). They were correct here, but gender is weak evidence for distinguishing
  identity.

**Tuning decision: no change applied.** No evidence shows an error that a weight or threshold
change would fix: confident precision is 1.0 and FPR is 0. Raising recall (for example a wider
gap rule or a softer DOB-conflict cap) would trade away flagging, and there is no clinical
operating point to justify that. These are proposed for a later, separately approved phase and
are **not applied**:
1. Require a strong identifier (ABHA or full mobile) before a result can be non-ambiguous, so that
   gender alone can't separate same-name candidates.
2. Optionally treat a ±1-day DOB difference as "near" when an exact ABHA is present. This still
   needs human review.

## 4. Risk model evaluation (`ai-service/evaluation/risk_evaluation.py`)

**Method.**
- Model: the production `train_model(seed=42)`, trained on 2,048 rows.
- Held-out set: `generate_dataset(seed=20261102, size=4096)`. 477 rows whose feature vectors also
  appear in training were removed as a leakage guard (inputs are discrete, so duplicates occur).
  That leaves **3,619** evaluated rows.
- Metrics are computed against the formula labels.

| Metric | Train (2,048) | Held-out (3,619) |
|---|---|---|
| MAE | 3.47e-14 | **3.47e-14** |
| RMSE | 4.19e-14 | **4.28e-14** |
| R² | 1.0 | **1.0** |
| Max abs error | 1.21e-13 | 1.28e-13 |

- **Coefficients:** they equal the label weights exactly (25, 10, 15, 20, 10, 5, 5, 5; maximum
  deviation 1.0e-13). The intercept is 5.0. The model recovers the formula exactly because the
  labels are a noiseless linear function of its own features. **This proves formula
  reproduction, not clinical accuracy.**
- **Priority bands:** held-out band agreement is 0.99972. There was 1 mismatch in 3,619 rows: a
  label of `24.999999999999996` (floating-point noise) whose API score rounds to 25.00, which is
  "moderate". The band is computed on the displayed rounded score, so the displayed score and the
  band agree. This is not a defect. Held-out label bands: low 183, moderate 1,357, high 1,756,
  critical 323.
- **Explanations:** baseline + Σ(coef × feature) reproduces the raw prediction exactly (error 0).
  Over 500 API responses, baseline + Σ displayed factors differs from the displayed score by at
  most **0.02 points**, from 2-dp rounding and factors ≤ 0.01 being omitted.
- **Monotonicity:** all 9 checks pass. Score is non-decreasing as SpO₂ falls, as SBP falls, as heart
  rate moves away from 80 in either direction, as age rises, with injury and history counts, from
  conscious to unconscious, and through context other → transfer → trauma. Features saturate by
  design: SpO₂ ≥ 95, SBP ≥ 100 and age ≤ 65 add nothing, and pulse deviation caps at 80 bpm from 80.
- **Boundaries** (stub model through `assess_risk`): −10→0 low; 24.99 low; 24.996→25.00 moderate;
  25 moderate; 49.99 moderate; 50 high; 74.99 high; 75 critical; 150→100 critical. NaN and ∞ raise
  an error, which the API turns into 503.
- **Invalid or missing input:** each of the 8 missing fields returns 422. String numbers, floats,
  booleans for integers, `null`, out-of-range values and unknown context all return 422 with no
  score. The minimum and maximum valid extremes return 0 ≤ score ≤ 100. Nothing gets a default
  value.

**Defects found:** none that justify changing the inference API or the estimator. Observations:
- The heart-rate reference of 80 and the age term ignore paediatric norms. An infant HR of 120
  scores as a deviation.
- Saturation hides severity beyond the clip points.
- These follow from the authored toy formula and are documented, not changed.

## 5. Explainability and safety

| Check | Evidence | Result |
|---|---|---|
| Identity shows matched, missing and conflicting fields | asserted on 120 benchmark responses: fields ⊆ provided, missing = complement, "not a probability" text | PASS |
| Low-confidence and ambiguous results require human review | `human_confirmation_required` is always `true`; all conflict and no-match queries flagged | PASS |
| Risk explanations match model contributions | reconstruction error 0, display gap ≤ 0.02 | PASS |
| Missing inputs never silently predicted | 8/8 missing → 422; invalid types → 422 | PASS |
| Model unavailable fails safely | failing factory → `/health` 503, risk 503, no score | PASS |
| AI never grants record access | every response has `access_authorized=false`; FastAPI exposes no record, consent, emergency or access routes; Next.js AI tests 53/53. Phase 5.8 browser check: a CRITICAL score did not unlock a no-consent download (404) | PASS |
| AI never activates emergency access | no emergency route in the AI service; emergency API returns 503 (Phase 5.8) | PASS |

Medical-record authorization code was not changed.

## 6. Tests run (this phase)

| Command | Result |
|---|---|
| `ai-service: python -m pytest -q tests/test_evaluation.py` (scratchpad `--basetemp`) | **48 passed** |
| `ai-service: python -m pytest -q -p no:cacheprovider --basetemp=<scratchpad>` (full) | **103 passed** (55 existing + 48 new) |
| `ai-service: python -m pytest -q` (documented, no basetemp) | 102 passed, 1 error: the known sandbox `PermissionError` on the system temp dir in `test_missing_and_invalid_fixture_configuration` (Phase 5.8) |
| `npx jest --runInBand tests/integration/ai-demo-api.test.ts tests/unit/ai-demo-ui.test.tsx tests/unit/ai-demo-page-auth.test.tsx` | **53 passed**, 3 suites |
| `python -m evaluation.identity_benchmark` / `python -m evaluation.risk_evaluation` | wrote `ai-service/evaluation/results/*.json` (deterministic, no timestamps) |
| Type-check / lint | not run: no shared TypeScript application code changed |

## 7. Files added

- `ai-service/evaluation/__init__.py`, `identity_benchmark.py`, `risk_evaluation.py`
- `ai-service/evaluation/results/identity_benchmark.json`, `risk_evaluation.json`
- `ai-service/tests/test_evaluation.py` (48 tests)
- `docs/PHASE_6A_AI_EVALUATION_REPORT.md`

## 8. Remaining limitations

1. The identity data and benchmark are synthetic. Real-world name, transliteration and data-entry
   error distributions are unknown.
2. Scores are not calibrated probabilities. The thresholds (60, gap 8) are design choices, not
   values derived from data.
3. The risk labels are an authored formula. No clinical outcomes, no validation, no paediatric
   norms. R² = 1 is expected by construction.
4. There is no MRI or ECG model; it is out of scope.
5. The documented pytest command needs `--basetemp` in this sandbox.

## 9. Confirmations

- No real patient data. No dataset downloads.
- No Pinata, Supabase, migration, Besu or blockchain operations.
- Emergency access is still disabled. Runtime AI code is unchanged.
- No commit or push.
