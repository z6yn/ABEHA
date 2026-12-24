# Phase 6C — Risk Model Safety and Age-Aware Assessment

1 November 2026. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. Nothing staged, committed
or pushed.

> The risk score is a synthetic-model output, not a diagnosis or a probability. Its labels come from
> an authored formula, so the reproduction metrics below are **not clinical accuracy**. Human
> clinical assessment is always required. No AI output authorizes consent, record access or
> emergency access.

## 1. Baseline (captured before any edit)

Snapshot: `ai-service/evaluation/results/risk_baseline_pre_6c.json`, produced by
`evaluation/risk_snapshot.py`. It covers 4 demo cases and 16 representative inputs, including
HR 120 at ages 0/1/5/10/17/30/70/100, HR 60 at ages 0/10/40/80, validation minimums and maximums,
and saturated SpO₂/SBP. `assessed_at` is excluded so snapshots compare byte for byte.

- **Model:** `LinearRegression(positive=True)`, `synthetic-linear-v1-seed42`, trained at startup on
  `generate_dataset(seed=42, size=2048)`.
- **Features** (clipped to [0,1]):
  - `oxygen_deficit=(95−SpO₂)/15`
  - `pulse_deviation=|HR−80|/80`
  - `pressure_deficit=(100−SBP)/50`
  - `unconscious`
  - `injury/3`
  - `history/3`
  - `context` (trauma 1, transfer 0.5, other 0)
  - `age_context=(age−65)/30`
- **Weights / labels:** `[25,10,15,20,10,5,5,5]`, labels `5 + features·weights`.
- **Fitted values:** coefficients equal the weights; intercept 5.0.
- **Priority thresholds:** low < 25 ≤ moderate < 50 ≤ high < 75 ≤ critical.
- **Validation bounds:** age 0–110, HR 20–250, SBP 40–250, SpO₂ 50–100.

**Demo baseline scores:** stable 5.00 low, partial 31.71 moderate, ambiguous 92.17 critical,
conflict 17.29 low.

**HR 120:** pulse contributes +5.0 at **every** age. Age 0, 1, 5, 10, 17 and 30 all score 10.00;
age 70 scores 10.83 and age 100 scores 15.00 (from the age term only).

**Baseline tests:** Python 130 passed.

## 2. Files inspected

- `docs/PHASE_6A_AI_EVALUATION_REPORT.md`, `docs/PHASE_6B_IDENTITY_CONFIRMATION_REPORT.md`
- `ai-service/app/{risk,schemas,main,identity,confirmation}.py`, `ai-service/data/demo.json`
- `ai-service/tests/*.py`, `ai-service/evaluation/*.py`, `ai-service/README.md`
- `lib/ai-demo.ts`, `services/ai/demo-service.ts`, `components/ai/EmergencyIntelligenceDemo.tsx`
- `tests/integration/ai-demo-api.test.ts`, `tests/unit/ai-demo-ui.test.tsx`

## 3. Age-aware heart rate: references and decision

**Sources checked (accessed 1 Nov 2026):**

1. **MedlinePlus Medical Encyclopedia, "Pulse"** (U.S. National Library of Medicine), review date
   **1 Jan 2025**, https://medlineplus.gov/ency/article/003399.htm. Its **resting** heart-rate
   ranges (bpm) are:
   - newborn 0–1 month: 70–190
   - infant 1–11 months: 80–160
   - 1–2 years: 80–130
   - 3–4 years: 80–120
   - 5–6 years: 75–115
   - 7–9 years: 70–110
   - **10 years and older, including adults and seniors: 60–100**
   - well-trained athletes: 40–60

   The page defines resting rate as measured after at least 10 minutes of rest. It gives exercise
   heart rate separately and lists no activity ranges.
