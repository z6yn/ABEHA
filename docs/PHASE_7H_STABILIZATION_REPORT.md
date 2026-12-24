# Phase 7H: Prototype Stabilization, Persistence and Security Hardening

- **Date:** 9 Nov 2026.
- **Branch:** `dev/besu-phase2-verification`.
- **Scope:** academic prototype, synthetic data only. Not clinically validated and not production-ready.
- **Not started:** MIMIC training, MedGemma integration and Understand Anything. No model was retrained.

## 1. Persistence design

Phase 7 kept queue decisions and demonstration events in server memory. Phase 7H stores them in **three dedicated, additive tables** for synthetic fixtures only.

| Table | Purpose | Key properties |
|---|---|---|
| `synthetic_queue_encounters` | Current clinician decision per fictional encounter `SYN-ED-###` | `is_synthetic` (CHECK true). Fields: `version` (optimistic concurrency), clinician priority, override reason, overridden-by, reviewed / reviewed-by / reviewed-at, assigned clinician, updated-at |
| `synthetic_queue_decision_events` | **Append-only** decision trail | Event type (`reviewed`, `priority_override`, `reassessment_note`), **previous and new priority**, reason, note, clinician ID, timestamp, resulting version, and a **separate snapshot of the AI score and priority** at decision time. Unique (`encounter_ref`, `resulting_version`) |
| `synthetic_demo_events` | **Append-only** demonstration events | `is_synthetic` (CHECK true), event type, actor, synthetic subject reference (`SYN-…`), detail, timestamp |

**Design rules:**
- **No link to real data.** There are no foreign keys to `patients`, `medical_records`, `consents`, `access_logs` or the blockchain tables, and no synthetic fixture is copied into real tables. These are not access logs, outbox events or Besu events.
- **The AI suggestion is never the decision.** It is fetched fresh from FastAPI each time. Decision events only snapshot the score the clinician saw, in separate columns.
- **Writes go only through RPCs.** `rpc_record_synthetic_queue_decision` and `rpc_record_synthetic_demo_event` are `SECURITY DEFINER` with `SET search_path`, in the existing repository style. They re-check `auth.uid()` and the `users_profile` role:
  - queue decisions: doctor or admin;
  - demonstration events: doctor, emergency personnel or admin.
- **Clients can only read, under RLS:**
  - queue tables: doctor and admin, via the existing `get_user_role()` helper;
  - demonstration events: admin only, via `is_admin()`.
- **No client writes:** there are no write grants or write policies for clients.
- **Append-only, enforced twice:** a trigger raises on any update or delete of event rows, for any role, and clients also have no update or delete grants.
- **Concurrency:** each decision carries the `expected_version` it was based on. The RPC locks the encounter row (`SELECT … FOR UPDATE`) and raises `Conflict:` if the version changed, so a concurrent decision is never silently overwritten.
- **Server side:** routes use the **caller's own Supabase session**, so RLS applies; there is no service-role bypass. Errors map to safe HTTP codes: 409 conflict, 403, 401, 400, and 503 when unavailable.
- **No fallback:** if the database is unavailable, the queue returns 503. There is no in-memory fallback and no assumed decision.

## 2. Migration details

- **File:** `supabase/migrations/007_synthetic_demo_persistence.sql`. Purely additive: no existing table, policy, function or migration was modified.
- **Pre-checks:**
  - the target was the local Docker container `supabase_db_ABEHA` (volume `supabase_db_ABEHA`, port 54322, `DATABASE_URL` set to `127.0.0.1:54322`);
  - migration history was 001–006;
  - no `synthetic_*` tables existed.
- **Backups:** a data-only dump and a schema-only dump were saved to the session scratchpad, outside the repository.
- **Applied** with `psql -v ON_ERROR_STOP=1 --single-transaction`, plus an `INSERT` into `supabase_migrations.schema_migrations` as `('007', 'synthetic_demo_persistence')`. History is now 001–007. RLS is enabled on all three tables.
- **Not done:** no reset, no remote Supabase, and Docker was not started, stopped or reconfigured.

## 3. Queue recovery after restart

- **Unit test** (`tests/unit/phase7-demo-queue.test.ts`): decisions survive a page reload and a fresh module instance (`jest.resetModules`), because state lives only in the persistence layer.
- **Real browser:** after an override and note, I **stopped and restarted the Next.js dev server**. The queue still showed "Doctor priority: Immediate", the reason, and "Override audit trail (1)" with the AI snapshot (29.93, moderate). The AI suggestion itself was unchanged (step 10, `P7H-02-queue-after-restart.png`).

