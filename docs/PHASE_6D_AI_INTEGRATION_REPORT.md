# Phase 6D — AI Integration and End-to-End Verification

1 November 2026. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. Nothing staged, committed
or pushed. Synthetic data only.

> AI output never grants consent, record access or emergency access. `strongly_supported` is not
> identity verification. `no_input_flags` means no configured input flags were detected; it does
> not mean the case is safe, normal or clinically cleared. Risk scores are synthetic-model outputs,
> not diagnoses, probabilities or validated predictions. Human review and clinical assessment are
> always required.

## 1. Actual flows (inspected code)

Both workflows share one path:

```text
Browser: components/ai/EmergencyIntelligenceDemo.tsx
  page app/(dashboard)/emergency/identify/page.tsx -> requireRole(AI_DEMO_ROLES)
       (doctor, hospital_staff, emergency_personnel, admin); middleware also guards the path
  POST /api/ai/demo  {case_id: stable|partial|ambiguous|conflict, mode: identity|risk, fields?: identity field names}
       body: fetch JSON -> client re-validates the reply with the same zod schema (.parse)
app/api/ai/demo/route.ts (runtime nodejs, Cache-Control no-store)
  1. supabase.auth.getUser()                      -> 401 UNAUTHORIZED
  2. users_profile.role in AI_DEMO_ROLES          -> 403 FORBIDDEN (also on profile error)
  3. readLimitedJson(request, 2048) + demoRequestSchema.strict()  -> 400 INVALID_INPUT / 413
services/ai/demo-service.ts::runSyntheticDemo
  4. payload built server-side from ai-service/data/demo.json fixtures only (identity: selected fields)
  5. localServiceUrl(): AI_SERVICE_BASE_URL must be http loopback, no path/credentials -> 503 AI_CONFIGURATION
  6. fetch POST http://127.0.0.1:8000/api/v1/identity/match | /api/v1/risk/assess
     redirect:error, cache:no-store, AbortSignal.timeout(8000)
  7. non-2xx, timeout, network error, >32 KiB, non-JSON or zod failure
       -> 503 AI_UNAVAILABLE "…no prediction was substituted." (no upstream detail)
  8. identityResponseSchema / riskResponseSchema (strict + cross-field refinements) -> JSON 200
FastAPI ai-service/app/main.py (4096-byte body limit, strict pydantic, 422 without echoing input)
```

**Identity.** The request is `IdentityRequest`: dataset, name?, mobile?, simulated_abha?,
date_of_birth?, gender?, city?, with at least one of name/mobile/ABHA. The response
(`IdentityResponse`):
- `candidates[≤5]`: reference, display_name, similarity_score, matched/missing/conflicting fields,
  explanation, ambiguous.
- `ambiguous`, `low_confidence`.
- `confirmation_assessment`: status, assessed_candidate_reference, supporting_identifiers,
  review_reasons, policy_version, and the literals `identity_verified:false`,
  `human_confirmation_required:true`, `access_authorized:false`, plus note.
- Top level: `human_confirmation_required:true`, `access_authorized:false`, `algorithm_version`,
  disclaimer.

The UI shows a "Confirmation assessment (separate from ranking)" panel, then "Candidate ranking by
similarity".

**Risk.** The request is `RiskRequest`: 8 required vitals/context fields plus an optional
`heart_rate_context`. The demo route sends fixture vitals only, never a context, so FastAPI reports
`not_provided`. The response (`RiskResponse`):
- risk_score, priority, factors, baseline_score, model_version, assessed_at;
- `input_assessment`: status, review_reasons, heart_rate_context, heart_rate_reference,
  saturated_features, fields_at_validation_limit, zero_contribution_features, model_limitations,
  and the literals `clinical_validation:'none'`, `human_clinical_assessment_required:true`,
  `access_authorized:false`, plus note;
- `access_authorized:false`, disclaimer.

The UI shows the score ("not a diagnosis or probability"), a "Synthetic urgency category" badge,
the factors, and an "Input assessment (separate from the score)" panel.

## 2. Files