2. **Fleming S, Thompson M, Stevens R, et al.** Normal ranges of heart rate and respiratory rate in
   children from birth to 18 years of age: a systematic review of observational studies. *Lancet*
   2011;377(9770):1011–1018, doi:10.1016/S0140-6736(10)62226-X, PMID 21411136.
   - 69 studies; heart-rate data for 143,346 healthy children.
   - Median HR rises from 127 bpm at birth to a peak around 1 month, then falls to 113 bpm by
     age 2.
   - The authors found "striking disagreement" between published reference ranges and the
     evidence-based centiles.

Secondary web summaries were found but **not used**, because their infant ranges conflict with
each other.

**Decision: the score calculation was NOT changed.** Reasons:

1. The cited ranges are **resting** ranges. ABEHA does not capture measurement conditions (rest
   duration, activity, crying, fever, sedation), so a resting reference can't be applied to an
   unknown measurement.
2. The reference ranges themselves are inconsistent (Fleming 2011). A "normal range" is not a
   severity scale. Turning it into a deviation feature, or into the authored synthetic labels,
   would create a new clinical rule with no validation behind it.
3. The labels are an authored toy formula. Adding age-specific HR terms would only change which
   formula the model reproduces. It would not add clinical evidence.

**Implemented instead (no score change):**
- An optional `heart_rate_context` input (`resting`, `after_activity`, `unknown`). If absent, it
  is reported as `not_provided`; it is never imputed and never used in the score.
- An `input_assessment` flag `heart_rate_reference_not_age_adjusted` for **age < 10**. This is
  the boundary below which MedlinePlus lists different resting ranges; ages 10 and over share the
  adult 60–100 range. The flag tells the reviewer the fixed 80 bpm reference was not adjusted for
  that age. It does not re-score.
- The fixed-80 reference is surfaced as `heart_rate_reference: "fixed_80_bpm_all_ages"` and in
  `model_limitations`.

**Evidence and input needed before any age-aware scoring change:**
- the measurement context recorded reliably at intake;
- an agreed age-specific reference (for example Fleming centiles) chosen by a clinical
  reviewer, including how deviation maps to urgency;
- labels that are not authored by the developers, or a clinically reviewed label design;
- independent validation data.

## 4. Input validation and review indicator

| Item | Behaviour |
|---|---|
| Invalid input (wrong type, out of range, unknown enum, extra fields, invalid `heart_rate_context`) | **422**, unchanged convention, no score |
| Missing required field | 422 (all 8 tested); never filled with zero or a "normal" value |
| Missing or unknown HR context | reported (`not_provided` or `unknown`) plus a review reason; score unchanged |
| Unusual but valid: beyond a feature clip point (SpO₂ < 80, \|HR−80\| > 80, SBP < 50, age > 95) | `feature_saturated` + `saturated_features`; the model can't express further severity |
| Unusual but valid: at a schema bound (HR 20/250, SBP 40/250, SpO₂ 50, age 110) | `value_at_validation_limit` + `fields_at_validation_limit`; SpO₂ 100 (physical ceiling) and age 0 (valid newborn) excluded |
| Unscored or zero contributions | `zero_contribution_features` lists every feature adding ≤ 0.01 points, so together with `factors` all 8 features are visible. `high_systolic_pressure_not_scored` is stated |

`input_assessment` (new required response object, separate from score and priority):

- `status`: `no_input_flags` or `input_review_recommended`.
- `review_reasons`.
- `heart_rate_context`, `heart_rate_reference`.
- `saturated_features`, `fields_at_validation_limit`, `zero_contribution_features`.
- `model_limitations`.
- Literals: `clinical_validation: "none"`, `human_clinical_assessment_required: true`,
  `access_authorized: false`.
- `note`: "The score is a synthetic-model output, not a diagnosis or probability…"

Saturation and limit flags come from the model's own clip constants and schema bounds. They are
not clinical thresholds. No treatment text was added.

**Contract changes, done together:**
- FastAPI schema plus endpoint description.
- `lib/ai-demo.ts` strict zod: a new `input_assessment` schema with literal guards.
- Demo UI: an "Input assessment (separate from the score)" panel showing the reasons, the
  heart-rate context (marked "not used in the score"), the fixed 80 bpm reference, and features
  adding no points.

