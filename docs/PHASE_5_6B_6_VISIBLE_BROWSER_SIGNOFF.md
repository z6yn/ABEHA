# Phase 5.6B-6 — Visible-browser sign-off and preservation checks

29 October 2026, Asia/Calcutta. Project: `D:\ABEHA`.
Branch `dev/besu-phase2-verification`; HEAD
`8e45870cc009784408efc6188423047813d8cbbd`. No commit or push.

## Summary and sign-off status

**Qualified sign-off for the existing doctor, hospital-staff and administrator
synthetic demonstration. Full four-role sign-off remains incomplete.**

Visible Edge checks passed for the three available authorized roles, patient and
anonymous denials, live identity/risk rendering, and medical-record/emergency
access boundaries. The interrupted delayed-error and recovery checks are now
complete. Final database, volume, gateway, network and relay preservation checks
match prior evidence.

**Emergency-personnel browser access: NOT TESTABLE — no existing account/profile.**
No account or profile was created and no role changed. Its automated policy
tests are not substituted for the missing browser check.

The error-display checks used the existing browser-local simulation mechanism.
They do not constitute a newly executed live upstream-service timeout test.
No services were restarted, stopped, reconfigured or replaced during Phase 5.6B-6
or this completion task. No application source change was needed.

## Role/access matrix

These are visible-browser observations from the interrupted Phase 5.6B-6 session,
carried forward as requested. The same existing visible session was inspected
and used for the completion checks below. PASS for a denial means the required
restriction was observed.

- **Doctor — PASS:** existing synthetic account signed in; protected AI page
  loaded; identity matching and risk explanations rendered; authorized API
  requests returned 200. Exact fixture match scored 100%; ambiguous-case risk
  scored 92.17 / critical, with eight contributing factors. Both reported
  `access_authorized=false`.
- **Hospital staff — PASS:** existing synthetic account signed in; AI page
  loaded; identity result `SYN-P003` at 75.7% and risk 31.71 / moderate rendered
  with six factors; direct API request returned 200 with access unauthorized.
- **Administrator — PASS:** existing synthetic account signed in; AI page
  loaded; the same partial-case identity/risk results rendered; direct API
  request returned 200 with access unauthorized.
- **Emergency personnel — NOT TESTABLE:** sign-in, page navigation, identity,
  risk rendering and direct API access could not be checked for this role.
  Current stored profiles contain zero emergency-personnel accounts. No result
  for another role is treated as evidence for this role.
- **Patient denial — PASS:** existing synthetic patient signed in, but AI page
  redirected to `/unauthorized`. Direct identity and risk API calls each returned
  403 / `FORBIDDEN`.
- **Anonymous denial — PASS:** protected page redirected to `/login`. Direct
  identity and risk requests each returned middleware 307 redirects to `/login`.
  The handler's separately tested unauthenticated 401 is not described as this
  visible session's live HTTP result.

No failed role checks were observed among those executed. The missing
emergency-personnel check remains an explicit limitation, not a PASS.

## Visible Edge evidence

Installed Microsoft Edge **156.0.4314.50** ran with **`headless: false`**.
Playwright controlled visible browser windows; rendered screenshots were
inspected. This is visible-browser automation, not a human-performed manual test.
The native Computer Use helper remained unavailable; its pipe connection failed.

On resumption, the existing browser was connected, its doctor page remained at
`http://localhost:3000/emergency/identify`, and the existing error alert was
present. Browser window ID **355058886** was confirmed through
`Browser.getWindowForTarget`; the window was brought forward and maximized for
the completion check. No new sign-in, account or role was required on resumption.
The visible doctor page remains available after verification.

Existing browser routing restricts the demonstration to loopback hosts. No
remote Supabase fallback was used. Credentials, cookies and secret environment
values were not logged or included in screenshots/reports.

Evidence files under `scratch/phase5_6b6/`:

- `doctor-identity.png`, `doctor-risk.png`, `doctor-explanations.png`.
- `hospital_staff-results.png`, `admin-results.png`.
- `patient-denied.png`, `anonymous-login.png`.
- `unavailable-simulated.png`, `timeout-loading-simulated.png`.
- `timeout-error-completed.png`, `recovery-real-service.png`.
- `visible-verification-results.json`: non-secret role, error and recovery results.

These screenshots show synthetic demonstration content only. Prototype and
non-clinical disclaimers, ranked candidates, scores and explanatory factors were
visible. None of the successful model outputs were manufactured UI predictions.

## Unavailable, delayed-error and recovery results

**Unavailable-service display — PASS under simulation.** The original visible
session used a one-request browser interception returning the application's
existing sanitized 503 / `AI_UNAVAILABLE` error shape. The UI displayed:

> Local AI service unavailable or returned an invalid result. Start FastAPI and
> retry; no prediction was substituted.

No risk score was shown and the retry button was enabled. This was a controlled
browser response, not evidence that FastAPI had stopped.

