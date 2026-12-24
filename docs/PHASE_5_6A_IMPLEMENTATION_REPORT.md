# ABEHA Phase 5.6A implementation report

Date: 28 October 2026. Project: `D:\ABEHA`.

## Outcome and verification boundary

Implemented the local synthetic AI service, identity matcher, trained toy risk
model, and an authorized demonstration page. The real adapter-to-FastAPI path
was exercised successfully. This is an academic prototype, not validated
clinical decision support or identity verification.

**The full application test suite is not green:** 14 pre-existing local-Supabase
integration tests fail against the unavailable local service. A signed-in
browser walkthrough has not been verified. UI component tests and API role
checks pass; those are distinct from a live authenticated browser test.

Implementation and checks occurred before the requested pause; on resume,
the current code/checkpoint were inspected, the focused review completed,
emergency gate defaults checked, and this report finalized. No code change
requiring repeat testing was made during that final review.

Git branch: `dev/besu-phase2-verification`; HEAD: `8e45870`.
All pre-existing dirty work was preserved. Nothing was staged, committed or pushed.
The temporary FastAPI verification server was stopped at the pause.

## 1. Existing components and exact changed files

The AI scaffold initially contained only `.gitkeep` files. The previous
identification page queried registered patient profiles and showed fixed scores.
Patient fields and existing AI result tables were inspected, along with
PRODUCT_SPEC, ARCHITECTURE, DEMO_SCENARIO, auth, emergency APIs and local config.
The new demo does not query patient rows or persist results to the AI tables.

Only this existing file was modified for Phase 5.6A:

- `app/(dashboard)/emergency/identify/page.tsx`

New files, relative to `D:\ABEHA`:

```text
ai-service/.gitignore
ai-service/README.md
ai-service/app/__init__.py
ai-service/app/schemas.py
ai-service/app/identity.py
ai-service/app/risk.py
ai-service/app/main.py
ai-service/data/demo.json
ai-service/requirements.txt
ai-service/requirements-dev.txt
ai-service/requirements.lock.txt
ai-service/tests/test_ai.py
lib/ai-demo.ts
services/ai/demo-service.ts
app/api/ai/demo/route.ts
components/ai/EmergencyIntelligenceDemo.tsx
scripts/verify_ai_demo.ts
tests/integration/ai-demo-api.test.ts
tests/unit/ai-demo-ui.test.tsx
docs/PHASE_5_6A_RESUME.md
docs/PHASE_5_6A_IMPLEMENTATION_REPORT.md
```

The ignored virtual environment and Python/test caches are local runtime
artifacts. Root npm packages, environment files, Supabase migrations, existing
auth/consent/emergency logic, blockchain, IPFS, encryption and downloads were
not modified in this phase. Earlier changes to those files remain in the checkout.

## 2. Identity matching

Four synthetic patient fixtures use opaque `SYN-P...` references, simulated
`SIM-ABEHA-0001` identifiers, and non-dialable `000` mobile numbers. Two fixtures
deliberately share a name. Requests may combine name, mobile, simulated ID,
birth date, gender and city; at least name/mobile/ID evidence is required.

Text uses NFKC, case folding and whitespace normalization. RapidFuzz normalized
Indel similarity compares names/cities; IDs, birth dates and gender use exact
matching. Mobile numbers compare visible positions, including masks/prefixes.

Weighted mean: name 30, mobile 30, ID 45, birth date 15, gender 5, city 5.
Weak/sparse identifiers receive an evidence discount. Conflicting strong
identifiers halve the score and cap it at 40. A top-two gap <=8 or conflicting
top-candidate evidence flags ambiguity; top score <60 flags low confidence.
Ranked output includes matched/missing/conflicting fields and explanations.

Weights and thresholds are authored prototype choices, not calibrated identity
probabilities. Four fixtures cannot validate population-level matching,
transliteration, shared phones or real-world data quality. No identity is
merged, and every result requires human confirmation with access unauthorized.

## 3. Risk model and synthetic data