The Next.js demo only sends fixtures, which carry no context, so they show `not_provided`.
`data/demo.json` is unchanged.

## 5. Before and after

The pre-existing response fields for all 20 snapshot cases are **identical**: score, priority,
factors, baseline, model version and `access_authorized`. Model parameters are identical too.
This is asserted by `test_scores_factors_and_parameters_match_pre_6c_baseline`. After snapshot:
`evaluation/results/risk_snapshot_post_6c.json`.

| Case | Score / priority (before = after) | New `input_assessment.review_reasons` |
|---|---|---|
| demo stable | 5.00 low | `heart_rate_context_not_provided` (all 8 features in `zero_contribution_features`) |
| demo partial | 31.71 moderate | `heart_rate_context_not_provided` |
| demo ambiguous | 92.17 critical | `heart_rate_context_not_provided` |
| demo conflict | 17.29 low | `heart_rate_context_not_provided` |
| HR 120, age 0 | 10.00 low | `heart_rate_context_not_provided`, `heart_rate_reference_not_age_adjusted` |
| HR 120, age 30 | 10.00 low | `heart_rate_context_not_provided` |
| validation maximums | 60.00 high | context, `feature_saturated` (pulse, age), `value_at_validation_limit` (HR, SBP, age) |
| validation minimums | 52.50 high | context, `heart_rate_reference_not_age_adjusted`, `feature_saturated` (oxygen, pressure), `value_at_validation_limit` (HR, SBP, SpO₂) |
| age 40, normal vitals, `resting` | 5.00 low | none (`no_input_flags`; human clinical assessment still required) |

## 6. Results

**6.1 Feature-engineering correctness.**
- Features and coefficients are unchanged.
- `factors` + `zero_contribution_features` cover all 8 features.
- baseline + Σ factors is within 0.05 of the score (benchmark maximum gap 0.02).
- All 9 monotonicity checks still pass.

**6.2 Reproduction metrics on synthetic labels** (`evaluation/risk_evaluation.py`; 3,619 held-out
rows after removing 477 duplicate rows; same as Phase 6A). **These are not clinical accuracy.**

| MAE | RMSE | R² | Max abs error | Band agreement | Max coefficient deviation | Intercept |
|---|---|---|---|---|---|---|
| 3.47e-14 | 4.28e-14 | 1.0 | 1.28e-13 | 0.99972 | 1.03e-13 | 5.0 |

**6.3 Input-validation and safety tests** (`ai-service/tests/test_risk_safety.py`, **45 tests**):
- baseline equality;
- the same HR across ages scores identically, and ages < 10 are flagged (10 is not);
- context `not_provided`/`unknown`/`after_activity`/`resting` is reported and the score never
  changes;
- a clean resting adult has no flags but still requires clinical assessment;
- saturation boundaries (79/80, 161/160, 49/50, 96/95);
- validation-limit flags, including the SpO₂ 100 and age 0 exclusions;
- high SBP is visible as zero contribution;
- explanations partition the features and reconcile with the score;
- 8 missing fields → 422;
- 6 invalid context values → 422;
- null context → `not_provided`;
- `access_authorized`/`consent`/`emergency_access` in a request → 422;
- the response keeps score and assessment apart and never authorizes.

The existing Phase 6A priority-boundary tests (25/50/75, clipping, NaN/∞ → error) still pass.

