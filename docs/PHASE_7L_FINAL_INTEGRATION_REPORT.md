# Phase 7L — Final Integration and Security Validation

**Date:** 2026-11-10 · **Branch:** `dev/besu-phase2-verification` · **HEAD:** `8e45870` (unchanged)

ABEHA is an academic prototype that uses synthetic data only. It is not a clinical or production system, has not been
validated or certified, and has no real ABDM, ABHA, SMS or government integration.

> **`ENABLE_EMERGENCY_ACCESS=false`.** Production emergency access was never activated.
> - Every positive emergency path was proven in rolled-back SQL transactions, in a disposable copy database, or with mocked Jest tests.
> - No accounts, roles, permission grants, challenges or grants were persisted by any test.
> - No migration was reapplied, the database was never reset, and hosted Supabase was not touched.
> - No Pinata upload, delete or retrieval was made, and no Besu transaction or smart-contract change occurred.
> - Nothing was staged, committed, pushed, stashed, reset, cleaned or discarded.

---

## 1. Baseline (recorded before any change)

| Item | Value |
|---|---|
| Git | Branch `dev/besu-phase2-verification`, HEAD `8e45870`. `git status --porcelain` had 202 lines; nothing staged. |
| Migrations | `001…009` in `supabase_migrations.schema_migrations`. Not reapplied. |
| Database | Docker container `supabase_db_ABEHA` (healthy), volume `supabase_db_ABEHA` (created 2026-10-26T14:44:27Z). Relay `abeha-supabase-api-proxy` and `supabase_kong_ABEHA` are up. The Besu node containers were not running and were not started. |
| Feature flags | `ENABLE_EMERGENCY_ACCESS=false`, `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS=false` |
| Emergency permissions and accounts | 0 permission rows, 0 permission events, 0 `emergency_personnel` accounts. Roles: admin 1, doctor 3, hospital_staff 1, patient 3. |
| Counts | `access_logs` 14 · outbox `confirmed=2` · `blockchain_transactions` 2 · `emergency_requests` 1 · `emergency_access_audit` 11 · OTP challenges 1 (locked, synthetic, from 7K) · reviews 0 · consents 3 · synthetic demo events 5 |
| Identity / risk code | SHA-256 of `ai-service/app/*.py` matched the 7K baseline (12/12) |
| Test totals | Jest 801 · Python 243 · SQL 008 37 · 009 57 · harness 50 |

**After Phase 7L, every count above is identical.** Migration history is still `001…009`. All 12 AI file hashes still match.

## 2. Full system architecture

```
Browser (Next.js 15 App Router, role-gated pages; middleware ROLE_ROUTES + requireRole)
  │  same-origin API routes (no-store), session from Supabase Auth (JWT, session_id claim)
  ▼
Next.js server routes ──────────────► FastAPI ai-service (local, synthetic only)
  │  user client  → RLS + auth.uid() RPCs      · identity similarity ranking + confirmation assessment
  │  service client → server-only RPCs          · synthetic risk model (linear, not clinically validated)
  │                                             · queue scoring, history highlights (rule-based)
  │                                             · MedGemma adapter: DISABLED, not loaded, no inference
  ▼
PostgreSQL (local Supabase Docker) — authoritative state
  · patients, medical_records (metadata + CID/key-ref; raw files never stored), consents
  · access_logs (every authorized access, same transaction)  · blockchain_audit_outbox (opaque events)
  · emergency_requests / emergency_actor_permissions / emergency_permission_events (append-only)
  · emergency_otp_challenges / emergency_otp_receipts (HMAC digests only)
  · emergency_access_audit (append-only) · emergency_reviews (append-only)
  · synthetic_queue_* / synthetic_demo_events (demo-only, separate from audit)
  │                                   │
  ▼                                   ▼
IPFS via Pinata (AES-256-GCM          Outbox relay → Hyperledger Besu QBFT (ABEHAuditLedger.sol):
 envelopes; per-record HKDF key;       opaque event hashes only; confirmed tx recorded in blockchain_transactions
 AAD = record, patient, name, MIME, size)
```