## 4. OTP security validation

These were re-verified against the actual code. The existing `emergency-otp.test.ts` suite (28 tests) covers:
- development-only;
- feature flag;
- server-side fixed six-digit code with **no default**;
- missing-secret and production gating (404 before any database access);
- 5-minute challenge;
- 5 attempts, then lock;
- single use and replay rejection;
- session binding and patient binding;
- wrong code and invalid format;
- the code never returned;
- constant-time comparison (`crypto.timingSafeEqual`).

**Changes in 7H:**
- **Receipt lifetime:** cut from 5 to **2 minutes**. It is used only for the next step.
- **Fail closed on the event:** verification and the synthetic authorization now persist their demonstration event first. If that write fails, they return **503 with no receipt and no preview**.
- **New tests:**
  - the verify response contains only `verified`, `access_authorized: false`, a receipt, its expiry, and a message;
  - the receipt lives at most 2 minutes;
  - neither the code nor the receipt is ever written to the console.

**OTP vs authorization (unchanged rule):** OTP success never authorizes access. The separate synthetic step requires:
- a documented reason (20+ characters);
- a valid single-use receipt for the same user and patient;
- a synthetic patient;
- a permitted role.

It returns only the predefined `SYNTHETIC_EMERGENCY_PREVIEW`. Tests confirm it reads only `users_profile`: no `medical_records`, no IPFS, no decryption.

**Real emergency access stays disabled:** the browser confirmed `/api/emergency/active` returns 503. No SMS is sent, and the UI says delivery is simulated.

## 5. History-extraction validation

The rule-based extractor is unchanged; this is not MedGemma and not a cloud service. New tests are in `ai-service/tests/test_history_validation.py` (10 tests):

| Check | Result |
|---|---|
| Every item has a listed source; file, doc ID, date and page match the five synthetic PDFs | Pass |
| Every quote is verbatim from **its own** source; a real quote attributed to a different source is rejected | Pass |
| Nothing is labelled current or confirmed; all items `historical_unverified` | Pass |
| August short courses flagged time-limited; medication reconciliation listed as missing | Pass |
| Severity contradiction flagged ("mild intermittent" marked outdated; doctor to confirm) | Pass |
| Every "missing" item is genuinely absent from all sources (none invented) | Pass |
| Allergy cites the latest source (SRC-04, 21 Oct 2026) | Pass |
| No recommendation language in generated text; `treatment_recommendations` empty | Pass |
| Conflicting investigation dates detected when records disagree; none for the real records | Pass |

## 6. Synthetic audit-event handling

- **Where they're stored:** `synthetic_demo_events`, append-only and `is_synthetic`. The admin page reads only that table and drops any row not marked synthetic. Section 4 is badged **DEMO · NOT AUDIT RECORDS**, and its description now says the events are persisted in the separate table.
- **Proof of separation:**
  - SQL test 17: the workflow added no rows to `access_logs`, `blockchain_audit_outbox` or `blockchain_transactions`.
  - Browser run: counts before and after were identical (14 / 2 / 2).
  - `phase7h-integration.test.ts`: recording calls only the synthetic RPC, and listing reads only the synthetic table.
- **No Besu transactions** were created.

## 7. Test results

| Run | Result | Log |
|---|---|---|
| SQL tests for migration 007 (local Postgres, rolled back) | **18/18 PASS**: role checks, RLS, conflict on a stale version, validation, append-only (grants and trigger), separation from real audit tables | `docs/evidence/test-results/phase7h-sql-migration-007.txt` |
| Focused Jest (queue, simulation, OTP, UI, history, integration) | 80 passed | (also in the full run) |
| Full Jest, safe subset, sequential | **34/34 suites, 681/681 tests** | `phase7h-jest-safe.txt` |
| Full Python (`ai-service`) | **214 passed** (10 new), 1 library deprecation warning | `phase7h-ai-service-pytest.txt` |
| `tsc --noEmit` | 0 errors | `phase7h-typecheck-lint.txt` |
| `npm run lint` | 0 errors; same 3 pre-existing warnings in untouched files | `phase7h-typecheck-lint.txt` |
| Browser workflow (`scratch/phase7h_workflow.mjs`, real demo-login, dev server restarted between parts) | **All 15 steps plus 2 extra checks pass**: persistence after reload; revoked record still 404 and emergency API still 503 | Screenshots `docs/evidence/screenshots/phase7h/P7H-01…04.png` |

