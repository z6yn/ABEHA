# Phase 7K — Emergency Access Completion and Admin Management

**Date:** 2026-11-10 · **Branch:** `dev/besu-phase2-verification` (nothing staged, committed, pushed, stashed or reset)
**Scope:** academic prototype, synthetic data only. Nothing here is clinical, regulatory or production validation, and it is
not an integration with ABDM, ABHA or any government or SMS service.

> **`ENABLE_EMERGENCY_ACCESS=false`** in `.env.development.local` (checked: exactly one `ENABLE_EMERGENCY_ACCESS=false` line).
> The global switch was never turned on. Every positive emergency path was proven with rolled-back SQL fixtures or mocked
> Jest tests. No accounts, roles or permission grants were created or persisted.

---

## 1. Summary

| Area | Outcome |
|---|---|
| Admin permission management | `/admin/emergency-personnel` + `/api/admin/emergency-personnel`. Lists **only existing `emergency_personnel` accounts** and shows an empty state when there are none (there are none today). Grants are hospital-specific, pathway-specific and need a reason; revocation needs a reason. No self-grant, no cross-hospital change, no account or role changes. History is append-only. The global switch is shown read-only. |
| Emergency personnel dashboard | `/emergency/dashboard`. Shows permission status, exact simulated-ABHA identification (masked), hospital, reason, justification, scope and pathway, contact verification bound to the request, the authorization result, grant / expiry / revocation status, in-scope records, download, and audit history. The old `/emergency/break-glass` path redirects here. |
| Authorization pathways | **Contact pathway:** permitted actor + validated v2 request + OTP verified for *that* request + receipt consumed atomically *inside* the database authorization. **Break-glass:** explicit `allow_break_glass` permission + justification + recorded consent bypass + post-event review. No OTP is used, and break-glass is never inferred from the role. |
| OTP persistence | Challenges and receipts now live in PostgreSQL (`emergency_otp_challenges`, `emergency_otp_receipts`). Only keyed HMAC-SHA256 digests are stored, attempts and state survive restarts, and consumption is single-use and atomic. **Verified live across a dev-server restart.** |
| Download defect | **Fixed.** The 7J route read `ipfs_cid` from an RPC that never returned it. The new service-role RPC returns the descriptor to the server only, and delivery runs storage helper → AES-256-GCM decrypt with AAD checks → outcome audit, with generic failures. |
| Post-event review | `/admin/emergency-reviews` + `/api/admin/emergency-reviews`. Reviewers can mark reviewed, add a finding, record follow-up or flag for investigation. Reviews are append-only and the audit timeline is immutable. |
| Migration | `009_emergency_admin_otp_review.sql`: additive, backed up, dry-run, applied. History 001–009. |
| Tests | SQL 009 **57/57**, 008 **37/37**, existing harness **50/50**. Jest **801/801** (39 suites). Python **243 passed**. `tsc` clean. Lint: no new findings. |

---

## 2. Admin workflow (`/admin/emergency-personnel`)

**Page and API.** The page is admin-only: middleware `/admin`, `requireRole(['admin'])`, and the API route checks the role
before any RPC. **Every action runs with the caller's own session and never the service role.** The SECURITY DEFINER RPCs
identify the caller with `auth.uid()` (`emergency_require_admin()`), and `current_user` never appears in migration 009.
A Jest source check enforces this.

| RPC | Rules enforced in the database |
|---|---|
| `rpc_admin_list_emergency_personnel()` | Returns only users whose role is already `emergency_personnel`, with their permission row (hospital, active flag, pathways, granted / revoked times). |
| `rpc_admin_grant_emergency_permission(target, hospital, allow_contact, allow_break_glass, reason)` | Rejects self-grant ("administrators cannot grant emergency permission to themselves"). Rejects any non-`emergency_personnel` target, so doctors, staff and admins can never be promoted. Rejects an unknown hospital, no pathway selected, or a reason outside 10–300 characters. A facility-affiliated admin may only manage their own hospital. Rejects an active permission at another hospital ("revoke it first"). Writes an append-only `emergency_permission_events` row. |
| `rpc_admin_revoke_emergency_permission(target, reason)` | Reason 10–300 characters, hospital scoping, append-only event row. |

