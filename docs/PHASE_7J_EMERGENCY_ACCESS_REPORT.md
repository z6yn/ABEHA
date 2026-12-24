# Phase 7J: Emergency Access Authorization and Security Completion

- **Date:** 9 Nov 2026.
- **Branch:** `dev/besu-phase2-verification`.
- **Scope:** academic prototype. Not clinically or regulatorily certified.

> **Bottom line**
> - **The workflow is complete and enforced in the database:** authenticate → identify → document the emergency → verify the contact *or* break glass → independent authorization → scoped, expiring, read-only access → revocation and expiry → audit. **It fails closed.**
> - **No account can be authorized today.** No account has the `emergency_personnel` role, and no administrator-granted emergency permission exists. Every real attempt is **denied and recorded**.
> - **Production emergency access stays DISABLED.** `ENABLE_EMERGENCY_ACCESS=false`, and it independently blocks every grant and every record delivery.

## 1. Architecture

| Step | Where it happens | Rule |
|---|---|---|
| Authenticated actor | Next.js route (`getUser`) → database | Role is **never** taken from the browser. Every authenticated attempt reaches the database policy, so denials are persisted |
| Authorized emergency actor | `emergency_actor_is_authorized()` (migration 008) | `users_profile.role = 'emergency_personnel'` **AND** an active, unrevoked `emergency_actor_permissions` row (granted by an administrator, bound to a hospital). Doctors, admins, staff and patients are denied |
| Patient identification | `POST /api/emergency/break-glass/identify` | **Exact simulated-ABHA match only.** Exactly one match is required; none or several → 404 / 409 "human resolution required". AI similarity is never used. The request **re-resolves** the patient on the server (a client patient ID is rejected), and the database records `identity_confirmed_by` / `_at` |
| Emergency request | `rpc_emergency_v2_create_request` | Controlled reason codes (5); justification of 30–500 characters; scope of 1–3 record types; pathway `contact_verification` or `break_glass`; status **`pending`** only |
| Contact verification | Existing Phase 7H OTP plus a single-use receipt | It only sets `contact_verified_at` on contact-pathway requests. It is **not** consent, legal authority or authorization |
| Break-glass | Same request with pathway `break_glass` | Requires explicit acknowledgement that normal consent is bypassed under the emergency policy. Usable when the contact is unavailable |
| Authorization | `rpc_emergency_v2_authorize` | An independent policy decision. It re-checks the actor, requester binding, identity, reason, justification, pathway preconditions **and the production flag**. A grant is read-only, scoped, and lasts **30 minutes** (bounded to 5–60), with `post_event_review_required = true`. Every denial sets status `rejected` and is persisted |
| Record access | `GET /api/emergency/break-glass/{id}/records/{recordId}` → `rpc_emergency_v2_access_record` → 004 `rpc_access_emergency_record` | Every request is checked in the database: holder, permission still valid, grant active, not expired or revoked, record belongs to the patient, record in scope. It writes `access_logs` (`emergency`) and stages a **pending** outbox job. The file is then decrypted on the server through the existing envelope pipeline. CIDs and keys never reach the browser; responses are `no-store` |
| Revocation | `rpc_emergency_v2_revoke` → 004 close | The grant holder or an administrator, with a reason (10+ characters). Records `closed_at`, `closed_by`, `closure_reason`. Later access is denied |
| Expiry | `rpc_emergency_v2_expire_sweep` and per-request checks | Expired grants are denied immediately and never silently extended. The sweep marks them `expired` and records `grant_expired` |

## 2. Existing vs new

| Existing (kept) | New in 7J |
|---|---|
| 004 request / authorize (two-person) / access / close / expiry RPCs, `emergency_requests` and its RLS | Migration **008** (additive): `emergency_actor_permissions`, `emergency_access_audit` (append-only), 12 columns added to `emergency_requests`, v2 RPCs that are **service_role only** |
| Phase 7H OTP: dev-only fixed code, flag, 5-minute challenge, 5 attempts, single use, session and patient binding, constant-time comparison, a 2-minute single-use receipt, fail-closed persistence | OTP routes also write `contact_otp_challenge_created`, `_verified` and `_rejected` emergency audit rows (fail closed). The OTP rules are unchanged |
| Synthetic simulation (`/simulate-access`), demonstration events (7H) | Unchanged and still labelled synthetic |
| Legacy `/api/emergency/*` routes (503 while the flag is off) | New `/api/emergency/break-glass/*` routes; page `/emergency/break-glass`; admin audit **section 5** |