Actual scikit-learn `LinearRegression(positive=True)` is trained in memory at
startup on 2048 generated rows using NumPy seed 42. The eight engineered
features are clipped oxygen deficit, pulse deviation, pressure deficit,
unconsciousness, injury severity, history-risk count, emergency context and
age context. All are normalized to [0,1].

The deliberately authored synthetic target is:

```text
label = 5 + dot(features, [25, 10, 15, 20, 10, 5, 5, 5])
```

The generator samples independently within the documented schema bounds.
Exact raw sampling ranges and feature equations are in `ai-service/README.md`
and executable in `app/risk.py`. Inference uses the fitted model. Explanations
show each feature's learned additive contribution plus the learned intercept.
Scores are bounded 0–100; priority bands are low <25, moderate <50, high <75,
critical >=75. Responses carry model version and UTC assessment time.

**This trained model is a surrogate of a toy scoring formula.** It provides
no independent medical knowledge, clinical accuracy, or real-world validation.
Learning the generated labels is not evidence of safe triage. Missing required
features are rejected rather than imputed. Training/model/prediction failures
produce explicit unavailability; there is no rule-based fallback presented as ML.

## 4. Synthetic API examples

`GET http://127.0.0.1:8000/health` returned 200 with:

```json
{"status":"ready","synthetic_only":true,"identity_ready":true,"risk_ready":true}
```

`POST /api/v1/identity/match` request:

```json
{"dataset":"abeha-synthetic-v1","name":"Demo Meera Ra","mobile":"0000001xx3","city":"Kannur"}
```

Actual top-candidate excerpt (not the complete response):

```json
{"candidate_reference":"SYN-P003","display_name":"Demo Meera Rao","similarity_score":75.7,"matched_fields":["name","mobile","city"],"missing_fields":["simulated_abha","date_of_birth","gender"],"conflicting_fields":[],"ambiguous":false}
```

The complete response includes the remaining ranked candidates, explanations,
`human_confirmation_required: true`, `access_authorized: false`, algorithm
version and disclaimer.

`POST /api/v1/risk/assess` request:

```json
{"dataset":"abeha-synthetic-v1","age":58,"heart_rate":115,"systolic_bp":95,"oxygen_saturation":90,"unconscious":false,"injury_severity":2,"history_risk_count":2,"context":"transfer"}
```

Actual response excerpt:

```json
{"risk_score":31.71,"priority":"moderate","baseline_score":5.0,"model_version":"synthetic-linear-v1-seed42","access_authorized":false}
```

The complete response includes the assessment timestamp, disclaimer and factors:
oxygen +8.33, injury +6.67, pulse +4.37, history +3.33, context +2.5, pressure +1.5.
These values are synthetic demonstration results, not clinical estimates.

## 5. UI and authorization boundary

Use an existing authorized doctor, hospital-staff, emergency-personnel or admin
account and open `/emergency/identify`. Select one of four fixed cases:

- Stable: exact identifiers, risk score 5.00 (low).
- Partial: misspelled name and masked phone, risk score 31.71 (moderate).
- Ambiguous: shared name, risk score 92.17 (critical).
- Conflict: ID/mobile point to different fixtures, risk score 17.29 (low).

Include or omit available identity fields, run matching, inspect candidates,
then assess the separate synthetic risk case and inspect factors. Both panels
explicitly distinguish identity similarity from risk prioritization and state
that neither result authorizes records or emergency access.

The browser posts only a case ID, mode and field names to `/api/ai/demo`.
The server independently calls Supabase `getUser()` and checks the caller's
profile role before inference. It sends only selected fixture values to FastAPI;
no user-supplied real patient details, cookies or credentials are forwarded.
The adapter allows only loopback HTTP configuration, rejects redirects, bounds
bodies, validates responses and requires `access_authorized: false`.
Offline/invalid service responses produce errors without substituted predictions.

This is an intentionally fixture-limited interface. The direct local FastAPI
API supports validated synthetic test input; it must not receive real patient
data. No result persistence, record disclosure or human-confirmation workflow
that grants access was implemented.

