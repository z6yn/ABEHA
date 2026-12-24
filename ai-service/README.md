# ABEHA AI Emergency Intelligence MVP — Phase 5.6A

Local synthetic demonstration only. **Not validated clinical decision support.**
No diagnosis, treatment advice, identity verification, or access authorization.
The service does not connect to Supabase, IPFS, a blockchain, or an external AI provider.

## Existing components inspected

Before this phase, `app/`, `data/`, and `models/` contained only `.gitkeep`.
The Next.js `/emergency/identify` page queried registered patient profiles and
displayed hard-coded scores with disabled inputs. That preview is replaced by
the working synthetic demo. PRODUCT_SPEC, ARCHITECTURE, DEMO_SCENARIO, emergency
APIs, auth helpers, patient schema, and existing local configuration were read.

Patient fields include name, mobile, simulated ABHA, birth date, gender, city.
The schema already defines `ai_identity_matches` and `ai_risk_assessments`
with requester-oriented RLS policies. **This phase neither reads patient rows
nor writes AI results to those tables.** No migrations are needed.

## Install and start

Verified runtime: CPython **3.12.14** on Windows. The executable on this machine
is `C:\Users\ACER\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe`;
`python` is not currently on PATH. `uv` is installed.

From PowerShell:

```powershell
cd D:\ABEHA\ai-service
# Only when creating the environment on a new checkout:
uv venv .venv --python "C:\Users\ACER\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
uv pip install --python .venv/Scripts/python.exe -r requirements.lock.txt
# Start the existing environment:
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Other machines can use their own Python 3.12 executable. `requirements.txt`
contains the six direct runtime dependencies; `requirements-dev.txt` adds the
test tools; `requirements.lock.txt` pins the complete tested environment.
No root npm dependency or configuration change was needed.

Stop with Ctrl+C in the service terminal. Never bind this prototype to a public
interface. No CORS is enabled: the browser calls the authenticated Next.js adapter.
No environment file or secret is loaded by the Python service.

Root Next.js uses existing `AI_SERVICE_BASE_URL=http://localhost:8000`, or
defaults to `http://127.0.0.1:8000`. The adapter rejects non-loopback HTTP URLs,
userinfo, paths, queries and redirects. Run FastAPI and Next.js on the same
Windows host for this checkpoint; no WSL port forwarding is needed.

## Endpoints and validation

- `GET /health`: 200 only when synthetic dataset and trained model are ready;
  otherwise 503, with individual readiness flags.
- `POST /api/v1/identity/match`: ranked synthetic candidates, plus a separate
  `confirmation_assessment` (Phase 6B).
- `POST /api/v1/risk/assess`: model score, priority and additive explanations,
  plus a separate `input_assessment` (Phase 6C). Accepts an optional `heart_rate_context`.

POST bodies are limited to **4096 bytes**, including streamed bodies. Pydantic
forbids extra fields, coercion of incorrect types, non-finite numbers, invalid
dates/identifiers and empty identity evidence. Error responses have the form:

```json
{"error":{"code":"INVALID_INPUT","message":"Invalid synthetic input; check the documented fields and limits"}}
```

Validation errors deliberately omit the submitted input. Missing dataset or
model produces 503; prediction failures do not silently fall back to rules.
Responses use `Cache-Control: no-store`; no request bodies are logged.

## Identity algorithm

`data/demo.json` contains four **synthetic** patient fixtures, including two
with the same name. References are `SYN-P001`–`SYN-P004`, unrelated to database
patient IDs. Simulated identifiers use `SIM-ABEHA-0001` format; non-dialable
mobile numbers start with `000` and allow `x` masks and incomplete prefixes.

Text is normalized with NFKC, case folding and whitespace normalization.
Control characters and malformed fields are rejected. RapidFuzz `fuzz.ratio`
provides normalized Indel similarity for names/cities; IDs, birth dates and
gender use exact comparisons. Mobile matching compares visible positions;
its evidence strength is known-digit count divided by ten.