**Delayed-error display — PASS under the existing simulation.** On resumption,
the earlier delayed request had reached the expected error state. That state was
inspected, then the same established mechanism was repeated once:

1. Removed the prior page-level AI interception using the existing Playwright
   `unroute` control.
2. Registered a one-request `page.route('**/api/ai/demo', ..., { times: 1 })`
   response with the existing 8,200 ms delay and the existing 503 error shape.
3. Clicked the normal risk-assessment button in visible Edge.
4. Observed the disabled `Assessing synthetic case…` button and no stale score.
5. Observed HTTP 503 after **8,421 ms**, the explicit error, no risk score, and an
   enabled retry button.
6. Removed the interception in a `finally` block. Only the existing local-only
   browser network guard remained.

This reuses the interrupted session's browser test control. It did not introduce
an application failure-injection feature, modify code/configuration, or stop a
service. The UI has no new simulation toggle.

**Live backend timeout — NOT TESTABLE in this constrained run:** the backend's
real `AbortSignal.timeout(8000)` path was not forced while all services remained
untouched. The delayed browser 503 verifies waiting/error presentation, not that
server-side timer. The earlier real backend timeout result in Phase 5.6B-4 is
historical evidence only and is not claimed as rerun here.

**Normal-service recovery — PASS, real response.** After removing the page
interception, a fresh button submission returned HTTP **200** from the normal
Next.js/local FastAPI path:

```text
risk_score: 5
priority: low
model_version: synthetic-linear-v1-seed42
assessed_at: 2026-10-28T18:43:39.188220Z
access_authorized: false
```

The score and LOW priority rendered, the alert count became zero, and retry
remained enabled. The timestamp is the API's original UTC value; the local
verification date is 29 October. The real response was not fulfilled by the
simulation handler. FastAPI health remained ready throughout.

## AI output and emergency-access boundaries

**PASS:** a 100% synthetic identity score and 92.17 critical risk score did not
grant medical-record access in the original visible check. The doctor session's
request for the known seeded synthetic record returned **404**, and an emergency
request returned **503** while the feature was disabled.

Both checks were repeated on the delayed-error and recovered-success paths:

- After simulated failure: record download **404**, emergency request **503**.
- After real recovery: record download **404**, emergency request **503**.
- Recovered model response explicitly retained `access_authorized=false`.

Both existing development flags remain **false**:
`ENABLE_EMERGENCY_ACCESS` and `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS`.
No authorization policy, account permission or medical-record code changed.
No medical document was disclosed, no Pinata operation was initiated and no
blockchain transaction was sent.

## Current service state and preservation

Initial inspection found the gateway and relay running, with the existing five
Supabase services. Final health checks returned:

- Next.js `/login`: **HTTP 200**.
- Local Supabase `/auth/v1/health`: **HTTP 200**.
- FastAPI `/health`: ready, `synthetic_only=true`, identity/risk ready.

One initial four-second Next.js probe timed out (curl **28**, HTTP 000). The
existing server remained running. A bounded retry returned HTTP **200** in
**1.392 seconds**, exit 0; the final check also returned 200. No cause is asserted
for that isolated slow probe and no restart was used to resolve it.

**Relay binding/forwarding — PASS.** Actual configuration and active mapping:

```text
Name: abeha-supabase-api-proxy
ID: 58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b
StartedAt: 2026-10-28T18:05:24.320109305Z
State: running
Entrypoint: socat
Command: TCP4-LISTEN:8000,fork,reuseaddr TCP4:kong:8000
Only host publication: 127.0.0.1:44321 -> 8000/tcp
Existing network: supabase_network_ABEHA
Relay network endpoint: 848698b60423735fb9b91b3b2d34a1023a5caf522668be7a3fef8b0c3ba95bb0
```

The inspected gateway retains aliases `kong` and `api.supabase.internal` on that
network. The relay uses the alias, not a container IP. Its identity matches the
Phase 5.6B-4/B-5 reports; its start time matched before/after this completion.

**Database, gateway, volume and network preservation — PASS.** Current checks
before and after completion match the Phase 5.6B-4/B-5 evidence:

```text
Database: supabase_db_ABEHA
ID: 42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115
StartedAt: 2026-10-28T14:52:14.150403323Z
Volume: supabase_db_ABEHA
Destination: /var/lib/postgresql/data
Source: /var/lib/docker/volumes/supabase_db_ABEHA/_data
Volume CreatedAt: 2026-10-26T14:44:27Z

Gateway: supabase_kong_ABEHA
ID: 0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582
StartedAt: 2026-10-28T15:03:08.823780707Z
Gateway network endpoint: dbb7c09d64a8202bed75fb920350bca359f6eac053fc31c21f9395498931da22

Network: supabase_network_ABEHA
ID: 91bc3baf4912ab4501a13983e9c5b9c160276b4af13624932b744c4d9ce12ada
Driver: bridge
```