**Other admin rules:**
- **No account or role mutation anywhere.** A Jest source check forbids `auth.admin`, `createUser` and role updates in the admin layer.
- **The global switch is untouched.** It is shown read-only, and granting a permission does not enable emergency access.
- **Empty state, verified in the browser:** "No eligible emergency-personnel accounts". A live grant to a non-eligible id was rejected by the database (HTTP 400, "only existing emergency_personnel accounts are eligible").
- **Grants:** `service_role` holds EXECUTE on the admin RPCs through Supabase default privileges. This is harmless because the service role has no `auth.uid()`, so the call raises `Unauthorized`.

## 3. Emergency personnel dashboard (`/emergency/dashboard`)

**Access and identification:**
- Route policy is unchanged (`emergency_personnel`, `admin`). The doctor account is redirected away from `/emergency/dashboard` and both admin pages; verified live.
- Identification is an **exact simulated-ABHA match** only. Ambiguous matches return 409 and need manual resolution. Only a masked name is shown before authorization.
- AI similarity is never used as identity. The request route re-resolves the patient on the server, and the strict schema rejects `patient_id`, `role`, actor and receipt fields.

**Dashboard sections:** permission status (hospital, allowed pathways), request form, contact verification bound to the request, authorization, grant list (status, expiry, contact-verified flag, consent-bypass flag, review status), in-scope record list and download, revoke, and audit history.

## 4. Authorization pathways (database policy `break-glass-v2`)

`rpc_emergency_v3_create_request` → `rpc_emergency_v3_authorize`. Both run as service-role only, with the actor id taken from the session.

| Check | Contact pathway | Break-glass |
|---|---|---|
| Role `emergency_personnel` + active, unrevoked permission | ✔ | ✔ |
| Pathway flag on the permission | `allow_contact_verification` | `allow_break_glass`. Never inferred from the role (SQL test 16). |
| Hospital covered by the permission | ✔ | ✔ |
| Exact identity, reason code, justification ≥ 30 characters, scope ≤ 3 | ✔ | ✔ |
| OTP | Receipt for **this request**, actor, session and patient, consumed **last** inside the authorize transaction | **Not used.** The route sends `p_receipt_hash = null`, so OTP can never authorize break-glass. |
| Consent bypass | — | Must be acknowledged and recorded (`consent_bypass_acknowledged`) |
| `ENABLE_EMERGENCY_ACCESS` | Must be true. Currently false, so the request is denied and the receipt is **not** consumed (SQL test 35). | Same |
| Grant | Read-only, scoped, 30 minutes (bounded 5–60), revocable, `post_event_review_required` | Same |

Denials are persisted with a reason. OTP alone never authorizes anything (SQL test 34).

## 5. OTP persistence design

**Configuration (fail-closed):**
- Enabled only when **all** of these hold:
  - `NODE_ENV=development`
  - `ABEHA_DEMO_OTP_ENABLED=true`
  - a six-digit `ABEHA_DEMO_OTP_CODE` (dev-only fixed code, no default)
  - **`ABEHA_OTP_HMAC_SECRET` ≥ 32 characters**, a separate server-only secret: 64 random hex characters appended to the git-ignored `.env.development.local`, never printed, no `NEXT_PUBLIC_` variant.
- If any of these is missing, every route returns 404 before any database access.

**Digests:** only the following are stored, never the plaintext:

| Value | Stored as |
|---|---|
| Code | `HMAC(secret, "code:" + challengeId + ":" + code)` |
| Receipt | `HMAC(secret, "receipt:" + token)`; the 48-hex random token is returned to the browser once |
| Session | `HMAC(secret, "session:" + Supabase session_id)`, taken from `auth.getClaims()`. A missing session gives 401. |

**Lifetimes and limits:**
- Challenge: 5 minutes.
- Attempts: at most 5, then locked. A locked challenge rejects even the correct code.
- Receipt: 2 minutes, single use.