**Separation of concerns:**
- AI suggests and never authorizes.
- OTP verifies a contact channel and never authorizes.
- Authorization happens only in SECURITY DEFINER RPCs that identify the caller with `auth.uid()` or a server-supplied actor id (never `current_user`).
- PostgreSQL is the authoritative audit store. The outbox stages events, and only relay-confirmed events count as on-chain.

## 3. Feature verification matrix

| Feature | How verified | Result |
|---|---|---|
| Patient login and dashboard | Browser (demo login): profile, 8 records, consents, emergency status "Standby" | PASS |
| Doctor login and dashboard | Browser: `/doctor`, queue, history, records, verification pages render | PASS |
| Hospital staff login and dashboard | Browser: `/staff` metadata-only facility view, records page, new review page | PASS |
| Admin login and dashboard | Browser: `/admin`, audit, emergency personnel, emergency reviews | PASS |
| Identity matching and confirmation | Browser: "ambiguous name" fixture. Two candidates at 65% similarity; "Human review required"; similarity is labelled "not a probability or identity confirmation". | PASS |
| Synthetic risk assessment | Browser: score 92.17 / critical, with contributing factors, labelled "not a diagnosis or probability" | PASS |
| Persistent emergency queue and overrides | Browser: SYN-ED-005 shows the persisted "Immediate" override, reason and override audit trail. SQL 007 18/18. | PASS |
| Historical medical highlights | Browser: 5 source records, quotes verified on the server, labelled "Rule-based fallback (not AI-generated)" and "MedGemma is disabled in this environment" | PASS |
| OTP verification vs authorization | Browser text: "verifies the contact only; it never opens medical records". SQL L5/L6 and 009 #34–35. Jest. | PASS |
| Admin emergency permissions | Browser empty state. SQL L1, 009 #1–14. Jest admin suite. | PASS |
| Emergency request and review | SQL L4–L11 (complete lifecycle). Admin and staff review pages render. | PASS |
| PostgreSQL / outbox / Besu separation | Browser `/admin/audit`: access logs 14, outbox (2 confirmed), on-chain 2 (blocks 4639 and 3699, `besu_qbft`), demo events labelled "NOT AUDIT RECORDS", emergency audit labelled "NOT BLOCKCHAIN" | PASS |
| MedGemma status | `GET /api/v1/history-model/status` returned `enabled:false, ready:false, reason:"MedGemma is disabled (default)"` | Not live (as required) |

## 4. Emergency authorization lifecycle

**Suite:** `supabase/tests/010_phase7l_emergency_lifecycle_test.sql`
- Test file only, not a migration. Run as one transaction and rolled back.
- Temporary synthetic actors: one break-glass-only emergency-personnel account, one contact-only emergency-personnel account, and one Hospital B staff account.
- The feature flag is passed as `TRUE` only inside this isolated transaction.

**Result: 43 PASS / 0 FAIL.** After rollback: permissions 0, emergency-personnel accounts 0, reviews 0, `access_logs` 14, outbox 2. Evidence: `docs/evidence/test-results/phase7l-sql-010-lifecycle.txt`.