**Excluded Jest suites (scope):**
- `supabase-auth-flow`: creates and deletes accounts.
- `outbox-postgres-persistence`: writes outbox rows.

**Script error, not an app failure:** the first browser attempt at step 8 failed because the script returned to the identification page without reselecting the synthetic case. A focused rerun with the case selected passed. **No environment-related test failures** this phase; every run was sequential.

**Existing tests touched:**
- `tests/unit/emergency-otp.test.ts`: its mocked Supabase client gained an `rpc` stub, because verification now persists an event. No assertions changed.
- `tests/unit/phase7-demo-queue.test.ts` and `phase7-emergency-simulation.test.ts`: rewritten or extended for persistence.

## 8. Files changed in Phase 7H

**New:**
- `supabase/migrations/007_synthetic_demo_persistence.sql`
- `supabase/tests/007_synthetic_demo_persistence_test.sql`
- `tests/unit/phase7h-integration.test.ts`
- `ai-service/tests/test_history_validation.py`
- `scratch/phase7h_workflow.mjs`
- `docs/evidence/test-results/phase7h-*`
- `docs/evidence/screenshots/phase7h/*`
- this report

**Modified:**
- `services/emergency/demo-queue.ts`: database persistence, version conflicts, history.
- `services/emergency/demo-audit.ts`: persisted events; fail-closed writes.
- `services/emergency/demo-otp.ts`: receipt lifetime 5 → 2 minutes.
- `lib/emergency-demo.ts`: `expected_version` is required.
- `app/api/demo/shared.ts`: returns the caller's Supabase client.
- `app/api/demo/queue/route.ts`, `app/api/demo/queue/decision/route.ts`.
- `app/api/emergency/contact-verification/verify/route.ts`, `…/simulate-access/route.ts`: persisted events, fail closed.
- `app/(dashboard)/admin/audit/page.tsx`: reads the persisted events; wording.
- `components/emergency/EmergencyQueueBoard.tsx`: sends the version, reloads on conflict, shows the override audit trail.
- Tests: `tests/unit/phase7-demo-queue.test.ts`, `phase7-emergency-simulation.test.ts`, `emergency-otp.test.ts` (mock only).

## 9. AI baseline comparison

| Check | Result |
|---|---|
| SHA-256 before vs after Phase 7H: `ai-service/app/identity.py`, `risk.py`, `confirmation.py` (identity confirmation), `risk_inputs.py` (input assessment), `schemas.py`, `data/demo.json`, `tests/fixtures/phase7_baseline.json`, `lib/ai-demo.ts`, `services/ai/demo-service.ts` | **All UNCHANGED** |
| Baseline-equality tests (`test_phase7_baseline.py`, 5 tests): model coefficients, intercept and full identity and risk outputs for all four demo cases | **Pass** |
| Live browser check | Same values: 92.17 CRITICAL with +25 for SpO₂ 80% |

## 10. Remaining limitations

- **The model:** queue scores still come from the synthetic, formula-labelled model. It is not ESI and not clinically validated.
- **Concurrency is optimistic.** A clinician whose view is stale gets a conflict and must reload; there is no live push update.
- **Mixed persistence:** OTP challenges and receipts are still deliberately in memory (short-lived secrets; a restart invalidates them). Decisions and events are in the database.
- **Synthetic data persists:** demonstration rows stay in the local database (1 encounter, 2 decision events, 4 demo events from the browser run). They are clearly marked synthetic, and no reset was done.
- **Pseudonymous actors:** the UI and API show tags such as `user-72da8a45`, not names.
- **History extraction:** still rule-based over one transcribed synthetic patient; MedGemma is not integrated.
- **Unexplained blockchain event:** the second confirmed blockchain transaction (block 4639, 2 Nov) predates Phase 7 and is unrelated to this phase.

## 11. Git status

- **Branch:** `dev/besu-phase2-verification`. The staged diff is empty; nothing was committed, pushed, stashed, reset or cleaned.
- **New files are untracked:** the migration, the SQL test, the new tests and this report.
- **Modified tracked file:** `app/(dashboard)/admin/audit/page.tsx`.
- **Other work:** all other dirty and untracked work is preserved.