Both emergency feature flags were verified disabled in the execution process;
they are unset in `.env.local` and therefore disabled by existing defaults.
`.env.example` retains `ENABLE_EMERGENCY_ACCESS=false`. No flag was changed.

## 6. Exact verification results

Commands completed during Phase 5.6A, before the pause:

- AI directory: `.\.venv\Scripts\python.exe -m pytest -q` — **55 passed**.
- Root targeted API/UI suites — **30 passed**, 2 suites.
- Root `npx --no-install tsx scripts/verify_ai_demo.ts` — **PASS**, real health
  readiness request and **8 actual HTTP inference calls** across all four cases.
- Root `npm test -- --runInBand` — **FAIL**, **417 passed, 14 failed**, 431 total;
  20 suites passed, 2 failed. Failures: `supabase-auth-flow.test.ts` and
  `outbox-postgres-persistence.test.ts`, fetching/timing out on unavailable local
  Supabase. They were not skipped, mocked away or weakened.
- Root `npm run type-check` — **PASS** after the new test typing fixes.
- Root `npm run lint` — **PASS**, 3 existing warnings in RecordUploadForm/avatar.
- Root `npm run build` — **PASS**, exit 0; new API route and UI compiled.
- Blockchain `npx --no-install tsc --noEmit` — **PASS**.
- Blockchain `npx --no-install hardhat test` — **21 passed**, in-memory network.

Python tests cover exact/partial/misspelled/conflicting/ambiguous identities,
low confidence, missing/malformed fields, deterministic scores, bounds,
contribution sums, missing/corrupt models/dataset, training/prediction failure,
sanitized errors, request limits, no authorization endpoints, and training/
inference with outbound socket connections blocked. API tests cover auth/role
denial, fixture-only payloads, unsafe URL configuration and upstream responses.
UI tests exercise controls, error states and result rendering with mocked responses;
the separate live HTTP smoke uses actual model results.

Known warning: installed Starlette deprecates httpx-based TestClient usage.
It does not prevent these tests from passing and was not suppressed.

## 7. Local run instructions

The existing environment is ready. Start FastAPI in a PowerShell terminal:

```powershell
cd D:\ABEHA\ai-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start Next.js in another terminal:

```powershell
cd D:\ABEHA
npm run dev
```

Verify the local model without a database or login:

```powershell
cd D:\ABEHA
npx --no-install tsx scripts/verify_ai_demo.ts
```

Stop the service with Ctrl+C. Root `AI_SERVICE_BASE_URL` already points to
localhost:8000; the adapter defaults to 127.0.0.1:8000 if unset. Never expose
the Python service publicly. No Python environment file or secret is required.

For a new checkout, the service README gives virtual-environment and locked
dependency installation commands. Verified Python is 3.12.14; tested packages
include FastAPI 0.162.0, Pydantic 2.14.1, scikit-learn 1.9.1, RapidFuzz 3.14.6,
NumPy 2.5.4 and Uvicorn 0.54.0. Root npm dependencies were reused unchanged.

## 8. Remaining presentation work

1. Make the existing local Supabase development stack and synthetic accounts
   available; rerun the two affected integration suites. No remote Supabase
   changes are authorized by this checkpoint.
2. Perform a signed-in browser walkthrough for allowed roles, verify patient
   denial, responsive presentation, loading and offline states. API/component
   tests and live adapter proof do not replace that walkthrough.
3. Rehearse the four cases and explain the authored synthetic labels and
   uncalibrated similarity scores. Do not claim clinical performance.
4. Any future linkage to real patient lookup, stored AI results, human-confirmed
   patient selection or emergency authorization requires a separate scoped task.
   Keep existing consent/access checks and feature gates intact.

Phase 5.6A ends here. No external AI calls, Pinata uploads, remote database
changes, blockchain broadcasts/deployments, signup/login changes, commits or
pushes occurred in this phase.

Technical references consulted during implementation:
[RapidFuzz ratio](https://rapidfuzz.github.io/RapidFuzz/Usage/fuzz.html),
[scikit-learn LinearRegression](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LinearRegression.html),
[FastAPI testing](https://fastapi.tiangolo.com/tutorial/testing/).