**Inspected:**
- Phase 6A/6B/6C reports.
- `app/api/ai/demo/route.ts`, `services/ai/demo-service.ts`, `lib/ai-demo.ts`.
- `components/ai/EmergencyIntelligenceDemo.tsx`, `app/(dashboard)/emergency/identify/page.tsx`.
- `ai-service/app/{main,schemas,identity,confirmation,risk,risk_inputs}.py`,
  `ai-service/data/demo.json`, `ai-service/README.md`.
- Existing AI tests.

**Changed:**

| File | Change |
|---|---|
| `lib/ai-demo.ts` | Cross-field refinements (below). Factor, zero-contribution and saturated feature names are now an enum of the 8 model features. Validation-limit fields are an enum. Added `priorityForScore` (mirrors the unchanged bands 25/50/75) and `riskFeatures` |
| `components/ai/EmergencyIntelligenceDemo.tsx` | `no_input_flags` text now says "No configured input flags detected. This is not a finding that the case is safe, normal or clinically cleared; human clinical assessment is still required." Score label: "Synthetic priority score (not a diagnosis or probability)". Badge labelled "Synthetic urgency category" |
| `ai-service/README.md` | Endpoint list mentions both assessment objects. The identity and risk examples now state their assessment outputs (verified against the live code) |
| `tests/unit/ai-demo-ui.test.tsx` | Fixture completed (`no_clinical_validation`). 8 new tests driven by real FastAPI fixtures |
| **new** `ai-service/evaluation/contract_fixtures.py` | Generates real FastAPI HTTP responses (pinned timestamp only) |
| **new** `tests/fixtures/ai-fastapi-contract.json` | 6 identity and 9 risk real responses |
| **new** `ai-service/tests/test_contract_fixtures.py` | Drift check: the committed fixture must equal current API output; status coverage |
| **new** `tests/integration/ai-contract.test.ts` | 61 cross-stack tests |

**Not changed:** `ai-service/app/*` (identity ranking, confirmation policy, risk weights,
formulas, thresholds, input assessment), `data/demo.json`, `app/api/ai/demo/route.ts`,
`services/ai/demo-service.ts`, middleware, page guards.

## 3. Contract and schema consistency

- **Real FastAPI responses accepted by the production zod schemas:** all 6 identity responses
  (exact ABHA+mobile, exact mobile only, partial, ambiguous, conflict, ABHA with DOB ±1 day) and
  all 9 risk responses (4 demo cases, `resting`/`unknown`/`after_activity`, no configured flags,
  age 3). A drift test fails if FastAPI output changes without regenerating the fixture.
- **Gap found and fixed.** The strict zod checked each field but not how fields relate, so a
  contradictory upstream result could pass. The new `superRefine` rules reject:
  - Identity:
    - candidates not ordered by similarity;
    - an assessment that isn't about the top candidate;
    - an empty ranking without `no_candidates`;
    - `strongly_supported` with review reasons, without a supporting identifier, while
      ambiguous or low-confidence, or with top-candidate conflicts;
    - `human_review_required` with no reasons or with supporting identifiers.
  - Risk:
    - priority that doesn't match the score band;
    - a feature listed both as a factor and as a zero contribution;
    - `no_input_flags` with reasons, or `input_review_recommended` without reasons;
    - heart-rate context not reported by exactly its matching reason (`resting` has none), which
      catches a missing context being silently cleared or replaced with `resting`;
    - saturation or validation-limit lists that disagree with their flags;
    - `synthetic_formula_labels` or `no_clinical_validation` missing from the disclosed
      limitations.
- Upstream timestamps use `Z` (`2026-11-01T00:00:00Z`), which zod `datetime()` accepts.
- Request side: `demoRequestSchema.strict()` rejects any client-supplied `identity_verified`,
  `access_authorized`, `clinical_validation` or `heart_rate_context` (400, FastAPI not called).
  The browser cannot send vitals or identity values, only a fixture id and field names.

## 4. Safety-language and authorization checks