## 3. Actor authentication and role evidence

- **Roles in the database:** the `user_role` enum includes `emergency_personnel`, but **no account has it**. Counts: patient 3, doctor 3, hospital_staff 1, admin 1.
- **Permissions:** `emergency_actor_permissions` has **0 rows**.
- **No changes to accounts:** no account was created and no role was changed. Granting a permission is a future, separately approved administrator action; no grant API was built.
- **Users profile:** `users_profile` has no active/disabled flag. "Actor disabled" is therefore modelled by the permission row (`active = false` or `revoked_at`).

**Prerequisites before break-glass can work for a real user:**
1. An `emergency_personnel` account, created by an administrator in a separately approved change.
2. An administrator-granted row in `emergency_actor_permissions`.
3. `ENABLE_EMERGENCY_ACCESS=true`, only after review.

## 4. OTP verification vs authorization

- **OTP verification** proves only access to the registered synthetic contact channel. The verify response always carries `access_authorized: false`. The UI says "Verification successful … not authorization".
- **What the receipt does:** consumed in the request route, it only sets a boolean (`p_contact_verified`). The database never sees the receipt or the code.
- **Authorization** is a separate RPC with its own checks. A contact OTP alone has never produced a grant:
  - Jest test: a contact pathway without a receipt is rejected.
  - SQL test 8: a contact pathway that wasn't verified is denied.
  - SQL test 13: authorization is denied while the flag is off.
- **No real messages:** no SMS provider is involved. "Code delivery is simulated" is shown.

## 5. Break-glass status and policy prerequisites

- **Implemented and enforced in the database:**
  - mandatory reason code and justification;
  - explicit consent-bypass acknowledgement;
  - the actor must be the requester and remain authorized;
  - independent decision;
  - read-only, scoped, 30-minute grant;
  - `break_glass_invoked` audit event;
  - post-event review flag.
- **Not usable today:** the prerequisites in section 3 aren't met, and the production flag is off.
- **Never inputs to authorization:** AI risk scores and identity similarity.

## 6. Record scopes and grant expiry

- **Scope:** 1–3 explicit record types, never "all records". Each record request is re-checked against that scope.
- **Grant lifetime:** 30 minutes by default, bounded to 5–60.
- **Expiry is enforced on every access** (`grant_not_active_or_expired`) and by the sweep.

## 7. Revocation behaviour

- **Who and what is recorded:** the holder or an administrator, with a reason. The database records `closed_at`, `closed_by` and `closure_reason`, sets status `expired`, and writes a `grant_revoked` audit row.
- **Afterwards:** every record request is denied (`grant_revoked`).
- **Denied attempts are audited too:** a revocation by a non-holder is denied and recorded.

## 8. Audit behaviour

**Distinct stores, each labelled:**

| Store | What it holds |
|---|---|
| `access_logs` | Successful record access |
| `emergency_access_audit` (new) | Emergency workflow records, append-only. RLS: admins see all, actors see their own. No client writes |
| `blockchain_audit_outbox` | *Pending* jobs |
| `blockchain_transactions` | Confirmed Besu events only |
| `synthetic_demo_events` | Demonstration events |

**Audit event types recorded:**
- `request_created`, `request_denied`
- `contact_otp_challenge_created`, `contact_otp_verified`, `contact_otp_rejected`
- `authorization_granted`, `authorization_denied`, `break_glass_invoked`
- `record_accessed`, `record_access_denied`
- `grant_revoked`, `grant_expired`

**Fields per row:** actor, patient, request, reason code, scope, outcome, detail and timestamp.

**Never stored:** OTP values, receipts, contact details, record content, CIDs or keys. SQL test 32 checks that no audit detail contains a six-digit code or key material.

**Notifications:** none were added, because no real notification subsystem exists.

**No false blockchain confirmation.** Record access only stages a **pending** outbox job; SQL test 31 confirms no new blockchain transaction. No Besu transaction was made and no contract was changed.

## 9. Migration and backup evidence