**Binding and atomicity:**
- Challenges and receipts are bound to actor, session, patient and, optionally, an emergency request. Request-bound challenges are only allowed for the caller's own *pending contact-pathway* request.
- A mismatch returns `not_found` without consuming an attempt.
- `rpc_otp_verify` takes `SELECT … FOR UPDATE` on the challenge row.
- `rpc_otp_consume_receipt` is a single conditional `UPDATE … WHERE consumed_at IS NULL AND expires_at > now() AND <bindings>`, so concurrent consumers cannot both succeed.

**Persistence across restarts:**
- State lives only in the database. The Jest restart test re-imports the modules and attempts carry over.
- **Live:** two wrong attempts, then the dev server was stopped and the DB showed `open | 2 attempts` with 64-hex digests. After restart the next attempts reported 2 and 1 remaining, then 429 locked. The DB then showed `locked | 5`.

**Leakage:**
- Tests assert that the code, receipt, session id and secret never appear in RPC arguments, responses or console output.
- SQL test 33 checks that no plaintext appears in the OTP tables.
- Routes never log any of these values.

**Delivery and audit:**
- **SMS:** none. No provider is integrated, nothing is sent, and the UI says "Code delivery is simulated — no SMS is sent".
- **Audit:** the database writes `contact_otp_challenge_created`, `contact_otp_verified` and `contact_otp_rejected` in the same transaction.

**Routes that use the new store:**
- The 7H synthetic simulation (`simulate-access`) now consumes receipts not bound to a request, with purpose `synthetic_simulation`.
- Contact-pathway authorization consumes receipts bound to the request, with purpose `authorize_contact_pathway`.

## 6. Download defect and fix; encryption verification

**Defect (7J):** `/api/emergency/break-glass/{id}/records/{recordId}` expected `ipfs_cid` but the v2 RPC (delegating to the
004 RPC) never returned it. A separate service-client `medical_records` lookup filled the gap, so the authorization decision
and the descriptor read were not the same statement.

**Fix:**

1. **`rpc_emergency_v3_access_record`** re-checks everything on every request: grant holder, permission still valid, active / unexpired / unrevoked, record belongs to the grant's patient, record type in scope.
   - It then delegates to the 004 RPC, which writes `access_logs` and the pending outbox job. The **004 RPCs were not re-granted to `authenticated`**; this was checked after every test run (`has_function_privilege` = false for all five).
   - It audits `record_accessed` and returns `{record, descriptor}` to the service-role caller only.
2. **`services/emergency/record-delivery.ts`** handles the result:
   - A denial returns a **generic 404 "Record not available under this emergency grant"**, and **storage is never called**.
   - A missing CID returns 404 with outcome `no_document`.
   - Otherwise it calls the existing `retrieveRecordEnvelope`, then the existing `decryptMedicalDocument`, which checks the AES-256-GCM tag and the AAD (record id, patient id, file name, MIME type, size).
   - Any storage or integrity failure returns a **generic 503**.
   - `rpc_emergency_v3_record_delivery` records `delivered`, `no_document`, `storage_unavailable` or `integrity_failure`. **Plaintext is withheld if the outcome cannot be recorded.**
3. **The route** sends no-store headers (`no-store, no-cache, must-revalidate, private`, `Pragma`, `Expires: 0`), `X-Content-Type-Options: nosniff`, a sanitized filename and a validated MIME type. The CID, key reference, gateway, Pinata token and internal errors are never returned.
4. **The new list route** `/api/emergency/break-glass/{id}/records` returns only title, type and date for in-scope records, is audited, and never includes descriptors.

**Encryption verification (no live Pinata):** Jest encrypts a synthetic PDF with the real `encryptMedicalDocument` under a random per-run test key, and only `retrieveRecordEnvelope` is mocked.

| Case | Result |
|---|---|
| Valid grant | Bytes decrypt to the original. No CID or key ref appears in the body or headers. no-store. |
| Tampered GCM tag | Generic 503, no plaintext, `integrity_failure` |
| Envelope bound to another patient (AAD mismatch) | 503 |
| Provider `storage_error` / `integrity_error` / `not_found` | 503 with no provider wording |
| Provider throwing a message containing a gateway URL | 503, URL not leaked |
| Expired / revoked / wrong patient / wrong scope / not holder / unknown record | 404 with **no retrieval call** |
| Flag off | 503 before any database or storage call |