Weights: name 30, mobile 30, simulated ID 45, birth date 15, gender 5, city 5.
Compute the weighted mean over supplied fields. Without an exact-format ID
or complete unmasked mobile, multiply the score by **0.65** for one field or
**0.85** for multiple fields. A conflicting ID/mobile/birth date halves the
score and caps it at 40. A top-two gap of at most 8 points, or conflicting
top-candidate evidence, flags ambiguity. Top score below 60 flags low confidence.
Ordering is deterministic, with candidate reference as the tie breaker.

These authored weights/thresholds are **not calibrated probabilities** or
validated identification accuracy. Four fixtures do not represent population
diversity, transliteration, shared phones, twins, or data quality in practice.
The API reports missing, matched, conflicting fields and an explanation.
It never merges identities and always requires human confirmation.

Example request:

```json
{"dataset":"abeha-synthetic-v1","name":"Demo Meera Ra","mobile":"0000001xx3","city":"Kannur"}
```

Actual top-candidate excerpt (the complete response includes all ranked candidates):

```json
{"candidate_reference":"SYN-P003","display_name":"Demo Meera Rao","similarity_score":75.7,"matched_fields":["name","mobile","city"],"missing_fields":["simulated_abha","date_of_birth","gender"],"conflicting_fields":[],"ambiguous":false}
```

The enclosing response includes `human_confirmation_required: true`,
`access_authorized: false`, `algorithm_version: weighted-indel-v1`, and disclaimer.
For this request, `confirmation_assessment.status` is `human_review_required`,
with reason `no_strong_identifier_supplied`.

### Confirmation assessment (Phase 6B, `strong-identifier-v1`)

Ranking above is unchanged. Each response also carries a separate
`confirmation_assessment` for the **top-ranked** candidate (`app/confirmation.py`).
Its `status` is `strongly_supported` only when **all** of these hold:

1. The query has a strong identifier: a valid `SIM-ABEHA-NNNN`, or a complete,
   unmasked 10-digit mobile. Name, city, birth date, gender and masked or short
   mobiles are never strong.
2. Every supplied strong identifier exactly equals the candidate's value.
3. No other candidate shares a matching strong identifier value.
4. The candidate has no conflicting field, and every supplied field is matched.
   There are no near-match exceptions: a one-day birth-date difference is still a conflict.
5. The ranking is neither ambiguous nor low-confidence.

Otherwise `status` is `human_review_required`, and `review_reasons` lists the
failed conditions:
`no_strong_identifier_supplied`, `strong_identifier_mismatch`,
`strong_identifier_not_unique`, `supplied_field_conflict`,
`supplied_field_not_matched`, `ranking_ambiguous`, `ranking_low_confidence`,
`no_candidates`.

Every assessment returns `identity_verified: false`,
`human_confirmation_required: true` and `access_authorized: false`.
`strongly_supported` is **not** identity verification. A human must review any
result before consequential action. The assessment never grants consent, record
access or emergency access.

Example (`{"simulated_abha":"SIM-ABEHA-0003","date_of_birth":"1960-09-04"}`):

```json
{"status":"human_review_required","assessed_candidate_reference":"SYN-P003","supporting_identifiers":[],"review_reasons":["supplied_field_conflict","ranking_ambiguous","ranking_low_confidence"],"policy_version":"strong-identifier-v1","identity_verified":false,"human_confirmation_required":true,"access_authorized":false,"note":"..."}
```

## Risk model and exact synthetic label generation

A genuine scikit-learn **LinearRegression(positive=True)** is trained in memory
on startup. It is a deliberately simple **surrogate of authored toy labels**;
learning those labels provides no independent clinical evidence.
No real patient dataset or trained clinical model is used or downloaded.