Read-only SQL returned migrations **001, 002, 003, 004, 005**. Existing profile
counts remained patient 2, doctor 3, hospital_staff 1, admin 1; no emergency role
was present. Audit outbox and blockchain transaction row counts remained **0**.
These checks confirm preservation of the recorded identities and selected
database state. They are not a byte-for-byte database comparison: ordinary
synthetic sign-in/session activity occurred during browser verification.

The relay remains running and must be removed **before any later CLI-managed
gateway or stack replacement**. It was not removed during this task.

## Automated results carried forward, not rerun

From Phase 5.6B-5, unchanged application code:

- Full application suite: **454 passed, 0 failed, 23 suites; exit 0**.
- Python suite: **55 passed; exit 0**, one existing TestClient deprecation warning.
- Type-check: **exit 0**.
- Lint: **exit 0**, three existing warnings.
- Production build: **exit 0**.

The stored B-5 Jest JSON was read and confirms its reported 454/23 totals.
**No test, lint, type-check or build command was rerun in this completion task.**
Those results are separate from the visible-browser and live endpoint checks.

## Commands and browser controls used

PowerShell in `D:\ABEHA`, read-only inspection (credentials omitted):

```powershell
Get-Content docs/PHASE_5_6B_5_AUTHORIZATION_FIX.md
git log -1 --oneline
$dockerExe = 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'
& $dockerExe ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
& $dockerExe inspect abeha-supabase-api-proxy --format 'ID={{.Id}} Started={{.State.StartedAt}} State={{.State.Status}} Entrypoint={{json .Config.Entrypoint}} Cmd={{json .Config.Cmd}} Networks={{json .NetworkSettings.Networks}} Bindings={{json .HostConfig.PortBindings}} Active={{json .NetworkSettings.Ports}}'
& $dockerExe inspect supabase_db_ABEHA --format 'ID={{.Id}} Started={{.State.StartedAt}} Mounts={{json .Mounts}}'
& $dockerExe inspect supabase_kong_ABEHA --format 'ID={{.Id}} Started={{.State.StartedAt}} Networks={{json .NetworkSettings.Networks}}'
& $dockerExe network inspect supabase_network_ABEHA --format 'ID={{.Id}} Name={{.Name}} Driver={{.Driver}}'
& $dockerExe volume inspect supabase_db_ABEHA --format 'Name={{.Name}} Created={{.CreatedAt}} Mountpoint={{.Mountpoint}}'
& $dockerExe exec supabase_db_ABEHA psql -U postgres -d postgres -At -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version; SELECT role,count(*) FROM public.users_profile GROUP BY role ORDER BY role; SELECT count(*) FROM blockchain_audit_outbox; SELECT count(*) FROM blockchain_transactions;'
curl.exe --max-time 4 -sS -o NUL -w 'Auth HTTP %{http_code}\n' http://127.0.0.1:44321/auth/v1/health
curl.exe --max-time 4 -sS -o NUL -w 'Next HTTP %{http_code}\n' http://localhost:3000/login
# Bounded retry after that probe timed out:
curl.exe --max-time 15 -sS -o NUL -w 'Next login HTTP %{http_code}, total %{time_total}s\n' http://localhost:3000/login
curl.exe --max-time 4 -sS http://127.0.0.1:8000/health
```

Only allowlisted URL/flag names were read from the existing development env.
No environment file was written. Existing Next.js terminal output was inspected
without sending input or stopping the process.

Browser controls reused from the interrupted session, shown without credentials:

```javascript
await visiblePage.bringToFront();
await visibleCDP.send('Browser.getWindowForTarget');
await visiblePage.unroute('**/api/ai/demo');
try {
  await visiblePage.route('**/api/ai/demo', async route => {
    await new Promise(resolve => setTimeout(resolve, 8200));
    await route.fulfill({
      status: 503, contentType: 'application/json',
      body: JSON.stringify({ error: {
        code: 'AI_UNAVAILABLE', message: visibleErrorMessage
      } })
    });
  }, { times: 1 });
  // Click the existing risk button, inspect waiting/error state, save screenshot.
} finally {
  await visiblePage.unroute('**/api/ai/demo');
}
// Click again after removal and inspect the real HTTP 200/result.
```

Access checks used the existing doctor browser session to request only:
`/api/records/44444444-4444-4444-a444-000000000001/download` (denied) and
`POST /api/emergency/request` with `{}` (disabled). No medical file was retrieved.

## Changes and remaining limitations

Written: this report, non-secret verification JSON, and the completed error/recovery
screenshots. Earlier screenshots and uncommitted project work were retained.
No application code, account, permission, environment or service configuration
changed. No reset, migration, prune, service lifecycle command, remote Supabase
change, Pinata upload, blockchain transaction/deployment, emergency enablement,
commit or push occurred.

The remaining browser-role limitation is exactly **NOT TESTABLE — no existing
emergency-personnel account/profile**. Full four-role sign-off must remain open
until an authorized existing account is available and its visible check is
performed. This task does not create one, infer its behavior, or begin storage
integration. The live upstream timeout remains historical coverage rather than
a forced backend failure in this non-disruptive completion run.