The encryption algorithm and envelope format are unchanged.

## 7. Grant scope, expiry, revocation and post-event review

**Grants:**
- Read-only, scope of at most 3 record types, 30-minute expiry.
- `rpc_emergency_v3_expire_sweep` covers v1 and v2 grants (SQL test 48).
- Revocation goes through `rpc_emergency_v2_revoke` (holder or admin, reason ≥ 10 characters). Expired and revoked grants are denied on every call (SQL tests 46 and 47).

**Review:**
- `rpc_emergency_review_list()` uses `auth.uid()` and requires admin or hospital staff. Hospital staff see only their hospital's requests.
  - Each item shows actor, patient reference, hospital, reason and justification, pathway, contact verification, consent bypass, decision, start / expiry, closure / revocation, records accessed (from `access_logs` within the grant window), the full audit timeline, and prior reviews.
- `rpc_emergency_review_add()`: eligible reviewers are admins, or hospital staff of the request hospital, and **never the requester**. Statuses are `reviewed`, `follow_up_required` (follow-up text required) and `flagged_for_investigation`. `reviewed` sets `post_event_reviewed_at`; the action is audited as `review_recorded`.
- `emergency_reviews` has an append-only trigger, and `emergency_access_audit` stays immutable (SQL tests 54 and 55).
- The UI lists completed and denied requests only, which is an empty state today.
- The page is admin-only at the route level. The database also allows same-hospital staff as reviewers, but no staff UI route was added in this phase.

## 8. Migration and backup evidence

| Step | Evidence |
|---|---|
| Target | Local Docker `supabase_db_ABEHA` (port 54322). Hosted Supabase was not touched. Volume `supabase_db_ABEHA` preserved; containers healthy throughout. |
| History check | 001–008 present before; `009` was the next number |
| Backups (before apply) | Scratchpad `p7k/abeha-pre-009-data.dump` (50,487 B) and `p7k/abeha-pre-009-schema.sql` (484,640 B) |
| Dry run | Migration + tests inside a transaction, rolled back: 009 57/57, 008 37/37, harness 50/50 |
| Apply | Transactional; `schema_migrations` = `001…009` |
| RLS / grants | RLS on for all new tables. OTP tables have no client grants. Admin and review RPCs: `authenticated`. OTP and v3 RPCs: `service_role` only. PUBLIC and anon revoked everywhere. The superseded v2 create / authorize / access functions were revoked from `service_role` (SQL test 49). The 004 RPCs remain **not** executable by `authenticated`. |
| Never run | `supabase db reset`, `supabase stop`, `docker compose down -v`, volume prune |

**Post-phase DB state:**

| Item | Count |
|---|---|
| `emergency_actor_permissions` | 0 |
| `emergency_permission_events` | 0 |
| `emergency_reviews` | 0 |
| `emergency_otp_receipts` | 0 |
| `users_profile` with role `emergency_personnel` | 0 (8 users total, unchanged) |
| Blockchain outbox | `confirmed=2`, unchanged; no Besu transaction or contract change |

The live restart check left **one synthetic, locked OTP challenge** (digests only) and six append-only `contact_otp_*` audit rows for synthetic patient Alice. These are expected audit artifacts, not grants.

## 9. Tests

| Suite | Result | Evidence |
|---|---|---|
| SQL 009 (rolled back, synthetic temp actors) | **57 pass / 0 fail** | `docs/evidence/test-results/phase7k-sql-migration-009-final.txt` (dry run: `phase7k-sql-migration-009.txt`) |
| SQL 008 (rolled back; test 11 made transaction-scoped) | **37 / 0** | `phase7k-sql-migration-008-final.txt` |
| Existing `database_integration_test.sql` (temporary in-transaction 004 grant, rolled back) | **50 / 0** | `phase7k-sql-existing-harness-final.txt` |
| Jest (full) | **801 / 801**, 39 suites | `phase7k-jest.txt` |
| Python (`ai-service`, venv) | **243 passed** | console |
| `tsc --noEmit` | exit 0 | console |
| `next lint` | Only three pre-existing warnings, in `RecordUploadForm.tsx` and `avatar.tsx` (not touched) | console |