`numpy.random.default_rng(42)` generates 2048 independent rows with inclusive
ranges: age 0–110, heart rate 20–250, systolic pressure 40–250, oxygen saturation
50–100, unconscious boolean, severity/history counts 0–3, and uniformly chosen
`trauma`, `transfer`, or `other` context. These ranges are validation bounds
for the toy exercise, not recommendations about clinical measurement ranges.

All engineered features lie in [0,1], with `clip(x)` meaning clip to that range:

```text
oxygen_deficit   = clip((95 - oxygen_saturation) / 15)
pulse_deviation  = clip(abs(heart_rate - 80) / 80)
pressure_deficit = clip((100 - systolic_bp) / 50)
unconscious     = 0 or 1
injury_severity = severity / 3
history_risk    = history count / 3
context         = trauma:1, transfer:0.5, other:0
age_context     = clip((age - 65) / 30)
label           = 5 + dot(features, [25,10,15,20,10,5,5,5])
```

The weights sum to 95, so labels lie within 5–100. The model fits that linear
mapping; inference uses the **fitted model**, not the label formula. Each factor
is its feature value times its learned coefficient; baseline is the fitted
intercept. Contributions can differ from the rounded total by a few hundredths.
Priority thresholds are authored demo labels: low <25, moderate <50, high <75,
critical >=75. Version: `synthetic-linear-v1-seed42`; timestamps are UTC.

There is no clinical accuracy claim or held-out clinical validation. A perfect
fit to this generated formula would only show that the model learned the formula.
The toy features omit many important signals and can under-prioritize real
emergencies; never use this model to triage a person. Missing inputs are rejected,
not imputed as reassuring values. Model shape/finite coefficients are checked;
training/loading/inference failure results in explicit unavailability.

Example request:

```json
{"dataset":"abeha-synthetic-v1","age":58,"heart_rate":115,"systolic_bp":95,"oxygen_saturation":90,"unconscious":false,"injury_severity":2,"history_risk_count":2,"context":"transfer"}
```

Actual result excerpt:

```json
{"risk_score":31.71,"priority":"moderate","baseline_score":5.0,"model_version":"synthetic-linear-v1-seed42","access_authorized":false}
```

The complete response also includes:
- assessed-at timestamp and disclaimer;
- factors: oxygen +8.33, injury +6.67, pulse +4.37, history +3.33, transfer +2.5,
  pressure +1.5;
- `input_assessment` with status `input_review_recommended`, reason
  `heart_rate_context_not_provided`, and zero-contribution features `unconscious`
  and `age_context`. The low/partial/ambiguous/conflict cases produce **5.00, 31.71,
92.17, 17.29** respectively in the locked tested environment.

### Input assessment (Phase 6C)

The score calculation above is **unchanged**. Requests may include an optional
`heart_rate_context`: `resting`, `after_activity` or `unknown`. If it is absent,
the response reports `not_provided`; nothing is imputed, and the context is
**not used in the score**. Each response also carries a separate
`input_assessment` (`app/risk_inputs.py`):

- `status`: `no_input_flags` or `input_review_recommended`.
- `review_reasons`:
  - `heart_rate_context_not_provided`, `heart_rate_context_unknown` or
    `heart_rate_after_activity`.
  - `heart_rate_reference_not_age_adjusted`: age < 10. MedlinePlus "Pulse"
    (reviewed 1 Jan 2025) lists separate resting ranges below age 10.
  - `feature_saturated`: the value is beyond a feature clip point.
  - `value_at_validation_limit`: the value equals a schema bound. SpO₂ 100 and
    age 0 are excluded.
- `saturated_features`, `fields_at_validation_limit`, and
  `zero_contribution_features`. Features adding no points are listed rather than
  hidden.
- Fixed limitations: `synthetic_formula_labels`, `no_clinical_validation`,
  `heart_rate_reference_fixed_80_all_ages`, `heart_rate_context_not_used_in_score`,
  `high_systolic_pressure_not_scored`.