| Check | Evidence | Result |
|---|---|---|
| Ranking vs confirmation shown separately | separate region + ranking heading (UI tests with real fixtures); candidates carry no status | PASS |
| `strongly_supported` never shown as verified | UI text "Strong identifier support for SYN-P004 (Simulated ID, Non-dialable mobile) — not identity verification."; no "verified identity" text; forged `identity_verified:true` → 503 at the route and rejected in the browser | PASS |
| `no_input_flags` not shown as safe or cleared | exact new text asserted | PASS |
| Missing, unknown or after-activity context shown accurately | "Heart-rate context: not provided / unknown / after activity (not used in the score)" plus reason, asserted per fixture | PASS |
| Score not shown as diagnosis or probability | score label; UI and README disclaimers; a `probability` field from upstream → rejected | PASS |
| Forged clinical validation or authorization | `clinical_validation:'validated'`, `access_authorized:true` (top level and in the assessment), `human_clinical_assessment_required:false` → 503 | PASS |
| No authorization bypass | route queries only `users_profile`; no `rpc`, records, consent or emergency calls even for a CRITICAL score or strongly-supported identity (emergency_personnel test); only loopback `/api/v1/*` fetched; 401/403 tests unchanged | PASS |
| Credentials and internal errors kept out | timeout, ECONNREFUSED, upstream 503 detail and HTML stack all map to the same generic 503; no host, port or detail in the body; `no-store` | PASS |
| No external data transfer | loopback-only URL enforced (existing tests); payload built from synthetic fixtures | PASS |
| Loading and error states | busy button text, alert on failure, no stale result panel (UI test) | PASS |

## 5. Commands and results

| Command | Result |
|---|---|
| `npx jest --runInBand tests/integration/ai-contract.test.ts` | **61 passed** |
| `npx jest --runInBand tests/unit/ai-demo-ui.test.tsx tests/integration/ai-contract.test.ts tests/integration/ai-demo-api.test.ts tests/unit/ai-demo-page-auth.test.tsx` | **132 passed**, 4 suites |
| `ai-service: python -m pytest -q -p no:cacheprovider --basetemp=<scratchpad>` | **177 passed** (175 + 2 contract-drift tests) |
| `python -m evaluation.contract_fixtures` | wrote `tests/fixtures/ai-fastapi-contract.json` |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | exit 0 |
| `npx jest --runInBand` (full) | 572 passed, **14 failed**, 586 total (25/27 suites) |

**Supabase-dependent failures, reported separately.** All 14 are in
`tests/integration/supabase-auth-flow.test.ts` and
`tests/integration/outbox-postgres-persistence.test.ts`. Local Supabase at `127.0.0.1:44321`
returned health 000 because the Docker engine was not running. They are unrelated to the AI
changes. Docker was not started.

## 6. Browser walkthrough

**NOT RUN.** At check time nothing was listening on `localhost:3000` (Next.js), `127.0.0.1:8000`
(FastAPI) or `127.0.0.1:44321` (Supabase, needed for sign-in). This phase did not allow starting
services. The jsdom UI tests render the real FastAPI fixtures instead.

## 7. Remaining issues and risks

1. `lib/ai-demo.ts` mirrors the FastAPI enums and the priority bands. The contract fixture and
   drift test catch divergence, but only when the fixture is regenerated and both suites run.
2. The demo never sends `heart_rate_context`, so the live UI always shows `not_provided`. The other
   contexts are exercised through FastAPI fixtures and tests only.
3. The browser walkthrough and the Supabase-dependent suites still need a run with services up.
4. `ai-service` plain `pytest -q` still needs `--basetemp` in this sandbox (known since Phase 5.8).

## 8. Confirmations

- **Identity ranking and risk calculations are unchanged.** No `ai-service/app/*` file was edited
  in 6D. `identity.py`/`confirmation.py` md5 are identical to Phase 6B, and `data/demo.json` is
  unchanged. Contract fixture scores equal the 6C baseline (demo 5.00 / 31.71 / 92.17 / 17.29),
  and the 6B ranking-hash and 6C baseline tests pass.
- **No database, blockchain or Pinata state was altered.** No Supabase, Besu or IPFS calls. No
  Docker start/stop. No users or permissions changed.
- **Git:** branch `dev/besu-phase2-verification`, HEAD `8e45870`, **0 staged**. New `git status`
  lines: `?? tests/fixtures/` and `?? tests/integration/ai-contract.test.ts`. Other edits are in
  already-untracked files. No stash, reset, clean, commit or push.

Phase 6D stops here. Phase 6E was not started.