**What the suites cover:**

| Requirement | Where |
|---|---|
| **Admin:** non-admin denied, only emergency personnel eligible, self-grant, wrong hospital, reasons, history persists, append-only, no direct writes | SQL 1–14; Jest `phase7k-admin-review` (30) |
| **Emergency personnel:** missing permission, contact-only actor denied break-glass, wrong hospital, patient id tampering, correct hospital, ambiguous identity | SQL 15–20; Jest `phase7j-break-glass` (40) |
| **OTP:** correct, wrong, expired, 5-attempt lock, replay, wrong actor / session / patient / request, restart persistence, concurrency, no secret leakage, fail-closed without secret or session | SQL 21–37; Jest `emergency-otp` (38), `phase7-emergency-simulation` (20); live restart check |
| **Record delivery:** valid, expired, revoked, wrong patient, wrong scope, not holder, missing descriptor, invalid GCM, AAD mismatch, provider failure, no-store, real synthetic decryption, denial before any provider call | SQL 39–47; Jest `phase7j-break-glass` |
| **Review:** authorization, requester excluded, follow-up rule, append-only, audit immutability | SQL 50–55; Jest `phase7k-admin-review` |
| **Overall:** consents and blockchain unchanged; no 004 re-grant; doctor / consent RLS unchanged | SQL 56–57; harness 1–50; Jest consent API suite |
| Identity / risk / 6B / 6C / MedGemma unchanged | All 12 `ai-service/app/*.py` SHA-256 hashes match the pre-phase baseline; Python 243 pass |

**Concurrency caveat.** Real double-consumption is prevented by the row lock in `rpc_otp_verify` and the single conditional
`UPDATE` in `rpc_otp_consume_receipt`. SQL test 27 replays verification sequentially. The Jest "parallel" consume test runs
against the in-memory stand-in (`tests/helpers/fake-otp-db.ts`). **No multi-connection race test was run against PostgreSQL**,
because doing so needs committed fixture rows outside a rolled-back transaction.

## 10. Browser verification (in-app browser, local dev server, synthetic demo logins)

| Check | Result |
|---|---|
| Admin `/admin/emergency-personnel` | Renders. The switch banner reads "disabled (read-only)". Empty state: "No eligible emergency-personnel accounts". Permission history is empty. |
| Admin `/admin/emergency-reviews` | Renders. Empty state: "No completed or denied emergency requests to review". |
| Admin `/emergency/dashboard` | Renders. The banner reads "Real emergency access: disabled". Permission card: "No emergency permission has been granted". |
| Admin API grant to a non-eligible id | 400, rejected by the database, nothing persisted |
| Emergency record download (admin) | 503 `EMERGENCY_ACCESS_DISABLED` |
| Doctor: both admin pages and `/emergency/dashboard` | Redirected |
| Doctor: admin APIs | 403 |
| Doctor: grant attempt | 403 |
| OTP restart persistence | Verified live (§5) |
| Server error log | No errors |
| API cache headers | All admin and emergency responses are `no-store` |

The dev server was stopped afterwards.

## 11. Real SMS status

**Not implemented.** No SMS, email or telephony provider is configured or called. The code is a development-only fixed
value supplied by the environment, and the product never claims that a message was sent.

## 12. Real emergency access status

**Disabled.** `ENABLE_EMERGENCY_ACCESS=false`, and every authorization, list and download path refuses while it is off.
There are **zero** `emergency_personnel` accounts and **zero** permission grants, so no real actor can obtain a grant even
with the switch on. Positive grants and decryption exist only in rolled-back SQL fixtures and mocked Jest tests.

## 13. Remaining blockers before any real emergency use