- Literals: `clinical_validation: "none"`,
  `human_clinical_assessment_required: true`, `access_authorized: false`.

The heart-rate reference is still a fixed 80 bpm for all ages. The age-aware
scoring change was not made because of missing measurement context and
inconsistent reference ranges; see `docs/PHASE_6C_RISK_MODEL_SAFETY_REPORT.md`.

## Authorized presentation workflow

1. Start FastAPI and check `http://127.0.0.1:8000/health`.
2. From `D:\ABEHA`, run `npm run dev` and use an existing authorized doctor,
   hospital-staff, emergency-personnel or admin account.
3. Open `/emergency/identify` (the existing emergency hub links there).
4. Choose one of four cases: exact, partial/misspelled, ambiguous, conflicting.
5. Include/omit available identity fields; run matching and inspect candidates.
6. Submit the separate synthetic risk case; inspect score, category and factors.

The synthetic demo page and `/api/ai/demo` allow verified profile roles
`doctor`, `hospital_staff`, `emergency_personnel`, and `admin`. Patients,
unknown roles, and unauthenticated users are denied. Middleware applies this
policy to the exact `/emergency/identify` path; other emergency pages retain
their existing emergency-personnel/admin restrictions. The API independently
checks authentication and the stored role even when called directly. This
fixture-only permission grants no record access or emergency authorization.

The presenter chooses fixtures and field subsets, not arbitrary patient input.
This intentionally prevents the application from sending real patient details
to FastAPI. The direct local Python API accepts validated synthetic inputs for
testing; it must not be used to submit real identities or measurements.

The Next.js API independently verifies Supabase `getUser()` and profile role.
It reads only the caller's role. It does not query records/patients, forward
cookies or secrets, write AI result rows, initiate emergency requests or grant
consent. It accepts only a fixture case ID, mode and selected field names.
Its request limit is 2048 bytes; upstream responses are bounded to 32768 bytes,
schema checked and required to say `access_authorized: false`.
An unavailable service shows a useful error with **no substituted predictions**.

**Keep ENABLE_EMERGENCY_ACCESS=false and the public emergency flag disabled.**
No feature-gate, authentication, consent, emergency authorization, Supabase
migration, IPFS/encryption/download or blockchain behavior was changed.
No live external storage upload or blockchain broadcast is part of this phase.

## Verification commands

```powershell
# D:\ABEHA\ai-service
.\.venv\Scripts\python.exe -m pytest -q
# D:\ABEHA, while FastAPI is running
npx --no-install tsx scripts/verify_ai_demo.ts
npm test -- --runInBand
npm run type-check
npm run lint
# D:\ABEHA\blockchain (isolated in-memory Hardhat tests only)
npx --no-install tsc --noEmit
npx --no-install hardhat test
```

Python tests include exact/partial/misspelled/conflicting/ambiguous identities,
malformed fields, missing risk inputs, bounds, seed reproducibility, explanation
sums, model/data failures, sanitized errors, request limits, and inference/training
with outbound socket connections blocked. On Windows, the test harness creates
its internal asyncio socketpair before that block. New Jest tests exercise role
denial, fixture-only payloads, safe local configuration, upstream failures,
response validation, and interactive component states.

`verify_ai_demo.ts` performs a real health request and eight HTTP adapter calls;
it does not mock model results, authenticate, or connect to a database. It proves
the adapter-to-FastAPI path, not a signed-in browser session.

One installed Starlette warning notes that TestClient's httpx support is
deprecated. Tests currently pass; no dependency was added merely to silence it.
See the phase report for exact completed command results and integration blockers.

Algorithm references: [RapidFuzz ratio](https://rapidfuzz.github.io/RapidFuzz/Usage/fuzz.html),
[scikit-learn LinearRegression](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LinearRegression.html),
[FastAPI testing](https://fastapi.tiangolo.com/tutorial/testing/).