- **Before:**
  - **Target:** the local Docker container `supabase_db_ABEHA` (volume `supabase_db_ABEHA`, port 54322). Hosted Supabase was not touched.
  - **History:** 001–007.
  - **Backups:** `abeha-pre-008-data.dump` (48 KB) and `abeha-pre-008-schema.sql` (456 KB), saved outside the repository in the session scratchpad.
  - **Grants before and after** were recorded there too.
- **Dry run:** the migration and all 37 SQL tests were run in one session ending in `ROLLBACK`, and confirmed to leave no trace. They passed after one fix to the test data (a `::user_role` cast).
- **Self-review fix before applying:** the server-only check originally used `current_user`, which is always the owner inside a `SECURITY DEFINER` function, so it would have passed for any caller. It now checks the JWT role or `session_user`. `EXECUTE` grants to `service_role` only remain the primary barrier.
- **Applied** with `psql --single-transaction`, then history updated to **001–008**. RLS is enabled on both new tables. There are no grants to `anon` or `PUBLIC`.
- **Security fix to an existing problem.** Before 008, any signed-in user could execute the 004 emergency RPCs **directly through the Supabase API**, with no database-level feature gate, bypassing the app's disabled flag. Migration 008 revokes direct `authenticated` execution of all five 004 RPCs; `service_role` keeps them, and the v2 RPCs delegate to them.
  - Consequence: the existing `supabase/tests/database_integration_test.sql` calls them as `authenticated`. It now runs with a **temporary in-transaction grant** that its own `ROLLBACK` reverts. Result: **50/50 PASS**, unchanged.

## 10. Tests and exact results

| Run | Result | Log |
|---|---|---|
| **SQL, migration 008** (local Postgres, rolled back; temporary synthetic test actors created inside the transaction, following the existing harness pattern) | **37/37 PASS** | `docs/evidence/test-results/phase7j-sql-migration-008.txt` |
| SQL, existing integration harness after 008 (temporary in-transaction grant, rolled back) | **50/50 PASS** | `phase7j-sql-existing-harness.txt` |
| Focused Jest `phase7j-break-glass` | 22/22 | (in the full run) |
| **Full Jest** (safe subset, sequential) | **36/36 suites, 723/723 tests** | `phase7j-jest-safe.txt` |
| **Full Python** (preservation; no AI changes) | **243 passed** | `phase7j-ai-service-pytest.txt` |
| `tsc --noEmit` | 0 errors | `phase7j-typecheck-lint.txt` |
| `npm run lint` | 0 errors; the same 3 pre-existing warnings | `phase7j-typecheck-lint.txt` |

**SQL coverage:**
- **Actors:** ordinary doctor, admin, emergency role without permission, disabled permission.
- **Request validation:** missing reason, short justification, over-broad scope, unverified contact, unconfirmed identity, tampered patient ID. All 10 denials persisted.
- **Authorization:** a valid request stays pending; flag off → denied and rejected; another actor can't authorize; a valid grant (≤ 60 minutes, review flag, `break_glass_invoked`); replay denied.
- **Record access:** in scope (no CID or key returned), out of scope, another actor, flag off, permission withdrawn mid-grant, a different patient's record.
- **Revocation and expiry:** non-holder revocation denied; holder revocation recorded; access after revocation and after expiry denied; the sweep marks expiry and audits it.
- **OTP audit:** recorded, and an invalid event type is rejected.
- **Safety:** append-only even for privileged roles; no blockchain confirmation; no code or key leakage; browser sessions can't call v2 or 004 RPCs or write the audit; RLS for doctor (own rows) and admin (all rows).

**Jest coverage:**
- 401 on every endpoint;
- cross-origin requests rejected;
- role or patient claims in the body rejected;
- patient, doctor and admin attempts reach the database with the **session** actor ID and are denied;
- identity: one match, ambiguous, not found, malformed;
- contact receipt: valid, replayed, wrong session, wrong patient;
- schema denials;
- a created request is only pending;
- the flag is passed to the database;
- success only when the database confirms it;
- a database error returns 503, never a false success;
- record delivery: 503 while the flag is off, database denials never touch storage, a grant decrypts with no CID or key and no-store;
- revocation;
- no receipt in responses, logs or RPC arguments.

The existing OTP tests (`emergency-otp`, `phase7-emergency-simulation`) only had a `createServiceClient` stub added to their mocks; assertions are unchanged.