1. No real emergency-personnel accounts exist. Creating them, and deciding who may, is out of scope by instruction.
2. No real contact-delivery channel exists. Real SMS needs a provider, consent to contact, and delivery and audit handling.
3. Live Pinata retrieval for emergency delivery has not been exercised. It was mocked by instruction and needs an end-to-end test with a non-production descriptor.
4. There is no multi-connection PostgreSQL race test for receipt consumption (see §9).
5. No hospital-staff UI exists for reviews (the database already supports staff reviewers).
6. Turning on the global switch needs an explicit, separately reviewed decision, plus legal, clinical and governance review. This is an academic prototype only.
7. Admin RPCs are executable by `service_role` through default privileges. They are inert without `auth.uid()`, but this could be revoked for tidiness in a later migration.

## 14. Git status and exact changed files

Nothing was staged, committed, pushed, stashed, reset, cleaned or discarded. `git diff --cached` is empty, and HEAD is still `8e45870`.
`git status --porcelain` went from 194 to 201 lines; the only new entries are new untracked paths. All earlier dirty work is preserved.

**New files:**
- `supabase/migrations/009_emergency_admin_otp_review.sql`
- `supabase/tests/009_emergency_admin_otp_review_test.sql`
- `services/emergency/record-delivery.ts`
- `services/emergency/admin.ts`
- `app/api/admin/emergency-personnel/route.ts`
- `app/api/admin/emergency-reviews/route.ts`
- `app/api/emergency/break-glass/[id]/records/route.ts`
- `app/(dashboard)/admin/emergency-personnel/page.tsx`
- `app/(dashboard)/admin/emergency-reviews/page.tsx`
- `app/(dashboard)/emergency/dashboard/page.tsx`
- `components/emergency/EmergencyPersonnelAdmin.tsx`
- `components/emergency/EmergencyReviewBoard.tsx`
- `tests/helpers/fake-otp-db.ts`
- `tests/unit/phase7k-admin-review.test.ts`
- Evidence files in `docs/evidence/test-results/`:
  - `phase7k-sql-migration-009.txt`, `phase7k-sql-migration-008-rerun.txt`, `phase7k-sql-existing-harness.txt` (dry run)
  - `phase7k-sql-migration-009-final.txt`, `phase7k-sql-migration-008-final.txt`, `phase7k-sql-existing-harness-final.txt`, `phase7k-jest.txt`
- `docs/PHASE_7K_EMERGENCY_ACCESS_COMPLETION_REPORT.md` (this file)

**Modified files (already untracked from earlier phases unless marked):**
- `services/emergency/demo-otp.ts`: DB-backed, HMAC digests, session binding
- `services/emergency/break-glass.ts`: v3 RPCs, permission status, delivery outcome, v1+v2 listing; `recordOtpAudit` and `storageDescriptor` removed
- `app/api/emergency/contact-verification/shared.ts`, `start/route.ts`, `verify/route.ts`, `simulate-access/route.ts`
- `app/api/emergency/break-glass/shared.ts`, `request/route.ts`, `[id]/authorize/route.ts`, `[id]/records/[recordId]/route.ts`, `requests/route.ts`
- `app/(dashboard)/emergency/break-glass/page.tsx`: redirects to the dashboard
- `components/emergency/BreakGlassWorkflow.tsx`: now the dashboard
- `lib/break-glass.ts`: `hospital_id` added, receipt moved to `authorizeSchema`
- `components/layout/Sidebar.tsx` (tracked, already modified): Emergency Dashboard / Emergency Personnel / Emergency Reviews links
- `supabase/tests/008_emergency_access_authorization_test.sql`: test 11 transaction-scoped
- `tests/unit/emergency-otp.test.ts`, `tests/unit/phase7-emergency-simulation.test.ts`, `tests/unit/phase7j-break-glass.test.ts`
- `.env.development.local` (git-ignored): `ABEHA_OTP_HMAC_SECRET` appended; nothing overwritten

**Not changed:**
- Identity and risk services, 6B / 6C, the MedGemma adapter, `ai-service/*`
- Consent APIs and doctor record access
- Encryption algorithm and envelope; Pinata (no upload, delete or retrieval)
- Besu contracts; no blockchain transactions
- Hosted Supabase; `.env.local`
- User accounts and roles

---

Phase 7K is complete. **Phase 7L was not started.**