| Stage | Proven |
|---|---|
| L1 Admin permission grant | Hospital- and pathway-specific grants; history rows; listing shows 2 active |
| L2 Emergency personnel authentication | `auth.uid()` = the actor; role is `emergency_personnel`; RLS shows only the actor's own permission row. A browser session cannot call server-only v3 / OTP RPCs (`permission denied`) and cannot manage permissions. |
| L3 Exact patient identification | Exact simulated ABHA resolves exactly one patient; a one-digit near miss resolves none |
| L4 Request and reason | Short justification denied and persisted. A break-glass-only actor is refused the contact pathway. Break-glass request is pending with reason, scope and consent bypass recorded. Contact request is pending and not yet verified. |
| L5 Contact OTP | Challenge bound to the caller's own pending request. Binding to someone else's request is denied. Wrong code is counted. Correct code verifies and the receipt is bound to the request. **Verification changes nothing on the request.** |
| L6 Independent authorization | Receipt from another session gives `contact_not_verified`, and the receipt is untouched. Switch off (real configuration) gives `emergency_access_disabled`, receipt untouched. With the switch on in the test transaction: contact grant consumes the receipt atomically. Break-glass grant ignores any receipt and sets review required. |
| L7 Scoped grant | `lab_report` scope only, expiry ≤ 60 minutes, cannot be authorized twice |
| L8 Record access | In-scope list carries no descriptors. In-scope record writes an access log and a staged outbox job; the descriptor goes only to the server. Out-of-scope record is denied. Another emergency actor cannot use the grant. |
| L9 Expiry | Expired grant is denied. The sweep marks it `expired` and audits `grant_expired`. |
| L10 Revocation | Non-holder cannot revoke. **Admin revoking the permission stops an active grant immediately** (`actor_permission_no_longer_valid`). Holder revokes with a reason. Revoked grant is denied. |
| L11 Post-emergency review | Hospital B staff cannot see or review Hospital A events. The requester cannot review their own event. Same-hospital staff record a follow-up and then "reviewed"; the full context is shown. Reviews are append-only. |
| L12 Audit verification | Break-glass trail has `break_glass_invoked`, `grant_records_listed`, `record_accessed`, `record_delivered`, `grant_revoked` and `review_recorded`. Contact trail has challenge, verification, `authorization_granted` and `grant_expired`, with no break-glass event. At least 6 denials persisted. Audit rows cannot be updated or deleted. Consents and on-chain transactions unchanged. The 004 RPCs are still not executable by browser sessions. |

**Other SQL suites (all rolled back):**

| Suite | Result |
|---|---|
| 007 | 18/18 |
| 008 | 37/37 |
| 009 | 57/57 |
| Existing `database_integration_test.sql` (temporary in-transaction 004 grant) | 50/50 |

After every run, `authenticated` EXECUTE on the 004 RPCs is still `false`.

## 5. OTP concurrency (multiple real database connections)

**Harness:** `supabase/tests/phase7l_concurrency/setup.sql` + `run.sh`.
- Target: a **disposable database** `abeha_p7l_concurrency`, a copy of the public, auth and extensions schemas made with `pg_dump`. It was created for this run and **dropped afterwards** (`DROP DATABASE … WITH (FORCE)`).
- The application database `postgres` was untouched; its counts were identical before and after.
- Each worker is a separate `psql` process, so a separate PostgreSQL backend (distinct PIDs were counted).
- Workers wait on a shared advisory lock held by a controller connection and are released at the same moment.
- Evidence: `docs/evidence/test-results/phase7l-otp-concurrency.txt`.

| Race | Connections | Outcome |
|---|---|---|
| One challenge, correct code, distinct receipt digests | 10 | **1 verified**, 9 not_found; exactly 1 receipt minted |
| One challenge, wrong codes | 10 | 4 invalid_code, **1 locked**, 5 not_found; final state `locked attempts=5`. The limit is never exceeded. |
| One verification receipt, consumed | 10 | **1 true**, 9 false |
| One pending break-glass request, authorized | 8 | **1 granted**, 7 denied; exactly 1 `authorization_granted` audit row |
| One contact request + one bound receipt, authorized | 8 | **1 granted**, 7 denied; receipt consumed once (`authorize_contact_pathway`) |
| Interleaving: A consumes inside an open transaction, B tries meanwhile | 2 | A true; **B blocked about 2 s on A's row lock**, then returned false |
| Wrong session / wrong patient / expired receipt / replay ×2 | sequential, separate connections | not_found / false / false / false / false |
| Plaintext check | — | 0 non-hex code digests, 0 non-hex receipt digests |