**Mistakes during the work, all fixed and recorded above:**
- one test-data cast error in the first SQL dry run;
- one over-broad regex in a Jest assertion, which matched the correct message "…has not been granted".

## 11. Browser walkthrough (existing synthetic accounts, real demo-login)

`scratch/phase7j_walkthrough.mjs` passed **12/12** checks. Screenshots are in `docs/evidence/screenshots/phase7j/`.

1. The emergency request page shows "Real emergency access: disabled in this deployment".
2. Alice was identified by exact simulated ABHA, with her name masked.
3. Contact verification succeeded and was shown as **not authorization**.
4. The admin's request (admin is not an emergency actor) was **denied server-side**.
5. No "Access granted" appeared anywhere.
6. The doctor's request was denied (403, `actor_not_authorized_emergency_personnel`).
7. Record delivery returned 503.
8. Existing workflows are unchanged: the legacy emergency API returns 503 and a revoked-consent record returns 404.
9. Role and patient tampering returned 400.
10. The patient was denied.
11. Admin audit section 5 ("PostgreSQL · not blockchain") shows the denials and OTP checks.
12. The on-chain section is untouched.

**Database counts before and after the walkthrough:**

| Table | Before | After |
|---|---|---|
| `access_logs` | 14 | 14 |
| `blockchain_audit_outbox` | 2 | 2 |
| `blockchain_transactions` | 2 | 2 |
| `emergency_requests` | 1 | 1 |
| `emergency_access_audit` | 0 | **5** (challenge created, OTP verified, 3 denials) |

## 12. Remaining security and operational limitations

- **No usable break-glass actor:** this needs an administrator-approved account and permission process (section 3).
- **No permission management:** there is no UI or API to grant or revoke emergency permissions; that's a future, separately reviewed feature.
- **Self-invoked break-glass:** the grant holder invokes it. Post-event review is flagged (`post_event_review_required`), but no review screen exists yet.
- **OTP limits:** a fixed development code; challenges and receipts are in memory, so a restart invalidates them; the contact list is limited to the allow-listed synthetic patient.
- **Old emergency pages:** the legacy routes (`/api/emergency/*`) and `/emergency/access` page remain. They are gated by the flag and now **cannot call the 004 RPCs as a browser session**, so they would fail closed even if the flag were enabled.
  - **Also found (not changed):** the legacy download route expects `ipfs_cid` from an RPC that deliberately omits it.
- **Untested end-to-end:** live delivery of a decrypted record under a grant was never exercised in the browser, because no authorized actor exists and the flag is off. It is covered by mocked Jest tests and by database-level SQL tests.
- **Scope:** an academic prototype with no regulatory or clinical validation.

## 13. Production emergency access

**DISABLED.** `ENABLE_EMERGENCY_ACCESS=false` and `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS=false` (unchanged). There are 0 emergency-personnel accounts and 0 emergency permissions.

## 14. Git status and changed files

- **Branch:** `dev/besu-phase2-verification`. The staged diff is empty; nothing was committed, pushed, stashed, reset or cleaned.
- **AI module hashes:** identity, risk, confirmation, input assessment, schemas, MedGemma adapter, history, history summary and queue are all **unchanged**.

**New files:**
- `supabase/migrations/008_emergency_access_authorization.sql`
- `supabase/tests/008_emergency_access_authorization_test.sql`
- `lib/break-glass.ts`
- `services/emergency/break-glass.ts`
- `app/api/emergency/break-glass/{shared.ts, identify, request, requests, [id]/authorize, [id]/revoke, [id]/records/[recordId]}`
- `app/(dashboard)/emergency/break-glass/page.tsx`
- `components/emergency/BreakGlassWorkflow.tsx`
- `tests/unit/phase7j-break-glass.test.ts`
- `scratch/phase7j_walkthrough.mjs`
- `docs/evidence/test-results/phase7j-*`
- `docs/evidence/screenshots/phase7j/*`
- this report

**Modified:**
- `app/api/emergency/contact-verification/start/route.ts` and `verify/route.ts`: emergency audit rows, fail closed.
- `app/(dashboard)/admin/audit/page.tsx`: section 5.
- `components/layout/Sidebar.tsx`: "Emergency Request" for emergency personnel.
- `tests/unit/emergency-otp.test.ts` and `tests/unit/phase7-emergency-simulation.test.ts`: mock stub only.
