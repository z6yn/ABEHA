# Phase 5.6B-5 — Synthetic AI page authorization correction

28 October 2026. Project `D:\ABEHA`, branch `dev/besu-phase2-verification`,
HEAD `8e45870cc009784408efc6188423047813d8cbbd`. No commit or push.

## Intended policy and evidence

The synthetic AI demonstration is available to verified stored profile roles
**doctor, hospital_staff, emergency_personnel, and admin**. Patients, unknown
roles and unauthenticated users are denied. This permission covers only the
fixture-based demonstration and never grants access to medical records or
emergency operations.

This policy was established from requirements and documentation, rather than
assuming that the existing API permission was correct:

- `PRODUCT_SPEC.md`, Users/Doctor: explicitly permits viewing AI risk assessment;
  hospital staff manage intake and emergency personnel use AI identity matching.
- The original Phase 5.6A request called for a synthetic demonstration for
  authorized hospital/emergency users, with no record disclosure or
  authorization bypass.
- `ai-service/README.md`, Authorized presentation workflow, and
  `docs/PHASE_5_6A_IMPLEMENTATION_REPORT.md`, section 5, explicitly identify
  doctor, hospital-staff, emergency-personnel and administrator accounts for
  this combined synthetic demonstration.
- `ARCHITECTURE.md` retains separate patient-data authorization boundaries for
  clinicians and restricted emergency access. The synthetic demo does not query
  patient records and is not a replacement for those boundaries.

The product specification explicitly names doctor risk assessment; the four-role
combined fixture-demo policy comes from the narrower Phase 5.6A documentation.
This change does not infer permission for real patient identity searches or
disclosure from the synthetic-demo permission.

## Root cause and correction

The server page already called `requireRole(AI_DEMO_ROLES)`, and the API
independently verified Supabase `getUser()` and the stored profile against that
same list. Middleware intercepted the page earlier using its `/emergency`
prefix rule, which permits only emergency personnel/admin. Doctors and staff
therefore never reached the page's intended guard.

`middleware.ts` now uses the existing shared `AI_DEMO_ROLES` list for the **exact
`/emergency/identify` path**. All other paths retain their existing role rules.
The AI page's middleware check requires an available stored role profile and
fails closed on a profile lookup error; it does not use user metadata as a
substitute for that role. Unauthenticated requests still redirect to `/login`.
Unauthorized roles redirect to `/unauthorized`.

Other emergency pages, including `/emergency/access` and `/emergency/history`,
retain their emergency-personnel/admin restrictions. Child paths and similarly
named paths do not inherit the exception. Medical record permissions, session
cookie handling, public login routes, and login/profile recovery behavior on
other routes were not changed. Earlier uncommitted middleware changes were
preserved.

The API permission was retained after policy review. It continues to enforce
authentication and role checks itself, including requests made directly without
visiting the page. No API handler or server-page source change was necessary.

## Files changed in this phase

1. `middleware.ts`: exact AI-page policy exception and fail-closed role lookup.
2. `tests/unit/ai-demo-page-auth.test.tsx`: **17 new tests**, executing the real
   middleware and server page/`requireRole` with mocked Supabase boundaries.
3. `tests/integration/ai-demo-api.test.ts`: **6 additional tests**, directly
   invoking the API handler without middleware.
4. `ai-service/README.md`: documented exact-path role policy and separate
   emergency/record authorization.
5. This report.

Generated evidence: `scratch/phase5_6b5-jest-results.json` and
`scratch/phase5_6b5-jest-output.log`. No dependency or environment file edits.
Existing unrelated uncommitted work was preserved.

## Regression coverage

Page/middleware tests cover all four permitted roles; patient and unknown-role
denials; unauthenticated redirects; missing profiles even when metadata claims
doctor; failed profile lookups; doctor denial on sibling/child/lookalike
emergency paths; staff denial on emergency access; and preservation of admin/
emergency-personnel access to the existing emergency route.

New direct API tests cover identity requests for each permitted role, missing
stored profiles, and failed verified-user checks. Existing direct API tests
already cover all four risk-role permissions, patient/unknown-role denials,
unauthenticated requests, profile errors, invalid input, unsafe upstream access
claims, and no patient/record table queries. These remain independent of the
middleware/page checks.

## Actual test and build results

From `D:\ABEHA`:

```powershell
npm test -- --runInBand tests/unit/ai-demo-page-auth.test.tsx tests/integration/ai-demo-api.test.ts tests/unit/ai-demo-ui.test.tsx
```