**Mechanism:**
- `rpc_otp_verify` and `rpc_emergency_v3_authorize` take `SELECT … FOR UPDATE` on the challenge or request row.
- `rpc_otp_consume_receipt` is a single conditional `UPDATE … WHERE consumed_at IS NULL AND expires_at > now() AND <actor, session, patient, request>`.

## 6. Encryption and decryption (medical-record delivery)

`tests/unit/phase7j-break-glass.test.ts`, 46 tests. Real AES-256-GCM: `encryptMedicalDocument` / `decryptMedicalDocument` with a random per-run key. The storage provider (`retrieveRecordEnvelope`) is mocked, and **no live Pinata call is made**.

| Check | Result |
|---|---|
| AES-256-GCM envelope | Ciphertext does not contain the plaintext; 96-bit IV; 128-bit tag; key never in the envelope |
| Server-side decryption (valid grant) | Decrypted bytes equal the synthetic PDF; no CID or key ref in the body or headers |
| Associated data: patient binding | Envelope for another patient: 503 `integrity_failure` |
| Associated data: record binding | Envelope for another record: 503 `integrity_failure` (new 7L test) |
| Envelope metadata tampering | Changing `originalSizeBytes` breaks the GCM tag: 503 (new) |
| Corrupted ciphertext / tag | One flipped byte: 503, no plaintext (new); tampered tag: 503 |
| Authorized scope / expired / revoked / wrong patient / not holder / unknown record | Generic 404; reason not echoed; **storage provider never called** (`mockRetrieval` not called) |
| Flag off | 503 before any database or storage call |
| Provider failure (`storage_error` / `integrity_error` / `not_found` / throws with a gateway URL) | Generic 503; no provider wording or URL |
| Delivery outcome not recordable | Plaintext withheld (503) |
| Cache headers | `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `Expires: 0`, `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` (new exact-header test) |

**Finding and fix (delivery layer only; the encryption code is unchanged):**
- `decryptMedicalDocument` builds the AAD from the envelope's own file name, MIME type and size. The caller's `expected*` values are only fallbacks.
- Envelope tampering is therefore detected by GCM, but **a mismatch between the database row and an authentic envelope was not**.
- `services/emergency/record-delivery.ts` now rejects (`integrity_failure`) when the envelope's authenticated file name or MIME type differs from `medical_records`.
- **Size is not compared:** the seeded synthetic rows store placeholder sizes (for example 142,850 bytes) that differ from the fixture envelopes. The emergency path would otherwise reject seeded records. Reported, not changed.
- The doctor and patient download routes were not modified.

## 7. Browser walkthrough (in-app browser, local `next dev` + local FastAPI, existing synthetic demo accounts)

**Role route matrix (HTTP status, or redirect):**

| Role | Allowed (200) | Denied |
|---|---|---|
| Patient | `/patient`, records, consent, emergency | `/doctor`, `/admin`: redirect · `/api/emergency/reviews`, `/api/admin/emergency-personnel`: 403 |
| Doctor | `/doctor`, queue, history, records, emergency-verification, `/emergency/identify` | `/emergency/dashboard`, `/admin`, `/staff/emergency-reviews`: redirect · both review/admin APIs: 403 |
| Hospital staff | `/staff`, records, **`/staff/emergency-reviews`**, `/emergency/identify`, `/api/emergency/reviews` | `/admin/emergency-reviews`, `/emergency/dashboard`: redirect · admin API: 403 |
| Admin | `/admin`, audit, emergency-personnel, emergency-reviews, `/emergency/dashboard`, `/emergency/identify`, `/staff/emergency-reviews` | — |

**Pages checked:**
- Patient dashboard, records, doctor queue and history, identity and risk, the OTP page (text and separation statement), staff dashboard, staff review page and admin audit were all verified by page text or screenshot.
- The server error log was empty.
- No emergency request, OTP or grant was created during the walkthrough. `ai_identity_matches` and `ai_risk_assessments` stayed at 0, because the demo page does not persist.

**Observations (reported, not changed):**
- (a) Patient-owner views show truncated CIDs (`bafkreia...znkw3pze`) for the patient's own records. This was the existing design from earlier phases; the emergency paths never expose CIDs.
- (b) On `/staff/*` subpages the "Dashboard" sidebar item also appears active. This is a cosmetic, existing issue: the `/${role}` comparison uses `hospital_staff`, not `staff`.

## 8. Hospital review interface (new)

**Database check:**
- `emergency_reviewer_may_review` already allowed hospital staff of the request hospital, and never the requester.
- `rpc_emergency_review_list` already scoped staff to their own hospital.
- **No permission was broadened.**

**Added:**
- `/staff/emergency-reviews` page (`requireRole(['hospital_staff','admin'])`), with a scope notice; nav entry "Emergency Reviews".
- Role-neutral endpoint `/api/emergency/reviews`. It re-exports the exact `/api/admin/emergency-reviews` handlers, and a Jest test asserts it is the same function object.
- `EmergencyReviewBoard` now calls the role-neutral endpoint.

**Enforcement (SQL L11 + Jest):** same-hospital scope, cross-hospital denial, requester exclusion, append-only history.

## 9. Role and permission testing summary

**Database:** `auth.uid()`-based admin and reviewer checks.
- No `current_user` caller identification in migration 009 (Jest source check).
- Server-only RPCs are not executable by `authenticated` (L2 #3).
- The 004 RPCs are not re-granted (L12 #43; checked after every suite).
- RLS limits an emergency actor to its own permission row.

**Application:** middleware + `requireRole` (§7 matrix). The API routes gate on role before any RPC (Jest).

**No account or role was created or changed.** The role distribution is unchanged (admin 1, doctor 3, hospital_staff 1, patient 3).

## 10. AI model status and limitations

| Component | Status |
|---|---|
| Identity matching (6B) | Live locally (`identity_ready: true`). Rule- and similarity-based ranking over synthetic fixtures. Similarity is not probability or identity. Confirmation requires a human. Never authorizes. |
| Risk model (6C) | Live locally (`risk_ready: true`). A linear model reproducing authored synthetic labels. No clinical performance; not ESI; not a diagnosis. |
| Queue (7H) | Synthetic scores; the clinician decision is stored separately and never overwritten by the AI |
| History highlights (7I) | Rule-based extraction with server-verified quotes; needs doctor verification |
| **MedGemma** | **Not live.** `enabled:false, ready:false` ("MedGemma is disabled (default)"). No model is loaded and no inference occurred. The UI says so. |

Identity and risk algorithms were not altered (12/12 file hashes unchanged; Python 243 passed).

## 11. Test results (Phase 7L runs)

| Suite | Result | Evidence |
|---|---|---|
| Jest (full) | **809 / 809**, 39 suites (801 + 8 new) | `phase7l-jest.txt` |
| Python `ai-service` (venv) | **243 passed** | console |
| `tsc --noEmit` | exit 0 | console |
| `next lint` | 3 existing warnings only (`RecordUploadForm.tsx` ×2, `avatar.tsx`) | console |
| SQL 007 | **18 / 0** | `phase7l-sql-007.txt` |
| SQL 008 | **37 / 0** | `phase7l-sql-008.txt` |
| SQL 009 | **57 / 0** | `phase7l-sql-009.txt` |
| SQL 010 lifecycle (new) | **43 / 0** | `phase7l-sql-010-lifecycle.txt` |
| Existing database harness | **50 / 0** | `phase7l-sql-existing-harness.txt` |
| Multi-connection concurrency (new) | all races: exactly one success | `phase7l-otp-concurrency.txt` |

All evidence files are in `docs/evidence/test-results/`.

**007 suite repair:** the suite had become order-dependent after demo walkthroughs persisted SYN-ED-005 decisions. It now uses the test-only encounter `SYN-ED-905` and transaction-scoped counts, the same approach as the 7K fix to 008. The assertions are otherwise unchanged.

## 12. Outstanding production requirements (not done; out of scope for a prototype)

1. Legal, clinical, privacy and governance review before any real emergency use. Real ABDM/ABHA integration and consent artefacts.
2. Real emergency-personnel onboarding: identity proofing, credentialing, and decisions on who may grant. There are no such accounts today.
3. A real contact-delivery channel (SMS or voice) with provider, consent-to-contact, delivery receipts and rate limiting. Today the code is a fixed development value; **no SMS is ever sent**.
4. End-to-end emergency delivery against real (non-production) Pinata storage. Mocked in this phase by instruction.
5. Reconcile the seeded `medical_records.file_size` with the envelopes, then also bind size in emergency delivery.
6. A scheduled expiry sweep (`rpc_emergency_v3_expire_sweep`). Expiry is enforced on every access, but the status flip only happens when the sweep runs.
7. Outbox → Besu relay as an operated service, Besu peering stability (see 5.8), and key management (KMS/HSM for `AES_SECRET_KEY` and `ABEHA_OTP_HMAC_SECRET`).
8. Clinical validation of any AI component. MedGemma would need licensing, evaluation and safety review before enabling.
9. Tidy-ups: revoke default `service_role` EXECUTE on the admin RPCs (inert without `auth.uid()`); fix the staff nav highlight.

## 13. Migration and database status

- Migrations `001…009` applied. **No migration was added or reapplied in 7L.** `010_phase7l_emergency_lifecycle_test.sql` is a test file in `supabase/tests/`, not a migration.
- The local Docker database and volume were preserved. The disposable `abeha_p7l_concurrency` database was created and dropped; it no longer appears in the `pg_database` listing.
- Post-phase counts are identical to the §1 baseline: permissions 0, emergency-personnel accounts 0, `access_logs` 14, outbox `confirmed=2`, Besu transactions 2, emergency audit 11, OTP challenges 1, reviews 0, consents 3, demo events 5.

## 14. Git status and changed files

Nothing was staged or committed; HEAD is still `8e45870`. `git status --porcelain` went from 202 to 203 lines, and the only new top-level entry is `?? app/(dashboard)/staff/emergency-reviews/`. The other new files are inside directories that were already untracked. All earlier dirty, staged and untracked work is preserved.

**New:**
- `supabase/tests/010_phase7l_emergency_lifecycle_test.sql`
- `supabase/tests/phase7l_concurrency/setup.sql`, `supabase/tests/phase7l_concurrency/run.sh`
- `app/(dashboard)/staff/emergency-reviews/page.tsx`
- `app/api/emergency/reviews/route.ts`
- `docs/evidence/test-results/phase7l-*.txt` (7 files)
- `docs/PHASE_7L_FINAL_INTEGRATION_REPORT.md` (this file)

**Modified:**
- `services/emergency/record-delivery.ts`: binds the envelope's file name and MIME type to the database row
- `components/emergency/EmergencyReviewBoard.tsx`: role-neutral endpoint
- `components/layout/Sidebar.tsx`: staff "Emergency Reviews" link
- `app/(dashboard)/admin/audit/page.tsx`: section 5 wording, "break-glass (v1 and v2 policy)"
- `supabase/tests/007_synthetic_demo_persistence_test.sql`: test-only encounter and transaction-scoped count
- `tests/unit/phase7j-break-glass.test.ts`: +6 delivery tests
- `tests/unit/phase7k-admin-review.test.ts`: +2 review tests
- `README.md`: current implementation status

---

Phase 7L complete. Production emergency access remains **disabled**. No further phase was started.