| Command | Result |
|---|---|
| `ai-service: python -m pytest -q -p no:cacheprovider --basetemp=<scratchpad>` | **175 passed** (130 before + 45 new) |
| `python -m evaluation.risk_evaluation` | metrics as above, unchanged from Phase 6A |
| Identity code | `identity.py` / `confirmation.py` md5 unchanged since 6B; the 6B ranking-hash test passes |
| `npx jest --runInBand tests/integration/ai-demo-api.test.ts tests/unit/ai-demo-ui.test.tsx tests/unit/ai-demo-page-auth.test.tsx` | **63 passed** (adds 4 rejection cases: missing assessment, `access_authorized=true`, `human_clinical_assessment_required=false`, `clinical_validation="validated"`; plus UI panel assertions) |
| `npx tsc --noEmit` / `npm run lint` | exit 0 / exit 0 |
| `npx jest --runInBand` (full) | 503 passed, **14 failed** (517). The failures are only `supabase-auth-flow` and `outbox-postgres-persistence`, because local Supabase is unreachable (`127.0.0.1:44321` health 000; Docker not running). Environmental and unrelated; Docker was not started (out of scope) |
| Browser walkthrough | NOT RUN: sign-in needs local Supabase. The panel is covered by jsdom tests |

**6.4 Remaining clinical limitations.**
1. The labels are an authored formula, so there is no clinical validity. R² = 1 is expected by
   construction.
2. The heart-rate reference is a fixed 80 bpm for all ages. Paediatric rates are flagged, not
   adjusted.
3. Measurement context is optional and self-reported, and it is not used in the score.
4. High systolic pressure, bradycardia severity beyond 80 bpm of deviation, and values beyond the
   clip points are not represented.
5. Normal-range references are not severity scales, and the published paediatric ranges disagree
   with each other.

## 7. Access and consent

Both `RiskResponse` and `input_assessment` carry literal `access_authorized: false`. Requests with
access or consent claims are rejected (422). The AI service has no record, consent or emergency
routes (Phase 6A test). Next.js zod rejects any upstream response claiming access or clinical
validation. Medical-record authorization, Supabase policies/RPCs/migrations, Besu, Pinata and
emergency access were not changed.

## 8. Files changed

| File | Change |
|---|---|
| `ai-service/app/schemas.py` | `heart_rate_context` (optional), `InputAssessment`, `RiskResponse.input_assessment` |
| `ai-service/app/risk_inputs.py` | **new**: input assessment (no score effect) |
| `ai-service/app/risk.py` | attaches `input_assessment`; score code untouched |
| `ai-service/app/main.py` | risk endpoint description |
| `ai-service/evaluation/risk_snapshot.py` | **new**: deterministic snapshot |
| `ai-service/evaluation/results/risk_baseline_pre_6c.json`, `risk_snapshot_post_6c.json`, `risk_evaluation.json` | baseline, after snapshot, regenerated evaluation (identical metrics) |
| `ai-service/tests/test_risk_safety.py` | **new**, 45 tests |
| `ai-service/README.md` | input-assessment section |
| `lib/ai-demo.ts`, `components/ai/EmergencyIntelligenceDemo.tsx` | zod contract and UI panel |
| `tests/integration/ai-demo-api.test.ts`, `tests/unit/ai-demo-ui.test.tsx` | fixtures and new assertions |
| `docs/PHASE_6C_RISK_MODEL_SAFETY_REPORT.md` | this report |

Not changed: identity matching (`identity.py`, `confirmation.py`), `data/demo.json`, risk weights,
features, training and thresholds.

## 9. Remaining risks and recommended next steps

- Clients that build `RiskResponse` without `input_assessment` will fail strict validation. The
  only known client (Next.js) was updated.
- If an age-aware approach is ever pursued: capture measurement context at intake, have a
  clinician choose and sign off the reference (centiles vs ranges) and the urgency mapping, and
  evaluate against independent, non-authored data. Until then, keep the flag-only approach.
- Consider adding `heart_rate_context` to the demo fixtures or UI only after reviewing how it is
  presented to users.

## 10. Git status

- Branch `dev/besu-phase2-verification`, HEAD `8e45870`.
- **0 staged.** The only new `git status` line is `?? ai-service/app/risk_inputs.py`; the other
  new and edited files are inside already-untracked paths.
- No stash, reset, clean, commit or push. No Docker, Supabase, Besu or Pinata actions. Synthetic
  data only.

Phase 6C stops here. Phase 6D was not started.