**53 passed, 0 failed, 3 suites; exit 0.** The page suite has 17 tests, API suite
32 tests, and existing UI suite 4 tests.

```powershell
npm test -- --runInBand --json --outputFile=scratch/phase5_6b5-jest-results.json *> scratch/phase5_6b5-jest-output.log
```

**Full application suite: 454 passed, 0 failed, 0 pending; 23 suites passed,
0 failed; exit 0.** Includes the local Supabase integration suites.

```powershell
npm run type-check
npm run lint
npm run build
```

All three completed with **exit 0**. Build compiled and generated **44/44** pages.
Lint/build retained three pre-existing warnings: two unused identifiers in
`RecordUploadForm.tsx` and the image warning in `avatar.tsx`. No suppression or
unrelated fixes were made. Next development was temporarily stopped to avoid
sharing `.next` output with the production build, then restored using `npm run
dev`. The production build loaded existing `.env.local`; it is compiler evidence,
not the local demonstration runtime. Local browser verification used development
and its existing `.env.development.local` override.

From `D:\ABEHA\ai-service`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

**55 passed, exit 0**, with the existing Starlette TestClient deprecation warning.

## Actual browser verification

Installed Edge **156.0.4314.50** was driven through Playwright in **headless mode**
with fresh contexts and loopback-only network routing for signed-in checks.
Native Windows UI automation remained unavailable because its helper pipe could
not be connected. No visible-window walkthrough is claimed. Existing synthetic
accounts were used; credentials and session tokens were not printed.

- **Doctor:** real sign-in succeeded; `/emergency/identify` loaded. Clicking the
  identity button returned HTTP **200**, **100%** fixture similarity and
  `access_authorized=false`. Selecting the ambiguous case and clicking risk
  returned HTTP **200**, **92.17 / critical**, and `access_authorized=false`.
  The results were rendered in the UI.
- With that same doctor session, synthetic record download returned **404**;
  emergency request returned **503** while disabled; `/emergency/access`
  redirected to `/unauthorized`. High AI output did not grant access.
- **Administrator:** real sign-in succeeded; the AI page loaded and direct risk
  API returned **200**, `access_authorized=false`.
- **Hospital staff:** real sign-in succeeded; the AI page loaded and direct risk
  API returned **200**, `access_authorized=false`.
- **Patient:** real sign-in succeeded, AI page redirected to `/unauthorized`,
  direct AI API returned **403 FORBIDDEN**.
- **Anonymous:** page redirected to `/login`; direct API request returned
  middleware **307 -> /login**. The direct handler's **401** behavior was tested
  separately without middleware and is not confused with this live redirect.

Owned headless Edge sessions were closed after verification. Emergency-personnel
browser sign-in and unknown-role/missing-profile browser scenarios were **not**
performed: those cases are covered by the automated guard/API tests, without
creating or modifying account roles. Service-unavailable/timeout UI checks were
not repeated here; they passed in Phase 5.6B-4 and their implementation was not
changed in this phase.

## Relay and database preservation

Before and after testing, the relay remained running with the same ID:

```text
abeha-supabase-api-proxy
58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b
Configured and active binding: 127.0.0.1:44321 -> 8000/tcp only
```

Auth health remained HTTP **200**. The relay was not removed or modified.
**It must be removed before a later CLI-managed gateway/stack replacement.**

Existing identities and start times were unchanged:

```text
Database ID:
42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115
Database StartedAt: 2026-10-28T14:52:14.150403323Z
Volume: supabase_db_ABEHA -> /var/lib/postgresql/data
Volume source: /var/lib/docker/volumes/supabase_db_ABEHA/_data

Gateway ID:
0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582
Gateway StartedAt: 2026-10-28T15:03:08.823780707Z

Network ID:
91bc3baf4912ab4501a13983e9c5b9c160276b4af13624932b744c4d9ce12ada
```

Read-only SQL confirmed migration history **001–005**, original profile counts
(patient 2, doctor 3, hospital_staff 1, admin 1), and zero outbox/transaction rows
after integration fixture cleanup. Normal synthetic test fixture and auth-session
activity occurred; database contents are not claimed to be byte-identical.
The database container, volume, gateway and network were preserved.

Both emergency-enable flags were explicitly checked and remain **false**.
No remote Supabase change, migration, Pinata upload, blockchain transaction or
deployment, login workaround, existing Supabase service lifecycle change,
commit, or push occurred. No feature phase was started.
