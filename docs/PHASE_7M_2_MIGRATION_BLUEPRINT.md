# ABEHA Phase 7M.2 — Migration 010 Blueprint (`010_emergency_dual_pathway_foundation.sql`)

**Status:** preparation and inspection only. **The migration file has not been created or applied.**
**Update 1 (11 Nov 2026):** the owner approved **F1 Option 1 in principle**, with conditions C1–C8 (§2.1). The F1 design
now uses an **explicit legacy allowlist**, not `IS DISTINCT FROM`. F4 is tracked as pre-production blocker **SEC-F4**
(§2.2). No SQL was drafted or applied.
**Update 2 (11 Nov 2026):** the owner chose **F2 Option B**. New free-text attestation and identity-evidence fields move to
a separate restricted table, `emergency_request_attestations` (§2.3). No SQL was drafted or applied.
**Update 3 (11 Nov 2026):** review corrections RV-1 … RV-6 (table below). **G-1a remains pending.** No SQL was drafted,
no database was queried, and Docker was not started.

**Review corrections (Update 3)**

| # | Correction | Sections |
|---|---|---|
| RV-1 | NULL-safe `ck_dp1_reason_placeholder` requiring a non-NULL, explicitly listed `reason_code` (verified 008:57–59); unknown, mismatched and free-text values rejected; legacy free text preserved; tests RC-1 … RC-9 | §2.3, §4.1, §5, §7.1b |
| RV-2 | One canonical identity method: the **existing `identity_basis`**. `identity_resolution_method` is removed. Existing `identity_confirmed_by` / `identity_confirmed_at` are reused for the primary clinician and time, plus one new `identity_second_clinician`. CHECKs, trigger, map, outline and tests aligned. | §2.3, §4.1, §5, §7.1b |
| RV-3 | Exact `ck_new_pathway_policy` text; NULL-safety analysis; INSERT and UPDATE coverage; a new **immutability trigger** so a new-policy row can never be downgraded to a legacy shape (which would re-open F1's legacy path); tests K12 … K19 | §2.5, §4.1, §5, §7.1c |
| RV-4 | F1 privileges: one consistent statement. The exact live ACL (including any PUBLIC entry) and the effective privileges must be verified and preserved exactly; there are no assumed "true/true/true" values. | §1.4, §2.1, §4.2, §7.1a |
| RV-5 | File-and-line inventory of every `emergency_requests.reason` consumer; narrative-containment rules; `recorded_by = requester_id`; mandatory attestation-read authorization tests before any read RPC or feature enablement; new outbox-CID finding added to SEC-F4 | §2.2, §2.3, §2.4, §7.1b, §11 |
| RV-6 | Dry-run safety: a unique, run-created disposable database with an identity marker; cleanup only after a positive identity check; never drop pre-existing or unidentified databases; no volume operations | §9.4 |

**Update 4 (11 Nov 2026): immutability safeguard.** G-1a remains pending.

| # | Correction | Sections |
|---|---|---|
| UP4-1 | `policy_version` and `pathway` are immutable after insert on **all** rows, including legacy ↔ legacy and `standard_otp` ↔ `critical_break_glass` | §2.5 |
| UP4-2 | `reason_code` and the `reason` placeholder are immutable after insert on `dual-pathway-v1` rows | §2.5 |
| UP4-3 | Normal lifecycle and operational fields stay updatable (explicit list) | §2.5 |
| UP4-4 | File-and-line inventory of every legacy UPDATE path (004, 008, 009, the seed upsert, test UPDATEs): none touches the frozen fields; plus a live `pg_proc` scan at apply time | §2.5, §1.4 item 10a |
| UP4-5 | New tests IM-1 … IM-14 (prohibited changes fail **and the row is unchanged**) and LC-1 … LC-14 (legacy and v1 lifecycle compatibility); the RV-3 trigger is superseded | §4.1, §5, §7.1c, §7.1d, §7.1e |

**Update 5 (11 Nov 2026): G-1f scope freeze and identity freeze.** Update 4 is approved in principle; G-1a remains pending.

| # | Change | Sections |
|---|---|---|
| UP5-1 | Digest inputs identified. **No implementation exists yet**; the authoritative spec is design §7.5 (lines 556–560). The exact canonical computation is defined for 010. | §2.6 |
| UP5-2 | All 9 digest inputs plus `scope_digest` frozen after insert (IM-A, IM-B, IM-D); the digest is computed at insert by the database; a mismatched supplied digest is rejected | §2.5, §2.6, §4.1, §5 |
| UP5-3 | A scope change requires a new request and a new explicit approval (or a new Pathway B activation) | §2.6 |
| UP5-4 | Approved digest stored in the append-only `emergency_request_decisions` (NOT NULL, bound at insert, one approval per request). ~~Pathway B writes a `clinician_break_glass` decision~~ **superseded by UP6-1** | §2.6, §4.5 |
| UP5-5 | Validator `emergency_scope_is_valid` mandatory on every grant, renewal, list, summary, record access and delivery (gate G-SC) | §2.6, §4.8, §11 |
| UP5-6 | Identity fields frozen once confirmed (IM-E); documented revoke-and-recreate re-verification; `incapacity_attested` frozen on v1 rows (IM-C) | §2.5, §2.7 |
| UP5-7 | Tests SC-1 … SC-16, SC-INS-1 … 5, DEC-1 … 7, VAL-1 … 7, DENY-1 … 5, IDF-1 … 8, LC-15 … LC-17 | §7.1e, §7.1f |

**Update 6 (11 Nov 2026): pathway separation and preference invalidation.** Update 5 is approved in principle; G-1a remains pending.

| # | Change | Sections |
|---|---|---|
| UP6-1 | `emergency_request_decisions` is **Pathway A patient/representative consent only**; `clinician_break_glass` withdrawn | §2.6, §4.5 |
| UP6-2 | New append-only **`emergency_breakglass_authorizations`** (clinician, request, hospital, permission snapshot, authorization basis, scope digest, preference snapshot, attestation flag, time), bound at insert | §2.6, §4.5, §5 |
| UP6-3 | Validator split by pathway: A requires a consent decision; B requires a clinician authorization; a record of the other pathway fails it. `authorized_by_kind` values separated. | §2.6, §4.1, §4.8 |
| UP6-4 | **Preference-version invalidation:** any change since the snapshot ends the old request (grant, activation, renewal, every retrieval); fail closed when unverifiable; no silent update; serialized by locks. Supersedes the Update 5 restrict-only rule. | §2.6a, §4.7, §4.8 |
| UP6-5 | Accurate audit terminology (consent vs clinician authorization) | §2.6a, §4.7 |
| UP6-6 | Validator dependencies listed per call site; renewals bound to digest and snapshot | §2.6, §4.7 |
| UP6-7 | Tests BGA-1 … 8, XP-1 … 7, TERM-1 … 3, PV-1 … 13, DEC-6 (revised), DEC-8, VAL-1/2 (revised), LC-17 (revised) | §7.1e, §7.1f, §7.1g |

**Update 7 (11 Nov 2026): read-transaction concurrency and live credential revalidation.** Update 6 is approved in principle; G-1a remains pending.

| # | Change | Sections |
|---|---|---|
| UP7-1 | Complete transaction boundaries for v1 reads: one server-held transaction keeps the share locks from grant check, preference check and digest check through storage fetch, integrity check, decryption and response preparation; commit, then send. Strict timeouts and failure handling. The legacy "validator RPC, then storage" pattern is explicitly **not** relied on. | §2.6c |
| UP7-2 | The same guarantee for the Emergency Summary, record list, activation, renewal, decisions and attestation reads (single locked DB functions) | §2.6c |
| UP7-3 | Global lock order (patients → preferences → request → permission → append-only rows → records); no-preference patients serialize on the `patients` row; writer wait bounded | §2.6a, §2.6c |
| UP7-4 | New dependency (a server-side PostgreSQL client and a local-only server connection) needs owner approval: **gate G-TX** | §2.6c, §11 |
| UP7-5 | Live credential revalidation (CR-a … CR-g, including continuity) at authorization, activation, renewal and every retrieval; the snapshot never overrides revocation; denials audited; history preserved | §2.6, §2.6b, §4.8 |
| UP7-6 | Tests TX-1 … 12, LO-1 … 3, CRV-1 … 13 | §7.1h |

**Update 8 (11 Nov 2026): runner safeguards.** Update 7 is approved in principle; G-1a and G-TX remain pending.

| # | Change | Sections |
|---|---|---|
| UP8-1 | PostgreSQL 17 `transaction_timeout` (15 s) behind live gate **G-PG17**; ordered settings; why statement and idle timeouts are not total limits; STOP and the watchdog alternative if < 17; the 15 s limit is not claimed until verified | §2.6c, §2.6d-1 |
| UP8-2 | Dedicated local-only login role `abeha_v1_reader` (not created): no superuser, owner, `service_role` or `BYPASSRLS`; EXECUTE only on six SECURITY DEFINER read functions; no table access; credentials server-only and never logged; hosted URLs rejected; pool of 5 with a semaphore, queue limits and a per-user cap | §2.6d-2 |
| UP8-3 | Failure and cancellation: abort storage on DB failure, timeout or client disconnect; discard plaintext; guaranteed rollback and connection destruction; health-gated pool return | §2.6d-3 |
| UP8-4 | Deadlocks: one prescribed order, but **no claim of impossibility**; detection plus safe handling; no content after an aborted transaction; bounded writer retry | §2.6c, §2.6d-4 |
| UP8-5 | Commit is the authorization cut-off; `authorized_prepared` vs `response_send_attempted` (`send_completed` / `send_failed`); never claim receipt (names superseded by the event types in §4.7, Update 14); later changes are not retroactive | §2.6c, §2.6d-5 |
| UP8-6 | Implementation dependencies listed (none installed or created) | §2.6d-6 |
| UP8-7 | Tests TT-0 … TT-4, RS-1 … RS-6, FC-1 … FC-7, DL-1 … DL-4, CD-1 … CD-4 | §7.1i |

**Update 9 (11 Nov 2026): final review preparation (role separation and identity binding).** G-1a, G-TX and G-PG17 remain pending.

| # | Change | Sections |
|---|---|---|
| UP9-1 | Separate roles: `abeha_v1_reader` (LOGIN, EXECUTE on six entry points only, no table access, no superuser or `BYPASSRLS`) and `abeha_v1_fn_owner` (NOLOGIN, owns the entry points, not superuser or database owner, no table access; EXECUTE only on the internal helpers) | §2.6d-2 |
| UP9-2 | Clinician identity bound to the direct transaction by a **single-use, 30 s identity ticket** minted under the user's own Supabase JWT (`auth.uid()` in the database), consumed atomically in `read_begin`; no actor-id parameter; helpers never read JWT settings; no pooled identity leakage | §2.6c, §2.6d-2, §2.6d-2b |
| UP9-3 | `transaction_timeout` (and the other limits) applied as **role defaults** on `abeha_v1_reader`, active from transaction start, verified at checkout; still subject to G-PG17 | §2.6c, §2.6d-1 |
| UP9-4 | Tests RS-7 … RS-11, TT-5, IB-1 … IB-8, POOL-1 … POOL-5 | §7.1i |

**Update 10 (11 Nov 2026): privilege chain and ticket hardening.** Update 9 is approved in principle; G-1a, G-TX and G-PG17 remain pending.

| # | Change | Sections |
|---|---|---|
| UP10-1 | Three roles with an exact chain. `abeha_v1_reader` (LOGIN, entry points only) → entry points owned by `abeha_v1_fn_owner` (NOLOGIN, no table access, EXECUTE on the exact helpers only) → helpers owned by `abeha_v1_helper_owner` (NOLOGIN, not superuser, table owner or `BYPASSRLS`; minimum column-level privileges). `session_user` / `current_user` documented per hop. Removes the Update 9 reliance on migration-owner helpers (a table owner bypasses RLS). | §2.6d-2 |
| UP10-2 | RLS for the helper owner: **role-specific** policies scoped to the ticket consumed in the current transaction (`pg_current_xact_id()`); UPDATE-for-lock policies with `WITH CHECK (false)`; existing global policies unchanged | §2.6d-2 |
| UP10-3 | Logic functions (`emergency_scope_is_valid`, `emergency_current_preference_version`, `emergency_scope_digest`, `emergency_record_types_distinct`) become **SECURITY INVOKER** | §2.6, §2.6d-2, §4.8, §5 |
| UP10-4 | Ticket hardening: a 256-bit CSPRNG token generated by the server; only its SHA-256 digest is sent and stored; issuer under the user's JWT derives `auth.uid()` and the `session_id` claim (no invented claims); atomic exactly-once consumption with a defined winner; bound to user, session, request, record and purpose; immune to session settings; never exposed | §2.6c, §2.6d-2b |
| UP10-5 | Live checks: `session_id` claim and `auth.sessions`; table ownership, RLS flags, migration-owner attributes, `pg_current_xact_id`, `extensions.digest` | §1.4 items 10c, 10d |
| UP10-6 | Tests RS-12 … RS-15, HC-1 … HC-9, TK-1 … TK-16 | §7.1i |

**Update 11 (11 Nov 2026): complete RLS audit and one ticket per transaction.** Update 10 is approved in principle; G-1a, G-TX and G-PG17 remain pending.

| # | Change | Sections |
|---|---|---|
| UP11-1 | Complete inventory of existing policies on every helper-owner table (all `TO PUBLIC` permissive, relying on caller-settable `auth.uid()`, `is_admin()`, `get_user_role()`). The risk of forged claims OR-expanding helper access is documented. The Update 10 "impossible" claim is corrected. | §2.6d-2, §2.6d-2c |
| UP11-2 | Per table and command: a helper-owner **restrictive** cap plus a narrow helper-owner **permissive** grant, both `TO abeha_v1_helper_owner` only; exact scope predicates (clinician, session via consumption, request, patient, record or categories, purpose); no existing policy changed; claim neutralization as defence-in-depth | §2.6d-2c |
| UP11-3 | **One consumed ticket per top-level transaction:** unique partial index on `consumed_xact` plus an explicit check; rollback, expiry, savepoint and connection-reuse semantics; scopes never combine; the transaction id is never relied on alone | §2.6d-2d |
| UP11-4 | Live checks: `pg_policies` snapshot, PUBLIC EXECUTE on the policy helper functions, `xid8` btree | §1.4 item 10e |
| UP11-5 | Tests RA-1 … RA-11, OT-1 … OT-10 | §7.1i |

**Update 12 (11 Nov 2026): acyclic RLS, functional policy evaluation, ticket-only boundary, privilege matrix.** Review of the complete blueprint through Update 11. G-1a, G-TX and G-PG17 remain pending.

| # | Change | Sections |
|---|---|---|
| UP12-1 | **Recursive RLS removed.** `emergency_v1_current_ticket()` reads only `emergency_v1_read_tickets` and returns only `K`. The `emergency_requests` policy uses only `K` and the row's own values. `S_record`, `S_summary`, `S_audit`, `S_log` and the preference tables use a separately scoped `emergency_requests` query. The complete dependency graph is documented and is acyclic. | §2.6d-2c, §2.6d-2e |
| UP12-2 | **Finding:** the existing 004 policy `emergency_requests_select` (PUBLIC) has inline subqueries on `patients`, `doctors` and `hospital_staff`. So the `patients` policy cannot query `emergency_requests` (it would be a cycle), and the helper owner needs column SELECT on `doctors` / `hospital_staff` or every request read fails with `42501`. Resolved with `patient_id` on the ticket and `USING (false)` restrictive policies on the two tables. | §2.6d-2, §2.6d-2c, §2.6d-2e |
| UP12-3 | **RA-10 corrected.** Exact EXECUTE and column privileges the helper owner needs to evaluate applicable PUBLIC policies; in-scope reads must succeed; any permission error fails the test and blocks implementation. No grant to PUBLIC, anon, authenticated or service_role. | §2.6d-2c, §7.1i |
| UP12-4 | **Pre-consumption ticket visibility narrowed.** New ticket-only NOLOGIN owner `abeha_v1_ticket_owner` owns only `emergency_v1_ticket_consume` and has privileges on the ticket table only. The helper owner sees only the ticket consumed in its own transaction (`T_cur`), never pending tickets, and never the digest columns. | §2.6d-2, §2.6d-2b, §2.6d-2d, §2.6d-2f |
| UP12-5 | **One function privilege matrix** for the logic functions and the resolver; §2.6d-2, §4.8 and §5 aligned to it; the service_role / helper_owner conflict resolved | §2.6d-2g, §4.8, §5 |
| UP12-6 | Live checks extended; tests RG-1 … RG-11, TV-1 … TV-7, PM-1 … PM-3 added; RA-10, RS-14 and HC-1 rewritten | §1.4 item 10e, §7.1i |
| UP12-7 | G-1a and its note cover every update through Update 12. **Open item O-12-1** (follow-up transactions) recorded under G-TX. | §2.6d-2f, §11 |

**Update 13 (11 Nov 2026): audit-only follow-up scope (resolves O-12-1).** Owner decision: design the audit-only scope. G-1a, G-TX and G-PG17 remain pending.

| # | Change | Sections |
|---|---|---|
| UP13-1 | **Audit-only follow-up scope** for `emergency_v1_read_fail` and `emergency_v1_read_send_result`: new table `emergency_v1_ticket_followups`, a second ticket-owner function `emergency_v1_ticket_followup_mark`, and a second resolver `emergency_v1_current_followup()`. A follow-up transaction can insert its own audit event and nothing else: no patient, request, record, credential or ticket row is visible. | §2.6d-2h |
| UP13-2 | `S_audit` gains a follow-up branch limited to the follow-up's actor, patient, request and event kind. `S_log` and every SELECT / lock predicate are unchanged. | §2.6d-2c |
| UP13-3 | Read scope and follow-up scope are mutually exclusive in one transaction; one follow-up per transaction (unique index); at most one `send_result` and three `fail` follow-ups per ticket | §2.6d-2d, §2.6d-2h |
| UP13-4 | The ticket-only owner now owns exactly two functions and has privileges on the two ticket tables only; dependency graph and privilege matrix extended | §2.6d-2, §2.6d-2e, §2.6d-2f, §2.6d-2g, §4.8, §5 |
| UP13-5 | Tests FU-1 … FU-13; TV-3 amended. A stale ownership line in §2.6d-6 corrected. | §2.6d-6, §7.1i |
| UP13-6 | G-1a covers Updates 3 through 13; O-12-1 closed in G-TX | §11 |

**Update 14 (11 Nov 2026): final documentation corrections.** Documentation only; nothing in this document has been implemented or executed. G-1a, G-TX and G-PG17 remain pending owner decisions.

| # | Change | Sections |
|---|---|---|
| UP14-1 | **Ticket-owner RLS on `emergency_v1_ticket_followups` completed.** Exact SELECT and INSERT policies; SELECT limited to the follow-up of the current transaction; INSERT bound to the supplied ticket's scope and window; no UPDATE or DELETE; `attempt_no` allocated by insert-and-retry without reading other rows; no access for browser roles or `service_role` | §2.6d-2f, §2.6d-2h, §2.6d-2e |
| UP14-2 | **Audit events and outcomes reconciled.** The `outcome` constraint is **not** changed: it stays `success`, `denied`, `info`. The new states become explicit **event types** with a fixed outcome mapping. Complete event list (42 names, no ellipsis). `record_authorized_prepared` means authorization and preparation only. | §4.7, §2.6a, §2.6c, §2.6d-3, §2.6d-5, §2.6d-2c, §2.6d-2h, §5 |
| UP14-3 | **Helper-owner access to `emergency_request_attestations` removed** (no grant, no policy). The undefined "summary-safe columns" are gone. G-AR is unchanged. | §2.6d-2, §2.6d-2c, §2.6d-2e |
| UP14-4 | **`fail` versus `send_result` made exclusive.** `fail` only for an **unconsumed** ticket (rolled-back read); `send_result` only for a ticket consumed by a committed read; a read transaction cannot write a follow-up event; the ambiguous-commit case is defined | §2.6d-2h, §2.6d-3 |
| UP14-5 | Live checks for the audit constraints; tests FR-1 … FR-10, AE-1 … AE-8, AT-1 … AT-3, FS-1 … FS-8; FU-1, FU-4, FU-8, FU-9, FC-3, CD-1, CD-2, CD-4 and M-audit reworded | §1.4 item 10f, §7.1, §7.1i |
| UP14-6 | G-1a covers Updates 3 through 14; G-TX test list extended | §11 |

**Update 15 (11 Nov 2026): final verification corrections.** Result of a sequential read of the whole document (lines 1 to 2593 of the Update 14 text). Documentation only; nothing has been implemented, executed or verified against a database. Docker was not touched. G-1a, G-TX and G-PG17 remain pending owner decisions.

| # | Correction | Sections |
|---|---|---|
| UP15-1 | **`attempt_no` allocation specified exactly.** PL/pgSQL loop of `INSERT … ON CONFLICT ON CONSTRAINT … DO NOTHING RETURNING`, with **no exception block**, so no unrelated error can be swallowed. The Update 14 text ("each try is its own sub-block") did not say what was caught. | §2.6d-2h, §5 |
| UP15-2 | **Ambiguous-commit race closed.** The `fail` mark now takes `FOR SHARE` on the ticket, so it waits for an in-flight consuming transaction. Update 14 claimed "exactly one of the two can succeed" without this lock, which was not true while a commit was still in progress. The ticket owner's UPDATE policy is adjusted so the lock is possible and an expired ticket still cannot be consumed. | §2.6d-2f, §2.6d-2h |
| UP15-3 | **Read-transaction denial events reconciled.** §2.6b named `clinician_breakglass_denied` for a denied Pathway B retrieval, which `S_audit` (Update 14) would reject. A denied v1 retrieval is always `record_access_denied`, with the reason as a fixed code in `detail`. `S_audit` now also fixes the outcome of each read event. `preference_version_changed` is mapped to `denied`. The denial reason is **not** stored in `reason_code`, which keeps the request's clinical reason code. | §2.6, §2.6b, §2.6d-2c, §4.7 |
| UP15-4 | **Stale statements corrected:** ticket consumed as the ticket owner (§2.6c step 2); v1 failures use the `record_read_*` events, not `record_delivery_failed` (§2.6c, TX-6); the ticket owner has two functions and two tables (§2.6d-2); `fn_owner` may execute both ticket functions (§2.6d-2, RS-14); the helper owner never updates (RA-6); an unknown token leaves no database audit row (IB-2); roles and the follow-up table added to the dependency list (§2.6d-6) | as listed |
| UP15-5 | Live checks for `ON CONFLICT` privileges and policy behaviour; tests AN-1 … AN-11 and AE-9; FR-10 and FS-7 refined | §1.4 item 10g, §7.1i |
| UP15-6 | G-1a covers Updates 3 through 15; G-TX test list extended | §11 |

**Update 16 (15 Nov 2026): final documentation corrections.** Documentation only; nothing has been implemented, executed or verified against a database. G-1a, G-TX and G-PG17 remain pending owner approval.

| # | Correction | Sections |
|---|---|---|
| UP16-1 | **`ON CONFLICT` privileges made unconditional.** PostgreSQL requires SELECT privilege on the columns of the conflict target, including the columns of a named arbiter constraint. The ticket owner's privileges on `emergency_v1_ticket_followups` are therefore `INSERT` and `SELECT (followup_id, marked_xact, ticket_id, kind, attempt_no)`. Its SELECT policy is unchanged (`marked_xact = pg_current_xact_id()`), so it still cannot read earlier follow-ups or other clinicians' rows. | §1.4 item 10g, §2.6d-2e, §2.6d-2f, §2.6d-2h, §5, §7.1i |
| UP16-2 | **Follow-up locking boundary clarified.** The earlier principle said a follow-up transaction takes no lock and reads no ticket row. That conflicted with the Update 15 `FOR SHARE` lock. The ticket-owner mark function locks exactly one ticket row for `kind = fail`; the helper-owner audit step reads and locks nothing; no patient or clinical row is locked. | §2.6d-2e, §2.6d-2f, §2.6d-2h, AN-11, FS-7, FU-3 |
| UP16-3 | **Docker status corrected.** Docker was already running in the background according to the owner; it was not started, stopped, restarted or reconfigured, and its health and the live database state were not verified. G-2 and the related checklist lines are reworded. | Status section, §9.1, §10 R1, §11 G-2, §12 |
| UP16-4 | Test AN-12 added; FR-1, FR-2, FU-3, AN-11 and FS-7 reworded; G-1a covers Updates 3 through 16 | §7.1i, §11 |

**Update 17 (15 Nov 2026): final concurrency and RLS corrections.** Documentation only; nothing has been implemented, executed or verified against a database. G-1a, G-TX and G-PG17 remain pending owner approval.

| # | Correction | Sections |
|---|---|---|
| UP17-1 | **Ambiguous-commit classification.** A rejected `fail` mark did not prove that the read committed: an unconsumed ticket that has used its three `fail` attempts is also refused. The mark function now returns one of four **internal** results (`marked`, `consumed_by_committed_read`, `attempts_exhausted`, `rejected`) to the trusted server. Only `consumed_by_committed_read` starts the `send_result` recovery. The browser still gets only the generic response. The three-attempt limit is unchanged. | §2.6d-2, §2.6d-2h, §2.6d-3, §5 |
| UP17-2 | **AN-5 corrected.** RLS `WITH CHECK` is evaluated before ordinary constraints, so an unknown `ticket_id` or an invalid `kind` is an RLS denial, not a foreign-key or CHECK error. Each AN-5 case now states its role, policy and execution context; the foreign-key case is an isolated constraint test. | §2.6d-2h, §7.1i |
| UP17-3 | **Constraint name frozen:** `emergency_v1_ticket_followups_attempt_key`. It is no longer described as an example. | §1.4 item 10g, §2.6d-2f, §2.6d-2h, §5, §7.1i |
| UP17-4 | **60-second send-result window clarified.** The blueprint defines **no** maximum duration for sending the response, so none is claimed. A send result that arrives outside the window is not recorded in the database; this is accepted as best-effort audit, with defined consequences. The window is measured from the start of the read transaction, not from its commit. | §2.6d-2h, §2.6d-5, §7.1i |
| UP17-5 | Tests MS-1 … MS-8 and SW-1 … SW-4 added; AN-1, AN-2, AN-4, AN-5, FR-3, FR-6, FR-8, FR-10, FS-3, FS-4, FS-6, FS-7, FS-8, FU-8, FU-9, FU-10, CD-1 and CD-2 reworded; G-1a covers Updates 3 through 17 | §7.1i, §11 |

**Update 18 (16 Nov 2026): retry outcome handling.** Documentation only; nothing has been implemented, executed or verified against a database. G-1a, G-TX, G-PG17, G-2, G-3 and G-4 keep their existing pending states.

| # | Correction | Sections |
|---|---|---|
| UP18-1 | **Complete two-attempt result flow.** The same result mapping applies to the initial `emergency_v1_read_fail` call and to its one permitted retry. Update 17 said a `rejected` result or a lock timeout leads to "no `send_result` call", which could be read as forbidding recovery even when the retry explicitly returns `consumed_by_committed_read`. It does not: that result always triggers the recovery, on either call. There is still exactly one retry. | §2.6d-2h, §2.6d-3 |
| UP18-2 | Tests: MS-7 rewritten; MS-9 … MS-15 added for the retry outcomes and the "never both events" invariant | §7.1i |
| UP18-3 | Wording reconciled: the recovery write of `response_send_failed` is described the same way in §2.6d-2h, §2.6d-3 and §2.6d-5; internal result names, token values and ticket metadata never reach browser responses, headers, URLs or client bundles. No numerical retry delay and no send timeout is introduced. | §2.6d-2h, §2.6d-3, §2.6d-5 |

**Update 19 (16 Nov 2026): client-response consistency.** Documentation only; nothing has been implemented, executed or verified against a database. G-1a, G-TX, G-PG17, G-2, G-3 and G-4 keep their existing pending states.

| # | Correction | Sections |
|---|---|---|
| UP19-1 | **All four internal mark results are equally private.** Update 17 said the client response is the same "for every result other than `marked`", which implied `marked` could produce a different response. It cannot: no internal result ever determines the client-facing response. `marked` means only that the follow-up row was inserted; it says nothing about a successful read or delivery. A disconnected client receives no response at all, and this is no longer described as a returned generic error. | §2.6d-2h, §2.6d-3, §2.6d-5 |
| UP19-2 | MS-8 rewritten to test all four results, connected and disconnected clients, browser-visible locations, the permitted log fields, and the meaning of `marked` | §7.1i |
| UP19-3 | Consistency sweep of client-response and mark-result wording. The Update 18 retry behaviour is unchanged. No new response status, retry count, timeout or audit event. | §2.6d-2h, §2.6d-3, §2.6d-5, §7.1i |

**Update 20 (16 Nov 2026): G-2 read-only live verification results.** The owner stated that G-1a is approved and asked for the G-2 read-only verification. It was run on 16 Nov 2026 against the local development database, in `READ ONLY` transactions ended with `ROLLBACK`. Nothing in the database, Docker or the repository was changed. Migration 010 has not been drafted or applied.

| # | Change | Sections |
|---|---|---|
| UP20-1 | Live results recorded for §1.4 items 1 to 11 (those that can be checked read-only) | §1.3a, §1.4 |
| UP20-2 | **Correction from live evidence:** the five policy functions of set F have **no** PUBLIC EXECUTE. The helper owner therefore **needs** an EXECUTE grant on each of them (to `abeha_v1_helper_owner` only). The earlier "no new function grant is needed" statement is withdrawn. | §2.6d-2c, §2.6d-2g |
| UP20-3 | `has_active_emergency_access`: the live ACL has no PUBLIC entry; the exact snapshot to preserve is recorded | §1.3a, §2.1 |
| UP20-4 | The migration owner `postgres` is not a superuser; it owns the tables and has `BYPASSRLS` and `CREATEROLE` | §1.3a, §2.6d-2e |
| UP20-5 | New pre-existing finding F6: `anon` and `authenticated` hold TRUNCATE on `emergency_requests` (not addressed by 010) | §2 |
| UP20-6 | Gates: G-1a recorded as approved on the owner's statement; G-1b′ confirmed live; G-2 read-only part done; G-PG17 version check passed, behavioural probe still pending; G-TX, G-3 and G-4 unchanged | §9.1, §11 |

**Update 21 (17 Nov 2026): partial verification of item 10c.** Documentation only. This update records the results of the Stage B check of §1.4 item 10c, run on 17 Nov 2026 and supplied by the project owner for this record. The check was **not repeated** for this update, and no database was queried while writing it.

**Confirmed (reported results):**
- The app's built-in browser already contained a local Supabase authentication cookie.
- It belonged to the synthetic account `22222222-2222-4222-a222-000000000005`.
- The token was issued by the local auth server at `127.0.0.1:54321` and had not expired.
- The decoded token contained a non-empty `session_id` claim.
- The corresponding `auth.sessions.id` row existed.
- That row's `user_id` matched the token's `sub`.
- The existing session was used. No login and no token refresh was performed.
- No token, refresh token or cookie value was printed or stored.

**Not verified:**
- `auth.jwt() ->> 'session_id'` readability inside an authenticated PostgREST RPC remains **unverified**.
- No suitable existing RPC was available to demonstrate it: no function in migrations 001 to 009 reads `session_id` from the JWT.
- Creating a new RPC is outside the scope of this stage and was not attempted.

**No-change evidence (reported):**
- The database query ran in a `READ ONLY` transaction and ended with `ROLLBACK`.
- `pg_current_xact_id_if_assigned()` returned NULL.
- `auth.sessions.refreshed_at` for that session remained NULL before and after.
- The session count remained 34 across 7 users.
- Git, Docker, the migration history and the repository files were unchanged.
- No blueprint update had been made before this Update 21.

| # | Change | Sections |
|---|---|---|
| UP21-1 | Item 10c recorded as **partially verified**: claim-to-session binding verified; PostgREST RPC readability unverified | §1.3a, §1.4 item 10c |
| UP21-2 | Gate wording adjusted only to reflect the partial 10c result. **G-2 remains open.** Item 10g, the G-PG17 probe TT-1 and the §9.4 dry run remain pending; UP20-2 remains pending owner confirmation; G-TX, G-3 and G-4 remain pending; `ENABLE_EMERGENCY_ACCESS=false` is unchanged. | §9.1, §11 |

**Update 22 (17 Nov 2026): G-2 item 10g verified on a disposable database.** Documentation only. This update records the item 10g verification run performed by Claude Code on 17 Nov 2026 and reported to the project owner. The tests were **not repeated** for this update, and no database was queried while writing it.

**Disposable database:**

| Item | Value |
|---|---|
| Name | `abeha_p7m2_dryrun_20261117T134711_985b3ae6` |
| Run ID | `189be22d-cff3-4482-be32-8442e8d259b0` |
| OID | `49484` |
| Marker | `abeha-dryrun run_id=189be22d-cff3-4482-be32-8442e8d259b0 created_at=2026-11-17T13:47:11.433Z creator=phase7m2` |

- The copy was created with the recovered 7L method: created as `supabase_admin`; schema `extensions` pre-created with `uuid-ossp` and `pgcrypto`; `pg_dump` of `public`, `auth` and `extensions` (`--no-publications --no-subscriptions`); restored as `supabase_admin`.
- The restore produced the same two expected "already exists" errors documented by 7L (schemas `extensions` and `public`).
- The source database `postgres` was not modified: it was only read by the dump and by read-only baseline queries.

**Test setup (in the disposable database only):** a test schema with a table of the §2.6d-2h shape (`followup_id`, `ticket_id`, `kind`, `attempt_no`, `marked_xact`) and the unique constraint `emergency_v1_ticket_followups_attempt_key` on `(ticket_id, kind, attempt_no)`; RLS on, with permissive and restrictive SELECT and INSERT policies on `marked_xact = pg_current_xact_id()`. All privileges were revoked from PUBLIC, `anon`, `authenticated` and `service_role`; the existing role `anon` (not superuser, no `BYPASSRLS`) was then granted only schema USAGE, table INSERT, and SELECT on `followup_id`, `ticket_id`, `kind` and `attempt_no`. No cluster-wide role was created or altered.

**Test results:**

| Test | Result |
|---|---|
| 10g-A — Insert with required privileges | PASS |
| 10g-B — Missing arbiter-column and RETURNING privileges | PASS |
| 10g-C — Hidden conflicting row | PASS |
| 10g-D — Concurrent conflict, first transaction commits | PASS |
| 10g-E — Concurrent conflict, first transaction rolls back | PASS |
| 10g-F — `lock_timeout` of 2 seconds | PASS |

**Observations:**
- Missing SELECT privilege on each arbiter column (`ticket_id`, `kind`, `attempt_no`, each tested separately) produced SQLSTATE `42501`.
- Missing SELECT privilege on `followup_id` prevented `RETURNING` (`42501`); the same insert without `RETURNING` succeeded.
- A hidden conflicting row (committed by an earlier transaction) caused `DO NOTHING` without an RLS error, returned no row, and remained unreadable; exactly one row existed for the key.
- Concurrent commit: the second transaction waited on the first (lock `transactionid`, about 3 s) and then did nothing; one committed row.
- Concurrent rollback: the second transaction waited and then inserted its own row; one committed row, so the rolled-back attempt did not consume the key.
- `lock_timeout` of 2 s produced SQLSTATE `55P03` after about 2,003 ms; both sessions rolled back and no row remained for the key.
- The first 10g-F attempt was malformed (a syntax error in the test script); its transaction was rolled back with no effect. The reported PASS comes from the corrected rerun.
- After every test: no duplicate key, every row hidden from `anon` in a new transaction, no unintended privilege for `anon`, `authenticated` or `service_role`, and no open transaction.

**Privilege clarification (no architecture change):** SELECT on `marked_xact` was not needed for the `ON CONFLICT` insert, its `RETURNING`, or the RLS policies in the isolated test. The blueprint's SELECT privilege on `marked_xact` for the ticket owner (Update 16, §2.6d-2f) **remains required**, because the mark function's own-transaction check reads `marked_xact` directly. This is not a defect and does not authorize removing that privilege.

**Cleanup and integrity:**
- All five §9.4 identity checks passed: name pattern, name equal to the run log, OID equal to the run log, marker equal to the run log, name not protected.
- The disposable database was dropped with `DROP DATABASE … WITH (FORCE)` from a connection to `postgres`.
- After cleanup, the `pg_database` listing (names and OIDs) matched the pre-run listing.
- All 53 source table row counts (`public` and `auth`) matched the immediate pre-run baseline.
- `schema_migrations` remained `001` to `009`.
- Docker containers, start times, restart counts and the volume listing were unchanged.
- Git porcelain status was identical before and after.

**Baseline discrepancy relative to 16 Nov 2026 (§1.3a item 7):** `emergency_access_audit` was 12 rather than 11, and `emergency_otp_challenges` was 2 rather than 1. These differences existed **before** the item 10g run and did not change during it. They are not attributed to this test.

| # | Change | Sections |
|---|---|---|
| UP22-1 | Item 10g recorded as **verified on a disposable copy**; all six tests PASS | §1.3a, §1.4 item 10g |
| UP22-2 | Status references updated for item 10g only. **G-2 remains open**: still pending are the PostgREST RPC part of item 10c, TT-1, and the full §9.4 Migration 010 dry run. UP20-2, G-TX, G-PG17, G-3 and G-4 are unchanged. `ENABLE_EMERGENCY_ACCESS=false` is unchanged. | §2.6d-2h, §9.1, §11 |

**Update 23 (17 Nov 2026): G-PG17 SET LOCAL transaction_timeout probe verified; role-default TT-1 remains outstanding.** Documentation only. This update records the G-PG17 disposable-copy verification run performed by Claude Code on 17 Nov 2026, from the report supplied by the project owner. The probe was **not repeated** for this update, and no database was queried while writing it.

**Disposable database:**

| Item | Value |
|---|---|
| Name | `abeha_p7m2_dryrun_20261117T135949_efabc9e5` |
| Run ID | `353baac6-ea13-42b6-a9ad-398c84306335` |
| OID | `51094` |
| Marker | `abeha-dryrun run_id=353baac6-ea13-42b6-a9ad-398c84306335 created_at=2026-11-17T13:59:49.033Z creator=phase7m2` |
| Server | PostgreSQL 17.11; `server_version_num` = 170011 |
| `transaction_timeout` | Present, context `user`, default `0` |
| Method | The established 7L disposable-copy procedure |
| Dump | 547,389 bytes; SHA-256 `68bdc959…6942` |

**Probe (the §2.6d-1 G-PG17 step-3 `SET LOCAL` probe):**
- Executed as role `postgres` (not a superuser) on the disposable copy.
- `BEGIN` succeeded.
- `SET LOCAL transaction_timeout = '15s'` succeeded; `SHOW transaction_timeout` returned `15s`.
- The first `pg_sleep(6)` completed in 6.009 s; the second in 6.004 s.
- The third sleep was interrupted at about 15 s from transaction start.
- PostgreSQL returned `FATAL: 25P04: terminating connection due to transaction timeout`, and the connection closed.
- Backend PID 2780 no longer existed when checked from a fresh connection; psql exited with code 2.
- No client-side timeout or other active timeout caused the termination (`statement_timeout`, `idle_in_transaction_session_timeout` and `lock_timeout` were `0`).
- The result satisfies the §2.6d-1 step-3 acceptance criteria.

**§2.6d-1 step-3 SET LOCAL probe: VERIFIED on disposable copy.**

**Cleanup and integrity:**
- All seven disposable-database identity checks passed (name pattern, name equal to the run log, run ID in the marker, OID equal to the run log, marker equal to the run log, not protected, not the source database).
- The disposable database was dropped with `DROP DATABASE … WITH (FORCE)` from a connection to `postgres`.
- Only the verified temporary directory `/tmp/p7m2_tt1_efabc9e5` was removed.
- Source database names and OIDs matched the pre-run baseline; `schema_migrations` remained `001` to `009`; all 53 source table counts matched the immediate pre-run baseline.
- Docker container IDs, statuses, start times and restart counts matched; Docker volumes matched.
- Git branch, HEAD, staged count and complete porcelain status matched.
- The blueprint and architecture document hashes were unchanged during the test.
- The source `transaction_timeout` remained `0`. No role, database configuration or cluster setting was changed.

**Unresolved: two definitions of TT-1.** The blueprint defines TT-1 in two materially different ways. Update 23 records both and does **not** choose between them.

| | Definition A: §2.6d-1, G-PG17 step 3 | Definition B: §7.1i, TT-1 (Update 9) |
|---|---|---|
| Role | Any role on the disposable copy | The future `abeha_v1_reader` login role |
| How the limit is set | `SET LOCAL transaction_timeout = '15s'` inside the transaction | Role-level timeout defaults; **no** `SET` or `SET LOCAL` in the transaction |
| Workload | A deliberately slow probe (for example `pg_sleep(16)` split across statements), in a rolled-back or disposable context | A delivery-shaped sequence of short statements and idle gaps, each under its own limit, totalling more than 15 s |
| What it proves | That PostgreSQL enforces `transaction_timeout` on this server | That the **role default** terminates the transaction at about 15 s from transaction start |
| Status | **Verified (Update 23)** | **Unverified** |

- §2.6d-1 also states that `SET LOCAL transaction_timeout` after `BEGIN` is **not** the primary mechanism, and that TT-1 proves the role-default behaviour. That statement stands unchanged.
- The two definitions conflict in their verification scope. Update 23 does **not** establish that the role-default mechanism works.
- The project owner must resolve the definition conflict before G-PG17 can be considered fully satisfied. No approval is implied by this update.

| # | Change | Sections |
|---|---|---|
| UP23-1 | §2.6d-1 step-3 `SET LOCAL` probe recorded as verified on a disposable copy; §7.1i role-default TT-1 recorded as unverified; the definition conflict recorded | §1.3a, §1.4 item 10b, §2.6d-1, §7.1i |
| UP23-2 | Status references updated. **G-PG17 is not closed**: it awaits resolution of the conflicting TT-1 definitions and the role-default verification. **G-2 remains open.** Item 10c (RPC part unverified; partial overall), item 10g (verified), the §9.4 dry run, Migration 010 (undrafted and unapplied), UP20-2, G-3 and G-4 are unchanged. `ENABLE_EMERGENCY_ACCESS=false` is unchanged. | §9.1, §11 |

**Update 24 (17 Nov 2026): TT-1 definition conflict resolved; §7.1i role-default test designated authoritative.** Documentation only. This update records a **project-owner decision**. It does not authorize role creation, any database or configuration change, further testing, Migration 010 drafting, or the closure of any gate.

**A. Authoritative TT-1 definition.** **§7.1i is the authoritative TT-1 acceptance test**, identified as **TT-1 — role-default `transaction_timeout` behavioural test**. Its acceptance criteria are unchanged. The test must:
- run as the future `abeha_v1_reader` login role;
- use the role-level timeout defaults defined in §2.6c and §2.6d-1 (`statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s);
- issue no `SET` and no `SET LOCAL` inside the tested transaction;
- execute the delivery-shaped sequence of short statements and idle gaps defined in §7.1i, each under its own limit, totalling more than 15 s;
- show termination at about 15 s **from transaction start**;
- show that the configured role-default `transaction_timeout` is what took effect.

**B. Separate capability verification.** The §2.6d-1 step-3 probe (`SET LOCAL transaction_timeout = '15s'` with a slow probe) is retained as a **separate capability verification**, identified from now on as **TT-CAP-1 — `SET LOCAL` `transaction_timeout` capability probe**.
- It **passed** on a disposable database, as recorded in Update 23. That evidence and its verified status are unchanged.
- It shows that PostgreSQL enforces a transaction timeout set locally on this server.
- It does **not** establish that `abeha_v1_reader` has the intended role-level defaults, that role defaults are applied at connection start, that the connection runner verifies the timeout settings at checkout (TT-5), or that the §7.1i delivery-shaped test passes.

**C. Naming and references.**
- Before this update, the §2.6d-1 step-3 text said "This is test TT-1". That label now reads TT-CAP-1. The G-PG17 gate row's Update 20 wording is annotated the same way.
- **TT-1** now refers only to the §7.1i role-default test.
- Earlier change-log rows (UP20-6, UP21-2, UP22-2) and the Update 23 entry are historical records and are not rewritten. Where they say "TT-1" for the step-3 probe, read TT-CAP-1.
- TT-0, TT-2 … TT-4 and TT-5 are unchanged in scope and name.

**D. Timeout configuration unchanged.** The intended role defaults above and the connection-runner requirement to verify them at connection checkout (§2.6d-1, TT-5) are unchanged. They have **not** been installed or tested on any role.

**E. Isolation prerequisite for running TT-1.**
- PostgreSQL roles are **cluster-wide**, not database-local.
- Creating `abeha_v1_reader` inside a disposable database that shares the existing ABEHA PostgreSQL cluster is therefore **not** sufficient isolation.
- The eventual TT-1 run must use a genuinely isolated PostgreSQL instance or cluster, or another explicitly approved test environment that prevents changes to the existing ABEHA cluster. It must not create or alter roles in the existing ABEHA cluster.
- No such environment is specified or provisioned by this update.
- Update 24 authorizes **no** role creation, **no** `ALTER ROLE`, **no** `ALTER DATABASE` and **no** cluster configuration change. No source database or persistent Docker volume was modified for this update.

**F. Resulting status.**

| Requirement | Status |
|---|---|
| PostgreSQL version check | Verified |
| `transaction_timeout` availability | Verified |
| TT-CAP-1, the §2.6d-1 `SET LOCAL` capability probe | Verified |
| TT-1, the authoritative §7.1i role-default test | **Unverified** |
| Connection-runner checkout verification (TT-5) | **Unverified** |
| G-PG17 | **Open** |
| G-2 | **Open** |

Item 10c (RPC part unverified; partial overall), item 10g (verified), the §9.4 dry run (outstanding), Migration 010 (undrafted and unapplied), UP20-2 (pending owner confirmation), G-TX, G-3 and G-4 (pending) and `ENABLE_EMERGENCY_ACCESS=false` are unchanged. This decision approves no pending gate.

| # | Change | Sections |
|---|---|---|
| UP24-1 | Owner decision recorded: §7.1i TT-1 is the authoritative acceptance test; the step-3 probe is the separate capability probe TT-CAP-1 | §1.3a, §1.4 item 10b, §2.6d-1, §7.1i |
| UP24-2 | Cluster-wide role isolation prerequisite for running TT-1 | §2.6d-1, §7.1i |
| UP24-3 | Status references updated; G-PG17 and G-2 remain open | §1.3a, §1.4, §9.1, §11 |

**Update 25 (17 Nov 2026): consolidated TT-1 / TT-5 specification review (proposed; nothing executed).** Documentation only. This update records a specification review by Claude Code. It **proposes** values and procedures; it does **not** record any owner decision. No test was executed, no environment was provisioned, no role was created, and every status is unchanged.

**25.1 Requirements already established by the project (source).**
- Role defaults (§2.6c, §2.6d-1): `statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s, set with `ALTER ROLE abeha_v1_reader SET …` and read at session start.
- TT-1 (§7.1i, authoritative by Update 24): run as `abeha_v1_reader`; role defaults; no `SET` or `SET LOCAL` in the transaction; short statements plus idle gaps, each under its own limit, totalling more than 15 s; terminated at about 15 s from transaction start by `transaction_timeout`; a genuinely isolated cluster (Update 24 E).
- The idle gap models the client sitting idle, "for example, a stuck storage fetch" (§2.6c); the v1 storage fetch is limited client-side to 8 s (§2.6c).
- TT-5 (§7.1i) and §2.6d-1: the runner checks all four values at connection checkout; a connection whose values **differ** from the role defaults is destroyed and not used, and the runner fails closed; it may only tighten values per transaction with `SET LOCAL`, never loosen them; it issues no session-level `SET`.
- §2.6d-2b item 9: checkout also asserts a clean session, otherwise the connection is destroyed. §2.6d-3: a destroyed or lost connection is never returned to the pool, and the client gets a generic 503.
- TT-CAP-1 (Update 23) observed, on this PostgreSQL 17.11 build, `FATAL` `25P04` "terminating connection due to transaction timeout", with the connection closed.

**25.2 Inconsistency found in the source (not changed).** O-25-1: §2.6c, step 1 of the v1 delivery sequence, says "`BEGIN` (READ COMMITTED) on the server connection; set the timeouts". Since Update 9 the timeouts are role defaults, and the runner may only **tighten** them with `SET LOCAL`. Step 1 should probably read "the timeouts are already in effect as role defaults; optionally tighten with `SET LOCAL`". This needs the owner's clarification. TT-1 is unaffected: it forbids any `SET` in the tested transaction.

**25.3 TT-1 gaps G1 to G5.**

| Gap | What the source says | Proposed resolution (Claude Code) | Status |
|---|---|---|---|
| G1 Workload | Short statements and idle gaps, each under its limit, total over 15 s; delivery-shaped (§2.6c: database work, then a client-side storage wait of up to 8 s, then more database work) | Workload **W1**, below | **Owner decision** (the durations are new values) |
| G2 Expected error | Not stated in §7.1i. Observed in TT-CAP-1: `FATAL` `25P04` | Require `FATAL`, SQLSTATE `25P04`, message "terminating connection due to transaction timeout", connection closed, backend PID gone | **Owner decision** (derived from observed evidence) |
| G3 Tolerance | "About 15 s" | Server-side termination time minus `transaction_timestamp()` must be **≥ 15.0 s and ≤ 16.0 s**, both taken from the server clock | **Owner decision** |
| G4 Idle gaps | The idle gap is client-side idleness (§2.6c) | An idle gap is a client-side wait with **no statement in progress**; a monitor session must observe the backend in state `idle in transaction` during each gap | **Supported by the source** (the definition); the durations belong to G1 |
| G5 Authentication | The reader is LOGIN with a local, server-only secret (§2.6d-2); `ABEHA_V1_READER_DATABASE_URL` exists only after G-TX and never in a repository file | A per-run random password (at least 32 random bytes) generated **inside** the isolated cluster's container; SCRAM-SHA-256 over loopback within that cluster; never printed, logged or written to the repository or an environment file; destroyed with the cluster | **Owner decision** |

**Workload W1 (proposed).** Times are planned seconds from `BEGIN`. No `SET` or `SET LOCAL` appears anywhere.

| Step | Client action | Planned time | Limit check |
|---|---|---|---|
| 0 | `BEGIN` | 0 | — |
| 1 | One statement that records `transaction_timestamp()`, `pg_backend_pid()`, `current_user` and the four timeout values (read with `current_setting`), then `pg_sleep(1)` | 0 to 1 | statement 1 s < 5 s |
| 2 | Client idle (models the storage fetch) | 1 to 9 | idle 8 s < 12 s |
| 3 | `SELECT pg_sleep(4)` (models integrity, decryption and finish work) | 9 to 13 | 4 s < 5 s |
| 4 | Client idle | 13 to 14 | 1 s < 12 s |
| 5 | `SELECT pg_sleep(4)` | 14 to 18 planned | 4 s < 5 s; **expected termination at 15 s, inside this statement** |
| 6 | `COMMIT` | must not be reached | — |

- **Variant W1b (recommended second run):** the same as W1, but step 4 is a 3 s idle gap (13 to 16 s), so the 15 s limit fires **while idle**. The next statement then finds the connection closed, and the server log shows `25P04` at about 15 s. This shows the timeout also fires between statements, and it is distinct from the 12 s idle timeout.
- **No client-side limits** may be active in the harness: no client statement timeout, and the 7M.6 runner's own 15 s wall-clock deadline must not be in the test path.

**Negative controls (proposed; same isolated cluster and role):**
- **NC-A:** W1 stopped after step 3 with `COMMIT` at about 13 s. It must commit, which proves the statements and gaps alone stay within their limits.
- **NC-B:** a single `SELECT pg_sleep(6)`. It must give `ERROR` `57014` "canceling statement due to statement timeout" with the connection still open.
- **NC-C:** `BEGIN`, then 13 s client idle. It must give `FATAL` `25P03` "terminating connection due to idle-in-transaction timeout".
- **NC-D (owner decision):** a second test role in the isolated cluster with **no** defaults runs W1 to completion, which proves the role default (not a cluster or database setting) caused the termination. Without NC-D, the minimum evidence is `pg_settings.source = 'user'` for the four values in the reader's session, a cluster default of `0`, and `pg_db_role_setting` rows only for the reader.

**How to tell the mechanisms apart (evidence required for TT-1):**

| Mechanism | Severity and SQLSTATE | Message | Connection |
|---|---|---|---|
| `transaction_timeout` | `FATAL` `25P04` | terminating connection due to transaction timeout | Closed |
| `idle_in_transaction_session_timeout` | `FATAL` `25P03` | terminating connection due to idle-in-transaction timeout | Closed |
| `statement_timeout` | `ERROR` `57014` | canceling statement due to statement timeout | Open (transaction aborted) |
| `lock_timeout` | `ERROR` `55P03` | canceling statement due to lock timeout | Open |
| Client cancellation | `ERROR` `57014` | canceling statement due to user request | Open |
| Client timeout or network failure | No server `FATAL` with these SQLSTATEs | Client-side error only | Lost |

Required evidence: client output in verbose mode (with SQLSTATE); the server log line for that backend PID, with its server timestamp; `transaction_timestamp()` from step 1; a monitor session showing `idle in transaction` during the gaps and the PID gone afterwards; proof that the harness issued no `SET` (the captured script); and the role-setting evidence from NC-D or its minimum alternative. Timing is computed from server timestamps only, to avoid client and server clock skew.

**25.4 TT-5 gaps G6 and G7.**

| Case at checkout | Expected result | Destroy | Basis |
|---|---|---|---|
| 1. All four values equal the role defaults | Accept | No | Source (§2.6d-1: "expected values … in effect") |
| 2. A value **looser** than the default (session level) | Reject | Yes, and fail closed | Source (TT-5 "differ"; "never loosen") |
| 3. A value **tighter** than the default (session level) | Reject | Yes, and fail closed | **Source (G6):** TT-5 rejects any value that **differs**; tightening is only allowed inside a transaction with `SET LOCAL`, and a session-level value means a prohibited plain `SET` was issued |
| 4. A **reused** pooled connection whose settings drifted (session `SET` before return) | Reject | Yes | Source (TT-5; POOL-3 pattern) |
| 5. A **fresh** connection with unexpected values (for example a startup `options` parameter, or missing role defaults) | Reject | Yes | **Source (G7):** §2.6d-1 checks "at connection checkout", which includes the first checkout of a new connection. The simulation method (a startup `options` parameter used by the test harness only) is a Claude Code proposal. |
| 6. `SET LOCAL` tightening inside a transaction, then the next checkout | Accept (the values return to the defaults when the transaction ends) | No | Source (`SET LOCAL` scope) |
| 7. The runner issuing a **looser** `SET LOCAL` | Must never happen | — | Source ("never loosen"); proposed check: code review plus a harness assertion that every `SET LOCAL` value is at most the default |

- G6 and G7 are therefore **resolved by the existing source**; no new policy is introduced.
- **Comparison method (proposal):** compare numeric values in milliseconds from `pg_settings` (`setting` with `unit`), not display strings.
- **O-25-2 (owner decision):** whether the runner may retry once with another connection inside the same request after rejecting one. Recommendation: no in-request retry; the request gets the generic 503 (§2.6d-3); the pool replaces the connection lazily; a counter and a log line (no secrets) record the rejection.
- **Evidence required for TT-5:** for each case, the runner's checkout decision; the rejected backend PID gone in `pg_stat_activity`; no application query executed on a rejected connection; the generic 503 on the request; the pool refilling.

**25.5 Implementation dependencies (verified in the repository, 17 Nov 2026).**

| Dependency | Status |
|---|---|
| PostgreSQL client for Node (`pg` or similar) | **Absent** (not in `package.json`; `node_modules/pg` absent) |
| Connection pool | **Absent** |
| v1 reader connection runner | **Absent** |
| Checkout hook and timeout verification code | **Absent** |
| A harness able to exercise runner checkout | **Absent**. The Jest suites, the SQL suites and the 7L `psql` harness cannot exercise it. |

**TT-5 cannot be executed yet.** It needs G-TX approval (the client dependency, the local-only connection string and the roles) and the 7M.6 runner. A PostgreSQL-only simulation is **not** proof of application-level checkout enforcement.

**25.6 Shared isolation and cleanup (proposed; from the read-only feasibility assessment of 17 Nov 2026).**
- A unique run ID, and a dedicated PostgreSQL 17 cluster in its own container. The recommended source is the locally present `supabase/postgres:17.11.0.006` image; a plain `postgres:17` image would need an approved pull.
- Its own storage (a new volume or tmpfs), its own network, and no published port or a loopback-only port outside 54321 and 54322.
- No ABEHA volume or network shared. Run-ID labels on every resource.
- Before use, prove separation: `system_identifier` differs from ABEHA's, and no ABEHA database exists in the test cluster.
- Before cleanup, check the labels and run ID, the `system_identifier`, and the absence of any ABEHA mount or network. Remove only the run-tagged container, volume and network; never prune.
- After cleanup, compare the ABEHA containers (IDs, start times, restart counts), volumes and networks, a read-only ABEHA database baseline, and the Git status with the pre-run baseline.

**25.7 Tests still unexecuted:** TT-1 (authoritative) and TT-5. TT-CAP-1 stays verified (Update 23).

**25.8 Decisions requiring the owner (none is made by this update).** D1 workload W1 and variant W1b (G1); D2 the expected-error criterion (G2); D3 the timing tolerance (G3); D4 the authentication method and credential handling (G5); D5 negative control NC-D (a second test role in the isolated cluster); D6 the in-request retry policy (O-25-2); D7 the clarification of §2.6c step 1 (O-25-1); D8 the isolated environment choice and its provisioning (Stage B).

| # | Change | Sections |
|---|---|---|
| UP25-1 | Consolidated TT-1 and TT-5 specification **proposed**: G1 to G7 reviewed; G4, G6 and G7 resolved from the source; G1, G2, G3 and G5 need owner decisions | Header, §7.1i, §11 |
| UP25-2 | Source inconsistency O-25-1 and open point O-25-2 recorded; implementation dependencies verified absent | Header |
| UP25-3 | No status change: TT-CAP-1 verified; TT-1 and TT-5 unverified; G-PG17 and G-2 open | §7.1i, §11 |

**Update 26 (17 Nov 2026): consolidated TT-1 / TT-5 decision record (proposed; awaiting owner approval).** Documentation only. At the project owner's request, this update consolidates the recommended resolutions of decisions D1 to D8 from Update 25 into one record. **None of them is approved.** Each remains a proposal until the owner approves it explicitly. Nothing was provisioned, executed or configured, and no status changed.

**Decision table.**

| Decision | Proposed outcome | Status |
|---|---|---|
| D1 | Workloads W1 and W1b | Awaiting owner approval |
| D2 | `FATAL` / `25P04` | Awaiting owner approval |
| D3 | 15.0 to 16.0 s from transaction start | Awaiting owner approval |
| D4 | Per-run SCRAM credential over loopback | Awaiting owner approval |
| D5 | NC-D: second role without defaults | Awaiting owner approval |
| D6 | No retry within the same request | Awaiting owner approval |
| D7 | Replace the ambiguous §2.6c timeout wording | Awaiting owner approval |
| D8 | Option 1: the existing local PostgreSQL 17.11 image | Awaiting owner confirmation; provisioning **not** authorized |

**D1. TT-1 workloads (proposed acceptance workloads; not executed).**

| Planned time from `BEGIN` | Action |
|---|---|
| 0 to 1 s | One statement that records the transaction start (`transaction_timestamp()`), the backend PID, the current role and the four timeout settings, then sleeps 1 s |
| 1 to 9 s | Client-side idle wait of 8 s |
| 9 to 13 s | `SELECT pg_sleep(4)` |
| 13 to 14 s | Client-side idle wait of 1 s |
| 14 to 18 s | `SELECT pg_sleep(4)`; `transaction_timeout` should terminate the session at about 15 s |

- No `SET` or `SET LOCAL` inside the tested transaction.
- Every statement stays below the 5 s `statement_timeout` (1 s, 4 s, 4 s). Every idle gap stays below the 12 s idle-in-transaction timeout (8 s, 1 s). The planned total (18 s) exceeds 15 s.
- The idle waits are client-side: no statement runs, and a monitor session must see the backend as `idle in transaction`, so they cannot be mistaken for statement execution.
- `transaction_timeout` must be the terminating mechanism (see D2).
- **W1b:** the same, with a 3 s idle gap from about 13 to 16 s, to test termination while the client is idle inside the transaction.

**D2. Expected TT-1 server behaviour (proposed criterion; not a new result).** Severity `FATAL`; SQLSTATE `25P04`; message "terminating connection due to transaction timeout"; PostgreSQL terminates the session; the client connection closes; the backend PID is gone when checked from an independent monitoring connection. This matches the TT-CAP-1 observation on PostgreSQL 17.11 (Update 23). It must be distinguished from the statement timeout (`ERROR` `57014`, connection open), the idle-in-transaction timeout (`FATAL` `25P03`), client-side cancellation (`ERROR` `57014` "due to user request") and network failure (no server `FATAL` with these SQLSTATEs).

**D3. Timing tolerance (proposed).** Termination between **15.0 and 16.0 s from transaction start**, measured from server-side evidence: `transaction_timestamp()` recorded in the first statement, and the server's timestamp of the termination for that backend PID. Timing is not measured from a `SET` (there is none) or from the end of the first statement, and client wall-clock time is supporting evidence only. The 1 s upper margin covers timer and logging precision and monitoring delay; the lower bound of 15.0 s keeps the 15 s requirement intact (termination earlier than 15.0 s fails).

**D4. Authentication and credentials (proposed; nothing generated or provisioned).** A per-run random test credential, generated only inside the isolated test environment; SCRAM authentication over loopback; never printed, and never placed in repository files, command-line arguments, shell history, logs or permanent configuration; held in memory or in a protected ephemeral secret file with restricted permissions; removed during verified cleanup. No ABEHA account or credential is reused.

**D5. Negative control NC-D (proposed; no role created).**
- A second test role, created only inside the future isolated cluster, with **none** of the four role-level timeout defaults, runs W1.
- **Expected outcome:** the transaction runs to completion and commits (about 18 s) with no error, whereas `abeha_v1_reader` is terminated at about 15 s. This shows the reader's role default caused the termination.
- **Evidence:** the role settings in `pg_db_role_setting` (none for the NC-D role); in its session, the four values with `pg_settings.source` not equal to `user`; the elapsed time; the successful `COMMIT`.
- **Limitations:** NC-D is only meaningful if no other source sets these timeouts for it. Cluster-level settings (`postgresql.conf`, `ALTER SYSTEM`), database-level or "all roles" entries in `pg_db_role_setting`, and connection startup options must all leave the four values at `0`. The Supabase image ships its own role and database settings (on the ABEHA cluster, `pg_db_role_setting` has entries for several Supabase roles and for database `postgres`), so these must be checked in the isolated cluster before NC-D is run. Role settings are not inherited through role membership, but the NC-D role must still be a member of no Supabase role.
- Neither role may be created in the existing ABEHA cluster, and neither is created now.

**D6. Runner retry policy (proposed).** No automatic retry within the same request after a checkout validation failure. The runner (1) detects the mismatched settings, (2) destroys the connection, (3) never runs the application query on it, (4) fails closed, (5) returns a generic HTTP 503 that reveals no database detail, timeout value, internal error or security mechanism, and (6) lets the pool replenish connections for later requests. Normal pool maintenance and replacement for future requests are unaffected.

**D7. Clarification of §2.6c step 1 (proposed replacement wording).**
- **Current text (unchanged until approved):** "`BEGIN` (READ COMMITTED) on the server connection; set the timeouts".
- **Proposed text:** "`BEGIN` (READ COMMITTED) on the server connection. The four timeouts (`statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s) are already in effect as role-level defaults on `abeha_v1_reader`, loaded by PostgreSQL at session start. At checkout, before any application work, the runner verifies all four with `SHOW` and rejects and destroys a connection whose values do not match. The runner issues no session-level `SET`. Inside the transaction it may use `SET LOCAL` only to tighten a timeout, never to loosen one."
- **Consistency check:** the proposal matches §2.6c (role defaults; "may only tighten them per transaction with `SET LOCAL`") and every §2.6d-1 bullet (defaults read at session start; checkout check with `SHOW` and destruction on mismatch; no session-level `SET`; tighten only, never loosen). The exact values are unchanged. One point to keep aligned: Update 25 proposes comparing the values numerically in milliseconds from `pg_settings`, while §2.6d-1 names `SHOW`. These are compatible if the `SHOW` output is parsed to milliseconds; the implementation must not compare display strings loosely. No conflict with another section was found.
- Until approved, §2.6c step 1 keeps its current text, with a pointer to this proposal.

**D8. Isolated environment (recommended; not provisioned, not authorized).**
- Option 1: a separately named PostgreSQL container from the existing local image `supabase/postgres:17.11.0.006`; dedicated storage or tmpfs; a dedicated Docker network; no connection to `supabase_network_ABEHA`; no mount of `supabase_db_ABEHA`; no published port unless necessary, and then bound to `127.0.0.1` only; a unique run ID and resource labels; its own PostgreSQL `system_identifier`, and therefore its own role namespace and system catalogs.
- **Caveat:** the Supabase image's initialization scripts and the `supautils` extension may affect role configuration. This must be checked during provisioning, before role creation is approved.
- Stage B provisioning is **not** authorized. No container, volume, network, image or credential may be created as part of Update 26.

**Isolation and cleanup rules (Update 25 §25.6, unchanged):** unique run ID; independent cluster identity; separate storage and network; no ABEHA volume or network sharing; identity checks before removal; removal of only the resources created for the approved run; no Docker prune; and a post-cleanup comparison of ABEHA containers, volumes, networks, database listings, table counts and Git state.

**Still outstanding:** TT-1 and TT-5 are unexecuted and unverified. TT-5 also needs G-TX approval and the 7M.6 runner (a PostgreSQL client, a pool, a checkout hook), none of which exists (Update 25 §25.5).

| # | Change | Sections |
|---|---|---|
| UP26-1 | D1 to D8 consolidated as proposals, each awaiting owner approval; none approved | Header |
| UP26-2 | Pointers to the proposals added; the §2.6c step-1 text is kept until D7 is approved | §2.6c, §2.6d-1, §7.1i, §9.1, §11 |
| UP26-3 | No status change: TT-CAP-1 verified; TT-1 and TT-5 unverified; G-PG17 and G-2 open; G-TX, UP20-2, G-3 and G-4 pending | §11 |

**Update 27 (17 Nov 2026): TT-1 evidence refinement for D3 and D5 (proposed; awaiting owner approval).** Documentation only.

**Purpose and scope.** Update 26 left two evidence questions open. D3 named `transaction_timestamp()` as if it could also time the termination, which it cannot. D5 assumed a role without `ALTER ROLE` settings has no timeouts, which is not guaranteed. This update proposes refinements to both. The Update 25 and Update 26 records are not rewritten, the §2.6c text is unchanged, and **every decision D1 to D8 remains awaiting owner approval**.

**No test, provisioning, SQL, Docker operation, credential generation or application change was performed for this update.** The PostgreSQL behaviour described below is documented PostgreSQL behaviour. It has **not** been verified on the isolated cluster, so it must be confirmed in Stage C before any run.

**27.1 What is already verified (project evidence).**
- PostgreSQL 17.11, `transaction_timeout` available (Update 20); TT-CAP-1 produced `FATAL` `25P04` with the connection closed (Update 23).
- During the TT-CAP-1 run, a search of the ABEHA database container's standard-output log (`docker logs`) for the 30 s window around the probe found **no** line for backend PID 2780 and no "transaction timeout" line. Where and in what format this image writes its server log is therefore **unconfirmed**.
- Read-only inspection of the ABEHA cluster (17 Nov 2026) showed that the Supabase image configures timeouts for its own roles: role `authenticator` has `statement_timeout=8s` and `lock_timeout=8s`. `pg_db_role_setting` held 11 entries, including entries for several Supabase roles and two settings for **all roles in database `postgres`**, whose contents were not inspected.

**27.2 D3 refinement: server-side timing evidence (proposed).**

What each source can and cannot show:

| Evidence | What it records | Limitation |
|---|---|---|
| `transaction_timestamp()` (and `pg_stat_activity.xact_start`) | The **start** of the transaction, from the server clock, in microseconds | Says nothing about when the session ended |
| Server log line for the `FATAL` `25P04` message | The time the server **emitted** the termination message, from the server clock | Millisecond resolution with `%m`; it is the emission time, a few milliseconds before the process actually exits; no precision guarantee under heavy load |
| Server log line from `log_disconnections` | The backend's exit, with the session duration | Same clock and resolution; corroborating evidence only |
| A monitor session's `pg_stat_activity` check | That the PID **no longer exists** | The time the monitor notices is **not** the termination time |
| Client clock | When the client saw the error | Supporting evidence only; never authoritative |

**Proposed method.**
1. **Logging in the isolated cluster only (Stage C, needs approval).** Before the run, confirm with `SHOW` the current `logging_collector`, `log_destination`, `log_directory`, `log_line_prefix`, `log_min_messages` and `log_disconnections`. Then configure either:
   - **csvlog or jsonlog** with `logging_collector = on`. Each record carries a millisecond timestamp, the PID, the session ID, the session start time, the severity and the SQLSTATE. Enabling `logging_collector` needs a server restart; or
   - **stderr** with `log_line_prefix = '%m [%p] %c %e '` (timestamp in ms, PID, session ID, SQLSTATE).

   In both cases set `log_min_messages` to `warning` or lower (so `FATAL` is logged; this is the default) and `log_disconnections = on`.
2. **Do not enable `log_statement`** for role and credential setup. With `ddl` or `all`, PostgreSQL logs a `CREATE ROLE … PASSWORD` statement in clear text. The credential must be set as a SCRAM verifier computed on the client (for example with psql's `\password`), or logging of statements must stay off.
3. **Record the start:** step 1 of W1 returns `transaction_timestamp()` and `pg_backend_pid()`. A monitor session also records `xact_start` and the PID from `pg_stat_activity`.
4. **Record the end:** take the server log record whose PID (and session ID) matches and whose SQLSTATE is `25P04`. Its timestamp is the termination-event time. The `log_disconnections` record for the same PID must follow it.
5. **Compute:** termination-event time minus `transaction_timestamp()`. Both values come from the same server clock.
6. **Confirm:** the monitor finds the PID absent afterwards. This confirms termination but is not used for timing.

**Proposed refined D3 criterion (awaiting owner approval):** `15.0 s ≤ (server log time of the 25P04 record for the test PID) − transaction_timestamp() ≤ 16.0 s`, with the log time at millisecond resolution. A missing log record, a PID mismatch, or a SQLSTATE other than `25P04` makes the run invalid rather than passed.

**Fallback if the log cannot be configured reliably (for owner review):** a monitor session polls `pg_stat_activity` for the PID every 100 ms, recording `clock_timestamp()` (server clock) at each poll. The termination then lies between the last poll that saw the PID and the first that did not. Pass if the last-seen time is at least 15.0 s and the first-missing time is at most 16.0 s after `transaction_timestamp()`. This bounds the event to about ±100 ms but does not time it exactly, and it still needs the client's `FATAL 25P04` for the cause.

**27.3 D5 refinement: NC-D validity checklist (proposed).**

PostgreSQL applies settings from several sources, in increasing precedence: built-in default; `postgresql.conf` and its includes; `postgresql.auto.conf` (`ALTER SYSTEM`); server command-line `-c` options; `ALTER DATABASE … SET`; `ALTER ROLE … SET` (including `ALTER ROLE ALL SET`); `ALTER ROLE … IN DATABASE … SET`; client startup options (libpq `options` or `PGOPTIONS`); and finally `SET`, `SET LOCAL` and function `SET` clauses in the session. Role settings are loaded for the **login** role at session start; they are **not** loaded by `SET ROLE` and not inherited through membership.

**A. Configuration inspection (as superuser, before the run):**
- `SHOW config_file`, and `pg_file_settings` for any entry of the five timeouts below (including `applied` and `error`).
- `pg_settings` for the five timeouts at cluster level: `setting`, `source`, `sourcefile`, `sourceline`, `boot_val`, `reset_val`.
- The full `pg_db_role_setting` listing, resolved to role and database names, including "all roles" and "all databases" rows.
- `pg_roles.rolconfig` for the NC-D role (must be empty) and for the reader.
- `pg_auth_members` for the NC-D role (must be a member of nothing and have no members).
- The container's entrypoint and command line (read-only `docker inspect`), for postmaster `-c` options and initialization scripts that write `postgresql.conf` or `ALTER SYSTEM` entries.

The five timeouts are `statement_timeout`, `idle_in_transaction_session_timeout`, `transaction_timeout`, `lock_timeout` and `idle_session_timeout`. The last is not under test but must also be `0`, so that it cannot end the session.

**B. Effective-value verification (in the NC-D role's own session, before W1):**
- Log in **directly** as the NC-D role: `session_user` and `current_user` both equal the NC-D role; never `SET ROLE` from another role.
- No startup `options` and no `PGOPTIONS` in the client environment (captured with the harness command).
- `pg_settings` for the five timeouts: `setting = 0` for each, with `source` recorded (expected `default`, or a configuration file that explicitly sets `0`).
- The same query repeated inside the W1 transaction, in step 1, to show the values in force for the tested transaction.

**C. Evidence to retain:** the outputs of A and B; the harness command line with any secret redacted; the W1 timings; the successful `COMMIT` at about 18 s; and the absence of any `25P04`, `25P03` or `57014` record for the NC-D PID in the server log.

**D. Conditions that invalidate NC-D:** any of the four tested timeouts (or `idle_session_timeout`) non-zero in B; any `pg_db_role_setting`, database, cluster or command-line source setting them for the NC-D session; the NC-D role having settings or memberships; startup options present; a `SET ROLE` login path; a W1 sequence that differs from the reader's run; any cluster reconfiguration or restart between the reader's run and NC-D; or any error during NC-D.

**E. Supabase-image questions to settle in Stage C, before NC-D can be trusted:**
1. Where the server log is written, and in which format (27.1).
2. Whether the image's initialization or entrypoint sets any of the five timeouts at cluster or database level, and what the two "all roles in database `postgres`" settings are. **Recommendation:** run TT-1 and NC-D in a **dedicated new database** inside the isolated cluster, so database-level settings of `postgres` cannot interfere. Creating it is part of Stage C and needs approval.
3. Whether `supautils` restricts `CREATE ROLE`, `ALTER ROLE … SET` or the timeout parameters for a new, non-reserved role.
4. Whether changing the logging settings (27.2 step 1) is permitted in that image without side effects; `logging_collector` needs a restart of the isolated server.

**27.4 Decision readiness.**

| Decision | Status | Readiness |
|---|---|---|
| D1 Workloads W1 and W1b | Awaiting owner approval | Ready for decision (unchanged) |
| D2 `FATAL` / `25P04` | Awaiting owner approval | Ready for decision (unchanged) |
| D3 15.0 to 16.0 s | Awaiting owner approval | **Ready for decision as refined in 27.2**, with one dependency: Stage C must confirm or configure server logging. The polling fallback is offered for owner review. |
| D4 Per-run SCRAM credential | Awaiting owner approval | Ready for decision; 27.2 step 2 adds that the credential must not pass through statement logging |
| D5 NC-D | Awaiting owner approval | **Ready for decision as refined in 27.3**; the Supabase questions in 27.3 E are preconditions to settle in Stage C, not open design questions |
| D6 No retry within the same request | Awaiting owner approval | Ready for decision (unchanged) |
| D7 §2.6c wording | Awaiting owner approval | Ready for decision (unchanged) |
| D8 Option 1 | Awaiting owner confirmation; provisioning not authorized | Ready for decision (unchanged) |

No decision is approved by this update. All statuses are unchanged: TT-CAP-1 verified; TT-1 and TT-5 unverified (TT-5 also depends on G-TX and the 7M.6 runner); 10c RPC unverified; 10g verified; G-PG17 and G-2 open; the §9.4 dry run outstanding; Migration 010 undrafted and unapplied; UP20-2, G-TX, G-3 and G-4 pending; `ENABLE_EMERGENCY_ACCESS=false`. No later stage is authorized.

| # | Change | Sections |
|---|---|---|
| UP27-1 | D3 refined: server-log termination time correlated by PID and SQLSTATE; `log_statement` warning; polling fallback | Header |
| UP27-2 | D5 refined: NC-D validity checklist (sources of settings, effective values, evidence, invalidating conditions, Supabase preconditions) | Header |
| UP27-3 | Decision readiness recorded; no approval and no status change | Header |

**Update 28 (17 Nov 2026): consolidated decision record for D1 to D8 (recommended; awaiting owner approval).** Documentation only. This update consolidates the **recommended** outcomes of D1 to D8, with the qualifications from Update 27. **No owner approval is recorded:** this request is not itself an approval, and no explicit approval appears in the project record, so every decision stays "Awaiting owner approval" (D8: "Awaiting owner confirmation; provisioning not authorized"). Updates 25, 26 and 27 are not rewritten, and the §2.6c text is unchanged. Nothing was provisioned, executed, connected to or generated.

**28.1 Decision table.**

| Decision | Recommended outcome | Status |
|---|---|---|
| D1 | Approve W1 and W1b | Awaiting owner approval |
| D2 | Approve `FATAL` / `25P04` | Awaiting owner approval |
| D3 | Approve 15.0 to 16.0 s using server-side log timestamps, with the logging-delay limitation documented | Awaiting owner approval |
| D4 | Approve a per-run SCRAM credential with logging safeguards | Awaiting owner approval |
| D5 | Approve NC-D with the five-timeout verification and the dedicated-database proposal | Awaiting owner approval |
| D6 | Approve no retry within the same request | Awaiting owner approval |
| D7 | Approve the proposed §2.6c wording clarification | Awaiting owner approval |
| D8 | Confirm Option 1 as the preferred isolated environment | Awaiting owner confirmation; provisioning not authorized |

Four separate things must not be confused: a **recommended design decision** (this table), an **owner approval** of it (none recorded), **infrastructure authorization** (Stage B, none), and **test execution authorization** (Stages C to E, none).

**28.2 D1. TT-1 workloads.** Recommended: approve W1 and W1b.
- **W1:** 0 to 1 s, one statement records `transaction_timestamp()`, the backend PID, the role and the four timeout settings, then sleeps 1 s; 1 to 9 s, client-side idle wait of 8 s; 9 to 13 s, `pg_sleep(4)`; 13 to 14 s, client-side idle wait of 1 s; 14 to 18 s, `pg_sleep(4)`, with `transaction_timeout` expected to end the session at about 15 s.
- **W1b:** the same, with a 3 s client-side idle interval around 13 to 16 s, to show termination while the client is idle.
- No `SET` or `SET LOCAL` in either. Every statement stays below the 5 s `statement_timeout`; every client idle gap stays below the 12 s idle-in-transaction timeout.

**28.3 D2. Expected termination.** Recommended: approve severity `FATAL`, SQLSTATE `25P04`, message "terminating connection due to transaction timeout", the connection closed, and the backend PID confirmed absent from an independent monitoring session. This is distinct from `57014` (statement timeout or client cancellation), `25P03` (idle-in-transaction timeout), and a network failure or unexplained disconnection.

**28.4 D3. Timing criterion.** Recommended: approve the 15.0 to 16.0 s window, with the Update 27 clarification.
- **Authoritative interval:** the server-recorded `FATAL` `25P04` log timestamp minus the server-recorded transaction start timestamp.
- **Evidence:** (1) the first statement records `transaction_timestamp()` and the backend PID; (2) the isolated instance is configured to log `FATAL` termination events; (3) the termination record carries the same backend PID and, where available, the same session identifier; (4) its SQLSTATE is `25P04`; (5) a disconnection record corroborates it; (6) an independent monitoring session confirms the PID no longer exists.
- **Limitation (explicit):** the log timestamp is the time PostgreSQL **records** the termination message, not necessarily the exact instant the process exits. The 15.0 to 16.0 s criterion applies to this recorded server-side interval, subject to logging delay and timestamp resolution (milliseconds). **No exact process-exit timing is claimed.**
- The 100 ms polling method (Update 27) remains a **fallback proposal only**; it may not replace the logging method without separate owner approval.
- **Stage C dependency:** confirm the image's actual logging destination, format, configuration and collector behaviour before TT-1 is run.

**28.5 D4. Credential handling.** Recommended: approve a per-run random SCRAM credential over loopback inside the isolated environment. Safeguards: never print or log the plaintext; never place it in repository files, command-line arguments or shell history; keep it in memory or a restricted temporary secret file; destroy it at cleanup; never reuse an ABEHA account; ensure statement logging cannot capture a plaintext `CREATE ROLE … PASSWORD` during setup, by keeping statement logging off during credential setup or by setting the password with a method that does not expose the plaintext (for example a client-computed SCRAM verifier). No credential was generated.

**28.6 D5. Negative control NC-D.** Recommended: approve NC-D with the Update 27 validation requirements. A second role without applicable timeout defaults logs in **directly** as itself and runs W1; the expected outcome is a successful `COMMIT` after about 18 s.
- Before W1, the approved test must establish that all five values are zero: `statement_timeout`, `idle_in_transaction_session_timeout`, `transaction_timeout`, `lock_timeout` and `idle_session_timeout`.
- Requirements: (1) inspect the cluster configuration, configuration files, `ALTER SYSTEM`, server command-line options and image initialization; (2) inspect database-level, role-level, role-in-database and all-role settings; (3) inspect connection startup options, including `PGOPTIONS`; (4) confirm the test role has no applicable timeout settings and no unexpected memberships; (5) log in directly as the test role, never through `SET ROLE`; (6) verify the effective values before W1 and again in its first step; (7) keep the configuration and effective-value evidence; (8) treat NC-D as invalid if any relevant timeout is non-zero or if configuration changes between the reader test and NC-D.
- **Dedicated database (proposal only, no authorization to create it):** run TT-1 and NC-D in a new dedicated database inside the isolated cluster, to avoid settings attached to the existing `postgres` database. A dedicated database does **not** remove cluster-level, role-level or connection-level sources; those must still be inspected.
- **Stage C dependency:** investigate the Supabase image's initialization scripts, `supautils` restrictions, database-wide settings and logging behaviour before deciding whether NC-D is executable as designed.

**28.7 D6. Retry policy.** Recommended: approve no automatic retry within the same request. On a checkout mismatch: (1) detect it; (2) destroy the connection; (3) never execute the application query on it; (4) fail closed; (5) return a generic 503 that reveals nothing about internal database settings; (6) let the pool replenish for later requests. Normal pool maintenance is unaffected.

**28.8 D7. §2.6c wording.** Recommended: approve the clarification. Proposed replacement text: "`BEGIN` (READ COMMITTED) on the server connection. The four timeouts (`statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s) are already in effect as role-level defaults on `abeha_v1_reader`, loaded by PostgreSQL at session start. At checkout, before any application work, the runner verifies all four with `SHOW` and rejects and destroys a connection whose values do not match. The runner issues no session-level `SET`. Inside the transaction it may use `SET LOCAL` only to tighten a timeout, never to loosen one."
- Additional consistency requirements: `SHOW` output is parsed into normalized numeric milliseconds before comparison; the exact expected values are checked; any mismatch destroys the connection and fails closed; no session-level `SET`; `SET LOCAL` may only tighten.
- **The existing §2.6c text is not replaced.** The original text and the proposal stay separate until D7 is explicitly approved.

**28.9 D8. Isolated environment.** Recommended: confirm Option 1 as the preferred environment: the existing local image `supabase/postgres:17.11.0.006`; a separately named container; dedicated storage or a temporary in-memory filesystem; a dedicated network; no connection to `supabase_network_ABEHA`; no mount of `supabase_db_ABEHA`; no published port, or one bound only to `127.0.0.1`; unique run-ID labels; an independent `system_identifier`. Caveat: the Supabase initialization scripts and `supautils` may affect role configuration. **Confirming Option 1 as the preferred design is not authorization to provision it.**

**28.10 Execution gates (separate from the decisions).** Even after D1 to D8 are approved:
- **Stage B** (provisioning) needs separate explicit authorization.
- **Stage C** (role configuration and environment verification) needs separate explicit authorization.
- **Stage D** (TT-1 execution) needs separate explicit authorization.
- **Stage E** (TT-5) stays blocked on G-TX approval and the 7M.6 runner.
- **Stage F** (evidence review) must happen before any relevant gate is closed.

Approving a decision does not authorize any stage. **No database, Docker or application operation is authorized by Update 28.**

**28.11 Status (unchanged).** TT-CAP-1 verified; TT-1 unverified; TT-5 unverified; 10c RPC unverified; 10g verified; G-PG17 open; G-2 open; §9.4 dry run outstanding; Migration 010 undrafted and unapplied; UP20-2, G-TX, G-3 and G-4 pending; `ENABLE_EMERGENCY_ACCESS=false`. No gate is closed or partially closed.

| # | Change | Sections |
|---|---|---|
| UP28-1 | Recommended outcomes for D1 to D8 consolidated with the Update 27 qualifications; every decision still awaiting owner approval | Header |
| UP28-2 | Separation of decision approval from Stage B to F authorization recorded | Header |
| UP28-3 | No status change | Header |

**Update 29 (17 Nov 2026): Formal Owner Approval of D1–D8.** Documentation only. This update records an **explicit owner approval**. It is distinct from Updates 25 to 28, which recorded recommendations awaiting approval; those records are not rewritten.

**29.1 Approval statement (as given by the owner):**

> "I explicitly approve D1 through D8 as recorded in Update 28, subject to all qualifications in Updates 27 and 28. This is design approval only. I do not authorize Stage B provisioning, Stage C configuration, TT-1 execution, TT-5 execution, database operations, or any other infrastructure or application changes."

- The owner explicitly approved D1 to D8.
- The approval covers the design decisions as documented in Update 28, **subject to all qualifications and limitations in Updates 27 and 28**.
- It is **not** permission to execute the proposed tests, and **not** permission to provision or configure infrastructure.
- It does **not** waive any dependency, technical precondition, safety restriction or evidence requirement.
- It does **not** close G-PG17, G-2 or any other gate.

**29.2 Approved decisions.**

| Decision | Approved decision | Qualification | Status |
|---|---|---|---|
| D1 | W1 and W1b workloads | All timing, statement and idle-gap constraints from Update 26 (and 28.2): no `SET` or `SET LOCAL`; every statement under 5 s; every idle gap under 12 s; planned total over 15 s | Owner approved — design decision |
| D2 | `FATAL` / SQLSTATE `25P04` | The exact expected error ("terminating connection due to transaction timeout"), the connection closed, the PID confirmed absent from an independent session; distinct from `57014`, `25P03` and network failures | Owner approved — design decision |
| D3 | 15.0 to 16.0 s timing criterion | Measured as the server-recorded `FATAL` `25P04` log timestamp minus the server-recorded transaction start; the six evidence requirements of 28.4; the logging-delay and precision limitations of Update 27 (the log time is when PostgreSQL records the message, not necessarily process exit; millisecond resolution; no exact exit timing claimed); the 100 ms polling method remains a fallback needing separate approval; Stage C must confirm the logging destination, format and collector | Owner approved — design decision |
| D4 | Per-run SCRAM credential over loopback | All secret-handling safeguards of 28.5, including that statement logging must not capture a plaintext `CREATE ROLE … PASSWORD` | Owner approved — design decision |
| D5 | NC-D negative control | The five-timeout verification (`statement_timeout`, `idle_in_transaction_session_timeout`, `transaction_timeout`, `lock_timeout`, `idle_session_timeout` all zero), the configuration inspection and eight requirements of 28.6 and Update 27 §27.3, direct login (no `SET ROLE`), the invalidating conditions, and the Supabase preconditions. The dedicated database remains a **proposal** and is not authorized to be created. | Owner approved — design decision |
| D6 | No retry within the same request | Destroy mismatched connections, never run the application query on them, fail closed, return a generic 503 revealing nothing about database settings, and allow normal pool replenishment for later requests | Owner approved — design decision |
| D7 | Proposed §2.6c clarification | The exact wording in 28.8, with numeric millisecond comparison of `SHOW` output (29.3) | Owner approved — design decision |
| D8 | Option 1 as the preferred isolated PostgreSQL environment | The preferred environment is confirmed (29.4); **provisioning remains unauthorized** | Owner approved — design decision |

None of the underlying technical specifications is changed by this approval.

**29.3 D7: approved wording, not yet applied.** The replacement wording recorded in Update 28 (28.8) is approved as the intended specification. The original text of §2.6c step 1 ("`BEGIN` (READ COMMITTED) on the server connection; set the timeouts") **remains unchanged for now**. Incorporating the approved wording into §2.6c must be a separately documented, narrowly scoped documentation change. The specification it carries: the four timeout values are unchanged (`statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s); `SHOW` output is normalized to numeric milliseconds before comparison; no session-level `SET` is permitted; `SET LOCAL` may only tighten a timeout, never loosen it. None of this behaviour is implemented.

**29.4 D8: preferred environment confirmed; provisioning boundary.** Option 1 is formally confirmed as the preferred isolated test environment: the existing local image `supabase/postgres:17.11.0.006`; a separate container; dedicated storage or a temporary in-memory filesystem; a dedicated network; no connection to `supabase_network_ABEHA`; no mount of `supabase_db_ABEHA`; no published port, or a localhost-only binding; unique run-ID labels; an independent PostgreSQL `system_identifier`. The Supabase initialization and `supautils` caveats remain. **D8 approval does not authorize Stage B provisioning.** No container, volume, network, database or role may be created.

**29.5 Design approval versus execution authorization.**

| Stage / activity | Status after Update 29 |
|---|---|
| D1–D8 design decisions | **Owner approved** |
| Stage B — isolated environment provisioning | Not authorized |
| Stage C — role configuration and environment verification | Not authorized |
| Stage D — TT-1 execution | Not authorized |
| Stage E — TT-5 execution | Not authorized |
| Stage F — evidence review | Not yet authorized as an execution stage |
| Database operations | Not authorized |
| Docker infrastructure changes | Not authorized |
| Application or runner implementation | Not authorized |
| Migration 010 drafting or application | Not authorized |

Any future authorization must be explicit and separately recorded for the relevant stage. Approving D1 to D8 does not automatically authorize any later activity.

**29.6 Project gates (unchanged).**

| Item | Status |
|---|---|
| TT-CAP-1 | Verified |
| TT-1 | Unverified |
| TT-5 | Unverified |
| 10c RPC | Unverified |
| 10g | Verified |
| G-PG17 | Open |
| G-2 | Open |
| §9.4 dry run | Outstanding |
| Migration 010 | Undrafted and unapplied |
| UP20-2 | Pending |
| G-TX | Pending |
| G-3 | Pending |
| G-4 | Pending |
| `ENABLE_EMERGENCY_ACCESS` | `false` |

- TT-5 remains dependent on G-TX approval and the 7M.6 runner.
- TT-1 remains unverified until its approved test is separately authorized, executed and reviewed.
- G-PG17 remains open until all its required evidence is completed and reviewed. G-2 remains open.
- No gate is closed because its associated design decision has been approved.

| # | Change | Sections |
|---|---|---|
| UP29-1 | Explicit owner approval of D1 to D8 recorded as design decisions, with all Update 27 and 28 qualifications | Header |
| UP29-2 | Design approval separated from Stage B to F and other execution authorization; nothing authorized | Header |
| UP29-3 | Status notes on the earlier "awaiting owner approval" pointers; no gate status changed | §2.6c, §2.6d-1, §7.1i, §9.1, §11 |

**Update 30 (17 Nov 2026): phase readiness review, D7 incorporation and stage runbooks.** Documentation only. Authorized scope: a full inventory of Phase 7M.2, incorporation of the approved D7 wording, a consistency audit, runbooks for Stages B to F prepared for owner review, and this readiness entry. **Phase 7M.2 is not complete, and no gate status changes.** Nothing was provisioned, connected to, executed or implemented.

**30.1 D7 incorporated.** §2.6c step 1 now carries the exact approved wording from Updates 28 and 29. The pre-Update-30 text is quoted in the same row for traceability. The four values are unchanged (5 s, 12 s, 15 s, 2 s). The approved qualifications are recorded there and in §2.6d-1: numeric millisecond comparison against the exact values, checkout verification before application work, rejection and destruction of mismatched connections, fail closed, no session-level `SET`, `SET LOCAL` only to tighten. Updates 28 and 29 are unchanged. Nothing is implemented. Open item O-25-1 is resolved by this incorporation.

**30.2 Consistency audit.** Every operative reference to §2.6c, §2.6d-1, `abeha_v1_reader`, the four timeouts, session-level `SET`, `SET LOCAL`, checkout, connection destruction and retry was checked.

| # | Finding | Action |
|---|---|---|
| A1 | §2.6c step 1 said "set the timeouts", which conflicted with the role-default design | Fixed by the D7 incorporation (30.1) |
| A2 | §2.6d-1 named `SHOW` but not the comparison method | Dated amendment: numeric millisecond comparison of exact values |
| A3 | §2.6d-4 allows one optional reader retry after a **deadlock**; D6 forbids retry after a **checkout** failure. Different triggers, but easy to confuse | Clarification added: separate rules; any retry still passes checkout |
| A4 | §2.6d-6 listed PostgreSQL 17 as "Unverified (config says 17)", which is stale | Dated amendment with the Update 20 and 23 evidence; G-PG17 still open |
| A5 | §12 said no SQL was ever run and Docker health was not verified, which is stale after Updates 20 to 23 | Dated amendment describing the later authorized work |
| A6 | §2.6c timeout bullets, §2.6d-1 bullets, §2.6d-2b item 9, TT-5, POOL-3 and TX-10 | Consistent; no change |
| A7 | The G-2 row lists TT-1 and the 10c RPC check as pending under G-2, while §11 says G-TX and G-PG17 gate **7M.6 read paths**, and the G-1a note says the runner, roles and timeouts are 7M.6. G-2's scope is therefore coupled to 7M.6 work | Not changed: owner decision OD-30-1 (30.4) |
| A8 | §9.4 step 5 needs a drafted 010, and G-3 approves the draft "after the dry run" (§11) or "after the live verification" (§9.1), but no gate authorizes **drafting** 010 | Not changed: owner decision OD-30-3 |
| A9 | Update 24 lists TT-5 under the G-PG17 status table, while TT-5 is otherwise a G-TX condition and depends on the 7M.6 runner | Not changed: owner decision OD-30-2 |

**30.3 Phase completion matrix.**

| Item | Status | Evidence | Remaining dependency | Next action | Authorization needed |
|---|---|---|---|---|---|
| D1 to D8 | Owner approved, design only | Update 29 | — | — | — |
| D7 incorporation | Done (documentation) | 30.1 | — | — | — |
| §1.4 items 1 to 11 (read-only) | Verified, except 10c (partial) and 10g (separately verified) | §1.3a, Update 20 | Must be re-run at apply time (§10 R1 to R5) | Re-run before G-4 | Read-only DB access at apply time |
| 10c binding | Verified | Update 21 | — | — | — |
| 10c PostgREST RPC readability | Unverified; no suitable existing RPC | Update 21; RPC review of 17 Nov | A suitable method (30.10) | Owner decision OD-30-4 | Depends on method |
| 10g | Verified (6/6 PASS) | Update 22 | — | — | — |
| TT-CAP-1 | Verified | Update 23 | — | — | — |
| TT-1 | Unverified | — | Stages B, C, D | Stage B authorization | Stages B, C, D each |
| TT-5 | Unverified; blocked | — | G-TX, 7M.6 runner, then Stage E | G-TX decision | G-TX, implementation, Stage E |
| G-PG17 | Open | Updates 20, 23 | TT-1 (and TT-5, per OD-30-2) | Stages B to D | As above |
| G-2 | Open | Updates 20 to 23 | 10c RPC, TT-1, §9.4 dry run | OD-30-1 | As above |
| §9.4 dry run | Outstanding | Procedure proven by 10g and TT-CAP-1 (steps 1 to 4, 6, 7) | Drafted 010 and test file (step 5) | OD-30-3 | Drafting; dry-run run |
| Migration 010 | Undrafted, unapplied | — | 30.13 | OD-30-3 | Drafting; G-3; G-4 |
| G-1b | Allowlist predicate confirmation pending | §2.1, §11 | Owner confirmation | Owner decision OD-30-5 | — |
| UP20-2 (set F grants, 7M.6) | Pending owner confirmation | Update 20 | Owner confirmation | Owner decision | — |
| G-TX | Pending | §11 | Owner approval of (a) to (f), then 7M.6 implementation and tests | Owner decision | Approval; implementation |
| G-3 | Pending | — | Drafted SQL and test file, dry run | After §9.4 | Owner approval of exact SQL |
| G-4 | Pending | — | G-3 | After G-3 | Explicit authorization naming the target (local `postgres`) |
| G-1e (design-doc revision) | Pending (before 7M.6) | §11 | Owner scheduling | — | Edit of the architecture document |
| G-SC, G-AR, G-F4-outbox | Future (7M.5 to 7M.7) | §11 | Later phases | — | Later phases |
| SEC-F4 | Open; pre-production blocker; does not block 010 | §2.2 | Separate hardening phase | — | Its own approval |
| Stages B to F | Not authorized | Update 29 | — | 30.5 to 30.9 | Each separately |
| `ENABLE_EMERGENCY_ACCESS` | `false` | `.env.development.local` | — | Keep | Separate explicit authorization to change |

**30.4 Owner decisions surfaced by the audit (none is made here).**
- **OD-30-1 (G-2 scope):** does G-2, which authorizes live verification and the 010 dry run, require TT-1 and the 10c RPC check, or do these belong to 7M.6 readiness (G-TX, G-PG17), as §11 and the G-1a note indicate? The critical path to Migration 010 depends on this answer.
- **OD-30-2 (G-PG17 scope):** is TT-5 a closure condition of G-PG17, or only of G-TX? TT-5 cannot run before the 7M.6 runner exists.
- **OD-30-3 (drafting gate):** an explicit authorization to **draft** `010_emergency_dual_pathway_foundation.sql` and `mig010_dual_pathway_foundation_test.sql` (draft only, no apply), which §9.4 step 5 and G-3 presuppose.
- **OD-30-4 (10c RPC method):** choose among the options in 30.10.
- **OD-30-5 (G-1b):** confirm the explicit allowlist predicate of §2.1 before the F1 SQL is drafted.
- **Phase scope:** if TT-5 and G-TX stay inside Phase 7M.2, the phase cannot close before 7M.6 implementation exists. The owner may decide to close 7M.2 on Migration 010 (G-3, G-4) and carry G-TX, G-PG17, TT-1, TT-5, UP20-2 and the 10c RPC check into 7M.6 readiness.

**30.5 Stage B runbook (isolated environment provisioning; NOT authorized; prepared for review).**
- **Target:** the local Docker engine only; a new container from the existing local image `public.ecr.aws/supabase/postgres:17.11.0.006`. No pull, no build.
- **Preconditions (read-only):** record the image ID and digest (`docker image inspect`); record the baseline of ABEHA containers (IDs, start times, restart counts), volumes and networks; confirm no name clash; confirm free disk on C: (about 18 GB on 17 Nov).
- **Proposed operations** (`<run>` = a fresh 8-hex run ID):
  1. `docker network create --internal --label abeha.run=<run> abeha_p7m2_iso_net_<run>` (no external connectivity).
  2. Either `docker volume create --label abeha.run=<run> abeha_p7m2_iso_vol_<run>`, or no volume and `--tmpfs /var/lib/postgresql/data` (nothing persists).
  3. `docker run -d --name abeha_p7m2_iso_<run> --label abeha.run=<run> --network abeha_p7m2_iso_net_<run> --memory 1g --cpus 2` with the storage from step 2, **no `-p`**, and the bootstrap superuser password supplied from a restricted ephemeral file, never on the command line. Whether this image's entrypoint supports `POSTGRES_PASSWORD_FILE` must be checked first; if it does not, the owner must accept or reject the alternative (an environment variable visible to `docker inspect` for the life of the throwaway container).
  4. Verify: the container is attached only to the new network; no mount of `supabase_db_ABEHA`; no published port; healthy; `SELECT version()` reports 17.11; `system_identifier` from `pg_control_system()` **differs** from ABEHA's. Reading ABEHA's value is a read-only query on the ABEHA cluster and is named here so it can be authorized explicitly.
- **Expected effects:** one new container, one new network, at most one new volume, all labelled with the run ID. No change to any ABEHA resource.
- **Cleanup and rollback:** if any verification fails, stop. Remove only resources whose label and name match the run ID (`docker rm -f`, `docker volume rm`, `docker network rm`); never prune. Then compare the ABEHA baseline.
- **Not touched:** ABEHA containers, volume, network, database, `.env*` files, the application.

**30.6 Stage C runbook (role configuration and environment verification; NOT authorized).** All steps run only inside the Stage B container.
1. **Image inspection:** `SHOW config_file`; `pg_file_settings`; `pg_settings` (with `source`, `sourcefile`) for the five timeouts; the full `pg_db_role_setting` listing with names; `SHOW` of every `supautils.*` parameter; the entrypoint and init scripts.
2. **Logging (D3):** record `logging_collector`, `log_destination`, `log_directory`, `log_line_prefix`, `log_min_messages`, `log_disconnections`, `log_statement`. Configure either csvlog or jsonlog with `logging_collector = on` (which needs a restart of the isolated container only), or stderr with `log_line_prefix = '%m [%p] %c %e '`; `log_disconnections = on`; `log_statement = none` during credential setup.
3. **Dedicated database (D5 proposal):** create a new database for TT-1 and NC-D, if approved.
4. **Roles:** `abeha_v1_reader` LOGIN, with its password set as a client-computed SCRAM verifier (D4, for example psql `\password`); then the four `ALTER ROLE abeha_v1_reader SET …` lines exactly as in §2.6d-1. The NC-D role LOGIN with **no** settings and no memberships.
5. **Verification:** stored settings in `pg_db_role_setting`; for each role, log in **directly** (no `SET ROLE`, no startup options, no `PGOPTIONS`) and record the five timeouts with `source`. Expected: reader 5 s, 12 s, 15 s, 2 s and `idle_session_timeout` 0, all from source `user` (except the zero); NC-D all five 0.
6. **Evidence:** all outputs, tagged with the run ID; the harness command lines with secrets redacted.
- **Stop conditions:** `supautils` refuses the role or setting; any unexpected source sets a timeout; logging cannot capture `FATAL` with PID and SQLSTATE (then the D3 polling fallback needs separate approval).

**30.7 Stage D runbook (TT-1 execution; NOT authorized).** Uses the approved D1 to D5 exactly.
- **Runs, in this order, in the dedicated database:** NC-A, NC-B, NC-C (as the reader), then W1 and W1b (as the reader), then NC-D (as the NC-D role), with no configuration change in between.
- **Each run captures:** `transaction_timestamp()` and the PID from the first statement; a monitor session's view of `pg_stat_activity` (state `idle in transaction` during gaps; PID absent afterwards); verbose client output (SQLSTATE); the server log records for that PID.
- **Pass criteria:** W1 and W1b give `FATAL` `25P04` with the server log time minus `transaction_timestamp()` between 15.0 and 16.0 s, and a disconnection record; NC-A commits; NC-B gives `ERROR` `57014` with the connection open; NC-C gives `FATAL` `25P03`; NC-D commits after about 18 s with no error.
- **Invalid run (not a pass):** a missing log record; a PID mismatch; another SQLSTATE; a client-side timeout; a `SET` in the tested transaction; a configuration change between runs; any NC-D precondition failing.
- **Cleanup:** the Stage B cleanup, after Stage F has captured the evidence.

**30.8 Stage E (TT-5; NOT authorized; blocked).** Dependency chain: G-TX approval (a) to (f) → 7M.6 implementation of the PostgreSQL client, pool, v1 runner and checkout hook → its own review → the isolated environment with the reader role → Stage E authorization. Test matrix: Update 25 §25.4 (cases 1 to 7), plus correct fresh and correct reused connections, restoration after `SET LOCAL` tightening, destroyed connection and backend gone, no application query on a rejected connection, the generic 503, and pool replenishment (D6).

**30.9 Stage F (evidence review; NOT authorized as an execution stage).** For each test: test ID, run ID, environment identity (container ID, image ID, `system_identifier`), PostgreSQL version, the relevant configuration, inputs, server timestamps, server log records, SQLSTATE, PID and its independent absence check, expected versus actual, the result (one of: planned, attempted, executed, passed, failed, blocked, invalid, not run), cleanup and integrity results. A gate is updated only after this review, with references to the evidence.

**30.10 10c RPC: resolution options (for OD-30-4).** The property to show: inside an **authenticated PostgREST request**, `auth.jwt() ->> 'session_id'` is readable from SQL running in that request. The claim-to-session binding (Update 21) stays verified. No existing RPC reads the claim, and the RPCs that read the JWT are side-effecting, so they may not be used.
- **Option 1 (recommended): defer to 7M.6.** The 7M.6 ticket issuer `emergency_v1_issue_read_ticket` is the first real consumer of the claim; its tests TK-3 and TK-5 demonstrate it under G-TX. No new object is needed now.
- **Option 2: a test-only RPC.** A read-only function returning only a boolean ("claim present and non-empty"), `SECURITY INVOKER`, executable by `authenticated` only, called once through PostgREST with an existing session, then dropped. It would have to live where PostgREST can reach it, which today means the ABEHA database: that is a schema change to the live application database and needs its own security review and explicit authorization. A disposable copy has no PostgREST in front of it.
- **Option 3: SQL-only simulation.** Setting `request.jwt.claims` in a SQL session shows that `auth.jwt()` parses the claim but **not** PostgREST behaviour, so it does not meet the requirement.

**30.11 §9.4 dry-run checklist.**

| Step | Prerequisite | Status | Writes |
|---|---|---|---|
| 1 Unique name and run ID | — | Procedure proven (Updates 22, 23) | None |
| 2 Name must not exist | — | Proven | None |
| 3 Create and mark | Dry-run authorization | Proven | Creates the disposable database only |
| 4 Populate (7L method) | — | Proven | Disposable database only; reads `postgres` |
| 5 Apply 010; run the new suite, 007, 008, 009, 010-lifecycle, the wrapped harness (and the 7L harness if relevant); rehearse §9.6 | **Drafted 010 and test file (OD-30-3), OD-30-5** | Not possible yet | Disposable database only |
| 6 Identity-checked cleanup | — | Proven | Drops the disposable database only |
| 7 Post-run comparison | — | Proven | None |

Evidence to keep: the run log (name, run ID, OID, marker), dump size and hash, the restore error list, the output of every suite, the corrective-path rehearsal, the identity checks, and the before-and-after comparisons. No step writes to the ABEHA application database.

**30.12 G-TX, G-3, G-4 and UP20-2.**
- **G-TX:** criteria (a) to (f) in §11, then the listed 7M.6 tests. Smallest safe path: an owner decision on (a) to (f); then a separately authorized 7M.6 implementation phase; then the listed tests. Downstream: TT-5, 7M.6 read paths.
- **G-3:** approval of the exact drafted SQL and test file after the dry run. Path: OD-30-5, OD-30-3, drafting, §9.4, review, approval.
- **G-4:** approval to apply to the local application database. Path: G-3; then §9.2 baseline, §9.3 backup and §10 R1 to R12, under an authorization naming the exact target (database `postgres` in `supabase_db_ABEHA`) and operation.
- **UP20-2:** owner confirmation of the set F grants. They belong to 7M.6 and do not change 010's SQL.

**30.13 Migration 010 readiness matrix.**

| Requirement | Source | Status |
|---|---|---|
| Design of all 010 objects, constraints, triggers and grants | §2 to §6 | Complete in the blueprint (G-1a, through Update 19) |
| F1 allowlist predicate confirmed | §2.1, G-1b | **Pending (OD-30-5)** |
| RLS and privilege rules for new objects (svc-only, explicit REVOKE) | §3, §4, F3 | Specified; F3 confirmed live (§1.3a item 4) |
| Immutability, scope and identity freeze | §2.5 to §2.7 | Specified |
| Audit event list, outcome constraint unchanged | §4.7 | Specified; live constraints confirmed (§1.3a) |
| Validator credential and lock behaviour, logic functions SECURITY INVOKER with grants | §2.6b, §2.6c, §2.6d-2g | Specified |
| Idempotency and guards (no 010 row; prior objects present) | §5 step 0 | Specified |
| Concurrency (lock order) | §2.6c | Specified; LO tests are 7M.6 |
| Transaction timeouts | §2.6c, §2.6d-1 | Not part of 010 (role defaults are 7M.6) |
| Live preconditions | §1.4, §10 R1 to R5 | Verified 16 to 17 Nov; must be repeated at apply time |
| Rollback and forward correction | §9.6 | Specified |
| Test evidence | §7.1 to §7.2 | Not yet written |
| Authorization to draft | — | **Not granted (OD-30-3)** |

- **Ready to draft:** yes on design grounds, once OD-30-3 and OD-30-5 are decided. Not authorized now.
- **Ready for review (G-3):** no; it needs a draft and the §9.4 dry run.
- **Ready to apply (G-4):** no.

**30.14 Status (unchanged).** TT-CAP-1 verified; TT-1 unverified; TT-5 unverified; 10c RPC unverified; 10g verified; G-PG17 open; G-2 open; §9.4 dry run outstanding; Migration 010 undrafted and unapplied; UP20-2, G-TX, G-3 and G-4 pending; `ENABLE_EMERGENCY_ACCESS=false`. **Phase 7M.2 is not complete.**

**30.15 Next authorization request (one stage).** **Stage B, isolated environment provisioning**, as in 30.5. Prerequisites: D8 (approved), the `POSTGRES_PASSWORD_FILE` check, and the read-only `system_identifier` query on ABEHA. Expected effects: one labelled container, network and optional volume; no ABEHA change. It does not authorize Stage C or later. Before spending effort on Stages B to D, the owner may wish to decide OD-30-1, because it determines whether TT-1 is on the critical path to Migration 010.

| # | Change | Sections |
|---|---|---|
| UP30-1 | Approved D7 wording incorporated into §2.6c step 1, with the prior text quoted; millisecond-comparison amendment in §2.6d-1 | §2.6c, §2.6d-1 |
| UP30-2 | Consistency audit A1 to A9; dated amendments in §2.6d-4, §2.6d-6 and §12 | §2.6d-4, §2.6d-6, §12 |
| UP30-3 | Phase completion matrix, owner decisions OD-30-1 to OD-30-5, Stage B to F runbooks, 10c options, §9.4 checklist, gate paths and the Migration 010 readiness matrix | Header |
| UP30-4 | No gate or approval status changed; nothing executed | — |

**Update 31 (17 Nov 2026): owner decision OD-30-1 — G-2 narrowed to Migration 010.** Documentation only. The owner chose, from the options presented on 17 Nov 2026, **"Narrow G-2"**: G-2 covers only what Migration 010 needs.

**31.1 Decision.**
- **G-2 now covers:** the §1.4 live verification needed for 010 (already done, Updates 20 to 22) and the **§9.4 Migration 010 dry run**.
- **Moved to 7M.6 readiness, still open:**
  - **TT-1**, tracked under **G-PG17**;
  - the **10c PostgREST RPC readability check**, tracked under **G-TX**, to be demonstrated by the 7M.6 ticket-issuer tests TK-3 and TK-5 (the issuer is the first function that reads `auth.jwt() ->> 'session_id'`). This also settles OD-30-4 in favour of Update 30 option 1 (deferral), as stated in the option the owner selected.
- **Nothing is marked verified by this decision.** TT-1 and TT-5 stay unverified; 10c stays partially verified (binding verified, RPC check open); G-PG17 and G-TX stay open and pending.

**31.2 Effect on the critical path to Migration 010.** G-2 now waits only on the §9.4 dry run. The dry run's step 5 needs a drafted 010 and test file, so the remaining decisions on the path to 010 are **OD-30-3** (authorization to draft) and **OD-30-5** (G-1b allowlist confirmation). TT-1, Stages B to D, TT-5 and G-TX are no longer on that path; they remain prerequisites for 7M.6 read paths.

**31.3 Unchanged.** D1 to D8 (approved, design only); Stages B to F not authorized; G-2 **open**; G-PG17 open; §9.4 dry run outstanding; Migration 010 undrafted and unapplied; UP20-2, G-TX, G-3 and G-4 pending; `ENABLE_EMERGENCY_ACCESS=false`. Still open for the owner: OD-30-2 (whether TT-5 is a G-PG17 condition), OD-30-3, OD-30-5, and the phase-scope question in Update 30 §30.4.

| # | Change | Sections |
|---|---|---|
| UP31-1 | OD-30-1 recorded: G-2 narrowed to 010; TT-1 to G-PG17 and the 10c RPC check to G-TX (7M.6 readiness); OD-30-4 settled as deferral | Header |
| UP31-2 | G-2, G-PG17 and G-TX references updated; no status changed | §1.3a, §9.1, §11 |

**Update 32 (17 Nov 2026): owner decisions OD-30-5 (G-1b) and OD-30-3 (drafting).** Documentation only. The owner chose both recommended options on 17 Nov 2026.

**32.1 OD-30-5: G-1b allowlist predicate confirmed.** The owner confirmed the F1 predicate of §2.1 exactly:

```sql
AND (er.policy_version IS NULL OR er.policy_version IN ('break-glass-v1', 'break-glass-v2'))
```

- It is inserted into `has_active_emergency_access` **before** the scope test; the rest of the 003 body is kept verbatim, and the verified live ACL and attributes are preserved (§2.1, §1.3a item 10).
- Effect: NULL, `break-glass-v1` and `break-glass-v2` grants are unchanged (legacy); `dual-pathway-v1` is excluded whatever its scope; any other value is excluded (fail closed). The live legacy inventory is NULL only (G-1b′), so no existing access changes.
- The **exact final SQL still needs G-3 approval.**

**32.2 OD-30-3: drafting of Migration 010 authorized (drafting only).**
- **Authorized:** a later, separately instructed task may write `supabase/migrations/010_emergency_dual_pathway_foundation.sql` and `supabase/tests/mig010_dual_pathway_foundation_test.sql` from this blueprint.
- **Not authorized:** the §9.4 dry run (on a disposable copy), G-3 approval of the SQL, G-4 application to the local database, and any database connection. Each still needs its own explicit authorization.
- **No file was drafted in this update.**

**32.3 Status.**
- G-1b: **confirmed**; G-1 preconditions for drafting are met (G-1a approved; G-1b confirmed).
- Migration 010: **drafting authorized; not yet drafted; not applied.**
- Unchanged: G-2 open (waits only on the §9.4 dry run, Update 31); G-PG17 open; TT-1 and TT-5 unverified; 10c RPC check open under G-TX; UP20-2, G-TX, G-3 and G-4 pending; Stages B to F not authorized; `ENABLE_EMERGENCY_ACCESS=false`. Still open for the owner: OD-30-2 and the phase-scope question (Update 30 §30.4).
- **Next steps on the path to 010:** (1) the drafting task itself (authorized; needs a separate instruction to start); (2) authorization for the §9.4 dry run on a disposable copy; (3) G-3; (4) G-4.

| # | Change | Sections |
|---|---|---|
| UP32-1 | OD-30-5: G-1b allowlist predicate confirmed | §9.1, §11 |
| UP32-2 | OD-30-3: drafting of Migration 010 and its test file authorized; dry run, G-3 and G-4 not authorized | Header |




**Date:** 11 November 2026 · **Branch:** `dev/besu-phase2-verification` · **HEAD:** `8e45870`
**Design source:** `docs/PHASE_7M_REPRESENTATIVE_AUTHORIZATION_ARCHITECTURE.md`, Revision 5 (approved direction).

**What was and wasn't done in this phase:**
- **Docker (corrected in Update 16):** according to the project owner, Docker was already running in the background. It was **not started, stopped, restarted or reconfigured** during this documentation work.
- Container health, volume health and the live PostgreSQL state were **not** verified during the documentation updates (Updates 1 to 19). **Update 20:** they were checked read-only on 16 Nov 2026 during G-2; the results are in §1.3a.
- **No SQL was executed** against any database.
- Everything marked *verified* below was read from repository files (migrations 001–009, SQL tests, application source).
- Live database facts are labelled *last reported live* (from earlier phases) or *needs fresh live verification*.

Academic prototype; synthetic data only.

**Update 33 (24 Dec 2026): dry run passed; G-3 and G-4 approved; migration 010 applied locally.** The §9.4 dry run passed, which was the last condition of G-2 as narrowed by Update 31. The owner then approved G-3 and G-4 ("Apply and commit"), and 010 was applied to the local application database. Results and evidence: `docs/PHASE_7M_2_DRY_RUN_REPORT.md`. This supersedes earlier statements that 010 is undrafted, not run or unapplied. G-TX, G-PG17, G-SC, G-AR, G-1e, TT-1 and TT-5 are unchanged, and `ENABLE_EMERGENCY_ACCESS` stays `false`.

---

## 0. Summary

Migration 010 is the **additive foundation** for the dual-pathway design:
- new columns on `emergency_requests`, NULL-safe CHECKs, and the summary flag;
- representative, credentialing-capability, decision, preference, summary-provenance, renewal, review-assignment, escalation, notice and investigation-flag tables;
- OTP purpose and representative binding;
- an audit `event_type` superset;
- the `manual_two_clinician` identity basis.

**It ships no client grants, no new RPCs, no data backfill, and no change to existing emergency functions,** with one
exception: a **narrowing** fix to `has_active_emergency_access` (finding F1; approved in principle, Option 1 with an
explicit legacy allowlist, §2.1). The 7M.2b contact hardening (G4), the
admin-RPC retirement (7M.4) and the v3 retirements (7M.5 and 7M.6) are **not** part of 010.

**Five inspection findings need owner attention before drafting (§2).** F1 is a **required** narrowing to keep the
summary-only Pathway B grant from opening every record type through RLS.

---

## 1. Inspection results

### 1.1 Repository state (verified, read-only)

| Item | Value |
|---|---|
| Git | Branch `dev/besu-phase2-verification`, HEAD `8e45870`, **206** porcelain lines, **0** staged. All dirty and untracked work preserved. |
| `supabase/migrations/` | `001` … `009` only; there is no `010_*.sql` |
| `supabase/tests/` | `007_*`, `008_*`, `009_*`, `010_phase7l_emergency_lifecycle_test.sql` (a **test**, not a migration), `database_integration_test.sql`, `phase7l_concurrency/` |

### 1.2 Verified from migration files

**Types:**
- `user_role` (001): `patient, doctor, hospital_staff, emergency_personnel, admin`
- `emergency_request_status` (001:50): `pending, approved, active, expired, rejected`
- `record_type` (001:35)
- `access_type` (001:54)

**`emergency_requests` columns by migration:**

| Migration | Columns |
|---|---|
| 001:251 | id, requester_id, patient_id, hospital_id, `reason` (NOT NULL text), status, approved_at, expires_at, blockchain_tx_hash, created_at, updated_at |
| 003:28–31 | `access_type`, `closed_at`, `closed_by`, `allowed_record_types record_type[]` (nullable) |
| 004:16–19 | `approved_by`, `approval_reason`, `closure_reason`; index `idx_emergency_requests_patient_status (patient_id, status)` |
| 008:56–69 | Inline CHECKs on `reason_code`, `pathway` (NULL / `contact_verification` / `break_glass`), `identity_basis` (NULL / `exact_simulated_abha_match`) and `decision_reason` (≤ 120 chars); plain columns `identity_confirmed_by/at`, `contact_verified_at`, `consent_bypass_acknowledged`, `post_event_review_*`, `policy_version` |

**`emergency_requests` RLS (004:773–859):**
- SELECT is allowed to the requester, the patient, **`is_admin()`**, and **doctors or hospital staff of the same hospital**.
- INSERT and UPDATE are **service_role only**.

**`medical_records` (003:117–201):**
- The SELECT policy = owner OR `has_active_consent_access` OR **`has_active_emergency_access(patient_id, record_type)`**.
- The helper treats **`allowed_record_types IS NULL OR cardinality(...) = 0` as "all types"** (003:136–137).
- It is EXECUTE-granted to `anon` and `authenticated` (for RLS evaluation) and never redefined in 004–009.
- There are no column-level privileges on `medical_records` (`ipfs_cid`, `encryption_key_ref` are ordinary columns).

**Emergency tables from 008 and 009:**

| Table | Definition | Access |
|---|---|---|
| `emergency_actor_permissions` (008:29; 009:24–28) | PK `user_id`, `hospital_id`, `active`, `granted_by`, `granted_at`, `revoked_at`, `note`, `allow_contact_verification`, `allow_break_glass`, `grant_reason`, `revoked_by`, `revoke_reason` | RLS select own or admin; `authenticated` SELECT; writes service_role |
| `emergency_access_audit` (008:73) | `event_type` CHECK (widened in 009), `scope record_type[]`, `outcome` ∈ {success, denied, info}, `detail` ≤ 300 | Append-only trigger `emergency_audit_append_only` |
| `emergency_permission_events` (009:41) | `admin_id`, `target_user_id`, `hospital_id`, `action` ∈ {grant, revoke}, pathway flags, `reason` | Append-only (`emergency_append_only_guard`), RLS admin select |
| `emergency_otp_challenges` / `emergency_otp_receipts` (009:158–187) | Digest-only CHECKs; challenge `status` ∈ {open, verified, locked, expired, superseded}; receipt `consumed_purpose` ∈ {authorize_contact_pathway, synthetic_simulation}; `actor_id` FK → `auth.users` | RLS on, no client policies, REVOKE ALL from clients, service_role ALL |
| `emergency_reviews` (009:447) | `status` ∈ {reviewed, follow_up_required, flagged_for_investigation} | Append-only; RLS admin select |

**Shared helpers:**
- `emergency_append_only_guard()` (009:52) is generic: `RAISE … TG_TABLE_NAME`.
- `emergency_audit(...)` (008:109) is SECURITY DEFINER and revoked from clients.
- `emergency_v2_require_service(p_actor)` (008:117) accepts the service-role JWT **or `session_user = 'postgres'`**, then checks the actor exists. It never uses `current_user`.

**Function grants (009:553–571, 008:382–395):**
- Admin and review RPCs are granted to `authenticated`.
- OTP, v3 and v2 revoke/sweep functions are granted to service_role.
- v2 create/authorize/access are revoked from service_role.

**Application call sites (verified with grep):**
- v3 create/authorize/list/access/delivery, `rpc_otp_*`, `rpc_emergency_v2_revoke`, admin and review RPCs.
- Legacy 004 RPCs (`rpc_request_emergency_access`, `rpc_authorize_emergency_access`, `rpc_access_emergency_record`, `rpc_close_emergency_session`, `rpc_expire_lapsed_emergency_sessions`) are still referenced by the flag-gated legacy routes.
- `app/api/emergency/[id]/records/route.ts` reads `medical_records` through the **user client (RLS path)**. It is gated by `ENABLE_EMERGENCY_ACCESS` (503 when off), and its select list excludes `ipfs_cid` and `encryption_key_ref`.

### 1.3 Last reported live state (Phase 7L / 7M.1, 10 Nov 2026; not re-checked)

| Item | Value |
|---|---|
| `schema_migrations` | `001…009` |
| Rows | `emergency_actor_permissions` 0; `emergency_permission_events` 0; `emergency_requests` 1 (legacy, `policy_version` NULL, status `expired`); `emergency_access_audit` 11; `emergency_otp_challenges` 1 (locked); receipts 0; reviews 0; users 8 (0 `emergency_personnel`); `access_logs` 14; outbox `confirmed=2`; `blockchain_transactions` 2 |
| Constraint names | `emergency_requests_pathway_check`, `emergency_requests_identity_basis_check`, `emergency_requests_reason_code_check`, `emergency_requests_decision_reason_check` |
| Grants | 004 RPCs: no `authenticated` EXECUTE. Admin RPCs had **service_role EXECUTE via Supabase default privileges** (7K finding). |
| `emergency_contacts` | 4 policies (broad SELECT, admin UPDATE/DELETE) |
| Flags | `ENABLE_EMERGENCY_ACCESS=false` (verified in the env file on 11 Nov) |

### 1.3a Live verification results (G-2 read-only, 16 Nov 2026; Update 20)

**How it was done:** `psql` inside the container `supabase_db_ABEHA` over its local socket, as role `postgres`, database `postgres`. Every query ran inside `BEGIN TRANSACTION READ ONLY … ROLLBACK`. No password was read or printed and no hosted database was contacted.

**Identity of the target:** container labels give project `ABEHA` and workdir `D:\ABEHA`; data on volume `supabase_db_ABEHA`; host port 54322, matching `supabase/config.toml` and the local `DATABASE_URL` host in `.env.development.local`. Six containers were running; four reported healthy (database, Kong, auth, pg_meta) and two have no health check (PostgREST, the relay `abeha-supabase-api-proxy`).

| §1.4 item | Live result | Matches the blueprint? |
|---|---|---|
| 1 | `schema_migrations` = `001` … `009`, 9 rows, no duplicate, no `010` | Yes |
| 2 | `emergency_requests_pathway_check` (NULL, `contact_verification`, `break_glass`); `emergency_requests_identity_basis_check` (NULL, `exact_simulated_abha_match`); `emergency_permission_events_action_check` (`grant`, `revoke`); `emergency_access_audit_event_type_check` (the 16 values of 009). Also `emergency_otp_receipts_consumed_purpose_check` (NULL, `authorize_contact_pathway`, `synthetic_simulation`). All validated. | Yes |
| 3 | One `emergency_requests` row: `pathway` NULL, `policy_version` NULL, status `expired`, closed, past expiry, no identity confirmation, no reason code, scope `{lab_report, radiology, discharge_summary}` | Yes |
| 4 | Default privileges for objects created by `postgres` (and `supabase_admin`) in `public`: tables, functions and sequences are granted to `anon`, `authenticated` and `service_role`. **The function default has no PUBLIC entry.** | Yes (explicit REVOKE needed); the PUBLIC detail is new |
| 5 | `has_active_emergency_access` body is identical to the 003 file (34 non-blank lines compared) | Yes |
| 6 | `emergency_requests` grants: `anon` and `authenticated` have SELECT, REFERENCES, TRIGGER and **TRUNCATE**; `postgres` and `service_role` have all | SELECT as expected; TRUNCATE is finding F6 |
| 7 | Row counts: requests 1, audit 11, actor permissions 0, permission events 0, OTP challenges 1, receipts 0, reviews 0, contacts 1, access logs 14, blockchain transactions 2, consents 3, medical records 10, patients 3, users 8 (patient 3, doctor 3, hospital_staff 1, admin 1; no `emergency_personnel`); outbox `confirmed` 2; `emergency_contacts` has 4 policies. SHA-256 hashes of five AI service files were recorded in the run evidence. | Yes (same as §1.3) |
| 8 | None of the planned tables, columns, `ck_dp1_*` constraints, logic functions, `emergency_v1_*` functions or `abeha_v1_*` roles exists. (`emergency_otp_challenges.status` exists, but it is the 009 column; 010 adds `status` to the **receipts** table only.) | Yes |
| 9 | `policy_version` inventory: NULL only (1 row) | Yes; the stop-gate does not trigger |
| 10 | `has_active_emergency_access(uuid, record_type)`: owner `postgres`; `SECURITY DEFINER`; `STABLE`; `LANGUAGE sql`; `proconfig` = `search_path=public, pg_temp`; returns boolean. **Exact ACL:** `{postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres, anon=X/postgres}`. **No PUBLIC entry.** Effective EXECUTE: true for `anon`, `authenticated`, `service_role`, `postgres`. | Attributes yes; the ACL is narrower than the file-derived expectation allowed for |
| 10a | Functions containing `UPDATE emergency_requests`: exactly 9 (4 from 004, 2 from 008, 3 from 009), the §2.5 inventory. The only trigger on the table is `trg_emergency_requests_updated_at`. | Yes |
| 10b | `server_version_num` = 170011; `transaction_timeout` exists, context `user`; `deadlock_timeout` 1000 ms; `max_connections` 100. **Update 23:** the §2.6d-1 step-3 `SET LOCAL` probe is verified on a disposable copy; the §7.1i role-default TT-1 is **unverified**. **Update 24:** the step-3 probe is the capability probe TT-CAP-1 (verified); TT-1 is the authoritative §7.1i role-default test (unverified); connection-runner checkout verification (TT-5) is unverified. | Version and availability: yes. TT-CAP-1: verified. TT-1 (authoritative): pending. TT-5: pending |
| 10c | **Partially verified (Update 21):** the existing token's non-empty `session_id` claim matches an existing `auth.sessions.id` row belonging to the same user. PostgREST RPC readability remains unverified. (Update 20 recorded it as not run; only the shape of `auth.sessions`, `id` and `user_id`, had been confirmed then.) | Partial: binding yes; RPC check pending |
| 10d | All nine helper-owner tables: owner `postgres`, RLS enabled, force-RLS off. `postgres`: **not superuser**, `BYPASSRLS`, `CREATEROLE`, LOGIN. `supabase_admin` is the superuser. `service_role` has `BYPASSRLS`. `pg_current_xact_id()` and `extensions.digest` exist. | Yes; the non-superuser detail is new |
| 10e | 21 policies on the nine tables, all permissive, none restrictive, with the roles and expressions of the §2.6d-2c inventory. `emergency_requests_select` has inline subqueries on `patients`, `doctors` and `hospital_staff`. `xid8` has a btree operator class. **Set F:** `auth.uid()` has PUBLIC EXECUTE; the five `public` functions do **not**. Schema USAGE on `auth` and `extensions` is not granted to PUBLIC. | Policies and graph yes; **set F differs** (UP20-2) |
| 10f | Outcome constraint is named `emergency_access_audit_outcome_check` (`success`, `denied`, `info`). Existing audit rows use 4 legacy event types and the outcomes `info` and `denied` only. | Yes |
| 10g | **Verified on disposable copy (Update 22, 17 Nov 2026):** tests 10g-A to 10g-F all PASS; hidden-row behaviour matches the blueprint. (Recorded as not run in Update 20.) | Yes |
| 11 | Evaluated as the requester of the one existing row: 0 `(request, record)` pairs admitted, out of 10 records of that patient. This is the pre-migration oracle. | Yes |

**Still to do under G-2 (narrowed by OD-30-1, Update 31):** the dry run of §9.4. The PostgREST RPC part of item 10c (now under G-TX) and the authoritative §7.1i role-default TT-1 (now under G-PG17) remain open as 7M.6 readiness items. (Item 10g was verified in Update 22; the capability probe TT-CAP-1 was verified in Update 23. The TT-1 definition conflict was resolved in Update 24.)

### 1.4 Needs fresh live verification before applying 010

1. `schema_migrations` = exactly `001…009`; no `010` row.
2. Exact live names of the auto-named CHECKs to be replaced: `emergency_requests_pathway_check`, `emergency_requests_identity_basis_check`, `emergency_permission_events_action_check`, and the current `emergency_access_audit_event_type_check` definition.
3. The `pathway` value of the single legacy `emergency_requests` row (Revision 5 checklist item 2d), plus a scan showing every existing row satisfies the new CHECKs.
4. Supabase **default privileges** for new tables and functions in `public` (expected to grant anon, authenticated and service_role), so that 010 revokes explicitly.
5. `has_active_emergency_access` live definition = the 003 file version.
6. Table-level grants on `emergency_requests` for `authenticated` (SELECT expected), which decide whether the new columns are visible through the existing policy. Under F2 Option B only structured, non-narrative columns are added to `emergency_requests`.
7. Baseline row counts (§9.2) and the AI-service file hashes.
8. Whether any column or table named in §4 already exists (to guard against drift).
9. **Legacy `policy_version` inventory (F1, condition C3):** `SELECT policy_version, count(*) FROM emergency_requests GROUP BY 1`. Expected from files: only NULL, `break-glass-v1`, `break-glass-v2` (§2.1). **Any other value stops the migration** for an owner decision.
10. **`has_active_emergency_access` attributes and privileges (C7, RV-4):** record the **exact live values**; do not assume them.
    - **Attributes:** owner (`proowner::regrole`), `prosecdef`, `provolatile`, `prolang`, `proconfig`, identity arguments (`pg_get_function_identity_arguments`), return type.
    - **Exact ACL:** `proacl::text`, plus `aclexplode(proacl)` rows (grantor, grantee including PUBLIC = 0, privilege, grantable).
    - **Effective privileges:** `has_function_privilege(role, oid, 'EXECUTE')` for `anon`, `authenticated`, `service_role` and `postgres`. Whether EXECUTE also comes from PUBLIC is read from the `aclexplode` rows with `grantee = 0`. **No role is created** for this check.
    - **File-derived expectation, for comparison only:** `LANGUAGE sql`, `SECURITY DEFINER`, `STABLE`, `SET search_path = public, pg_temp` (003:117–126); explicit `GRANT EXECUTE … TO anon, authenticated, service_role` (003:166); **no** `REVOKE … FROM PUBLIC` in 003–009. PostgreSQL's default function privilege (EXECUTE to PUBLIC) and Supabase default privileges may therefore also be present.
    - **Whatever the live values are, they are preserved exactly.** The replacement is accepted only if every attribute, the `proacl` text and every effective-privilege result are identical before and after. A mismatch with the file-derived expectation is reported to the owner before drafting, not silently "corrected".
10e. **RLS and ticket-index facts (Update 11):**
    - a full `pg_policies` snapshot (`policyname`, `cmd`, `roles`, `permissive`, `qual`, `with_check`) for every helper-owner table, compared with the §2.6d-2c inventory; any extra PUBLIC or restrictive policy stops drafting for review;
    - `aclexplode` of `is_admin`, `get_user_role`, `is_patient_record_owner`, `has_active_consent_access`, `has_active_emergency_access` (does PUBLIC hold EXECUTE?);
    - `xid8` btree operator class present (`pg_opclass`).
    - **(Update 12)** for every function referenced by an applicable PUBLIC policy (§2.6d-2c set **F**): `prosecdef`, owner, `proacl`, and `has_function_privilege` for a role with no grants of its own (PUBLIC only). This includes `auth.uid()`, which no migration file defines;
    - **(Update 12)** the complete inline-subquery inventory of those PUBLIC policies (tables and columns referenced in `qual` / `with_check`), to confirm the §2.6d-2e graph, including `doctors` and `hospital_staff` and their `relrowsecurity`;
    - **(Update 12)** any difference from the §2.6d-2e graph stops drafting for review.
10f. **Audit constraint facts (Update 14):**
    - the live names and definitions of the `event_type` and `outcome` CHECK constraints on `emergency_access_audit` (expected from the files: `emergency_access_audit_event_type_check` with the 16 values of 009, and an auto-named outcome check allowing `success`, `denied`, `info`);
    - the distinct `event_type` and `outcome` values present in existing rows;
    - any difference from §4.7 stops drafting for review. The outcome constraint is **not** to be altered.
10g. **`ON CONFLICT` behaviour for the follow-up insert (Update 15, revised in Update 16):** on the disposable copy only, as a test role with INSERT on a test table, SELECT on the key columns of its arbiter constraint, and a SELECT policy that admits only the role's own transaction:
    - **Privilege rule (stated, not conditional):** `ON CONFLICT ON CONSTRAINT` needs SELECT privilege on the columns of the named constraint (in the design, `emergency_v1_ticket_followups_attempt_key` on `(ticket_id, kind, attempt_no)`; the test table uses a constraint of the same shape). The test confirms that the insert succeeds with those column privileges and fails with `42501` when one of them is missing;
    - that a conflicting row hidden by the role's SELECT policy still makes the insert do nothing, without an RLS error and without the row becoming readable;
    - that the statement waits for an in-progress conflicting transaction and honours `lock_timeout`.
    If the hidden-row behaviour differs, drafting stops for owner review (§2.6d-2h). This requirement stays in force for any later re-run.
    **Status: verified (Update 22, 17 Nov 2026)** on disposable copy `abeha_p7m2_dryrun_20261117T134711_985b3ae6`:
    - 10g-A, insert with the required privileges: PASS;
    - 10g-B, a missing arbiter-column privilege gives `42501` for each column, and a missing `followup_id` privilege blocks `RETURNING`: PASS;
    - 10g-C, a hidden conflicting row makes the insert do nothing with no RLS error and stays unreadable, as the blueprint requires: PASS;
    - 10g-D, concurrent conflict where the first commits (the second waits, then does nothing): PASS;
    - 10g-E, concurrent conflict where the first rolls back (the second waits, then inserts): PASS;
    - 10g-F, `lock_timeout` 2 s gives `55P03` after about 2,003 ms: PASS.
10c. **Session claim and auth sessions (Update 10; status in Update 21):** two required checks.
    1. **Claim-to-session binding:** a locally issued access token for a synthetic account carries a non-empty `session_id` claim, and it equals an `auth.sessions.id` row for that user. **Status: verified** (17 Nov 2026, existing session, no login or refresh; Update 21).
    2. **Authenticated PostgREST RPC readability:** `auth.jwt() ->> 'session_id'` is readable inside an authenticated PostgREST RPC. **Status: unverified.** No existing RPC exposes it; creating one was out of scope.
    Item 10c as a whole is **not passed** until check 2 is verified. Read-only; uses an existing synthetic login, no account creation.
10d. **Ownership and RLS facts (Update 10):**
    - for every table in §2.6d-2's helper-owner privilege list: the owner (`pg_class.relowner`), `relrowsecurity` and `relforcerowsecurity`;
    - `rolsuper` and `rolbypassrls` of the migration owner (`postgres`);
    - availability of `pg_current_xact_id()` and `extensions.digest`.
    This confirms that a non-owner, non-`BYPASSRLS` helper owner is subject to RLS.
10b. **PostgreSQL version (Update 8, G-PG17):** `SHOW server_version_num` and `pg_settings` for `transaction_timeout`, plus `deadlock_timeout` and `max_connections` (read-only). The file evidence is `supabase/config.toml:41` (`major_version = 17`), which is unverified.
    **Status (Update 23):**
    - PostgreSQL version check: **verified** (170011, Update 20);
    - `transaction_timeout` availability check: **verified** (present, context `user`, Update 20);
    - TT-CAP-1, the §2.6d-1 step-3 `SET LOCAL` capability probe: **verified** on a disposable copy (17 Nov 2026; Update 23);
    - TT-1, the authoritative §7.1i role-default test: **unverified** (Update 24 resolved the definition conflict in its favour);
    - connection-runner checkout verification (TT-5): **unverified**.
10a. **UPDATE-path scan (Update 4):** list every function in `public` whose source contains `UPDATE emergency_requests` and compare against the §2.5 inventory (004, 008, 009). Any unlisted function that changes `policy_version`, `pathway`, any scope field (§2.6), any identity field (§2.7), or (on v1 rows) `reason_code` / `reason` / `incapacity_attested` stops drafting for an owner decision. Also confirm that no `emergency_scope_digest` or `emergency_scope_is_valid` function already exists (drift guard).
11. **Legacy behaviour snapshot (C1, C5):** for every existing `emergency_requests` row, the set of `(row id, record id)` pairs that `has_active_emergency_access` admits today for its requester. Today this is expected to be empty, since the only row is expired and closed. It is stored as the pre-migration oracle.

---

## 2. Inspection findings that affect 010

| # | Finding | Evidence | Impact | Blueprint decision |
|---|---|---|---|---|
| **F1** | `has_active_emergency_access` treats **NULL or empty `allowed_record_types` as all record types** | 003:136–137 | A Revision 5 Pathway B grant with summary only (0 categories) would let the requester **SELECT every `medical_records` row of the patient directly through RLS**, including `ipfs_cid` and `encryption_key_ref`. That bypasses the design's "summary and in-scope records only via grant RPC" boundary. | **Approved in principle (Option 1, conditions C1–C8).** Narrow the helper with an **explicit legacy allowlist**, so only verified legacy policy versions can use the direct RLS emergency path and every `dual-pathway-v1` grant (any scope) is excluded. Design in §2.1 and §4.2. |
| **F4** | No column-level privileges on `medical_records` | 001:200–206; 003:201 | Pre-existing exposure of `ipfs_cid` / `encryption_key_ref` via owner, consent and legacy emergency RLS paths | **Tracked as SEC-F4, a pre-production blocker (§2.2).** Not addressed by 010. |
| F2 | `emergency_requests_select` exposes **all columns** to admin and to every same-hospital doctor and staff member | 004:773–800 | New free-text columns (`identity_resolution_ref`, `delay_impracticable_reason`) would become readable by those roles, the same way the existing `reason` justification already is | **Owner decision: Option B.** Free-text attestation and identity evidence live in `emergency_request_attestations` (service-role only; later read via RPC by the requester and the assigned clinical reviewer only). `emergency_requests` keeps only structured fields. See §2.3. |
| F3 | Supabase default privileges grant new `public` tables and functions to `anon` and `authenticated` | 7K live finding (admin RPCs had service_role from defaults); 009 had to `REVOKE ALL` on each table | Any new object would otherwise be client-accessible | 010 issues **explicit `REVOKE ALL … FROM PUBLIC, anon, authenticated`** on every new table and function, then grants only service_role. A test asserts it. |
| F4 (detail) | `medical_records` has no column-level privileges; existing RLS paths (owner, consent, legacy emergency) can SELECT `ipfs_cid` and `encryption_key_ref` | 001:200–206; 003:201 | Pre-existing; not introduced by 010. The key reference is not the key (keys derive server-side from `AES_SECRET_KEY`), but CID exposure contradicts the "CID never exposed" goal for emergency paths. | **Out of scope for 010; tracked as SEC-F4 (§2.2).** F1 removes the new-pathway exposure only. |
| F5 | Inline CHECK names are auto-generated | 008:57–64 | DROP and re-ADD must use the exact live names | Verify live first (§1.4 item 2). Use `DROP CONSTRAINT IF EXISTS` with the verified name, then `ADD CONSTRAINT` with the same name in the same transaction. |
| F6 (Update 20) | `anon` and `authenticated` hold **TRUNCATE** (and REFERENCES, TRIGGER) on `emergency_requests` | Live grants, 16 Nov 2026 (§1.3a item 6); it comes from the Supabase default privileges, and 004 revoked only INSERT, UPDATE and DELETE | Pre-existing. RLS does not apply to TRUNCATE. It is not reachable through PostgREST, but it is an unneeded privilege on an audit-relevant table. | **Not addressed by 010** (010 changes no existing grant). Tracked for the owner: decide whether a later hardening migration revokes it, and whether other tables have the same leftover. |

### 2.1 F1 design (Option 1, approved in principle; conditions C1–C8)

**Conditions from the owner:**

| # | Condition | How the design meets it |
|---|---|---|
| C1 | Preserve the behaviour of all verified legacy grants | The allowlist admits exactly the verified legacy versions. The rest of the 003 body is copied **verbatim**. Proven by an oracle comparison test (L-ORACLE). |
| C2 | Exclude every `dual-pathway-v1` grant from the direct path, for NULL, empty or populated scope | The allowlist test runs **before** and independently of the scope test. `dual-pathway-v1` is not on the list, so scope is never reached. Tests F1-N1 … F1-N5. |
| C3 | Inventory legacy versions; prefer an allowlist; include NULL only where needed; document uncertainty | File inventory below. NULL is included because three verified legacy writers produce NULL. Live inventory is a stop-gate (§1.4 item 9). |
| C4 | Tests for NULL, empty and populated new-policy scopes, with a clinician who has no owner or consent access | F1-N1 … F1-N6 with precondition assertions F1-P1 / F1-P2 |
| C5 | Regression tests: every verified legacy grant keeps its behaviour | L-ORACLE matrix plus existing harness tests 1–50 |
| C6 | The server-only RPC stays the route for new-policy grants; no rows, CIDs or key references via direct RLS | F1-N4 explicitly selects `ipfs_cid` and `encryption_key_ref` and expects 0 rows. New-policy reads only via `emergency_grant_*` RPCs (7M.6). |
| C7 | Preserve signature, ownership, privileges and security attributes | `CREATE OR REPLACE` with the identical signature and **every attribute restated** (see below); before/after attribute comparison test F1-A1 |
| C8 | F4 stays a separate, tracked pre-production blocker | SEC-F4 (§2.2) |

**Legacy `policy_version` inventory (verified from files; live confirmation required):**

| Writer | File:line | `policy_version` written |
|---|---|---|
| `rpc_request_emergency_access` (004 workflow; inserts without the column, which 008 added later) | 004:112–125 | **NULL** |
| Seed `historicalSession` (expired, closed) | `scripts/seed_local_integration.ts:505–519` | **NULL** (field not set) |
| Direct inserts in the integration harness | `supabase/tests/database_integration_test.sql:318, 513, 809, 928–989` | **NULL** |
| `rpc_emergency_v2_create_request` (008) | 008:176–182 | **`'break-glass-v1'`** |
| `rpc_emergency_v3_create_request` (009) | 009:292–296 | **`'break-glass-v2'`** |
| Readers (all treat only these values as legacy) | 008:211, 274, 351; 009:314, 357, 435, 502, 515; `services/emergency/break-glass.ts:21` | NULL / `break-glass-v1` / `break-glass-v2` |

- **Verified legacy set: {NULL, `break-glass-v1`, `break-glass-v2`}.** No other value is written anywhere in migrations, application source, scripts or tests.
- **Uncertainty (documented, not assumed away):** the live database could contain a value written outside the repository, for example by manual SQL. The last reported live state was 1 row with `policy_version` NULL, which matches the seed. **§1.4 item 9 is a stop-gate:** if the live inventory shows any value outside the verified set, drafting stops and the owner decides whether it is legacy. Legacy access is never silently changed.

**Predicate (replaces the proposed `IS DISTINCT FROM`):**

```sql
-- inserted into the existing WHERE clause of has_active_emergency_access, BEFORE the scope test;
-- all other 003 conditions are kept verbatim
AND (er.policy_version IS NULL OR er.policy_version IN ('break-glass-v1', 'break-glass-v2'))
```

| `policy_version` | Direct RLS emergency path |
|---|---|
| NULL (004-era, seed) | Unchanged (legacy) |
| `break-glass-v1`, `break-glass-v2` | Unchanged (legacy) |
| `dual-pathway-v1` | **Excluded**, whatever the scope |
| Any other or future value | **Excluded (fail closed)**. A future policy must opt in explicitly by a reviewed migration; by default it is RPC-only. |

**Why NULL stays allowed:** three verified legacy writers produce NULL, and the integration harness (tests 1–50) relies on
NULL-policy direct reads. Excluding NULL would change legacy access (C1). No new writer may produce NULL with a new
pathway (`ck_new_pathway_policy`, §4.1).

**Function attributes and privileges to preserve (C7, RV-4; single consistent statement):**
- **File-derived expectation (unverified live):**
  - signature `(p_patient_id uuid, p_record_type record_type) RETURNS boolean`;
  - `LANGUAGE sql`, `SECURITY DEFINER`, `STABLE`, `SET search_path = public, pg_temp` (003:117–126);
  - an **explicit** `GRANT EXECUTE` to `anon`, `authenticated` and `service_role` (003:166);
  - **no `REVOKE` from PUBLIC** anywhere in 003–009, so the live ACL may also contain a PUBLIC EXECUTE entry (PostgreSQL default) and/or Supabase default-privilege entries. **Verified live (Update 20):** there is **no** PUBLIC entry. The ACL is exactly `{postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres, anon=X/postgres}`, and that is the snapshot the replacement must preserve.
- **What is preserved:** the **verified live** owner, attributes, exact `proacl` and effective privileges (§1.4 item 10). These may differ from the file expectation.
- `CREATE OR REPLACE` keeps the owner and ACL. However, it **resets any attribute not restated**, so the replacement restates the verified live `LANGUAGE`, security mode, volatility and `search_path` exactly.
- **No GRANT or REVOKE is issued** on this function. The `medical_records_select` policy is untouched (it references the function by name).
- An in-migration guard compares the post-replacement attributes, `proacl::text` and effective privileges with the pre-replacement snapshot taken in the same transaction, and **aborts on any difference**.
- **No independently justified attribute or privilege change is proposed.** The F3 rule (explicit REVOKE on *new* objects) does **not** apply to this existing function.

### 2.2 SEC-F4: tracked security item, pre-production blocker

| Field | Value |
|---|---|
| ID | **SEC-F4** |
| Title | `medical_records` storage-descriptor columns (`ipfs_cid`, `encryption_key_ref`) are client-selectable via RLS paths |
| Status | **Open.** Not addressed by 010. **Blocks any production or operational enablement.** |
| Affected paths | Patient owner reads, consent-holder reads, legacy emergency direct reads (NULL / v1 / v2). **Also (RV-5 finding):** `blockchain_audit_outbox.payload` stores `'ipfsCid'` for `MedicalRecordAccessed` events: `004_emergency_access_workflow.sql:599` (emergency access, also reached by v3 delivery through 004 delegation), `005_record_download_audit.sql:122`, `006_fix_owner_record_download_rpc.sql:119`. Outbox visibility and v1 delivery payloads must be addressed; a v1 delivery must not write a CID to the outbox (rule N-3 analogue, gate for 7M.6). |
| Not affected after 010 | `dual-pathway-v1` grants (F1 excludes them from the direct path) |
| Required outcome | Storage descriptors are never returned to browser clients. Downloads resolve them server-side only (as in the 7K/7L delivery path). |
| Candidate approach | Column-level `REVOKE SELECT (ipfs_cid, encryption_key_ref)` from `authenticated` / `anon`, plus server-only descriptor access; impact analysis of owner and consent pages that display truncated CIDs today |
| Prerequisites | Inventory of every client query selecting `*` or those columns; UI change (no CID display); regression tests |
| Approval | Separate owner-approved phase with its own migration, tests and rollback |

### 2.3 F2 design (Option B, owner decision)

**Why:** `emergency_requests_select` (004:773–800) shows every column to the requester, the patient, **admin**, and
**every doctor and staff member of the same hospital**. Free-text emergency attestations and identity evidence must not
widen that audience.

**Split:**

| Field | Location | Reason |
|---|---|---|
| `incapacity_attested` (boolean) | `emergency_requests` | Structured, non-narrative; needed by CHECKs |
| Identity method: **existing `identity_basis`** (canonical, RV-2) | `emergency_requests` (008 column) | One field only; the CHECK is widened to add `manual_two_clinician` |
| Primary resolving clinician and time: **existing `identity_confirmed_by`, `identity_confirmed_at`** (008 columns, reused) | `emergency_requests` | Reuse-first; already the "who confirmed identity, when" fields |
| Second clinician: **new `identity_second_clinician`** | `emergency_requests` | The only new identity column |
| `delay_impracticable_reason` (why waiting is impracticable) | **`emergency_request_attestations`** | Free-text clinical narrative |
| `immediate_need` (immediate clinical need) | **`emergency_request_attestations`** | Free-text clinical narrative |
| `clinical_justification` (the ≥ 30-character justification for new-policy rows) | **`emergency_request_attestations`** | Free-text clinical narrative (see the `reason` handling below) |
| `identity_resolution_ref` (bedside evidence reference) | **`emergency_request_attestations`** | Free-text identity evidence |

**`emergency_request_attestations` (New):**
- Columns: `request_id uuid PRIMARY KEY REFERENCES emergency_requests(id)`, `immediate_need`, `delay_impracticable_reason`, `clinical_justification`, `identity_resolution_ref`, `recorded_by uuid REFERENCES auth.users(id)`, `recorded_at timestamptz DEFAULT now()`.
- **CHECKs:**
  - lengths: `immediate_need` 10–500, `delay_impracticable_reason` 10–500, `clinical_justification` 30–1000, `identity_resolution_ref` 5–300, each when present;
  - `recorded_by` NOT NULL.
- **Permitted `recorded_by` relationship (RV-5):** `recorded_by` **must equal the parent request's `requester_id`**, the attesting clinician. This is enforced by the BEFORE INSERT trigger, which locks and reads the parent row.
  - Nobody else may record an attestation: not the second identity clinician, a reviewer, Admin or a service identity.
  - The second clinician's participation is recorded separately, as `emergency_requests.identity_second_clinician`. Their own authenticated confirmation is handled by the 7M.6 RPC.
  - Tests ATT-11 and ATT-12.
- **Append-only** (`emergency_append_only_guard`). Attestations are evidence and are never edited. Renewal justifications already live in the append-only `emergency_grant_renewals`.
- **Access:** RLS enabled, **no client policies**, `REVOKE ALL` from PUBLIC, anon and authenticated, service_role ALL.
  - Later RPCs (7M.6/7M.7) return it **only** to the requester (their own request) and the **assigned, independent clinical reviewer** of that hospital. The required authorization tests ATT-R1 … ATT-R8 (§7.1b) must pass **before any attestation-read RPC is granted or any feature using it is enabled**.
  - **Not** to Admin: the admin audit view gets "attestation present: yes/no" metadata only.
  - Not to same-hospital doctors or staff.
- **Validity:** an insert is allowed only for a `dual-pathway-v1` request (BEFORE INSERT trigger check). It cannot attach to legacy rows.

**Completeness (cross-table, so not a CHECK):**
- A **`DEFERRABLE INITIALLY DEFERRED` constraint trigger** `trg_dp1_attestation_complete` on `emergency_requests` (AFTER INSERT OR UPDATE OF `pathway`, `identity_basis`, `policy_version`) verifies at COMMIT:
  - a `dual-pathway-v1` **`critical_break_glass`** row has an attestation with non-empty `immediate_need`, `delay_impracticable_reason` and `clinical_justification`;
  - any row with `identity_basis = 'manual_two_clinician'` has an attestation with `identity_resolution_ref`.
- The future authorize RPC inserts the request and the attestation in the same transaction. A missing attestation aborts the commit, so nothing is created and the clinician uses the fallback.

**Effect on table CHECKs:**
- `ck_dp1_breakglass_attest` → `emergency_requests` only: v1 break-glass ⇒ `incapacity_attested IS TRUE`. The reason text moved to the attestation table and is checked by the trigger.
- Identity (RV-2). **`identity_basis` is the single canonical method field.** There is no separate `identity_resolution_method`, because a second field would only duplicate it and could disagree.

  ```sql
  -- every new-policy row must record how identity was established
  CONSTRAINT ck_dp1_identity CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (identity_basis IS NOT NULL
        AND identity_confirmed_by IS NOT NULL
        AND identity_confirmed_at IS NOT NULL
        AND (   (identity_basis = 'exact_simulated_abha_match' AND identity_second_clinician IS NULL)
             OR (identity_basis = 'manual_two_clinician'
                 AND identity_second_clinician IS NOT NULL
                 AND identity_second_clinician <> identity_confirmed_by)))
  ),
  -- manual resolution exists only on new-policy rows and is always complete
  CONSTRAINT ck_manual_identity_complete CHECK (
    identity_basis IS DISTINCT FROM 'manual_two_clinician'
    OR (policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
        AND identity_confirmed_by IS NOT NULL
        AND identity_second_clinician IS NOT NULL
        AND identity_second_clinician <> identity_confirmed_by
        AND identity_confirmed_at IS NOT NULL)
  )
  ```

  - Both CHECKs are NULL-safe: each comparison is guarded by `IS NOT NULL`, or uses `IS [NOT] DISTINCT FROM`.
  - The evidence reference (`identity_resolution_ref`) lives in the attestation table and is enforced by `trg_dp1_attestation_complete` when `identity_basis = 'manual_two_clinician'`.
  - Clinician eligibility (active, credentialed at the request hospital) is enforced by the future authorize RPC under row locks, since it depends on other tables.
  - Legacy rows: `identity_basis` stays NULL or `exact_simulated_abha_match`, with 008 semantics unchanged.

**The existing `reason` column (sub-decision G-1c′).**
- `emergency_requests.reason` (001, `NOT NULL`) is an existing column already exposed by the same policy.
- For `dual-pathway-v1` rows, store **no clinical narrative** in `reason`. The narrative goes into `emergency_request_attestations.clinical_justification`.
- **Permitted `reason_code` values** (verified from `008_emergency_access_authorization.sql:57–59`, column CHECK `emergency_requests_reason_code_check`):
  - `unconscious_or_unresponsive`
  - `life_threatening_condition`
  - `major_trauma`
  - `altered_mental_status`
  - `unable_to_communicate`
- **NULL-safe constraint (RV-1):**

  ```sql
  CONSTRAINT ck_dp1_reason_placeholder CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (    reason_code IS NOT NULL
        AND reason_code IN ('unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma',
                            'altered_mental_status', 'unable_to_communicate')
        AND reason IS NOT NULL
        AND reason = 'reason_code:' || reason_code)
  )
  ```

  - For a new-policy row every operand is guarded non-NULL, so the expression can only be TRUE or FALSE, never NULL.
  - A NULL `reason_code`, an unknown code, a NULL `reason`, any free text and any mismatch (for example `reason = 'reason_code:major_trauma'` with `reason_code = 'unable_to_communicate'`) are all **rejected**.
  - The explicit list duplicates the 008 column CHECK on purpose (defence-in-depth). Any future change to the code list must update both, and the test RC-9 detects drift.
  - `reason` is already `NOT NULL` (001:256). The `IS NOT NULL` guard is kept anyway so the CHECK stays NULL-safe on its own.
- **Legacy rows** (`policy_version` NULL, `break-glass-v1`, `break-glass-v2`) keep free-text `reason` with or without a code. The existing 008 CHECKs are unchanged.
- **Status: confirmed by the owner (G-1c′, 11 Nov 2026); NULL-safe form per RV-1.** Part of 010.

**Architecture-document alignment:** design §7.2 and §8.1 place these fields on `emergency_requests` and name them
`identity_resolution_method`, `identity_resolved_by` and `identity_resolved_at`. This blueprint supersedes both the
placement (Option B) and the names (RV-2: `identity_basis`, `identity_confirmed_by`, `identity_confirmed_at`). The design
doc needs a matching revision before 7M.6 (G-1e); it is not edited in this step.

### 2.4 `emergency_requests.reason` consumer inventory and narrative containment (RV-5)

Verified by file search (read-only). "Legacy" means NULL, `break-glass-v1` or `break-glass-v2` rows.

| Area | File:line | Use | Effect for `dual-pathway-v1` rows |
|---|---|---|---|
| **SQL write** | `004_emergency_access_workflow.sql:116` (`rpc_request_emergency_access`) | Inserts the free-text `reason` | Legacy only. v1 rows are never created by 004 (separate RPCs in 7M.5/7M.6). |
| SQL write | `008_emergency_access_authorization.sql:176–182` | Inserts `trim(p_justification)` | Legacy (`break-glass-v1`) only |
| SQL write | `009_emergency_admin_otp_review.sql:292–296` | Inserts `trim(p_justification)` | Legacy (`break-glass-v2`) only |
| **Outbox** | `004:140–146` (`'reason', trim(p_reason)` in the `EmergencyAccessRequested` payload) | **Plaintext clinical reason stored in `blockchain_audit_outbox.payload`**; the relayer HMACs it (`services/blockchain/outbox.ts:735–741`) | Legacy only. **Rule N-3:** no v1 outbox payload may contain narrative; use `reason_code` or a keyed digest. |
| Outbox | `004:325–329` (`'reason', trim(p_approval_reason)`; `outbox.ts:747–753`) | Approval reason (a different column) | Legacy only |
| SQL read | `008:223`, `009:322` | Length check `char_length(reason) ≥ 30` in v2/v3 authorize | Never applied to v1 rows (policy gates 008:211, 009:314) |
| SQL read | `009:483` (`rpc_emergency_review_list`, `'justification', r.reason`) | Returned to admin and reviewers | v1 rows return only the placeholder `reason_code:…`. Narrative only via the future restricted attestation RPC. |
| **Audit** | `008:235–332`, `009:331–527` (`emergency_audit(…)` calls) | Pass `reason_code` and fixed `detail` strings, **never `reason`** | Compliant. **Rule N-2** keeps it that way. |
| **Notifications** | `004:299–312` | Body = hospital name plus request id; **no reason** | Compliant |
| Outbox (unrelated) | `002:361–363` | `v_req` is `consent_requests` (002:257, 434), not emergency | Not a consumer |
| **App read/display** | `app/(dashboard)/emergency/page.tsx:31` (`select('*')`), `:243` (`Reason: {req.reason}`) | Legacy emergency hub | v1 rows would show `reason_code:…` (no narrative); label mapping in 7M.6 |
| App | `app/(dashboard)/emergency/history/page.tsx:23` (`select('*')`), `:106` (Justification) | Legacy history | Same |
| App | `app/(dashboard)/patient/emergency/page.tsx:38` (`select('*')`), `:190` (`Reason: {ev.reason}`) | Patient's own events | Same |
| App | `app/(dashboard)/emergency/access/page.tsx:50` | Selects `reason` | Same |
| API | `app/api/emergency/active/route.ts:86`, `app/api/emergency/pending/route.ts:89` | Select `reason` | Same |
| API write | `app/api/emergency/request/route.ts:84` (`p_reason`) | Legacy 004 request | Legacy only |
| Components / services | `components/emergency/ActiveEmergencySessionBanner.tsx:179–180`, `SupervisoryApprovalQueue.tsx:161`, `BreakGlassRequestForm.tsx:142, 156`, `services/emergency/client-api.ts:31, 260`, `services/emergency/emergency-service.ts:61, 157–159` | Legacy display, validation and write | Legacy only, or placeholder display |
| Static demo data | `services/emergency/demo-data.ts:164, 179, 219` | Synthetic strings; not DB | n/a |
| **Tests** | `supabase/tests/008_* (20)`, `009_* (14)`, `010_phase7l_* (14)`, `database_integration_test.sql (18)`; `tests/unit/emergency-authorization.test.ts (19)`, `emergency-blockchain-audit.test.ts (13)`, `phase7j-break-glass.test.ts (19)`, `phase7-emergency-simulation.test.ts (16)`, `phase7-demo-queue.test.ts (12)`, `phase7k-admin-review.test.ts (8)`, `emergency-dashboard-components.test.tsx (5)`, `emergency-client-api.test.ts (4)`, `tests/integration/emergency-api.test.ts (10)` (counts are lines matching `reason` or `justification`; some refer to other reasons) | Legacy behaviour | Must keep passing unchanged (§7.2) |

**Narrative-containment rules (binding for 7M.5 – 7M.7; enforced by tests):**
- **N-1:** the restricted narrative (`immediate_need`, `delay_impracticable_reason`, `clinical_justification`, `identity_resolution_ref`) is stored **only** in `emergency_request_attestations`.
- **N-2:** it is never copied into `emergency_requests` columns, `emergency_access_audit.detail`, `emergency_permission_events`, `emergency_reviews`, notifications, or server or application logs.
- **N-3:** it is never placed in `blockchain_audit_outbox.payload` or any on-chain field. v1 events carry `reason_code` and identifiers only.
- **N-4:** it is never returned by ordinary API responses or list endpoints, only by the restricted attestation-read RPC (§2.3) to the requester and the assigned independent reviewer.
- **N-5:** the review-list RPC (009:483 or its replacement) never joins attestation text.
- **Tests:** NARR-1 … NARR-5 (§7.1b) run in 7M.6/7M.7 with a sentinel narrative string and assert it appears **only** in the attestation row.

### 2.5 New-pathway / policy binding and immutability (RV-3)

Exact intended constraint (from design §8.1), NULL-safe:

```sql
CONSTRAINT ck_new_pathway_policy CHECK (
  pathway IS NULL
  OR pathway NOT IN ('standard_otp', 'critical_break_glass')
  OR policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
)
```

**NULL-safety:** for a new pathway value (non-NULL), the first disjunct is FALSE. `pathway NOT IN (…)` with a non-NULL
pathway and non-NULL literals is FALSE. `IS NOT DISTINCT FROM` never yields NULL, so the expression is TRUE **only** when
`policy_version = 'dual-pathway-v1'`. A NULL, legacy or unknown `policy_version` with a new pathway is **rejected**.
(Design §8.1 wrote the last disjunct as `policy_version IS NOT NULL AND policy_version = …`, which is equivalent.)

**INSERT and UPDATE:**
- PostgreSQL evaluates CHECKs on every INSERT and on every UPDATE of the row, so both the new-row and the changed-row cases are covered.
- `ck_dp1_pathway` (non-NULL new pathway for v1 rows) is evaluated the same way.
- Legacy rows are unaffected: their pathways are NULL, `contact_verification` or `break_glass`, so `ck_new_pathway_policy` is TRUE through the first two disjuncts.

**Immutability trigger `trg_emergency_requests_immutable_fields` (Update 4; supersedes the RV-3 `trg_dp1_pathway_policy_immutable`).**

Why a trigger: CHECKs alone would allow a single UPDATE that sets a v1 row to `pathway = NULL, policy_version = NULL`.
That legacy-shaped row would pass every CHECK and **re-enter F1's legacy direct-read allowlist**. Changing the reason
code after authorization would also invalidate the authorized scope.

**Definition (design; not SQL):** `BEFORE UPDATE ON emergency_requests FOR EACH ROW` fires on **every** UPDATE path, including
`INSERT … ON CONFLICT DO UPDATE` and updates by `service_role` or the DB owner. It deliberately does **not** use `UPDATE OF
<cols>`, so it compares values rather than relying on the SET list.

| Rule | Applies to | Raise when |
|---|---|---|
| **IM-A** | **All rows** (legacy and new) | `NEW.policy_version IS DISTINCT FROM OLD.policy_version` |
| **IM-B** | **All rows** | `NEW.pathway IS DISTINCT FROM OLD.pathway`: no change at all, even between two legacy values (`contact_verification` ↔ `break_glass`) or between the two new pathways (`standard_otp` ↔ `critical_break_glass`) |
| **IM-C** | Rows with `OLD.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'` | `NEW.reason_code IS DISTINCT FROM OLD.reason_code` **or** `NEW.reason IS DISTINCT FROM OLD.reason` (the placeholder) **or** (Update 5) `NEW.incapacity_attested IS DISTINCT FROM OLD.incapacity_attested` (an attestation is never edited) |
| **IM-D** (Update 5, G-1f) | **All rows** | Any **scope-defining field** differs: `patient_id`, `requester_id`, `hospital_id`, `allowed_record_types`, `emergency_summary_scope`, `requested_duration_minutes`, `preference_snapshot_version`, `scope_digest` (§2.6). Together with IM-A/IM-B this covers **every digest input**. |
| **IM-E** (Update 5) | Rows where `OLD.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'` **or** `OLD.identity_confirmed_at IS NOT NULL` (identity confirmation complete) | Any **identity field** differs: `identity_basis`, `identity_confirmed_by`, `identity_confirmed_at`, `identity_second_clinician` (§2.7) |

**Combined rule (exact trigger design after Update 5).** The trigger raises SQLSTATE `23514` naming the first offending field
when any of IM-A … IM-E holds, evaluated in this order: IM-A, IM-B, IM-D, IM-C, IM-E. Each comparison is
`NEW.<field> IS DISTINCT FROM OLD.<field>`. There is no exception for any role and no "recompute and accept" path. An
UPDATE that changes scope fields **and** sets a recomputed `scope_digest` is rejected by IM-D on the first changed field.

- All comparisons use `IS DISTINCT FROM`, so they are NULL-safe (NULL → value and value → NULL are both changes).
- Setting a field to its **current** value is not a change and is allowed. This keeps idempotent upserts such as the seed script working.
- **Failure semantics:** the trigger raises an exception (SQLSTATE `23514` `check_violation`, message naming the field). The UPDATE statement fails and PostgreSQL rolls it back (and the enclosing transaction or sub-block), so the **original row is unchanged**.
- **Legacy `reason` and `reason_code` stay mutable** (IM-C is v1-only). No legacy code changes them today, but the owner's instruction freezes them only for v1 rows.
- **Not frozen** (normal lifecycle continues to work):
  - `status` transitions among `pending`, `approved`, `active`, `expired`, `rejected`;
  - `approved_at`, `approved_by`, `approval_reason`, `expires_at`, `closed_at`, `closed_by`, `closure_reason`, `decision_reason`, `updated_at`;
  - `contact_verified_at`, `post_event_review_required`, `post_event_reviewed_by`, `post_event_reviewed_at`;
  - the new operational fields: `first_granted_at`, `hard_end_at`, `renewal_count`, `current_representative_id`, `first_contacted_at`, `response_deadline_at`, `authorized_by_kind`, `authorized_by_ref` (set once at grant; CHECK-governed).
  - (`incapacity_attested`, `scope_digest`, `preference_snapshot_version`, `identity_second_clinician` and the other scope and identity fields are **frozen** by IM-D and IM-E after Update 5.)

  These are still governed by their own CHECKs and, for v1 rows, by the scope-digest re-check (design §7.5). Review assignments live in a separate table and are unaffected.
- **Owner-bypass note:** a superuser could disable triggers (`session_replication_role = replica`). That is an operational control (two-person rule), outside the app.
- The trigger function uses `SET search_path = public, pg_temp`, is not SECURITY DEFINER (no privileges needed), and has `REVOKE EXECUTE` from PUBLIC, anon and authenticated.
- **G-1f decided by the owner (Update 5):** the scope-binding fields are frozen (IM-D) and identity fields are frozen once confirmed (IM-E). The digest re-check at grant and retrieval (§2.6) remains as defence-in-depth.

**Legacy update-path compatibility inventory (verified from files, read-only).** No path below changes `policy_version`, `pathway`, `reason_code` or `reason`:

| Path | File:line | Columns SET | Affected by the trigger? |
|---|---|---|---|
| `rpc_authorize_emergency_access` (approve) | `004_emergency_access_workflow.sql:286–292` | status `active`, approved_by, approved_at, approval_reason, expires_at, updated_at | No |
| `rpc_close_emergency_session` | `004:428–434` | status `expired`, closed_at, closed_by, closure_reason, updated_at | No |
| `rpc_access_emergency_record` (lapsed) | `004:533` | status `expired`, updated_at | No |
| `rpc_expire_lapsed_emergency_sessions` | `004:677–683` | status `expired`, closed_at, closed_by, closure_reason, updated_at | No |
| `rpc_emergency_v2_authorize` deny / grant | `008:233`; `008:241–244` | status, decision_reason, approved_*, approval_reason, expires_at, post_event_review_required, updated_at | No |
| `rpc_emergency_v2_expire_sweep` | `008:355` | status `expired`, updated_at | No |
| `rpc_emergency_v3_authorize` deny / grant | `009:329`; `009:336–340` | status, decision_reason, approved_*, approval_reason, expires_at, contact_verified_at, post_event_review_required, updated_at | No |
| `rpc_emergency_v3_expire_sweep` | `009:437` | status `expired`, updated_at | No |
| `rpc_emergency_review_add` | `009:525` | post_event_reviewed_by, post_event_reviewed_at, updated_at | No |
| Seed upsert (`ON CONFLICT (id) DO UPDATE`) | `scripts/seed_local_integration.ts:504–519` | id, patient_id, hospital_id, requester_id, approved_by, reason (same legacy value), status, access_type, allowed_record_types, expires_at, closed_at, closure_reason. **No** `policy_version`, `pathway` or `reason_code`. | No (re-sends the same legacy `reason`; legacy `reason` is not frozen) |
| Direct test UPDATEs | `supabase/tests/008_*:143`, `009_*:197`, `010_phase7l_*:191` (`expires_at`); `database_integration_test.sql:329, 346, 363, 380, 398` (`status`) | expires_at / status | No |
| Application code | No `.update()` / `.upsert()` on `emergency_requests` in `app/`, `services/`, `lib/`, `components/` | — | — |

- Live verification at apply time (§1.4) re-confirms that no other database function issues an UPDATE on `emergency_requests`: `pg_proc` source scan for `UPDATE emergency_requests`.
- **Update 5 re-check of the same inventory:** none of the listed paths SETs `patient_id`, `requester_id`, `hospital_id`, `allowed_record_types`, `emergency_summary_scope`, `requested_duration_minutes`, `preference_snapshot_version`, `scope_digest`, `identity_basis`, `identity_confirmed_by`, `identity_confirmed_at` or `identity_second_clinician`.
  - The legacy identity fields are written only at INSERT (`008:177–180`, `009:293–295`) and only read afterwards (`008:221`, `009:321`).
  - The seed upsert re-sends `patient_id`, `hospital_id`, `requester_id` and `allowed_record_types` with **identical** values, which IM-D allows (no change).
  - So IM-D and IM-E introduce **no legacy regression**. LC-11 and LC-15 … LC-17 prove it.

### 2.6 Scope freeze and approved-digest binding (Update 5, G-1f)

**Digest inputs: there is no implementation yet.**
- `emergency_scope_digest()` **does not exist** in any migration, application or service file (verified by file search, 11 Nov 2026). It is first created by migration 010.
- The only authoritative definition is design §7.5 (`PHASE_7M_REPRESENTATIVE_AUTHORIZATION_ARCHITECTURE.md:556–560`): SHA-256 over canonical JSON of `{policy_version, pathway, patient_id, clinician_id, hospital_id, emergency_summary_scope, sorted(allowed_record_types), duration_minutes, preference_snapshot_version}`.
- 010 implements **exactly** that specification, made precise below. No input is added or removed without a design revision.

| # | Digest input (design §7.5) | Source column | Frozen by |
|---|---|---|---|
| 1 | `policy_version` | `emergency_requests.policy_version` | IM-A |
| 2 | `pathway` | `emergency_requests.pathway` | IM-B |
| 3 | `patient_id` | `emergency_requests.patient_id` | IM-D |
| 4 | `clinician_id` | `emergency_requests.requester_id` | IM-D |
| 5 | `hospital_id` | `emergency_requests.hospital_id` | IM-D |
| 6 | `emergency_summary_scope` | `emergency_requests.emergency_summary_scope` | IM-D |
| 7 | `sorted(allowed_record_types)` | `emergency_requests.allowed_record_types` | IM-D |
| 8 | `duration_minutes` | `emergency_requests.requested_duration_minutes` | IM-D |
| 9 | `preference_snapshot_version` | `emergency_requests.preference_snapshot_version` | IM-D |
| — | (output) | `emergency_requests.scope_digest` | IM-D |

**Canonical computation (to be implemented verbatim in 010):**
- **Signature:** `emergency_scope_digest(p_policy_version text, p_pathway text, p_patient uuid, p_clinician uuid, p_hospital uuid, p_summary boolean, p_categories record_type[], p_duration int, p_pref_version int) RETURNS text`, `IMMUTABLE STRICT`, `SET search_path = public, pg_temp`.
- **Method:** build `jsonb_build_object('v', 1, 'policy_version', …, 'pathway', …, 'patient_id', p_patient::text, 'clinician_id', p_clinician::text, 'hospital_id', p_hospital::text, 'emergency_summary_scope', p_summary, 'categories', <categories cast to text, de-duplicated, sorted ascending, as a JSON array>, 'duration_minutes', p_duration, 'preference_snapshot_version', p_pref_version)`. Take its `::text`, which is deterministic because PostgreSQL's jsonb output orders keys canonically. Then `encode(sha256(convert_to(…, 'UTF8')), 'hex')`.
- **STRICT** means a NULL input yields NULL, so a v1 row missing an input fails the `NOT NULL` CHECK below and can never get a digest.
- **Only the database computes the digest.** Application code never computes or supplies it (it may only display it). This avoids cross-language canonicalization drift.
- `"v": 1` versions the canonical form. A future change requires a new version and a design revision.

**Storage and binding:**
- **BEFORE INSERT trigger `trg_dp1_scope_digest_set`** on `emergency_requests` (v1 rows): computes the digest from `NEW`. If `NEW.scope_digest` is NULL it is set. If it is non-NULL and differs, the INSERT is **rejected** (no silent override).
- **New CHECKs (v1 rows):**
  - `ck_dp1_scope_complete`: `scope_digest`, `requested_duration_minutes` and `preference_snapshot_version` are NOT NULL. The preference version is `0` when the patient has no recorded preferences.
  - `ck_dp1_categories_distinct`: no duplicate categories, via the IMMUTABLE helper `emergency_record_types_distinct(record_type[])`.
- **After insert:** every input and the digest are frozen (IM-A, IM-B, IM-D). **A different scope requires a new request** (new id, new digest) **and a new explicit patient or representative approval** (Pathway A) or a new clinician activation with fresh attestation (Pathway B).

**Pathway A: patient or representative consent decision (append-only; Update 6 restores the separation).**
`emergency_request_decisions` (§4.5) is **only** the patient or representative consent-decision record for Pathway A.
- `scope_digest NOT NULL` for every decision row (approve or decline).
- `decided_by_kind` ∈ {`patient`, `representative`} **only**. The Update 5 `clinician_break_glass` value is **withdrawn**: clinician break-glass authorization is never recorded as consent.
- A **BEFORE INSERT trigger `trg_decision_digest_bind`** locks the parent request row and requires all of the following, otherwise the insert is rejected:
  - the request is `dual-pathway-v1` **and** `pathway = 'standard_otp'`;
  - `NEW.scope_digest = request.scope_digest = emergency_scope_digest(<request row inputs>)`;
  - `NEW.preference_snapshot_version = request.preference_snapshot_version` (new column, below);
  - the preference check passes (§2.6a).
- A **unique partial index `(request_id) WHERE decision = 'approved'`** ensures at most one approval per request.
- Rows are append-only (the existing AO design for this table), so the approved digest can never be edited.

**Pathway B: clinician authorization and attestation record (new, append-only; Update 6).**
`emergency_breakglass_authorizations` is a separate table, so break-glass authorization is never represented as patient
or representative consent.

| Column | Rule |
|---|---|
| `id` uuid PK; `request_id` uuid **UNIQUE** FK → `emergency_requests` | One authorization per request |
| `clinician_id` uuid FK → `auth.users` | **Must equal the request's `requester_id`.** Supplied by the server from the authenticated session (§9.1 of the design) |
| `hospital_id` uuid | Must equal the request's `hospital_id` |
| `permission_snapshot` | `emergency_actor_permissions` values at authorization (`hospital_id`, `allow_break_glass`, `status`, `valid_from`, `valid_until`, `granted_by`), recorded for audit |
| `authorization_basis` text | CHECK ∈ {`credentialed_clinician_critical_break_glass`} (one value today; extensible only by migration) |
| `scope_digest` text NOT NULL (64-hex) | Must equal the request digest and the recomputed digest |
| `preference_snapshot_version` int NOT NULL | Must equal the request's snapshot, and the §2.6a check must pass at insert |
| `attestation_present` boolean NOT NULL | Must be TRUE; the attestation row must exist (the deferred trigger also enforces this at commit) |
| `authorized_at` timestamptz DEFAULT now() | — |

- **BEFORE INSERT trigger `trg_breakglass_authorization_bind`** locks the parent request and requires:
  - the request is `dual-pathway-v1` **and** `pathway = 'critical_break_glass'`;
  - `clinician_id = requester_id` and `hospital_id` matches;
  - the digest equals the request digest and the recomputed digest;
  - the preference snapshot matches and §2.6a passes.
- Clinician **eligibility** (active role, active facility permission with `allow_break_glass`, within its validity window) is checked by the activation RPC under row locks. The trigger re-checks that an `emergency_actor_permissions` row for `(clinician, hospital)` is `active`, `allow_break_glass`, and within its validity window at insert time.
- Append-only (`emergency_append_only_guard`); RLS on; svc-only; no client policies.
- Renewals stay in `emergency_grant_renewals` (append-only), which gains `scope_digest NOT NULL` and `preference_snapshot_version NOT NULL`. Both must equal the request values at insert, so a renewal never changes or re-approves scope.
- **Cross-pathway guards:** a decision row can never be inserted for a `critical_break_glass` request, and a break-glass authorization can never be inserted for a `standard_otp` request (both triggers). The validator below also rejects any request that has a record of the other pathway (defence-in-depth).

**Validator `emergency_scope_is_valid(p_request_id uuid) RETURNS boolean`** (Update 6: VOLATILE, so it can take share locks; **Update 10: SECURITY INVOKER**, so it runs with the caller's rights: `abeha_v1_helper_owner` under scoped RLS in the reader chain, the RPC owner in 7M.5/7M.6 RPCs; `search_path` fixed; EXECUTE granted only to `abeha_v1_helper_owner`, owner implicit). It returns TRUE only when **all** of these hold:

1. **Common:**
   - (a) the request is `dual-pathway-v1`;
   - (b) the digest recomputed from the **current** row equals `emergency_requests.scope_digest`;
   - (c) the **preference check (§2.6a)** passes;
   - (c2) (Update 7) the requesting clinician's **current** credential is valid (§2.6b). It is checked live, never from the authorization snapshot.
2. **Pathway A (`standard_otp`):**
   - (d) exactly one `approved` row in `emergency_request_decisions` with `decided_by_kind` ∈ {patient, representative};
   - (e) its `scope_digest` and `preference_snapshot_version` equal the request's;
   - (f) **no** `emergency_breakglass_authorizations` row exists for the request.
3. **Pathway B (`critical_break_glass`):**
   - (g) exactly one `emergency_breakglass_authorizations` row with `clinician_id = requester_id`;
   - (h) its `scope_digest` and `preference_snapshot_version` equal the request's;
   - (i) **no** `emergency_request_decisions` row exists for the request.

Otherwise it returns FALSE, and every caller denies and audits the specific reason:
`scope_digest_mismatch`, `preference_version_changed`, `preference_version_unverifiable`,
`missing_consent_decision` (A) or `missing_clinician_authorization` (B), `cross_pathway_record_present`, or (Update 7)
`credential_revoked`, `credential_suspended`, `credential_expired`, `credential_not_yet_valid`,
`credential_hospital_mismatch`, `credential_capability_missing`, `credential_role_invalid`, `credential_unverifiable`.

**How a denial is recorded (Update 15).** The names above are **reasons**. The audit row is written as follows:
- **In a v1 read transaction** (record, list or summary, either pathway): always one row with event `record_access_denied`, outcome `denied`, and the reason as a fixed code at the start of `detail`. `S_audit` (§2.6d-2c) accepts no other denial event there.
- **In the service RPCs** (Pathway A decision and activation, Pathway B authorization and renewal; 7M.5 / 7M.6, run as the migration owner): the event type of the same name where §4.7 lists one (`scope_digest_mismatch`, `preference_version_changed`, `preference_version_unverifiable`, `missing_consent_decision`, `missing_clinician_authorization`, `cross_pathway_record_present`); otherwise the pathway's denial event (`clinician_breakglass_denied` or `authorization_denied`) with the reason code in `detail`.
- `emergency_access_audit.reason_code` is **not** used for these reasons. It keeps its 008 meaning: the request's clinical reason code.

### 2.6a Preference-version invalidation (Update 6; supersedes the Update 5 "restrict-only" rule)

**Rule:** the request's `preference_snapshot_version` must equal the patient's **current** preference version at
**every** check. If the patient's preferences have changed since the request was created, the old request can no longer
be authorized, activated, renewed or used for retrieval. A **new request** (new snapshot, new digest) **and a new
explicit patient or representative decision** (Pathway A) or a **new clinician authorization with fresh attestation**
(Pathway B) are required. The old request's scope and digest are **never** updated.

**Determining the current version (fail closed):**

| Patient state | Current version | Result |
|---|---|---|
| A `patient_emergency_preferences` row exists, and its `current_version` row exists in `patient_emergency_preference_versions` | `current_version` | Compare with the snapshot |
| **No** current row **and no** version rows for the patient | `0` (verified "no preferences recorded") | Compare with the snapshot (must be `0`) |
| Current row exists but its version row is missing; or version rows exist but there is no current row; or the read fails | **Unverifiable** | **Fail closed:** validator FALSE (`preference_version_unverifiable`) |

**Where it is enforced:**
- **Request creation (7M.5/7M.6 RPCs):** the snapshot is taken from the current version, under the same lock rules.
- **Grant (Pathway A decision insert and activation):** `trg_decision_digest_bind` and the validator.
- **Pathway B authorization insert:** `trg_breakglass_authorization_bind` and the validator.
- **Renewal:** the renewal insert and the validator.
- **Every record list, summary, record access and delivery:** the validator, before any descriptor lookup or storage call.

**Concurrency** (Update 7 refines this; the binding transaction and lock rules are in **§2.6c**):
- The validator takes `FOR SHARE` on the patient's `patients` row first (always, so preference creation serializes too), then on the `patient_emergency_preferences` row when one exists.
- The future preference-change RPC (7M.3) takes `FOR UPDATE` on the same rows before writing a new version and moving `current_version`.
- A preference change and a grant or retrieval therefore serialize:
  - if the preference change commits first, the grant or retrieval sees the new version and is denied;
  - if the grant or retrieval commits first, it completes under the old version, and every later check is denied.

**Patient exclusions stay respected:**
- Under a valid request, the exclusions in the **snapshot** version are applied (they equal the current exclusions, because the versions match).
- After any change, the old request is unusable and the new request carries the new exclusions.
- This supersedes design §7.5's "current preferences may only further restrict an existing grant". Under this rule any change ends the old grant, which is stricter and never expands. Listed under G-1e.

**Clinical safety note:** invalidating an active **Pathway B** grant when preferences change means the clinician must
re-activate with fresh attestation, using the hospital fallback meanwhile. This is consistent with "ABEHA never delays
treatment". The re-activation is subject to the Q7 alerts but never blocked by them.

**Audit terminology (Update 6):**
- **Pathway A:** `patient_consent_decided` / `representative_consent_decided`. The stored `outcome` is `success` for an approval and `denied` for a decline (Update 14: the outcome column keeps its three existing values, §4.7).
- **Pathway B:** `clinician_breakglass_authorized`, `clinician_breakglass_renewed`, `clinician_breakglass_denied`.
- **Never** a `*_consent_*` event type or detail text for Pathway B.
- Validator denials use the reason codes above.
- `emergency_access_audit.event_type` superset (§4.7) includes exactly these names. The test TERM-1 checks it.

**Mandatory call sites** (gate **G-SC**; enforced by tests before each phase's RPCs are granted):

| Operation | Phase | Rule | Validator dependencies checked (Update 6) |
|---|---|---|---|
| Pathway A grant (`rpc_patient_decide_standard_request`, `emergency_representative_decide`) | 7M.5 | Insert the consent decision (digest- and preference-bound), then the validator must be TRUE **before** setting `status = active` in the same transaction | 1a–c, c2, 2d–f |
| Pathway B activation (`emergency_critical_breakglass_authorize`) | 7M.6 | Insert the **clinician authorization** record (digest- and preference-bound), then the validator must be TRUE before activation | 1a–c, c2, 3g–i |
| Pathway B renewal (`_renew`) | 7M.6 | Renewal row (digest- and preference-bound), then validator TRUE; never changes scope | 1a–c, c2, 3g–i |
| `emergency_grant_list_records`, `emergency_breakglass_summary` / `emergency_grant_summary`, `emergency_grant_validate_for_record` (record access) and record delivery | 7M.6 | Validator TRUE on **every** call, before any descriptor lookup or storage call; FALSE → deny, audit, storage never called. **Record delivery runs inside the single server-held transaction of §2.6c**, with locks held through storage, integrity, decryption and response preparation; summary and list run as single locked DB functions. | 1a–c, c2, plus 2d–f or 3g–i by pathway |
| Expiry, revocation, review | 7M.5–7M.7 | Not authorization-dependent; unaffected (they may still run after a preference change) | — |

### 2.6b Current clinician credential revalidation (Update 7)

**Principle:** the `permission_snapshot` in `emergency_breakglass_authorizations` (and any copy in decisions or renewals)
is **historical evidence only**. It never establishes current eligibility. Eligibility is re-derived **live** from
`users_profile` and `emergency_actor_permissions` at every protected step. A later revocation, suspension, expiry or
hospital change always overrides the snapshot.

**Check performed by the validator (item c2) and by the bind triggers** (`trg_breakglass_authorization_bind`, the
renewal insert check, and, for the requester of Pathway A, `trg_decision_digest_bind`):

| # | Condition (all must hold; evaluated against the request's `requester_id` and `hospital_id`) | Failure reason |
|---|---|---|
| CR-a | `users_profile.role` ∈ {`doctor`, `emergency_personnel`} for the requester | `credential_role_invalid` |
| CR-b | An `emergency_actor_permissions` row exists for the requester (PK `user_id`) | `credential_unverifiable` (fail closed) |
| CR-c | `permission.hospital_id = request.hospital_id` | `credential_hospital_mismatch` |
| CR-d | `permission.status = 'active'` **and** `permission.active IS TRUE` **and** `permission.revoked_at IS NULL` | `credential_revoked` (when revoked) / `credential_suspended` (when `status = 'suspended'`) |
| CR-e | Validity window: `valid_from IS NULL OR valid_from <= now()` and `valid_until IS NULL OR now() < valid_until`. NULL bounds mean "no bound", as stored by the credentialing RPC. A NULL `status` is treated as unverifiable. | `credential_not_yet_valid` / `credential_expired` |
| CR-f | Capability for the pathway: Pathway B → `allow_break_glass IS TRUE`; Pathway A → `allow_standard IS TRUE` | `credential_capability_missing` |
| CR-g | **Continuity** (default deny): `permission.granted_at <= <authorization time>`, where the authorization time is the Pathway B authorization's `authorized_at`, or the request's `created_at` for Pathway A. A credential revoked and later **re-granted** gets a new `granted_at`, so it **does not revive** authorizations made before the revocation. A new request is required. | `credential_revoked` (re-grant after authorization) |

**Where it is enforced:**

| Step | Pathway | Enforcement |
|---|---|---|
| Initial authorization | B: clinician authorization insert. A: consent decision insert (requester credential) | Bind triggers plus validator |
| Activation | A and B | Validator in the activation transaction |
| Renewal | B | Renewal insert check plus validator |
| **Every** record list, record access, delivery, and Emergency Summary retrieval | A and B | Validator inside the read transaction (§2.6c), **before** any descriptor lookup or storage call |

**On failure:**
- Access or renewal is **denied**, and the denial is **recorded** in `emergency_access_audit`, in a committed transaction, with the `credential_*` reason as a fixed code in `detail`. **Which event (Update 15):** a denied **retrieval** in the v1 read transaction is always `record_access_denied`, for either pathway; a denied Pathway B authorization or renewal is `clinician_breakglass_denied`; a denied Pathway A decision or activation is `authorization_denied`. The read transaction commits **only** the audit row and returns no data.
- The original authorization record, decisions, renewals and audit history are **untouched** (all append-only).
- **No automatic grant revocation:** the grant stays `active` but unusable, and the expiry sweep closes it normally. A credentialing officer can additionally revoke the grant through the normal revoke path.

**Concurrency with credential changes:**
- Read transactions hold `FOR SHARE` on the requester's `emergency_actor_permissions` row (§2.6c lock order).
- Credential revocation, suspension or change (7M.4 RPCs) takes `FOR UPDATE` on that row, so they serialize. After the revocation commits, every later check fails.

### 2.6c Transaction boundaries for protected reads (Update 7)

**Problem statement (no false claim of safety):**
- The 7K/7L delivery path (`services/emergency/record-delivery.ts`) calls a PostgREST RPC (`accessRecord`, its own transaction, which commits and releases all locks on return), then `retrieveRecordEnvelope` (Pinata, 30 s default timeout, `services/storage/pinata.ts:306`), then `decryptMedicalDocument`, then a separate outcome RPC.
- A preference change or credential revocation committed **between** the RPC and the storage fetch would not stop delivery.
- **That pattern is not used for v1 (`dual-pathway-v1`) reads.** A validator RPC that returns before storage completes is **not** treated as a concurrency guarantee.

**Required pattern (v1 record delivery, record list, Emergency Summary, and any other sensitive read):** one server-held
database transaction spanning validation, storage, integrity check, decryption and response preparation.

**Server-side transaction design:**
- **Connection:** a server-only PostgreSQL connection from an **application-side pool**, direct to the local database (the local Supabase pooler is disabled in `supabase/config.toml`). It runs as the dedicated role `abeha_v1_reader` (§2.6d-2), which may only EXECUTE the listed SECURITY DEFINER read functions. Audit rows are written by those functions; the role has no table privileges. It is never the browser, never PostgREST, never `postgres`.
- **New dependency, needing owner approval:** this requires a PostgreSQL client in the Next.js server (for example `pg`) and a server-only connection string for the **local** database. The project has none today (verified in `package.json`), and `.env.local` holds **hosted** URLs that must never be used. **Gate G-TX.**
- **Timeout settings (prototype values, configurable).** Update 9: applied as **role defaults** on `abeha_v1_reader` (§2.6d-1) and verified at connection checkout. The runner may only tighten them per transaction with `SET LOCAL`.
  - `lock_timeout = '2s'`: a reader never waits long behind a writer.
  - `statement_timeout = '5s'` for each DB statement.
  - `idle_in_transaction_session_timeout = '12s'`: the server aborts the transaction if the client side sits idle (for example, a stuck storage fetch) longer than this.
  - `transaction_timeout = '15s'`: a **total** limit on the transaction, **only if** live verification shows PostgreSQL ≥ 17. Update 9: it is applied as a **role default** on `abeha_v1_reader`, so it is active from transaction start (§2.6d-1). It is not claimed implemented until verified.
  - Storage fetch timeout **8 s** for v1 reads, enforced client-side with an AbortController (not the 30 s default), plus the existing 25 MB size cap.
  - The server runner's own 15 s wall-clock deadline (from `BEGIN`) remains as a second, independent limit.
  - Full timeout semantics, the version gate and the fallback are in §2.6d-1.

**Sequence for v1 record delivery (all inside ONE transaction):**

| # | Step | Detail |
|---|---|---|
| 1 | `BEGIN` (READ COMMITTED) on the server connection. The four timeouts (`statement_timeout` 5 s, `idle_in_transaction_session_timeout` 12 s, `transaction_timeout` 15 s, `lock_timeout` 2 s) are already in effect as role-level defaults on `abeha_v1_reader`, loaded by PostgreSQL at session start. At checkout, before any application work, the runner verifies all four with `SHOW` and rejects and destroys a connection whose values do not match. The runner issues no session-level `SET`. Inside the transaction it may use `SET LOCAL` only to tighten a timeout, never to loosen one. | **D7 incorporated (approved in Update 29; incorporated in Update 30).** The values are compared as normalized numeric milliseconds against the exact expected values; any mismatch destroys the connection and fails closed (D6: no retry within the same request; generic 503). Text before Update 30: "`BEGIN` (READ COMMITTED) on the server connection; set the timeouts". |
| 2 | Acquire locks in the **global lock order** (below), via one SECURITY DEFINER function `emergency_v1_read_begin(token, session_id, purpose, record_id)` (Update 10: identity comes only from the single-use ticket, consumed by `emergency_v1_ticket_consume` as `abeha_v1_ticket_owner` and then read by the helpers as `abeha_v1_helper_owner`, §2.6d-2b and §2.6d-2f; no actor-id parameter) | It takes the locks and runs the full validator: active grant (status `active`, not closed, `expires_at > now()`, within `hard_end_at`), digest, preference version, pathway record, current credential. It then returns the record metadata and the **server-only descriptor**. On failure it inserts the denial audit and returns `denied` (no descriptor). |
| 3 | On `denied`: `COMMIT` (commits only the audit row); respond with the generic denial | No storage call |
| 4 | Fetch the encrypted envelope (`retrieveRecordEnvelope`) with the 8 s timeout | Locks still held. Writers (preference change, credential revocation, grant revocation) wait. |
| 5 | Verify ciphertext integrity (the existing digest check in `record-retrieval`) | — |
| 6 | Decrypt (AES-256-GCM with AAD) plus the name/MIME binding check (existing 7L logic) | — |
| 7 | Prepare the complete response **in memory**: bytes, safe headers, no-store | Nothing is sent to the client yet |
| 8 | `emergency_v1_read_finish(ticket, record_id)`: inserts the `record_authorized_prepared` audit row (outcome `success`; Update 14, §4.7) and the access log | Same transaction |
| 9 | `COMMIT` | Locks released |
| 10 | **Only after a successful COMMIT**, send the prepared response | If COMMIT fails, discard the plaintext and return the generic 503. Nothing was sent. Commit is the **authorization cut-off** (§2.6d-5). |

**Failure handling:**
- Any failure in steps 4–8 (storage timeout or error, integrity failure, decrypt failure, statement or idle timeout, lock timeout, connection loss) leads to `ROLLBACK`. The plaintext buffer is discarded (never sent, never logged) and the client gets the generic 503 or 404.
- A **separate short transaction** then records the matching `record_read_*` failure event (§4.7) through `emergency_v1_read_fail` and the audit-only follow-up scope (§2.6d-2h). The legacy `record_delivery_failed` event is not used for v1 reads (Update 15). If that audit insert also fails, it is logged server-side without content and the response is still the generic failure.
- Locks are always released by the rollback or by the connection timeout. No partial delivery.

**Same guarantee for other sensitive reads:**

| Read | Transaction shape |
|---|---|
| **Emergency Summary** (`emergency_grant_summary` / `emergency_breakglass_summary`) | Entirely in the database, so a single SECURITY DEFINER function both takes the locks (same order) and returns the summary, with its audit insert in the same transaction. The server calls it on the same server connection inside `BEGIN … COMMIT` and sends the result only after COMMIT. |
| Record **list** | Same as the summary (DB-only, single function, single transaction) |
| Activation, renewal, Pathway A decision, Pathway B authorization | Single DB function per operation, so a single transaction with the same lock order |
| Attestation read (7M.6/7M.7) | Single DB function; same lock order (request row FOR SHARE) |

**Global lock order** (every reader and writer acquires in this order; nothing is ever acquired out of order):

| Order | Row | Readers (v1 reads, validator) | Writers |
|---|---|---|---|
| 1 | `patients` row of the request's patient | `FOR SHARE` | Preference change or creation (7M.3): `FOR UPDATE` |
| 2 | `patient_emergency_preferences` row (if any) | `FOR SHARE` | Preference change: `FOR UPDATE` |
| 3 | `emergency_requests` row | `FOR SHARE` | Grant revoke / expire / activate / renew: `FOR UPDATE` |
| 4 | `emergency_actor_permissions` row of the requester | `FOR SHARE` | Credential revoke / suspend / change (7M.4): `FOR UPDATE` |
| 5 | Decision / authorization / renewal rows | Plain reads (append-only) | Inserts only |
| 6 | `medical_records` row | Plain read | — |

- **Writers that need fewer rows still respect the order.** A credential revocation that also revokes the clinician's grants must take the affected request rows (3) `FOR UPDATE` **before** the permission row (4). The 7M.4 revocation RPC therefore selects affected requests `FOR UPDATE` first, in ascending `id` order, then the permission row.
- A preference change locks 1 then 2 only.
- The expiry sweep locks 3 only.
- **Deadlock posture (corrected in Update 8):** one prescribed order across every **known** reader and writer greatly reduces the risk, but this document does **not** claim deadlocks are impossible. Unknown or future code paths, implicit locks (foreign-key checks, index maintenance) and operator SQL can still take locks out of order. PostgreSQL's deadlock detector remains the safety mechanism. Handling is in §2.6d-4.
- **No-preference patients:** because **every** reader and the preference-creation writer lock the `patients` row (order 1), creating the first preference version and an initial retrieval serialize on that row. There is no "absent row" race.
- **Writer wait bound:** a preference change or revocation may wait for an in-flight delivery, bounded by the 15 s transaction cap. It never waits indefinitely.

### 2.6d Read-transaction runner safeguards (Update 8)

#### 2.6d-1 PostgreSQL version and the total transaction limit

**Facts:**
- `transaction_timeout` (a total limit on a transaction's duration, regardless of what it is doing) was introduced in **PostgreSQL 17**. Earlier versions do not have it.
- `statement_timeout` limits a single statement. A transaction made of many short statements, or one that waits between statements, is **not** bounded by it.
- `idle_in_transaction_session_timeout` limits only time spent **idle between statements** inside a transaction. A transaction that keeps issuing statements, or is blocked inside a statement, is not bounded by it.
- Neither is a substitute for a total transaction limit.

**Repository evidence (file only, not live):** `supabase/config.toml:41` sets `major_version = 17`. This is configuration, **not** a verified live fact.

**Live verification gate G-PG17** (part of §1.4 at apply time; read-only):
1. `SHOW server_version_num`, which must be **≥ 170000**.
2. `SELECT name, setting, context FROM pg_settings WHERE name = 'transaction_timeout'` must return one row, settable at session or user level (`context` = `user`).
3. In a rolled-back probe transaction: `SET LOCAL transaction_timeout = '15s'` succeeds, and a deliberately slow probe (for example `pg_sleep(16)` split across statements) is terminated with the expected error. This is the capability probe **TT-CAP-1** on the disposable copy only (labelled TT-1 until Update 24). **(Status: verified on a disposable copy, Update 23. It is a separate capability verification and does not satisfy TT-1; Update 24.)**

**TT-1 is the authoritative G-PG17 behavioural test (Update 24):** the §7.1i role-default test, run as `abeha_v1_reader` with the role defaults below and no `SET` or `SET LOCAL` in the transaction. **Isolation prerequisite:** PostgreSQL roles are cluster-wide, so TT-1 must run on a genuinely isolated PostgreSQL instance or cluster, or another explicitly approved environment that prevents changes to the existing ABEHA cluster. A disposable database in the existing cluster is not enough, and no role may be created or altered in the existing ABEHA cluster. No role creation, `ALTER ROLE`, `ALTER DATABASE` or cluster configuration change is authorized by Update 24.

**If ≥ 17 (expected), the preferred mechanism (Update 9) is role-level defaults on the reader login role**, so the total
limit is active **from transaction start**:

```sql
-- role defaults (applied to every new session of abeha_v1_reader), in the approved order
ALTER ROLE abeha_v1_reader SET statement_timeout = '5s';
ALTER ROLE abeha_v1_reader SET idle_in_transaction_session_timeout = '12s';
ALTER ROLE abeha_v1_reader SET transaction_timeout = '15s';
ALTER ROLE abeha_v1_reader SET lock_timeout = '2s';
```

- Role defaults are read at **session start**, so every pooled connection opened after they are set carries them. The timer for `transaction_timeout` then starts with each transaction, with no dependence on a `SET` issued after `BEGIN`.
- The runner **verifies at connection checkout** (`SHOW transaction_timeout`, `SHOW statement_timeout`, `SHOW idle_in_transaction_session_timeout`, `SHOW lock_timeout`) that the expected values are in effect. Any mismatch destroys the connection and fails closed (TT-5). (D6, Update 26; owner approved as a design decision in Update 29: no retry within the same request; generic 503; the pool replenishes for later requests. Not implemented.) (Amendment, Update 30, from approved D7: the `SHOW` output is normalized to numeric milliseconds and compared with the exact expected values before any application work.)
- The runner **does not** override these with `SET` / `SET LOCAL`. It may only tighten them per transaction with `SET LOCAL` (for example a shorter `statement_timeout`), never loosen them.
- Nothing is set at session level by the runner (no plain `SET`), so nothing leaks between pooled uses (§2.6d-2b).
- `SET LOCAL transaction_timeout` after `BEGIN` is **not** the primary mechanism. Whether it would arm the current transaction is irrelevant once the role default is used. TT-1 proves the role-default behaviour on the live version.
- When `transaction_timeout` fires, the server terminates the session. The runner treats that as connection loss (§2.6d-3): rollback is implicit, the connection is destroyed, and the plaintext is discarded.

**If < 17 or the setting is unavailable: STOP.**
- Do not upgrade PostgreSQL or Docker, and do not change `major_version`.
- Report to the owner and present the alternative for approval: a **server-side watchdog**. A separate monitor connection calls `pg_cancel_backend` and then `pg_terminate_backend` on the runner's backend PID at 15 s. It runs under its own narrowly granted monitor role, and must be **independently tested** (TT-2 … TT-4).
- The runner's own 15 s wall-clock deadline alone is **not** accepted as the total limit, because it cannot stop a blocked server-side statement.
- The **15 s total limit is not claimed as implemented** until G-PG17 or the approved watchdog passes its tests.

#### 2.6d-2 Database connection security for the runner

**Three roles and the exact execution chain (Update 10; supersedes the Update 9 two-role text; Update 12 adds a fourth, ticket-only owner, §2.6d-2f).** None of these roles is
created in this phase; all names are proposed.

**Why Update 9 was ambiguous:**
- It had the internal helpers owned by the migration owner.
- In this database the application tables are owned by the migration owner (`postgres`), and a table owner **bypasses RLS** on its own tables (unless `FORCE ROW LEVEL SECURITY` is set).
- So the helpers would have run in a privileged migration-owner context with RLS effectively off.
- Update 10 removes that dependency.

| | **`abeha_v1_reader`** | **`abeha_v1_fn_owner`** | **`abeha_v1_helper_owner`** |
|---|---|---|---|
| Purpose | LOGIN role the runner connects as | Owns the **entry-point** SECURITY DEFINER functions | Owns the **internal helper** SECURITY DEFINER functions; the only role in the chain that touches tables |
| Login | `LOGIN` (local server-only secret) | `NOLOGIN` | `NOLOGIN` |
| Must not be | superuser, database / schema / **table** owner, `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, `REPLICATION`, `postgres`, `service_role`, `authenticated`, `anon`, a member of any role (RS-1) | same list (RS-7) | same list. In particular **not a table owner** (so RLS applies to it) and **not `BYPASSRLS`** (RS-12) |
| Inherit / membership | `NOINHERIT`; member of nothing; nobody is a member of it | `NOINHERIT`; member of nothing; the reader is **not** a member | `NOINHERIT`; member of nothing; neither the reader nor `fn_owner` is a member |
| Table / column privileges | **None** (RS-2) | **None** (RS-8) | **Only** the column-level grants in the table below (RS-13) |
| Function EXECUTE | **Only** the six entry points (RS-3) | **Only** the exact helper functions and the two ticket functions, `emergency_v1_ticket_consume` and `emergency_v1_ticket_followup_mark` (RS-9, RS-14) | **Only** the functions listed for it in the matrix in §2.6d-2g (RS-14, PM-1) |
| Schema | `USAGE` on `public` | `USAGE` on `public`; no `CREATE` | `USAGE` on `public` (and `extensions` for `digest`); no `CREATE` |
| Session defaults | the four timeouts (§2.6d-1); `CONNECTION LIMIT` = pool size | n/a | n/a |

**Fourth, ticket-only owner (Update 12; extended in Update 13):** `abeha_v1_ticket_owner` (NOLOGIN) owns only `emergency_v1_ticket_consume` and `emergency_v1_ticket_followup_mark`, and has privileges on the two ticket tables only (`emergency_v1_read_tickets`, `emergency_v1_ticket_followups`). It is defined in §2.6d-2f and §2.6d-2h. It is not a general helper role: it has no privilege on any patient, request, record or audit table.

**Exact PostgreSQL execution chain (one transaction on the reader's connection):**

| Step | Function called | `session_user` | `current_user` while it runs | Privilege check performed against |
|---|---|---|---|---|
| 1 | Runner (`abeha_v1_reader`) calls entry point `E` (owner `abeha_v1_fn_owner`, `SECURITY DEFINER`) | `abeha_v1_reader` | `abeha_v1_fn_owner` | EXECUTE on `E`, checked for `abeha_v1_reader` (granted) |
| 2 | `E` calls helper `H` (owner `abeha_v1_helper_owner`, `SECURITY DEFINER`) | `abeha_v1_reader` | `abeha_v1_helper_owner` | EXECUTE on `H`, checked for `abeha_v1_fn_owner` (granted to it only) |
| 3 | `H` calls a logic function (`emergency_scope_is_valid`, …), which is **`SECURITY INVOKER`** (Update 10, §4.8) | `abeha_v1_reader` | `abeha_v1_helper_owner` (unchanged) | EXECUTE checked for `abeha_v1_helper_owner`. Table access inside it is checked for `abeha_v1_helper_owner`. |
| 4 | Any SQL in `H` or in the logic functions | `abeha_v1_reader` | `abeha_v1_helper_owner` | Table and column **GRANTs** for `abeha_v1_helper_owner`, **and RLS policies applicable to `abeha_v1_helper_owner`** (it is neither table owner nor `BYPASSRLS`) |

- **Update 12:** before step 2, `E` calls `emergency_v1_ticket_consume` (owner `abeha_v1_ticket_owner`, `SECURITY DEFINER`). While it runs, `current_user` is `abeha_v1_ticket_owner`; EXECUTE is checked for `abeha_v1_fn_owner`. It touches only the ticket table.
- `E` contains **no table SQL**; it validates arguments and calls `H`. `fn_owner` holds no table privileges, so an `E` bug cannot read data directly.
- **Every** table read, lock and write happens as `abeha_v1_helper_owner`, under both GRANTs and RLS.
- **The logic functions become `SECURITY INVOKER`** (changed from the Update 5–7 "SECURITY DEFINER" wording).
  - In the reader chain they run as `abeha_v1_helper_owner`, under its scoped RLS.
  - In the 7M.5/7M.6 service-role RPCs they run as those RPCs' owner (the migration owner), whose behaviour there is unchanged.
  - They hold no privileges of their own, so ownership confers nothing.
  - They are owned by the migration owner. Their exact EXECUTE grants are in the single matrix in §2.6d-2g (Update 12), which replaces every earlier grant statement.
- No helper, entry point or logic function reads `auth.uid()`, `auth.jwt()`, `request.jwt.claims`, any custom `abeha.*` setting, or uses `emergency_v2_require_service`. Identity comes only from the consumed ticket row (§2.6d-2b).

**Helper functions (owner `abeha_v1_helper_owner`, except the two ticket functions, `emergency_v1_ticket_consume` and `emergency_v1_ticket_followup_mark`, which are owned by `abeha_v1_ticket_owner`; EXECUTE granted to `abeha_v1_fn_owner` only; REVOKE from PUBLIC, anon, authenticated, service_role, `abeha_v1_reader`):**

| Helper | Does |
|---|---|
| `emergency_v1_ticket_consume(token text, session_id text, purpose text, record_id uuid)` | Digest, lock, verify and consume the ticket (§2.6d-2b); stamps `consumed_xact = pg_current_xact_id()` |
| `emergency_v1_ticket_followup_mark(token text, session_id text, kind text)` | Marks one audit-only follow-up for the supplied ticket (§2.6d-2h). Returns an internal result (`marked`, `consumed_by_committed_read`, `attempts_exhausted` or `rejected`) and, when `marked`, the `followup_id` (Update 17). Nothing else. |
| `emergency_v1_validate_and_lock(ticket_id uuid)` | Calls the INVOKER validator, which takes the §2.6c locks |
| `emergency_v1_descriptor_for(ticket_id uuid)` | Returns the record metadata and the server-only descriptor |
| `emergency_v1_audit_write(ticket_id uuid, event text, outcome text)` | Inserts audit and access-log rows |
| `emergency_v1_summary_for(ticket_id uuid)`, `emergency_v1_list_for(ticket_id uuid)` | Summary and record-list reads |
| `emergency_v1_send_result_write(ticket_id uuid, outcome text)` | Post-commit send result: writes `response_send_completed` or `response_send_failed` with the outcome fixed by §4.7 |

**Minimum table and column privileges for `abeha_v1_helper_owner`** (prototype list; the final list is derived from the
helper bodies in 7M.6 and verified by RS-13):

| Table | Privilege | Why |
|---|---|---|
| `emergency_v1_read_tickets` | **Update 12:** `SELECT (ticket_id, actor_id, request_id, patient_id, record_id, purpose, consumed_at, consumed_xact)` only. **No** `token_digest` or `session_digest`, **no** UPDATE. | Read the ticket consumed in this transaction. Finding and consuming belongs to `abeha_v1_ticket_owner` (§2.6d-2f). |
| `emergency_requests` | `SELECT` (the columns used by the validator and digest); `UPDATE (updated_at)` **only to permit `FOR SHARE`** | Read and lock the request |
| `patients` | `SELECT (id, user_id)`; `UPDATE (updated_at)` only for `FOR SHARE` | Lock order 1 |
| `patient_emergency_preferences`, `patient_emergency_preference_versions` | `SELECT`; preferences `UPDATE (updated_at)` only for `FOR SHARE` | Preference check |
| `emergency_actor_permissions` | `SELECT` (the columns in §2.6b); `UPDATE (note)` only for `FOR SHARE` | Credential check |
| `users_profile` | `SELECT (user_id, role)` | Credential check (CR-a) |
| `emergency_request_decisions`, `emergency_breakglass_authorizations`, `emergency_grant_renewals` | `SELECT` | Pathway record check |
| `medical_records` | `SELECT (id, patient_id, record_type, title, record_date, file_name, file_mime_type, file_size, is_active, ipfs_cid, encryption_key_ref)` | Descriptor (returned only to the server) |
| `patient_emergency_summary_items` | `SELECT` (the summary columns) | Summary. **Update 14:** the helper owner has **no** privilege on `emergency_request_attestations` (see below). |
| `emergency_access_audit`, `access_logs` | `INSERT` | Audit |
| `emergency_v1_ticket_followups` (Update 13) | `SELECT (followup_id, kind, actor_id, request_id, patient_id, record_id, purpose, marked_xact)`; no write | Read the follow-up marked in this transaction (§2.6d-2h) |
| `doctors`, `hospital_staff` (Update 12) | `SELECT (user_id, hospital_id)` | **Only** so that the existing PUBLIC policy `emergency_requests_select` (004), which has inline subqueries on these tables, can be evaluated without `42501`. A helper-owner restrictive `USING (false)` policy makes every row invisible (§2.6d-2c). |
| Everything else | **nothing** | — |

**No attestation access (Update 14).** `abeha_v1_helper_owner` has no privilege and no policy on `emergency_request_attestations`.
- Earlier text referred to "summary-safe columns" on that table. No such column exists: the table holds only `request_id`, `immediate_need`, `delay_impracticable_reason`, `clinical_justification`, `identity_resolution_ref`, `recorded_by` and `recorded_at` (§4.7).
- No step of the read chain needs it. The validator reads the Pathway B authorization record (`attestation_present`), not the attestation text, and completeness is enforced by `trg_dp1_attestation_complete` when the request is written.
- The attestation text stays readable only through the future restricted RPC, by the requester and the assigned independent reviewer, behind gate **G-AR** (ATT-R1 … ATT-R8, NARR-1 … NARR-5).

**"UPDATE only for FOR SHARE" cannot become a real update.**
- PostgreSQL requires UPDATE privilege on at least one column for `SELECT … FOR SHARE`, and RLS applies the **UPDATE `USING`** policy to locked rows.
- So the helper-owner UPDATE policies below have `USING (<scope>)` and **`WITH CHECK (false)`**: rows can be locked, but any actual `UPDATE` by `abeha_v1_helper_owner` fails the `WITH CHECK`. Test RS-15 proves it.
- **Update 12:** `abeha_v1_helper_owner` performs **no** real update at all. The ticket's `consumed_at` / `consumed_xact` are updated by `abeha_v1_ticket_owner` (§2.6d-2f).

**How RLS applies to `abeha_v1_helper_owner`** (Update 10 sketch; **superseded by the complete audit and restrictive-plus-permissive design in §2.6d-2c**, which is the design of record). New **role-specific** policies (`TO abeha_v1_helper_owner` only): permissive
policies combine with OR **only for that role**, so no existing policy is changed or weakened for any other role.
`FORCE ROW LEVEL SECURITY` is not needed, because the helper owner is not a table owner. Every policy is scoped to the
**ticket consumed in the current transaction**:

```
<scope>(patient_id) :=
  EXISTS (SELECT 1 FROM emergency_v1_read_tickets t
          JOIN emergency_requests r ON r.id = t.request_id
          WHERE t.consumed_xact = pg_current_xact_id()      -- consumed by THIS transaction
            AND t.consumed_at IS NOT NULL
            AND r.patient_id = <row's patient_id>)
```

| Table | Helper-owner policy |
|---|---|
| `emergency_v1_read_tickets` | SELECT `USING (consumed_at IS NULL AND expires_at > now()) OR consumed_xact = pg_current_xact_id()`. UPDATE `USING (consumed_at IS NULL AND expires_at > now())` `WITH CHECK (consumed_xact = pg_current_xact_id() AND consumed_at IS NOT NULL)`. |
| `emergency_requests` | SELECT and UPDATE-for-lock `USING (id = <this transaction's ticket request_id>)`, UPDATE `WITH CHECK (false)` |
| `patients`, preferences, preference versions, summary items, `medical_records` | SELECT (and lock) `USING (<scope>(patient_id))`; UPDATE `WITH CHECK (false)` where a lock is needed |
| `emergency_actor_permissions` | SELECT and lock `USING (user_id = <this transaction's ticket actor_id>)`; UPDATE `WITH CHECK (false)` |
| `users_profile` | SELECT `USING (user_id = <ticket actor_id>)` |
| decisions, authorizations, renewals | SELECT `USING (request_id = <ticket request_id>)` |
| `emergency_access_audit`, `access_logs` | INSERT `WITH CHECK (<scope>(patient_id) AND actor_id = <ticket actor_id>)` |

**Consequences:**
- **Correction (Update 11):** the Update 10 claim that cross-patient reads were "impossible" with permissive helper policies alone was **incomplete**. Existing `TO PUBLIC` permissive policies also apply to the helper owner and are OR-combined (§2.6d-2c). The guarantee holds only with the **restrictive** helper-owner policies added in Update 11. With them, rows of any patient other than the consumed ticket's patient are invisible to the helper owner even if a helper has a bug (HC-3, RA-2).
- Before a ticket is consumed in the transaction, the helper owner sees **no** patient data at all (HC-4).
- `pg_current_xact_id()` is assigned on the transaction's first write (the ticket consumption), so the scope exists only after consumption, and only within that transaction. It is **not** a session setting and cannot be set by the caller (HC-8).
- **Existing global policies are untouched.** The legacy direct-RLS path (F1 allowlist) and all browser-facing policies are unchanged.

**Two-role alternative (considered, not chosen):**
- Merge `fn_owner` and `helper_owner` into a single owner with the helper privileges. It is simpler, with one fewer `SECURITY DEFINER` hop.
- But a bug in an entry point would then run with table privileges.
- The three-role design keeps entry points privilege-free and puts every table access behind RLS scoped to the consumed ticket. **Three roles, as preferred by the owner, is the design of record, plus the ticket-only owner added in Update 12 (§2.6d-2f).**

#### 2.6d-2c Complete RLS policy audit for `abeha_v1_helper_owner` (Update 11)

**Combination rules applied (PostgreSQL):** for a given role and command, a row is accessible only if

> (**OR** of all applicable **permissive** policies) **AND** (**AND** of all applicable **restrictive** policies)

- At least one permissive policy must pass.
- "Applicable" means policies whose `TO` list contains the role itself, **PUBLIC**, or a role it is a member of.
- For SELECT … FOR SHARE, both the SELECT and the UPDATE `USING` policies apply.
- For INSERT and UPDATE, `WITH CHECK` applies, or `USING` when no `WITH CHECK` is given.

**Role inheritance for `abeha_v1_helper_owner`:**
- It is a member of **no** role (`NOINHERIT`, no `pg_auth_members` rows; RS-12, RA-5).
- Policies `TO authenticated`, `TO anon`, `TO service_role` therefore do **not** apply to it.
- **Policies `TO PUBLIC` do apply** (PUBLIC includes every role).

**Inventory of existing policies on helper-owner tables** (verified from migration files, with later `DROP POLICY` statements applied; live `pg_policies` confirmation required, §1.4 item 10e):

| Table | Policy (migration) | Cmd | `TO` | Kind | Expression (abridged) | Applies to helper owner? |
|---|---|---|---|---|---|---|
| `emergency_requests` | `emergency_requests_select` (004) | SELECT | PUBLIC | permissive | `requester_id = auth.uid()` OR patient-owner via `auth.uid()` OR `is_admin()` OR same-hospital doctor / staff via `auth.uid()` | **Yes** |
| | `emergency_requests_update_service_role_only` (004) | UPDATE | service_role | permissive | `true` | No |
| | `emergency_requests_insert_service_role_only` (004) | INSERT | service_role | permissive | `true` | No |
| `patients` | `patients_select` (001) | SELECT | PUBLIC | permissive | `user_id = auth.uid()` OR `is_admin()` OR `get_user_role()` ∈ {doctor, hospital_staff, emergency_personnel} | **Yes** |
| | `patients_insert_own` (001) | INSERT | PUBLIC | permissive | `user_id = auth.uid()` | Yes (but no INSERT grant) |
| | `patients_update_own` (001) | UPDATE | PUBLIC | permissive | `user_id = auth.uid() OR is_admin()` (no `WITH CHECK`) | **Yes**, and it matters because of the `UPDATE (updated_at)` lock grant |
| `emergency_actor_permissions` | `emergency_actor_permissions_select` (008) | SELECT | PUBLIC | permissive | `user_id = auth.uid() OR is_admin()` | **Yes** |
| `users_profile` | `users_profile_select_own` (001) | SELECT | PUBLIC | permissive | `user_id = auth.uid() OR is_admin()` | **Yes** |
| | `users_profile_insert_own`, `users_profile_update_own` (001) | INSERT, UPDATE | PUBLIC | permissive | `auth.uid()` / `is_admin()` | Yes (but no INSERT or UPDATE grant) |
| `medical_records` | `medical_records_select` (003) | SELECT | PUBLIC | permissive | owner OR consent OR `has_active_emergency_access` (all via `auth.uid()`) | **Yes** |
| | `medical_records_insert` / `_update` (001) | INSERT, UPDATE | PUBLIC | permissive | `auth.uid()` / `is_admin()` | Yes (but no INSERT or UPDATE grant) |
| `emergency_access_audit` | `emergency_access_audit_select` (008) | SELECT | PUBLIC | permissive | `is_admin() OR actor_id = auth.uid()` | Yes (no SELECT grant on audit) |
| `access_logs` | `access_logs_select` (001) | SELECT | PUBLIC | permissive | patient-owner OR `accessor_id = auth.uid()` OR `is_admin()` | Yes (no SELECT grant) |
| | `access_logs_insert` (001) | INSERT | PUBLIC | permissive | `accessor_id = auth.uid() OR is_admin()` | **Yes** (helper inserts access logs) |
| New tables (tickets, preferences, preference versions, summary items, decisions, authorizations, renewals; not attestations, Update 14) | none, except those added by 7M.2/7M.6 for the helper owner | — | — | — | — | Only the helper-owner policies |

No existing restrictive policies exist on these tables.

**Risk found by the audit:** every PUBLIC policy above relies on `auth.uid()`, `is_admin()` or `get_user_role()`, which read
`request.jwt.claims` / `request.jwt.claim.sub`. On the direct connection those are **caller-settable** (the reader can
`SET request.jwt.claims = '{"sub":"<admin uuid>"}'` before calling an entry point, and the setting persists into the SECURITY
DEFINER call). With permissive-only helper policies (Update 10), a forged claim would make these PUBLIC policies TRUE and
**OR-expand** the helper owner's access:
- `patients_select` with a forged doctor or admin identity would expose **all** patients;
- `users_profile_select_own` and `emergency_actor_permissions_select` with a forged admin identity would expose all rows;
- `patients_update_own` with a forged admin identity combined with the `UPDATE (updated_at)` lock grant would allow a **real UPDATE**, because no helper `WITH CHECK (false)` would be reached (permissive OR);
- `access_logs_insert` with a forged identity would let the helper insert log rows outside the ticket scope.

**Design (Update 11): a restrictive cap plus a narrow permissive grant, per table and command, both `TO abeha_v1_helper_owner` only.**

| Table | Helper-owner **permissive** (grants within scope) | Helper-owner **restrictive** (caps every PUBLIC policy) |
|---|---|---|
| `emergency_v1_read_tickets` | **Update 12:** SELECT `USING (T_cur)` only. No UPDATE, INSERT or DELETE policy (and no such grant). | SELECT `USING (T_cur)`; UPDATE, INSERT, DELETE `false`. Policies for `abeha_v1_ticket_owner` are in §2.6d-2f. |
| `emergency_requests` | SELECT and UPDATE-for-lock `USING (S_request)`; UPDATE `WITH CHECK (false)` | SELECT and UPDATE `USING (S_request)`; UPDATE **`WITH CHECK (false)`** |
| `patients` | SELECT and UPDATE-for-lock `USING (S_patient(id))` | SELECT and UPDATE `USING (S_patient(id))`; UPDATE **`WITH CHECK (false)`** (neutralizes `patients_update_own`); INSERT, DELETE `WITH CHECK (false)` / `USING (false)` |
| `patient_emergency_preferences`, `patient_emergency_preference_versions` | SELECT (and lock on preferences) `USING (S_patient_req(patient_id))` | Same `USING`; UPDATE `WITH CHECK (false)` |
| `emergency_actor_permissions` | SELECT and lock `USING (S_actor(user_id))` | Same `USING`; UPDATE `WITH CHECK (false)` |
| `users_profile` | SELECT `USING (S_actor(user_id))` | SELECT `USING (S_actor(user_id))`; INSERT, UPDATE, DELETE `false` |
| `medical_records` | SELECT `USING (S_record(id, patient_id, record_type))` | Same; INSERT, UPDATE, DELETE `false` |
| `patient_emergency_summary_items` | SELECT `USING (S_summary(patient_id))` | Same |
| decisions, authorizations, renewals | SELECT `USING (S_request_child(request_id))` | Same |
| `emergency_access_audit` | INSERT `WITH CHECK (S_audit(actor_id, patient_id, emergency_request_id, event_type, outcome) OR S_audit_f(actor_id, patient_id, emergency_request_id, event_type, outcome))` (Updates 13 and 14) | Same `WITH CHECK`; SELECT, UPDATE, DELETE `false` |
| `access_logs` | INSERT `WITH CHECK (S_log(accessor_id, patient_id, record_id))` | Same `WITH CHECK` (caps `access_logs_insert`); SELECT, UPDATE, DELETE `false` |
| `emergency_v1_ticket_followups` (Update 13) | SELECT `USING (marked_xact = pg_current_xact_id())` | Same `USING`; INSERT, UPDATE, DELETE `false` |
| `doctors`, `hospital_staff` (Update 12) | none | SELECT `USING (false)`; INSERT, UPDATE, DELETE `false`. The helper owner never sees a row; the column grant exists only so the 004 policy subqueries pass the privilege check. |

**Scope predicates (rewritten in Update 12 to remove recursion; §2.6d-2e has the dependency graph).** All are derived from the **single** ticket consumed in this transaction (§2.6d-2d).

- **Resolver.** `K` := the result of `emergency_v1_current_ticket()`.
  - It reads **only** `emergency_v1_read_tickets`: the one row with `consumed_xact = pg_current_xact_id() AND consumed_at IS NOT NULL`.
  - It returns only that ticket's `ticket_id`, `actor_id`, `request_id`, `patient_id`, `record_id` and `purpose`. It **never** queries `emergency_requests` or any other table.
  - It raises if more than one row matches (defence-in-depth beyond the unique index). It returns no row when no ticket is consumed.
- **`K.patient_id` (new ticket column).** The issuer copies it from the request when the ticket is issued (§2.6d-2b step 3). `patient_id` is frozen on the request by IM-D, so it cannot drift. The validator still compares it with the request row and fails closed on any mismatch (`ticket_request_mismatch`, RG-10).
- **Scoped request query.** `Rq` := `SELECT … FROM emergency_requests r WHERE r.id = K.request_id AND r.requester_id = K.actor_id AND r.patient_id = K.patient_id AND r.policy_version = 'dual-pathway-v1'`.
  - It is an ordinary query run as the helper owner, so the `emergency_requests` policies apply to it and it can return at most the one in-scope row.
  - It is used **only** in policies of tables that `emergency_requests` policies never reach (§2.6d-2e).
- `T_cur` := `consumed_xact = pg_current_xact_id() AND consumed_at IS NOT NULL`. It uses only the ticket row's own values and does **not** call the resolver. (`T_pre` no longer applies to the helper owner; §2.6d-2f.)
- `S_request` (on `emergency_requests`) := `id = K.request_id AND requester_id = K.actor_id AND patient_id = K.patient_id AND policy_version = 'dual-pathway-v1'`. It uses **only `K` and the current row's values**. It contains no query on `emergency_requests`.
- `S_patient(p)` (on `patients`) := `p = K.patient_id`. It uses only `K`.
  - **Why this one does not use `Rq`:** the existing PUBLIC policy `emergency_requests_select` (004) contains an inline subquery on `patients`. A `patients` policy that queried `emergency_requests` would close the cycle `patients → emergency_requests → patients` (error `42P17`). This is the one predicate that cannot use a scoped request query.
- `S_patient_req(p)` (preferences and preference versions) := `p = K.patient_id AND EXISTS (Rq)`.
- `S_actor(u)` := `u = K.actor_id`.
- `S_record(id, p, type)` := `p = K.patient_id AND EXISTS (Rq WHERE type = ANY (r.allowed_record_types)) AND ((K.purpose = 'record' AND id = K.record_id) OR K.purpose = 'list')`. With purpose `summary`, **no** medical record is visible.
- `S_summary(p)` := `K.purpose = 'summary' AND p = K.patient_id AND EXISTS (Rq WHERE r.emergency_summary_scope)`.
- `S_request_child(rid)` := `rid = K.request_id`.
- `S_audit(a, p, rid, event, outcome)` := `a = K.actor_id AND p = K.patient_id AND rid = K.request_id AND EXISTS (Rq)` AND `(event, outcome)` is one of the **read-transaction pairs** (Updates 14 and 15): (`record_authorized_prepared`, `success`), (`summary_authorized_prepared`, `success`), (`grant_records_listed`, `success`), (`record_access_denied`, `denied`). A read transaction can therefore never write a failure, send-result, consent or break-glass event.
- `S_log(a, p, rec)` := `a = K.actor_id AND p = K.patient_id AND (K.purpose <> 'record' OR rec = K.record_id) AND EXISTS (Rq)`.
- `S_audit_f(a, p, rid, event, outcome)` (Update 13) := the audit-only follow-up branch defined in §2.6d-2h. It uses only the follow-up row `F` and the new audit row's own values. It grants INSERT on `emergency_access_audit` only; no other predicate has a follow-up branch.
- **Session:** `K` exists only if consumption verified `session_digest` against the session the server passed (§2.6d-2b step 4), so the session is bound into every scope through `K`.
- **Resolver definition:** `emergency_v1_current_ticket()` is SECURITY INVOKER, STABLE, owned by the migration owner, with `SET search_path = public, pg_temp`. EXECUTE is granted to `abeha_v1_helper_owner` only (§2.6d-2g).

**Effect:**
- With the restrictive cap, the helper owner's effective access is **(PUBLIC permissives OR helper permissive) AND (helper restrictive)**, which is ⊆ the ticket scope, whatever the claim settings.
- Without a consumed ticket, every restrictive predicate is FALSE, so nothing is visible.
- Restrictive policies are `TO abeha_v1_helper_owner` only, so `authenticated`, `anon`, `service_role` and every other role keep **exactly** their current behaviour. No existing policy is altered or dropped (RA-8).

**Defence-in-depth (not relied on):** every helper begins with
`set_config('request.jwt.claims', '', true)` and `set_config('request.jwt.claim.sub', '', true)` (transaction-local),
so `auth.uid()` is NULL for the rest of the helper's transaction.

**Privileges needed to evaluate applicable PUBLIC policies (Update 12; replaces the Update 11 "either outcome is safe" text).**

PostgreSQL evaluates every applicable policy with the privileges of the querying role. So the helper owner must be able to execute every function, and read every column, that an applicable PUBLIC policy references. Otherwise the whole statement fails with `42501`, even for an in-scope row. A failing read path is a defect, not a successful denial.

**Set F: functions referenced by applicable PUBLIC policies** (from the migration files):

| Function | Defined in | Security | Referenced by | EXECUTE today (from files) |
|---|---|---|---|---|
| `auth.uid()` | Supabase-managed (no migration file) | SECURITY INVOKER, owner `supabase_auth_admin` (live, Update 20) | every PUBLIC policy in the inventory | **Live:** PUBLIC EXECUTE present |
| `is_admin()` | 001, replaced in 003 | SECURITY DEFINER | `patients`, `users_profile`, `emergency_requests`, `emergency_actor_permissions`, audit and log policies | **Live (Update 20):** `postgres`, `anon`, `authenticated`, `service_role` only. **No PUBLIC EXECUTE.** |
| `get_user_role()` | 001, replaced in 003 | SECURITY DEFINER | `patients_select` | Same |
| `is_patient_record_owner(uuid)` | 003 | SECURITY DEFINER | `medical_records_select` | Same |
| `has_active_consent_access(uuid, uuid)` | 003 | SECURITY DEFINER | `medical_records_select` | Same |
| `has_active_emergency_access(uuid, record_type)` | 003 (replaced by 010, F1; ACL preserved) | SECURITY DEFINER | `medical_records_select` | Same |

- All five `public` functions are SECURITY DEFINER, so whatever they call runs as their owner. There is **no** transitive EXECUTE requirement for the helper owner.
- **Correction from live evidence (Update 20).** The file-based expectation was wrong. The five `public` functions have **no** PUBLIC EXECUTE, because the default privileges on `public` replace PostgreSQL's built-in PUBLIC default for functions created by `postgres` (§1.3a items 4 and 10e). A role with no grants of its own cannot execute them.
- **Required grants (7M.6):** `GRANT EXECUTE` on `is_admin()`, `get_user_role()`, `is_patient_record_owner(uuid)`, `has_active_consent_access(uuid, uuid)` and `has_active_emergency_access(uuid, record_type)` **to `abeha_v1_helper_owner` only**. `auth.uid()` needs no grant. Without these five grants every in-scope read would fail with `42501` (RA-10).
- These grants add an entry for the helper owner to each function's ACL. For `has_active_emergency_access`, the F1 "preserve the ACL exactly" rule applies to the **010** replacement; the helper-owner entry is added later, in 7M.6, as a reviewed change.
- **To confirm on the disposable copy (RA-10):** whether evaluating these policies as the helper owner also needs USAGE on schema `auth`, which is not granted to PUBLIC.
- **Rule, unchanged:** never grant these to PUBLIC, anon, authenticated or service_role, and change no ACL entry of any existing role.
- F is closed: a new function in an applicable PUBLIC policy stops drafting for review (RA-1, RA-10).

**Columns referenced by inline subqueries in applicable PUBLIC policies:**

| Policy | Subquery table | Columns | Helper owner privilege |
|---|---|---|---|
| `emergency_requests_select` (004) | `patients` | `id`, `user_id` | Already granted |
| `emergency_requests_select` (004) | `doctors` | `user_id`, `hospital_id` | **New (Update 12):** `SELECT (user_id, hospital_id)`, capped by restrictive `USING (false)` |
| `emergency_requests_select` (004) | `hospital_staff` | `user_id`, `hospital_id` | **New (Update 12):** same |

- The other applicable PUBLIC policies (`patients_select`, `patients_update_own`, `users_profile_select_own`, `emergency_actor_permissions_select`, `medical_records_select` (003), `access_logs_insert`) reference functions only.
- `access_logs_select` and `emergency_access_audit_select` do not apply: the helper owner has no SELECT on those tables and never uses `RETURNING` there.

**What stays as before:** the restrictive cap still bounds the result whatever these functions return, and claim neutralization still makes `auth.uid()` NULL inside every helper. The grants above only let the statement run; they add no visible row.

#### 2.6d-2d One consumed ticket per top-level transaction (Update 11)

**Database guarantee:** a **unique partial index** on `emergency_v1_read_tickets (consumed_xact) WHERE consumed_xact IS NOT NULL`.
- `consumed_xact` is `xid8` (64-bit, epoch-extended), so values never repeat in the life of the cluster; the index stays valid across the whole ticket lifecycle.
- `pg_current_xact_id()` returns the **top-level** transaction id, also inside savepoints, so the guarantee is per top-level transaction.
- Live check (§1.4 item 10e): `xid8` btree support and the index definition.

**Lifecycle compatibility:**

| Case | Effect on the index |
|---|---|
| Consumption committed | The row keeps its unique `consumed_xact` forever (the row is removed later by the 24 h sweep) |
| Consumption rolled back (whole transaction or savepoint) | The UPDATE is undone, so no index entry remains, and the ticket is consumable again within its window (TK-14) |
| Expired, never consumed | `consumed_xact` stays NULL (not indexed) |

**Consume rules (`emergency_v1_ticket_consume`, in order; it runs as `abeha_v1_ticket_owner` since Update 12, §2.6d-2f):**
1. If any ticket already has `consumed_xact = pg_current_xact_id()`, raise `second_ticket_in_transaction`. **Update 13:** if a follow-up is already marked in this transaction (`marked_xact = pg_current_xact_id()`), raise `followup_transaction_cannot_read` (§2.6d-2h). This is an explicit check, and the unique index also rejects it.
2. Then the Update 10 steps: lock by digest, check unconsumed, unexpired, purpose, record and session, then a conditional UPDATE that must hit exactly 1 row.
3. A second ticket can therefore never be consumed in the same top-level transaction. Scopes can never combine, and `K` is always 0 or 1 rows.

**Not relying on the transaction id alone:** each scope predicate requires `K` **and** the row-specific match to `K`'s clinician, request, patient (`K.patient_id`, cross-checked against the request row by `S_request` and the validator), record or approved categories (through the scoped request query `Rq`), and purpose. Session binding is enforced at consumption. A transaction holding ticket `K` can see only rows that match `K` exactly.

**Concurrency:**
- One ticket with many consumers: exactly one wins (row lock plus conditional update; TK-7).
- Different tickets in different transactions: distinct `xid8` values, so no false conflicts (OT-7).

**Connection reuse:** a new transaction on a reused pooled connection has a new top-level xid, so any earlier ticket's `consumed_xact` no longer matches and `K` is empty (OT-6, POOL-1).

#### 2.6d-2e Acyclic RLS dependency graph for the read chain (Update 12)

**The defect in Update 11.** The resolver was defined to return both the ticket and its request by querying `emergency_requests`, while the `emergency_requests` policies called the same resolver. That is a recursive policy dependency:
- written as an inline subquery, PostgreSQL rejects the query with `42P17` (infinite recursion detected in policy);
- hidden inside a function, the rewriter cannot see it, and it recurses at run time until `54001` (stack depth limit exceeded).

**Rule:** an edge `A → B` exists when a policy on `A` that applies to the querying role reads `B`, either inline or through a SECURITY INVOKER function. SECURITY DEFINER functions owned by the migration owner (the table owner) read tables with RLS bypassed, so they add no edge. (Verified live, Update 20: the tables are owned by `postgres`, which is not a superuser but is the owner and has `BYPASSRLS`; force-RLS is off on all nine tables.) The graph must have no cycle for either role.

**Edges for `abeha_v1_helper_owner`** (helper policies from §2.6d-2c, plus every applicable PUBLIC policy):

| Table or function | Reads (edges) | Source of the edge |
|---|---|---|
| `emergency_v1_read_tickets` | nothing | `T_cur` uses only the row's own values. No PUBLIC policy exists on this table. |
| `emergency_v1_current_ticket()` | `emergency_v1_read_tickets` | Resolver body (the only table it reads) |
| `doctors`, `hospital_staff` | nothing | PUBLIC policy uses `auth.uid()` only; helper restrictive is `false` |
| `patients` | resolver | `S_patient`. PUBLIC `patients_select` / `patients_update_own` use DEFINER functions only. |
| `users_profile`, `emergency_actor_permissions` | resolver | `S_actor`. PUBLIC policies use DEFINER functions only. |
| `emergency_requests` | resolver; `patients`, `doctors`, `hospital_staff` | `S_request` (resolver only). The three tables come from the inline subqueries of PUBLIC `emergency_requests_select` (004). |
| decisions, authorizations, renewals | resolver | `S_request_child`. No PUBLIC policy. (`emergency_request_attestations` is not in the graph: the helper owner cannot read it. Update 14.) |
| preferences, preference versions | resolver; `emergency_requests` | `S_patient_req` |
| `patient_emergency_summary_items` | resolver; `emergency_requests` | `S_summary` |
| `medical_records` | resolver; `emergency_requests` | `S_record`. PUBLIC `medical_records_select` (003) uses DEFINER functions only. |
| `emergency_access_audit`, `access_logs` (INSERT) | resolver; `emergency_requests` | `S_audit`, `S_log`. PUBLIC `access_logs_insert` uses DEFINER functions only. |

**The same graph by level (every edge points to a lower level, so there is no cycle):**

| Level | Nodes | May read only |
|---|---|---|
| 0 | `emergency_v1_read_tickets`, `doctors`, `hospital_staff` | nothing |
| 1 | `emergency_v1_current_ticket()` | level 0 (tickets) |
| 2 | `patients`, `users_profile`, `emergency_actor_permissions`, decisions, authorizations, renewals | level 1 |
| 3 | `emergency_requests` | levels 0 to 2 (resolver, `patients`, `doctors`, `hospital_staff`) |
| 4 | `medical_records`, summary items, preferences, preference versions, `emergency_access_audit`, `access_logs` | levels 1 and 3 |

**Edges for `abeha_v1_ticket_owner`:** its two tables, `emergency_v1_read_tickets` and `emergency_v1_ticket_followups` (§2.6d-2f, §2.6d-2h). The ticket table's policies use only the row's own values. The follow-up INSERT policy reads the ticket table (Update 14). Two nodes, one edge `emergency_v1_ticket_followups → emergency_v1_read_tickets`, no cycle. **Update 16:** the `ON CONFLICT` arbiter check and the `FOR SHARE` lock on one ticket row (kind `fail`) add no edge: neither reads another table, and no patient, request or record table is a node for this role.

**Update 13 additions for `abeha_v1_helper_owner` (still acyclic):**

| Level | Node | Reads only |
|---|---|---|
| 0 | `emergency_v1_ticket_followups` | nothing (the row's own `marked_xact`) |
| 1 | `emergency_v1_current_followup()` | level 0: `emergency_v1_ticket_followups` and `emergency_v1_read_tickets` |
| 4 | `emergency_access_audit` (INSERT) | additionally the follow-up resolver (level 1), through `S_audit_f` |

`emergency_v1_current_ticket()` is unchanged: it still reads only `emergency_v1_read_tickets`.

**Rules that keep it acyclic:**
- The resolver reads the ticket table only. The ticket table's policies never call the resolver or read any other table.
- No policy on `emergency_requests`, `patients`, `doctors` or `hospital_staff` may read `emergency_requests`.
- The scoped request query `Rq` may appear only in level-4 policies.
- A new PUBLIC policy, or a change to an existing one, on any table in the graph requires the graph to be re-derived before drafting (§1.4 item 10e, RG-8).
- One-ticket-per-transaction is unchanged: the unique partial index and the consume check (§2.6d-2d) still make `K` zero or one row.

#### 2.6d-2f Ticket-only boundary for pre-consumption access (Update 12)

**The defect in Update 11.** `T_pre` let `abeha_v1_helper_owner` read every active, unconsumed ticket. Any helper could therefore list other clinicians' pending tickets and their actor, session digest, request and record.

**Design: a dedicated ticket-only owner.** PostgreSQL RLS cannot see a function argument, so a policy cannot say "the row whose digest was supplied". The narrowing is done by moving pre-consumption access to a role that can run only its documented functions (one in Update 12, two since Update 13).

| | **`abeha_v1_ticket_owner`** (proposed; not created in this phase) |
|---|---|
| Purpose | Owns **only** `emergency_v1_ticket_consume` and, since Update 13, `emergency_v1_ticket_followup_mark` (§2.6d-2h) |
| Login | `NOLOGIN`; `NOINHERIT`; member of nothing; nobody is a member of it |
| Must not be | superuser, database / schema / table owner, `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, `REPLICATION` |
| Table privileges | `emergency_v1_read_tickets` only: `SELECT (ticket_id, token_digest, session_digest, purpose, record_id, expires_at, consumed_at, consumed_xact)` and `UPDATE (consumed_at, consumed_xact)`. **Update 13:** also `SELECT (actor_id, request_id, patient_id)` on the ticket table (to copy the scope into a follow-up row), and on `emergency_v1_ticket_followups`: `INSERT` and `SELECT (followup_id, marked_xact, ticket_id, kind, attempt_no)` (Update 16). `followup_id` and `marked_xact` serve `RETURNING` and the own-transaction check; `ticket_id`, `kind` and `attempt_no` are the columns of the constraint `emergency_v1_ticket_followups_attempt_key` named in `ON CONFLICT`, for which PostgreSQL requires SELECT privilege. The SELECT **policy** still admits only the row of the current transaction (§2.6d-2h), so these column privileges expose no earlier follow-up and no other clinician's row. No UPDATE, DELETE or TRUNCATE on either table beyond the ticket `UPDATE (consumed_at, consumed_xact)`. **Nothing** on any other table. |
| Function EXECUTE | `extensions.digest` only |
| Schema | `USAGE` on `public` and `extensions`; no `CREATE` |
| RLS on the ticket table (permissive and restrictive, both `TO abeha_v1_ticket_owner`) | SELECT `USING (T_pre OR T_cur OR T_follow)`; UPDATE `USING (T_pre OR T_lock) WITH CHECK (T_cur AND expires_at > now())`; INSERT, DELETE `false`. `T_pre` := `consumed_at IS NULL AND expires_at > now()`. `T_follow` (Updates 13 and 14, §2.6d-2h) := `(consumed_at IS NOT NULL AND consumed_at > now() - interval '60 seconds') OR (consumed_at IS NULL AND expires_at > now() - interval '60 seconds')`. `T_lock` (Update 15) := `consumed_at IS NULL AND expires_at > now() - interval '60 seconds'`; it exists only so the `fail` mark can take `FOR SHARE` on an unconsumed ticket. The `WITH CHECK` still allows exactly one real update: consuming an **unexpired** ticket in the current transaction. The follow-up table's policies for this role are in §2.6d-2h. |
| Who may call its functions | `abeha_v1_fn_owner` only. Not the reader, not `abeha_v1_helper_owner`, not PUBLIC, anon, authenticated or service_role. |

**The consume function and (Update 13) the follow-up mark function are the only code that runs as this role.** The consume function's fixed behaviour:
- its only pre-consumption query selects by exact equality `token_digest = <digest of the supplied token>` (a unique column), so it reads at most one pending row;
- the second-ticket check reads only rows with `consumed_xact = pg_current_xact_id()`;
- it returns **only** `ticket_id`;
- every rejection (unknown token, expired, already consumed, wrong session, wrong purpose or record) raises the **same** generic error `ticket_rejected`, with no ticket metadata in the message, detail or hint. `second_ticket_in_transaction` stays distinct; it reveals nothing about another ticket.
- no dynamic SQL; `SET search_path = public, pg_temp`; `extensions.digest` is schema-qualified.

**Locks taken by this role (Update 16).** The only row locks the ticket owner ever takes are on the ticket table:
- the consume function locks the one ticket matched by the supplied token (`FOR UPDATE`, §2.6d-2b);
- the mark function, for `kind = fail` only, takes `FOR SHARE` on the one ticket matched by the supplied token. This serializes failure marking with a ticket-consumption transaction that is still in flight (§2.6d-2h);
- the `send_result` branch takes no row lock;
- the role has no privilege on any patient, request, record or credential table, so it cannot lock any such row.

**What the helper owner can see of tickets:** only the row consumed in its own transaction (`T_cur`), and only the columns in §2.6d-2. It cannot read `token_digest` or `session_digest` of any ticket, and it sees no pending ticket at all (TV-1, TV-2, TV-5).

**Stated limitation (Update 15): the "no enumeration" guarantee is a function boundary, not an RLS guarantee.**
- The ticket owner's SELECT policy on the **ticket table** admits every ticket inside its window. RLS cannot restrict it to "the supplied digest".
- What prevents enumeration is that only two fixed functions ever run as this role, each reads the ticket table only by exact equality on `token_digest`, and nobody can become the role (NOLOGIN, no members).
- On the **follow-up table** the guarantee **is** enforced by RLS: the role can read only the row of its own transaction.
- TV-4, FR-2, FR-10 and AN-8 test both halves. A reviewer of the two function bodies in 7M.6 must confirm the equality lookups.

**This role is not broadly privileged:** it cannot read patients, requests, records, credentials or audit rows, and it owns two functions (one before Update 13). Tests TV-3, FU-12 and RS-14 hold it to that.

**Open item O-12-1: resolved in Update 13.** `emergency_v1_read_fail` and `emergency_v1_read_send_result` run in separate short transactions in which no ticket is consumed, so `K` is empty and `S_audit` could not pass. The audit-only follow-up scope in §2.6d-2h closes this gap.

#### 2.6d-2g Function privilege matrix (Update 12; the single source for §2.6d-2, §4.8 and §5)

**Logic functions and the resolver.** All are owned by the migration owner, all are SECURITY INVOKER, and all have `SET search_path = public, pg_temp` (with `extensions.digest` schema-qualified). EXECUTE is revoked from PUBLIC, anon and authenticated on every one of them.

| Function | Volatility; created in | `abeha_v1_reader` | `abeha_v1_fn_owner` | `abeha_v1_helper_owner` | `service_role` | `anon` | `authenticated` | PUBLIC | Function owner (implicit) |
|---|---|---|---|---|---|---|---|---|---|
| `emergency_scope_digest(...)` | IMMUTABLE STRICT; 010 | No | No | **Yes** (granted in 7M.6) | **Yes** (granted in 010) | No | No | No | Yes |
| `emergency_record_types_distinct(record_type[])` | IMMUTABLE; 010 | No | No | No | **Yes** (granted in 010) | No | No | No | Yes |
| `emergency_scope_is_valid(uuid)` | VOLATILE; 010 | No | No | **Yes** (granted in 7M.6) | No | No | No | No | Yes |
| `emergency_current_preference_version(uuid)` | VOLATILE; 010 | No | No | **Yes** (granted in 7M.6) | No | No | No | No | Yes |
| `emergency_v1_current_ticket()` | STABLE; 7M.6 | No | No | **Yes** (granted in 7M.6) | No | No | No | No | Yes |
| `emergency_v1_current_followup()` (Update 13) | STABLE; 7M.6 | No | No | **Yes** (granted in 7M.6) | No | No | No | No | Yes |

`abeha_v1_ticket_owner` has EXECUTE on none of these.

**Why each grant exists (this resolves the earlier service_role-only versus helper_owner-only conflict):**
- **`service_role` on the two IMMUTABLE functions.** A CHECK constraint (`ck_dp1_categories_distinct`) and the INVOKER trigger `trg_dp1_scope_digest_set` evaluate them as the role that writes `emergency_requests`. `service_role` holds the existing direct write policies on that table (004), so without these grants a permitted direct write would fail. Both functions are pure: they read no table.
- **`service_role` not on the validator or the preference-version function.** The 7M.5 / 7M.6 service RPCs are SECURITY DEFINER and owned by the migration owner, so they call these as the owner. A direct `service_role` call, or a direct `service_role` insert into the decision or authorization tables (whose bind triggers call the preference-version function), fails with `42501`. That is intended: those rows may be written only through the RPCs.
- **`abeha_v1_helper_owner`.** The reader chain runs the validator, the preference-version function, the digest and the resolver as the helper owner. It never writes `emergency_requests`, so it does not need `emergency_record_types_distinct`.
- **Function owner.** The migration owner executes all of them implicitly: in the service RPCs, in triggers fired inside those RPCs, and in migrations.

**Chain functions (for completeness; unchanged except for the consume owner):**

| Function | Owner; security | EXECUTE granted to |
|---|---|---|
| Six entry points (`emergency_v1_read_begin`, `_finish`, `_fail`, `_send_result`, `emergency_grant_summary`, `emergency_grant_list_records`) | `abeha_v1_fn_owner`; DEFINER | `abeha_v1_reader` only |
| `emergency_v1_ticket_consume` | `abeha_v1_ticket_owner`; DEFINER | `abeha_v1_fn_owner` only |
| `emergency_v1_ticket_followup_mark` (Update 13) | `abeha_v1_ticket_owner`; DEFINER | `abeha_v1_fn_owner` only |
| Other helpers (`_validate_and_lock`, `_descriptor_for`, `_audit_write`, `_summary_for`, `_list_for`, `_send_result_write`) | `abeha_v1_helper_owner`; DEFINER | `abeha_v1_fn_owner` only |
| `emergency_v1_issue_read_ticket` | migration owner; DEFINER | `authenticated` only |
| Set F (functions used by PUBLIC policies) | unchanged | Existing grants unchanged. **Update 20:** plus EXECUTE to `abeha_v1_helper_owner` on the five `public` functions (required, §2.6d-2c). `auth.uid()` is already executable through PUBLIC. |

#### 2.6d-2h Audit-only follow-up scope (Update 13; resolves O-12-1)

**Problem.** Two entry points run in their own short transaction, outside the read transaction:
- `emergency_v1_read_fail`: the read transaction was rolled back or lost (§2.6d-3). The rollback also undid the consumption, so the ticket is unconsumed again.
- `emergency_v1_read_send_result`: the read transaction committed (§2.6d-5). The ticket is consumed, but under an earlier transaction id.

In both, `K` is empty, so the helper owner sees nothing and `S_audit` fails. The failure and send-result audit rows required by §2.6d-3 and §2.6d-5 could not be written.

**Principle (reworded in Update 16).** A follow-up transaction may insert **its own audit event and nothing else**. It never re-authorizes access and never runs the validator. Its two steps have different, narrow powers:
- **Ticket-owner step (`emergency_v1_ticket_followup_mark`).** It reads the one ticket matched by the supplied token. For `kind = fail` it takes a `FOR SHARE` lock on exactly that ticket row, which serializes failure marking with a ticket-consumption transaction that is still in flight. For `kind = send_result` it takes no row lock. It then inserts one follow-up row.
- **Helper-owner step (the audit write).** It can read its own follow-up row and insert the audit event. It cannot read or lock the ticket table, patient data, request data, records, preferences or credentials.
- **No clinical-record or patient-data row is locked** by any part of a follow-up. The only row lock is the one ticket row above.

**New table `emergency_v1_ticket_followups` (7M.6, not 010; RLS on; no browser policy):**

| Column | Notes |
|---|---|
| `followup_id` | uuid, primary key |
| `ticket_id` | references the ticket; removed with it by the 24 h sweep |
| `kind` | `fail` or `send_result` |
| `attempt_no` | 1 to 3 for `fail`; exactly 1 for `send_result` (CHECK) |
| `actor_id`, `request_id`, `patient_id`, `record_id`, `purpose` | Copied from the ticket by the mark function. **No digest column.** |
| `marked_at` | `now()` |
| `marked_xact` | `xid8`, NOT NULL, `pg_current_xact_id()` at insertion |

Database guarantees:
- **Unique index on `marked_xact`:** at most one follow-up per top-level transaction.
- **Unique `(ticket_id, kind, attempt_no)`:** at most one `send_result` and three `fail` follow-ups per ticket, and exactly one winner when several callers race for the same attempt.

**Table privileges and RLS on `emergency_v1_ticket_followups` (completed in Update 14).** RLS is enabled. No role in this design is the table's owner or has `BYPASSRLS`.

| Role | Table privileges | Policies (each as a permissive **and** a restrictive policy, `TO` that role only) |
|---|---|---|
| `abeha_v1_ticket_owner` | `INSERT`; `SELECT (followup_id, marked_xact, ticket_id, kind, attempt_no)` (Update 16) | **SELECT** `USING (marked_xact = pg_current_xact_id())`, unchanged. **INSERT** `WITH CHECK (FI)`, defined below. **UPDATE, DELETE:** no privilege, and restrictive `false`. |
| `abeha_v1_helper_owner` | `SELECT` of the columns in §2.6d-2; no write | **SELECT** `USING (marked_xact = pg_current_xact_id())`. INSERT, UPDATE, DELETE: restrictive `false`. |
| `abeha_v1_reader`, `abeha_v1_fn_owner` | none | none |
| PUBLIC, `anon`, `authenticated`, **`service_role`** | none: `REVOKE ALL` on both ticket tables, including from `service_role` | none. (`service_role` has `BYPASSRLS` in Supabase, so it is kept out by the absence of any table privilege, not by a policy. The "GRANT ALL TO service_role" rule of 010 does **not** apply to the two 7M.6 ticket tables.) |

**INSERT check `FI` for the ticket owner** (uses only the new row's values and one lookup of its own ticket):
- `marked_xact = pg_current_xact_id()`; and
- a ticket row exists with `ticket_id` equal to the new row's, **and** the same `actor_id`, `request_id`, `patient_id`, `record_id` and `purpose` as the new row (so the copied scope cannot differ from the ticket); and
- that ticket is in the state required by the new row's `kind`:
  - `fail`: `consumed_at IS NULL` and `now() < expires_at + interval '60 seconds'`;
  - `send_result`: `consumed_at IS NOT NULL` and `consumed_at > now() - interval '60 seconds'`.

**What the ticket owner can and cannot see of follow-ups:**
- It can read **only** the follow-up inserted in its own transaction. Of that row it may read `followup_id` and `marked_xact` (for `RETURNING followup_id` and the consume function's "already marked in this transaction" check) and `ticket_id`, `kind` and `attempt_no` (the arbiter columns that `ON CONFLICT` requires SELECT privilege on; Update 16).
- **Column privilege is not row visibility.** The privilege on the three arbiter columns lets the statement run. Which rows can be read is decided by the SELECT policy, which admits only `marked_xact = pg_current_xact_id()`. A row committed by an earlier transaction, for the same ticket or any other, is never returned to this role (AN-12).
- It can never list another clinician's follow-ups, an earlier follow-up of the same ticket, or any scope column.
- PostgreSQL RLS cannot see a function argument, so no policy can name "the supplied ticket". The binding to the supplied ticket is therefore made by `FI` (the row must match one in-window ticket exactly) together with the mark function's lookup by exact digest.

**How `attempt_no` is determined (rewritten in Update 15; no read of other follow-up rows).**

- **Language and shape:** `emergency_v1_ticket_followup_mark` is `LANGUAGE plpgsql`. It allocates the number with a bounded `FOR` loop. It contains **no `EXCEPTION` block** and no dynamic SQL.
- **The named constraint (frozen in Update 17):** `UNIQUE (ticket_id, kind, attempt_no)` is declared as a table constraint named `emergency_v1_ticket_followups_attempt_key`. This is the canonical name. The insert names it as its only arbiter.
- **Control flow:**
  1. The maximum is 1 for `send_result` and 3 for `fail`.
  2. For `n` from 1 to the maximum: run `INSERT … VALUES (…, n, …) ON CONFLICT ON CONSTRAINT emergency_v1_ticket_followups_attempt_key DO NOTHING RETURNING followup_id`.
  3. If a row is returned, the insert happened: return that `followup_id`. The number is the **lowest free** attempt number for that ticket and kind.
  4. If no row is returned, attempt `n` is already taken by a committed row: continue with `n + 1`.
  5. If the loop ends without a row, every number is taken: return the internal result `attempts_exhausted` (retry exhaustion; Update 17). Nothing is raised, so the transaction stays usable.
- **Why not an exception block.** A `WHEN unique_violation` handler would also catch a violation of the primary key or of the unique index on `marked_xact`, unless it compared the constraint name every time. The `ON CONFLICT` form treats **only** the named constraint as "taken". Nothing is caught, so nothing unrelated can be retried or hidden. It also avoids a subtransaction per try.
- **Errors that propagate unchanged** (never retried, never turned into "taken"):
  - a unique violation on `marked_xact` (a second follow-up in the transaction) or on the primary key (`23505`);
  - an RLS violation of the INSERT policy `FI` and any permission error (`42501`). **PostgreSQL checks the RLS `WITH CHECK` before ordinary constraints (Update 17).** So a row whose `ticket_id` matches no visible ticket, or whose `kind` does not satisfy `FI`, is refused here and never reaches a foreign-key or CHECK constraint;
  - a CHECK violation (`23514`), reachable only by a row that passes `FI`, for example `attempt_no` = 4 for a valid ticket and kind;
  - a foreign-key violation (`23503`). It is a backstop only: through the ticket owner's insert path `FI` always refuses an unknown `ticket_id` first, so this error is not reached there (it is tested in isolation, AN-5e);
  - a lock timeout (`55P03`) or statement timeout while waiting.
  The entry point lets them abort the follow-up transaction. The server logs the failure with `ticket_id` only; no follow-up and no audit row is written.
- **A second follow-up in the same transaction** is found by an explicit check before the loop, which reads only rows with `marked_xact = pg_current_xact_id()` (the only rows the role can see), and raises `second_followup_in_transaction`. The unique index on `marked_xact` remains the backstop.
- **No enumeration.** The function never reads another transaction's follow-up row. `ON CONFLICT DO NOTHING` detects the conflict inside the index, without returning the conflicting row to the function.
- **Isolation level.** The function requires READ COMMITTED (the runner's level) and raises otherwise, because the wait-then-decide behaviour below is defined for READ COMMITTED.
- **Privileges this statement needs (Update 16; not conditional):** `INSERT` on the table, and SELECT privilege on `followup_id` (for `RETURNING`) and on `ticket_id`, `kind` and `attempt_no` (the columns of the named arbiter constraint). These are granted to the ticket owner above. They do not widen what it can read, because its SELECT policy still admits only its own transaction's row.
- **To confirm on the disposable copy before drafting (§1.4 item 10g):** that the insert works with exactly these privileges, and that a conflicting row hidden by the SELECT policy makes the insert do nothing, with no RLS error. **Confirmed on 17 Nov 2026 (Update 22, §1.4 item 10g): the hidden-row behaviour matches, so the fallback below is not needed.** If a later re-run differs, drafting stops. The only alternative on record is a sub-block per try whose handler catches `unique_violation` **only** when the reported constraint name equals `emergency_v1_ticket_followups_attempt_key` and re-raises everything else; it needs owner review before use.

**Concurrent attempts (READ COMMITTED):**
- Two transactions try the same `(ticket_id, kind, attempt_no)`. The second insert finds the first's uncommitted index entry and **waits** for that transaction to end.
  - If the first **commits**, the second's insert does nothing and returns no row. The second moves to the next number (`fail`) or reaches exhaustion and is rejected (`send_result`, maximum 1).
  - If the first **rolls back**, the second's insert proceeds and takes that number.
- A rolled-back mark therefore **leaves its attempt number available**, and a waiter only moves past a number after a commit. So each number has exactly one committed winner, no committed row skips a number, and at most 1 `send_result` and 3 `fail` rows can ever exist per ticket.
- The wait is bounded by `lock_timeout` (2 s). A timeout is an error, not a silent success.
- Different tickets never contend: their keys differ.

**Mark function `emergency_v1_ticket_followup_mark(token, session_id, kind)`.** Owner `abeha_v1_ticket_owner`, SECURITY DEFINER, `SET search_path = public, pg_temp`, EXECUTE to `abeha_v1_fn_owner` only. Rules, in order:
1. If a ticket is consumed in this transaction, raise `followup_not_allowed_in_read_transaction`. A second follow-up in the same transaction is rejected by the unique index on `marked_xact` and reported as `second_followup_in_transaction`.
2. Find the ticket by exact equality on `token_digest` (the digest of the supplied token). **Update 15:** for `fail`, the same query requires `consumed_at IS NULL` and takes `FOR SHARE` on the row. If a transaction that consumed the ticket is still in flight, the mark waits for it (within `lock_timeout`), and then sees the row as consumed (no row returned, so rejected) or, if that transaction rolled back, as unconsumed. For `send_result` no lock is needed: a committed consumption never changes.
3. Require `session_digest` to equal the digest of the supplied `session_id`.
4. Require the ticket to be in the state its kind needs (Update 14; the same rule is enforced by the INSERT policy `FI`):
   - `fail`: the ticket is **unconsumed** (`consumed_at IS NULL`), and `now()` is before `expires_at` + 60 s;
   - `send_result`: the ticket is **consumed** (by a committed read), and `consumed_at` is within the previous 60 s.
5. Insert one follow-up row with the scope copied from the ticket and `marked_xact = pg_current_xact_id()`. `attempt_no` is allocated by the `ON CONFLICT` loop above; the function never reads another transaction's follow-up row.
6. Return one **internal result** and, when it is `marked`, the `followup_id` (Update 17, below). The function no longer raises `ticket_rejected`; it returns `rejected`. Errors still propagate as errors.

**Internal results of the mark function (Update 17).** They are returned to the entry point and by it to the runner, which is the trusted server. They never reach a browser.

| Result | Returned when | Possible for | What it tells the server |
|---|---|---|---|
| `marked` | The follow-up row was inserted | `fail`, `send_result` | The audit event can now be written. **It says nothing else:** it does not mean the read was authorized, that content was retrieved, or that anything was delivered (Update 19). |
| `consumed_by_committed_read` | Kind `fail`: token and session are correct, and after the `FOR SHARE` wait the ticket is seen as consumed by a committed transaction, inside its 60 s window | `fail` only | The read **did** commit. No failure event may be written. |
| `attempts_exhausted` | Token, session and ticket state are correct for the kind, but every attempt number is already committed (three `fail`, or one `send_result`) | `fail`, `send_result` | For `fail`: the ticket is **unconsumed**, so the read did **not** commit. For `send_result`: a send result is already recorded. |
| `rejected` | Anything else: unknown token, wrong session, wrong kind value, outside the window, `send_result` for an unconsumed ticket | `fail`, `send_result` | Nothing. No conclusion may be drawn about the ticket. |

- **Order of checks (so no state leaks):** the function first matches the token digest and the session digest. If either fails, the result is `rejected`, whatever the ticket's state. `consumed_by_committed_read` and `attempts_exhausted` are therefore returned only to a caller that already holds the correct token **and** session.
- **How `consumed_by_committed_read` is decided:** for `fail`, the locking lookup (rule 2) returns no row. The function then looks the ticket up once more by the same digest, without a lock. If it finds the ticket consumed, the result is `consumed_by_committed_read`; if it finds nothing (unknown, or outside the 60 s visibility of `T_follow`), the result is `rejected`.
- **All four results are server-side control flow only (Update 19).** `marked`, `consumed_by_committed_read`, `attempts_exhausted` and `rejected` are equally private.
  - **No result decides the client response.** The client-facing response is fixed by the path that led to the follow-up (§2.6d-3, §2.6d-5) before the follow-up is called. The follow-up's result never changes it and never makes it distinguishable. This includes `marked`.
  - **Never browser-visible:** no internal result name, token value, ticket identifier or ticket metadata is returned to the browser or placed in a response body, header, cookie, URL or client bundle.
  - **Connected client:** on every failure path it gets the same generic client-facing failure response, whatever the internal result.
  - **Disconnected client:** no HTTP response can be delivered. Nothing is "returned"; the follow-up still runs for audit.
  - **Server log:** as already defined, it may hold `ticket_id` and the result name only.
- The consume function is not changed: it still raises the single generic `ticket_rejected` (§2.6d-2f).

Marking a follow-up never consumes, extends or changes the ticket. The Update 10 rule stands: a ticket whose consumption was rolled back is still consumable within its original 30 s.

**Follow-up resolver `emergency_v1_current_followup()`.** SECURITY INVOKER, STABLE, owned by the migration owner, fixed `search_path`, EXECUTE to `abeha_v1_helper_owner` only (§2.6d-2g).
- `F` := the one row of `emergency_v1_ticket_followups` with `marked_xact = pg_current_xact_id()`.
- It returns `followup_id`, `kind`, `actor_id`, `request_id`, `patient_id`, `record_id`, `purpose`.
- It raises if more than one row matches, or if a ticket is also consumed in this transaction (it reads the ticket table for that check only). It reads no other table.

**The only predicate with a follow-up branch:**
- `S_audit_f(a, p, rid, event, outcome)` := `a = F.actor_id AND p = F.patient_id AND rid = F.request_id` AND the event belongs to the follow-up's kind:
  - `F.kind = 'fail'`: `event` is one of `record_read_failed`, `record_read_client_cancelled`, `record_read_storage_timeout`, `record_read_connection_lost`, and `outcome = 'info'`;
  - `F.kind = 'send_result'`: (`event = 'response_send_completed'` and `outcome = 'success'`) or (`event = 'response_send_failed'` and `outcome = 'info'`).
- These two lists are closed and complete (Update 14, §4.7). `record_authorized_prepared`, `summary_authorized_prepared` and the legacy `record_delivered` are in neither list, so a follow-up can never record an authorization.
- `S_log`, `S_request`, `S_patient`, `S_record`, `S_summary` and every other predicate have **no** follow-up branch. In a follow-up transaction they are FALSE, because `K` is empty.

**What a follow-up transaction can do, as `abeha_v1_helper_owner`:**

| Object | Access |
|---|---|
| `emergency_access_audit` | INSERT of rows passing `S_audit_f` |
| `emergency_v1_ticket_followups` | SELECT of its own row (`marked_xact` = this transaction) |
| `emergency_v1_read_tickets`, `emergency_requests`, `patients`, `medical_records`, summary items, preferences, `users_profile`, `emergency_actor_permissions`, decisions, authorizations, renewals, `access_logs` | **Nothing**: 0 rows on SELECT, no lock, INSERT rejected |
| `emergency_request_attestations` | **No privilege at all** (`42501`), in every kind of transaction (Update 14) |

**Read scope and follow-up scope never combine:**
- the consume function rejects a transaction that already marked a follow-up (§2.6d-2d rule 1);
- the mark function rejects a transaction that already consumed a ticket (rule 1 above);
- both run as the ticket owner, the only role that can create either state;
- the follow-up resolver raises if it ever finds both (defence-in-depth).

**Execution chain for a follow-up:** reader → `emergency_v1_read_fail` or `_send_result` (as `abeha_v1_fn_owner`) → `emergency_v1_ticket_followup_mark` (as `abeha_v1_ticket_owner`) → `emergency_v1_audit_write` or `_send_result_write` (as `abeha_v1_helper_owner`). The helper takes the actor, patient and request only from `F`.

**Which follow-up applies (Update 14).** The two kinds are exclusive, because a ticket is either unconsumed or consumed:

| Situation | Ticket state | Follow-up | Event written |
|---|---|---|---|
| The read transaction rolled back (error, timeout, cancellation, storage failure, lost connection) | Unconsumed (the consumption was undone) | `fail` | One of the four `record_read_*` failure events |
| The read transaction committed and the response was sent | Consumed | `send_result` | `response_send_completed` |
| The read transaction committed and the send failed (for example the client disconnected) | Consumed | `send_result` | `response_send_failed` |
| A `fail` is attempted for a consumed ticket | Consumed | Result `consumed_by_committed_read` (Update 17) | None: a committed read can never get a contradictory failure event |
| A `send_result` is attempted for an unconsumed ticket | Unconsumed | Result `rejected` | None |
| A fourth `fail` is attempted for an unconsumed ticket (Update 17) | Unconsumed | Result `attempts_exhausted` | None. The three earlier failure events stand. |
| Unknown token, wrong session, or outside the window | Any | Result `rejected`; no ticket metadata | None in the database; server log with `ticket_id` only |

- **Inside** a read transaction neither kind can be written: the mark function refuses a transaction that consumed a ticket, and `S_audit` accepts only read-transaction events.
- **Earlier failure, later success.** A ticket whose first read rolled back may have a `fail` follow-up and, after a successful retry within its window, a `send_result` follow-up. They describe different attempts and do not contradict each other.
- **Ambiguous commit (corrected in Updates 15 and 17).** If the connection is lost while `COMMIT` is in flight, the server does not know whether the read committed. It sends **nothing** (§2.6d-5). It then calls `emergency_v1_read_fail`. Because the `fail` mark takes `FOR SHARE` on the ticket, it waits for a commit that is still in progress. The server then acts on the **result**, never on a bare rejection:

  | Result of the `fail` mark | Meaning | Server action |
  |---|---|---|
  | `marked` | The read did not commit | The failure event is written. Done. |
  | `consumed_by_committed_read` | The read committed | Call `emergency_v1_read_send_result` to record `response_send_failed`. **This is the only result that starts this recovery.** |
  | `attempts_exhausted` | The read did not commit, and three failure events already exist for this ticket | No fourth failure event and **no** `send_result` call. The server writes a structured log entry (`ticket_id`, result) and increments an operational counter. Nothing was authorized or sent, and the three earlier events already record failed reads of this ticket. |
  | `rejected`, or a transient error such as a lock timeout | Unknown: no conclusion about the ticket | **This result alone never triggers `send_result`.** On the initial call it triggers the single permitted retry of `emergency_v1_read_fail`. The retry's own result is then handled by this same table (Update 18, below). |

  So a read that committed can never also get a failure event, and a `send_result` is never written for a read that did not commit.

- **Initial call and the one retry (Update 18).** The table above is applied to **each** of the two possible calls of `emergency_v1_read_fail`. This holds for every failure path of §2.6d-3, not only the ambiguous commit.

  | Step | Result | Server action | Then |
  |---|---|---|---|
  | Initial call | `marked` | Write the corresponding failure audit event | Stop |
  | Initial call | `consumed_by_committed_read` | Call `emergency_v1_read_send_result` to record `response_send_failed` | Stop |
  | Initial call | `attempts_exhausted` | No database event. Structured log entry and operational counter. | Stop |
  | Initial call | `rejected`, or a transient error such as a lock timeout | No `send_result` on this result. Log it. | Make the **one** retry |
  | Retry | `marked` | Write the corresponding failure audit event | Stop |
  | Retry | `consumed_by_committed_read` | Call `emergency_v1_read_send_result` to record `response_send_failed`. **The recovery is required here, exactly as on the initial call.** | Stop |
  | Retry | `attempts_exhausted` | No database event. Structured log entry and operational counter. | Stop |
  | Retry | `rejected`, or an error again | No `send_result`. Keep only the server-side log entry. | Stop. **No second retry.** |

  - **What "never a `send_result`" means.** A `rejected` result or a transient error is never, by itself, a reason to call `send_result`. It does not forbid the recovery when a later call explicitly returns `consumed_by_committed_read`.
  - **Retry count and delay.** There is exactly one retry, after a short delay. This blueprint fixes no number for the delay; it is an implementation setting for 7M.6 and must leave the retry inside the follow-up windows already defined (§2.6d-2h).
  - **The recovery call itself.** `emergency_v1_read_send_result` is subject to its own rules: the 60 s window and one `send_result` per ticket. If its result is not `marked`, no send-result event is written and the server keeps a log entry only. It is not retried by this flow. Its result, like every other, never changes the client response.
  - **Why a failure event and a send-result event can never both exist for one committed read.** A failure event needs a `marked` result of kind `fail`, which requires the ticket to be unconsumed under the `FOR SHARE` lock. A send-result event needs a consumed ticket. Once a read has committed, its ticket is consumed for good, so no later `fail` call can be `marked`.
  - **Known and accepted duplicate.** If the initial call did write its failure event but its reply was lost (the server saw an error), the retry may be `marked` again with the next attempt number. Two failure events then describe the same failed read. This never contradicts an authorization, and it stays inside the three-attempt limit (MS-15).
- **When all three `fail` attempts are used (Update 17).** The limit of three stays. A further failed read of the same ticket is not recorded in the database; it is recorded in the server log and counter. This can only happen for one ticket inside its 30 s life plus the 60 s follow-up window, and each new read normally uses a new ticket. Raising the limit would be an owner decision; none is requested here.

**Rollback and connection reuse:** a rolled-back follow-up leaves no row, so the attempt can be repeated. A later transaction on the same connection has a new transaction id, so `F` is empty.

**Not covered, by design:** if the result is `rejected` (unknown token, wrong session, outside the window), there is no follow-up and no database audit row for that call. The server records the event in its structured log with `ticket_id` only, as in §2.6d-2b item 8.

**The 60-second `send_result` window (Update 17).**
- **What the window is.** A `send_result` follow-up is accepted only while `consumed_at > now() - 60 s`. `consumed_at` is set with `now()`, which in PostgreSQL is the **start time of the read transaction**, not its commit time. The read transaction may itself run for up to 15 s (§2.6d-1). So the time available **after commit** is between about 45 s and 60 s.
- **No send deadline exists.** This blueprint defines no maximum duration for the post-commit send. The response is fully prepared in memory before commit (§2.6c step 7, 25 MB cap), so a send is normally short, but a slow client can make it longer. **No timeout is claimed, and none is invented here.**
- **Consequence of a late result.** If the server learns the send result after the window has closed, the mark returns `rejected` and **no** `response_send_completed` or `response_send_failed` row is written. That is accepted as best-effort audit behaviour (§2.6d-5 already calls this event best effort):
  - the `record_authorized_prepared` row stands and is unaffected;
  - the server writes a structured log entry with `ticket_id`, the send result it observed, and "outside follow-up window";
  - the window is **not** extended and the event is not written by any other path.
- **How a missing send-result event must be read.** Its absence means "send result not recorded". It never means "sent" and never means "not sent". Reports and the UI must show it as unknown (SW-3).
- **Optional later hardening, not adopted:** a server-side send deadline shorter than the remaining window would make a late result impossible. It would be a new timeout and a behaviour change for slow clients, so it needs an owner decision (listed under G-TX).

#### 2.6d-2b Binding the authenticated clinician to the direct PostgreSQL transaction (Update 9, hardened in Update 10)

**Problem:**
- A direct PostgreSQL connection as `abeha_v1_reader` carries **no** Supabase identity. `auth.uid()` reads the `request.jwt.claims` setting, which on a direct connection is empty **or settable by the caller**.
- An `actor_id` parameter would let any holder of the reader credential act as any clinician.
- Pooled connections could carry state from a previous request.

**Hardened design (Update 10):**

1. **Authenticate (server).** The Next.js route uses the existing pattern (design §9.1): `supabase.auth.getUser()` verifies the user with the auth server, and `supabase.auth.getClaims()` returns the verified access-token claims.
   - **The session claim used is exactly `session_id`**, the claim already used by ABEHA's OTP session binding (`services/emergency/demo-otp.ts`, `getSessionId()`: `claims.session_id`, a string of ≥ 8 characters, on `@supabase/auth-js` 2.113.0, verified in Phase 7K).
   - **No claim is invented.** If `session_id` is absent or malformed, the request fails closed (401).
   - Live verification (§1.4 item 10c) confirms that local Supabase access tokens carry `session_id` and that it matches `auth.sessions.id`.
2. **Generate the token (server).** `crypto.randomBytes(32)` (Node CSPRNG), **256 bits**, encoded as base64url. It exists only in server memory for this request.
3. **Register the ticket under the user's own JWT** (server → PostgREST with the user's access token, never from the browser): `emergency_v1_issue_read_ticket(token_digest text, request_id uuid, record_id uuid, purpose text)`.
   - **Only the digest is sent:** `token_digest` = lower-hex SHA-256 of the token. The **plaintext never transits PostgREST** and is **never persisted**. SHA-256 of a 256-bit uniformly random value is a secure digest; a key is not required for preimage resistance, and none is held by the database.
   - The issuer is `SECURITY DEFINER`, owned by the migration owner (the existing authenticated-RPC pattern), executable **only** by `authenticated`.
   - It derives identity from the **verified** PostgREST context only: `actor_id = auth.uid()` (NOT NULL); `session_digest` = SHA-256 of `auth.jwt() ->> 'session_id'`, which must be present and non-empty, otherwise the issuer denies.
   - Checks: `auth.uid() = request.requester_id`; request is `dual-pathway-v1`; `purpose` ∈ {`record`, `summary`, `list`}; `record_id` is NOT NULL iff `purpose = 'record'`; `token_digest` matches `^[0-9a-f]{64}$`; at most **5 unconsumed, unexpired tickets per actor** (anti-flooding).
   - It inserts `emergency_v1_read_tickets(ticket_id uuid PK, token_digest text UNIQUE NOT NULL, actor_id, session_digest, request_id, patient_id (Update 12: copied from the request by the issuer), record_id, purpose, issued_at, expires_at = now() + 30 s, consumed_at NULL, consumed_xact xid8 NULL)` and returns **only `ticket_id`** (never anything usable on its own).
   - The ticket **grants nothing**; all checks repeat in the read transaction.
   - A browser that calls the issuer directly with its own JWT can only register a digest for **its own** identity, and cannot use it (no reader connection). It never obtains a token from the database.
4. **Consume (direct read transaction).** The runner calls `emergency_v1_read_begin(token, session_id, purpose, record_id)`. `E` passes the values to `emergency_v1_ticket_consume`, which runs as `abeha_v1_ticket_owner` (Update 12, §2.6d-2f; before Update 12 it ran as `abeha_v1_helper_owner`):
   - computes `digest = encode(extensions.digest(token, 'sha256'), 'hex')`;
   - `SELECT … FOR UPDATE` the row `WHERE token_digest = digest`;
   - requires `consumed_at IS NULL`, `expires_at > now()`, purpose and `record_id` equal, and `session_digest = SHA-256(session_id passed by the server)`. The server passes the `session_id` it just verified, which must equal the issuing session.
   - `UPDATE … SET consumed_at = now(), consumed_xact = pg_current_xact_id() WHERE ticket_id = … AND consumed_at IS NULL`, requiring exactly **1 row**;
   - returns `ticket_id`. All later helpers in the transaction take identity (`actor_id`), target (`request_id`, `record_id`) and patient **only** from that ticket row, via `consumed_xact = pg_current_xact_id()`.
5. **Exactly-once:** the row lock plus the conditional UPDATE serialize concurrent consumers.
   - The first commits the consumption.
   - Any concurrent consumer waits on the lock (within `lock_timeout`), re-reads `consumed_at IS NOT NULL`, and is denied.
   - A consumption in a transaction that later rolls back is undone, so the ticket is reusable within its 30 s window. This is intended: no content was released. The rollback is audited in a separate transaction (§2.6d-3).
6. **`finish`, `fail`, `send_result`, `summary`, `list`** accept the same token. `finish`, `summary` and `list` require the ticket **consumed in the current transaction**. `fail` and `send_result` run in separate short transactions under the **audit-only follow-up scope** (Update 13, §2.6d-2h): they can write their own audit event and **never** re-authorize access or read patient data.
7. **Identity cannot be changed through session settings:**
   - no function in the chain reads any GUC for identity, target or scope;
   - RLS scope uses `pg_current_xact_id()` and ticket rows, not settings;
   - the reader has no privilege to write tickets or call the issuer;
   - setting `request.jwt.claims`, `role`, `session_authorization` (not permitted for a non-superuser anyway), or any `abeha.*` value has no effect (IB-6, TK-12).
8. **Never exposed:**
   - The token lives only in the route handler's memory. It is not placed in responses, headers, cookies, URLs, client bundles, error messages or logs.
   - Request logging for these routes redacts arguments; structured logs record `ticket_id` only.
   - Tests IB-8 and TK-13 check this.
9. **No pooled identity leakage:**
   - identity exists only as a function argument and ticket rows scoped by `pg_current_xact_id()`;
   - the runner never uses session-level `SET`, temp tables, advisory locks or session variables;
   - checkout asserts a clean session (no open transaction, empty `request.jwt.claims`, no `abeha.*` settings), otherwise the connection is destroyed;
   - abnormally ended connections are destroyed (§2.6d-3).

**What this adds (7M.6, not 010):**
- the roles `abeha_v1_fn_owner`, `abeha_v1_helper_owner` and the ticket-only `abeha_v1_ticket_owner` (Update 12);
- table `emergency_v1_read_tickets` (RLS on; no browser policies; helper-owner policies above; rows retained 24 h, then removed by a sweep, with metadata kept in the audit);
- the issuer RPC;
- the helper functions;
- the follow-up table `emergency_v1_ticket_followups`, its mark function and its resolver (Update 13, §2.6d-2h);
- the role-specific RLS policies;
- the changed attribute of the logic functions (SECURITY INVOKER), which **does** affect 010 (§4.8 and §5 updated).

**Credentials:**
- Variable `ABEHA_V1_READER_DATABASE_URL`, held in the git-ignored `.env.development.local` and created by the owner when G-TX is approved.
- **Server-only:** read by a module with a `typeof window` guard; never `NEXT_PUBLIC_`.
- Never logged: the connection string and errors are redacted, and the error text never includes the URL.
- **Hosted URLs are rejected:** at startup the runner parses the URL and **refuses to start** unless the host is `localhost`, `127.0.0.1` or `::1`, **and** the host is not `*.supabase.co`, `*.supabase.com` or `*.pooler.supabase.com`. It also refuses if the URL equals any `DATABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` value present in the environment (`.env.local` holds hosted URLs).
- A missing or rejected URL fails closed: no v1 read path at all (503).

**Pooling, backpressure, concurrency:**
- The local Supabase pooler is **disabled** (`supabase/config.toml:44–45`, `[db.pooler] enabled = false`), so the runner uses its own **application-side pool** connecting directly to the local database. Enabling the Supabase pooler would be a separate configuration decision; it is not assumed.
- Pool size: **max 5** connections for `abeha_v1_reader` (prototype; configurable), matched by the role's `CONNECTION LIMIT 5`, well below `max_connections` and the 20-connection default elsewhere.
- **Bounded concurrent retrievals:** an in-process semaphore of **5** (equal to the pool). Wait queue **max 10** entries and **max wait 2 s**. Beyond that, the request gets an immediate **503 "busy, retry"** without opening a transaction. This is backpressure; open transactions can never exceed the pool.
- Per-user limit: at most **2** concurrent v1 retrievals per clinician session (prevents one client monopolizing the pool).
- The runner never opens a database transaction before it holds a semaphore slot.

#### 2.6d-3 Failure, cancellation and connection hygiene

| Event | Runner behaviour |
|---|---|
| DB error, `statement_timeout`, lock timeout, deadlock (`40P01`), serialization error, or `transaction_timeout` / idle-timeout termination | **Abort the in-flight storage request** (shared AbortController); `ROLLBACK` if the connection is still usable; **zero and drop the plaintext buffer**; generic 503; failure audit in a separate transaction on a fresh connection (`emergency_v1_read_fail`, event `record_read_failed`) |
| HTTP client disconnects (request `close` or abort signal) before commit | Abort the storage request and decryption; `ROLLBACK`; discard the plaintext; failure audit event `record_read_client_cancelled`. **No HTTP response can be delivered** to a client that has disconnected (Update 19). |
| HTTP client disconnects **after** commit, during send | See §2.6d-5: authorization stands; record `response_send_failed` |
| Storage timeout (8 s) or storage error | Abort; `ROLLBACK`; discard; generic 503; failure audit event `record_read_storage_timeout` |
| Connection loss (socket error, backend terminated) | Treat the transaction as rolled back by the server. **Destroy** the client (`release(err)` / `destroy`), **never return it to the pool**. Discard the plaintext; generic 503; failure audit on a new connection (event `record_read_connection_lost`). **If the loss happened while `COMMIT` was in flight, the outcome is unknown: see §2.6d-2h, "ambiguous commit".** |
| Any exit path | A `finally` block guarantees: storage aborted, plaintext dropped, semaphore slot released, connection released or destroyed. A connection is returned to the pool **only** if the transaction ended with a successful `COMMIT` or `ROLLBACK` acknowledged by the server **and** a health check (`SELECT 1`) succeeds; otherwise it is destroyed. |

- **Follow-up results stay on the server (Updates 17 and 18).** `emergency_v1_read_fail` and `emergency_v1_read_send_result` return the internal result of the mark function (§2.6d-2h) to the runner. The runner uses it only to choose its next step and to log.
  - **Never browser-visible (Update 19):** internal result names, token values, ticket identifiers and ticket metadata do not appear in browser responses, headers, cookies, URLs or client bundles. This applies to all four results, including `marked`.
  - **Connected client:** every failure path in the table above keeps the generic client-facing failure response it already defines. The internal mark result never selects or alters that response, so it cannot be told apart from outside.
  - **Disconnected client:** no HTTP response is delivered. Where the table says "generic 503" for a path on which the client has already gone, read it as "no response can be delivered"; the server-side steps (rollback, discard, failure audit) are unchanged.
  - **`marked` is not success:** it means the follow-up row was inserted and the audit event can be written. A `marked` failure follow-up accompanies a failed read.
  - **Failure audit, in full (Update 18).** Every "failure audit" in the table above means: call `emergency_v1_read_fail` once; act on its result as defined in §2.6d-2h ("Initial call and the one retry"); make at most **one** retry, and only after `rejected` or a transient error; apply the same result mapping to the retry. `consumed_by_committed_read`, on either call, is the only result that leads to the `response_send_failed` recovery. `attempts_exhausted` and an inconclusive retry end with a server log entry only.
- Plaintext lives only in a single buffer. It is never logged, never written to disk, and never cached. On failure it is overwritten (`fill(0)`) and dereferenced.

#### 2.6d-4 Lock order and deadlock handling

- **One prescribed lock order** (§2.6c table) for every known reader and writer, enforced by code review, by test LO-2, and by placing each locking sequence inside a single SECURITY DEFINER function, so callers cannot reorder it.
- **Not claimed:** that deadlocks are impossible (§2.6c).
- **Detection:** PostgreSQL's deadlock detector (`deadlock_timeout`, default 1 s; verify live) aborts one participant with `40P01`.
- **Handling:**
  - **Reader:** abort, roll back, discard, and return the generic 503. **Never return content after an aborted transaction.** Optionally retry once with jitter, only if no storage bytes have been decrypted yet; the bounded retry total stays within the 15 s limit. (Clarification, Update 30: this deadlock retry is a separate, pre-existing rule. Any retry must obtain a connection that passes the checkout check; D6 forbids retrying within the same request after a **checkout validation** failure.)
  - **Writer** (preference change, credential change, revoke, sweep): roll back and retry up to **3** times with exponential back-off and jitter (100 ms, 300 ms, 900 ms), then fail visibly to the caller with an audit row.
  - Deadlocks are counted and alerted as an operational signal.

#### 2.6d-5 Commit and delivery semantics

- **Authorization cut-off = the read transaction's COMMIT.** All checks (grant active, digest, preference version, current credential, pathway record) are evaluated under locks before commit.
- **Before commit**, the content is fully retrieved, integrity-checked, decrypted and prepared as a complete response.
- **The response is sent only after a successful commit.**
- A preference or credential change committed **after** the read transaction's commit does **not** retroactively revoke that already-authorized, already-prepared response. It affects every **later** read (§2.6a, §2.6b).
- **Recorded states:**

  | State | Meaning | Where recorded |
  |---|---|---|
  | Authorized and prepared | Inside the committed read transaction: authorization held at commit and the content was prepared. **It does not mean the recipient received or viewed anything.** | Event `record_authorized_prepared` (outcome `success`) and the access log, written **in** the read transaction (§2.6c step 8) |
  | Send completed / send failed | The server finished, or failed, writing the response after commit | A **separate** event, `response_send_completed` (outcome `success`) or `response_send_failed` (outcome `info`), recorded **after** commit in a separate short transaction (`emergency_v1_read_send_result`), best effort. It can only be recorded inside the 60 s follow-up window; a later result is logged server-side only, and a missing event means "not recorded" (§2.6d-2h, Update 17). |
  | (no `received` state) | The server cannot know that the recipient received or opened the content | — |

- **Follow-up results do not affect the response (Update 19).** The response sent after commit, or the generic failure response, is decided before any follow-up call. The result of `emergency_v1_read_send_result` or `emergency_v1_read_fail` is server-side only. `marked` on a `send_result` follow-up means the send-result event was recorded; it is not evidence that the recipient received or viewed anything. If the client disconnected during the send, no further response is delivered.
- **`response_send_failed` written by recovery (Update 18).** Besides the normal post-commit path, this event is also written when a failure follow-up finds that the read had in fact committed: the initial `emergency_v1_read_fail` call, or its one retry, returns `consumed_by_committed_read` (§2.6d-2h). In that case nothing was sent, the authorization stands, and the event records that the send did not complete. The same 60 s window applies.
- **Wording rule:** UI, audit and reports never say the recipient "received" or "viewed" content because the database committed. They say "authorized and prepared" and, separately, "send completed" or "send failed (client disconnected)".

#### 2.6d-6 Implementation dependencies (all behind gate G-TX; none installed or created in this phase)

| Dependency | Status |
|---|---|
| Live PostgreSQL ≥ 17 with `transaction_timeout` (G-PG17) | **Unverified** (config says 17). **Amendment, Update 30:** version 17.11 and `transaction_timeout` availability verified live (Update 20); TT-CAP-1 verified (Update 23); the authoritative role-default TT-1 is unverified, so **G-PG17 remains open**. |
| PostgreSQL client library for Node (for example `pg`), with an app-side pool | **Not installed**; needs owner approval |
| Role `abeha_v1_reader` (LOGIN) and its credentials (`ABEHA_V1_READER_DATABASE_URL`, local only), with role-default timeouts | **Not created**; needs owner approval and creation in 7M.6 |
| Role `abeha_v1_fn_owner` (NOLOGIN, owns the entry points; Update 9) | **Not created**; 7M.6 |
| Roles `abeha_v1_helper_owner` (NOLOGIN, owns the helpers; Update 10) and `abeha_v1_ticket_owner` (NOLOGIN, owns the two ticket functions; Updates 12 and 13) | **Not created**; 7M.6 |
| Entry points `emergency_v1_read_begin` / `_finish` / `_fail` / `_send_result`, `emergency_grant_summary`, `emergency_grant_list_records` (ticket-based; owned by `abeha_v1_fn_owner`) and internal helpers (owned by `abeha_v1_helper_owner`, and the two ticket functions by `abeha_v1_ticket_owner`; EXECUTE to `abeha_v1_fn_owner` only; §2.6d-2g) | 7M.6 migration |
| Identity tickets: table `emergency_v1_read_tickets`, issuer `emergency_v1_issue_read_ticket` (authenticated only), consume function (Update 9) | 7M.6 migration |
| Follow-ups: table `emergency_v1_ticket_followups`, mark function, the two resolvers, and every role-specific RLS policy (Updates 11 to 15) | 7M.6 migration |
| Storage client support for an external AbortSignal and an 8 s timeout on the v1 path | 7M.6 code change (`services/storage/*`) |
| Optional fallback watchdog (only if < 17) | Design plus independent tests; owner approval |

**What 010 contains vs later phases:**
- 010 creates the validator (with c2), `emergency_current_preference_version`, and the lock-taking behaviour inside these functions.
- `emergency_v1_read_begin` / `_finish`, the server-side transaction runner and the new client dependency belong to **7M.6**, behind gate **G-TX**.
- Until then, **no v1 read path exists**. The legacy delivery path is unchanged and applies only to legacy rows (the F1 allowlist and the v3 policy gates).

### 2.7 Identity freeze and re-verification (Update 5)

**Fields:** `identity_basis`, `identity_confirmed_by`, `identity_confirmed_at`, `identity_second_clinician`.

**Decision: prohibit changes once confirmation is complete (IM-E). There is no in-place re-verification.**
- **v1 rows:** identity is confirmed **before** the request exists (`ck_dp1_identity` requires the basis, confirmer and time at INSERT), so identity fields are frozen from creation.
- **Legacy rows:** once `identity_confirmed_at IS NOT NULL` (as 008/009 write at INSERT), the four fields are frozen. Legacy rows that never had identity confirmed (004-era, NULL) are unaffected. No code updates them (verified above).

**Documented re-verification process (when identity is found to be wrong or doubtful):**
1. The clinician, reviewer or admin flags the event (`emergency_investigation_flags`, kind `identity_doubt`).
2. The grant holder or system **revokes** the request (`grant_revoked`, closure reason `identity_reverification`). Its approved decision stays append-only as history, and the validator still guards retrieval. A revoked request grants nothing.
3. If access is still needed, a **new request** is created with freshly resolved identity: exact identifier, or a new two-clinician manual resolution with a new attestation.
4. For Pathway A it needs a **new explicit patient or representative approval**; for Pathway B, a new activation with new attestations.
5. The new request references the old one (`related_request_id`). Reviewers see both, and the Q7 alerts apply.

Prior authorization decisions are therefore **invalidated by revocation and never reused**. Identity is never edited on an
authorized request.

**Additional design-level note:** the `decision_reason` CHECK for new-policy rows (design §6.6) should be added in
**7M.5/7M.6**, once the denial-code list is final. 010 keeps the existing ≤ 120-character CHECK. This avoids churn.

---

## 3. Migration safety rules (binding for 010)

1. **Forward-only.** Migrations 001–009 are not edited.
2. **Additive.** New columns are nullable or have safe defaults. The only replaced objects are widened CHECKs (pathway, identity_basis, permission-event action, audit event_type) and the narrowed `has_active_emergency_access` (F1).
3. **No data backfill** of any kind, including the Emergency Summary (Revision 5, R4-2).
4. **No weakening:** no existing grant widened; no existing policy dropped or widened; no `emergency_contacts` change (that is 7M.2b).
5. **No client grants** on any new table or function. Everything new is service_role only, except that function EXECUTE follows the matrix in §2.6d-2g (Update 12). Owner and patient SELECT policies arrive with their RPCs in 7M.3+.
6. **Historical rows remain valid.** Every new CHECK is scoped to `policy_version = 'dual-pathway-v1'`, except `ck_new_pathway_policy`, which constrains only the new pathway values.
7. **Existing audit stays append-only.** No UPDATE or DELETE of existing rows. New append-only tables reuse `emergency_append_only_guard()`.
8. **Existing emergency functions stay untouched** (v2, v3, OTP, admin, review, 004), except F1. Retirements happen only in 7M.4–7M.6 after their replacements pass tests.
9. **Single transaction;** any error aborts the whole migration.
10. **No permissive re-grant**, ever (design §13.2).

---

## 4. Object-by-object change map

**Legend:**
- **New** = new object; **Alter** = additive change; **Replace** = drop and re-add a constraint with a wider definition, in the same transaction.
- **RLS:** "svc-only" = RLS enabled, no client policies, `REVOKE ALL` from PUBLIC, anon and authenticated, `GRANT ALL` to service_role.
- **AO** = append-only via the `emergency_append_only_guard` BEFORE UPDATE OR DELETE trigger.

### 4.1 `emergency_requests` (Alter / Replace)

| Change | DDL (outline) | Constraint / index | RLS / privileges | Compat risk | Tests |
|---|---|---|---|---|---|
| Summary flag | `ADD COLUMN emergency_summary_scope boolean NOT NULL DEFAULT false` | — | Existing SELECT policy exposes it (F2: harmless boolean) | None; legacy rows get false and legacy code ignores it | K8–K11 |
| Capacity | `ADD COLUMN capacity_status text` | `ck_dp1_capacity`: v1 standard → in (`has_capacity`, `lacks_capacity`, `uncertain`); v1 break-glass → `lacks_capacity` | — | None | M-cap |
| Durations and renewals | `requested_duration_minutes int`, `first_granted_at timestamptz`, `hard_end_at timestamptz`, `renewal_count int NOT NULL DEFAULT 0` | `ck_dp1_duration`: standard 1–120; break-glass 15–60. `ck_dp1_renewals`: 0–3 and standard = 0. `ck_dp1_hard_end`: break-glass with `first_granted_at` set → `hard_end_at = first_granted_at + 240 min` | — | `renewal_count` default 0 is harmless on legacy rows | B14 (DB part), M-dur |
| Authorization source | `authorized_by_kind text`, `authorized_by_ref uuid` | `ck_dp1_authorized_by` (Update 6): when status = active, `standard_otp` → kind ∈ {patient, representative} and ref = the consent-decision id; `critical_break_glass` → kind = `clinician_authorization` and ref = the `emergency_breakglass_authorizations` id. The two never cross. | — | None | M-auth, XP-5 |
| Related request | `related_request_id uuid REFERENCES emergency_requests(id)` | — | — | None | — |
| Scope digest and preference snapshot | `scope_digest text`, `preference_snapshot_version int` | `ck_scope_digest_hex`: NULL or `^[0-9a-f]{64}$` | — | None | M-digest |
| Attestation flag (Option B) | `incapacity_attested boolean` only. **No free text on this table.** | `ck_dp1_breakglass_attest`: v1 break-glass → `incapacity_attested IS TRUE`; narrative completeness via the deferred trigger (§2.3) | Boolean only (visible per the existing policy; non-narrative) | None | B5 (DB part), ATT-1/2 |
| Identity resolution (structured; RV-2) | **Reuse** existing `identity_basis` (canonical method), `identity_confirmed_by` (primary clinician), `identity_confirmed_at` (time). **Add only** `identity_second_clinician uuid → auth.users`. No `identity_resolution_method`, `identity_resolved_by` or `identity_resolved_at`. `identity_resolution_ref` lives in the attestations table. | **Replace** `emergency_requests_identity_basis_check` → NULL / `exact_simulated_abha_match` / `manual_two_clinician`; new `ck_dp1_identity` and `ck_manual_identity_complete` (§2.3, exact text); reference via the deferred trigger | IDs and timestamps only | Legacy value and 008 semantics unchanged | B23 (DB part), M-id, ID-1 … ID-8, ATT-3 |
| `reason` placeholder (G-1c′ confirmed; RV-1 NULL-safe) | — | `ck_dp1_reason_placeholder` (§2.3, exact text): v1 rows require a non-NULL listed `reason_code` and `reason = 'reason_code:' ‖ reason_code` | Prevents clinical narrative in the broadly visible column | Legacy rows untouched | RC-1 … RC-9, ATT-7/8 |
| Pathway / policy binding (RV-3) | — | `ck_new_pathway_policy` (§2.5, exact text) | — | Legacy rows pass via the first two disjuncts | K1 … K7, K12 … K19 |
| Field immutability (RV-3, Update 4, **Update 5**) | — | `trg_emergency_requests_immutable_fields` BEFORE UPDATE FOR EACH ROW (§2.5, rules IM-A … IM-E): policy, pathway and **all scope fields** frozen on all rows; reason, reason_code and `incapacity_attested` frozen on v1 rows; **identity fields** frozen once confirmed | Trigger function REVOKEd from clients | Legacy lifecycle updates unaffected (§2.5 inventory) | IM-1 … IM-14, SC-1 … SC-16, IDF-1 … IDF-8, LC-1 … LC-17 |
| Scope digest (Update 5) | — | `trg_dp1_scope_digest_set` (BEFORE INSERT); `ck_dp1_scope_complete`; `ck_dp1_categories_distinct` (§2.6) | — | v1 rows only | SC-INS-1 … SC-INS-5 |
| Attestation completeness | — | `trg_dp1_attestation_complete`: DEFERRABLE INITIALLY DEFERRED constraint trigger (§2.3) | — | Fires only for v1 break-glass or manual-identity rows | ATT-1…3 |
| Representative routing | `current_representative_id uuid → patient_representatives(id)`, `first_contacted_at timestamptz`, `response_deadline_at timestamptz` | `ck_dp1_deadline`: when set, `response_deadline_at = first_contacted_at + 10 min`. Partial index `(response_deadline_at) WHERE status = 'pending' AND pathway = 'standard_otp'` for the sweep. | — | None | A16 (DB part) |
| Idempotency | `idempotency_key text` | Unique partial index `(requester_id, idempotency_key) WHERE idempotency_key IS NOT NULL` | — | None | M-idem |
| Pathway | **Replace** `emergency_requests_pathway_check` → NULL / `contact_verification` / `break_glass` / `standard_otp` / `critical_break_glass` | Plus `ck_dp1_pathway`, `ck_new_pathway_policy` (design §8.1, NULL-safe) | — | Legacy values kept | K1–K7 |
| Categories and summary | — | `ck_dp1_categories`, `ck_dp1_breakglass_summary`, `ck_dp1_standard_nonempty` (design §8.1, NULL-safe) | — | Scoped to v1 | K8–K11, B18–B22 |

### 4.2 `has_active_emergency_access` (Replace body; F1; **approved in principle**, §2.1)

| Change | DDL | Privileges / attributes | Compat risk | Tests |
|---|---|---|---|---|
| Only verified legacy policy versions may use the direct RLS emergency path; every `dual-pathway-v1` (and unknown) grant is excluded regardless of scope | `CREATE OR REPLACE FUNCTION has_active_emergency_access(p_patient_id uuid, p_record_type record_type) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$ <003 body verbatim> AND (er.policy_version IS NULL OR er.policy_version IN ('break-glass-v1','break-glass-v2')) $$`. The predicate goes before the scope test. | Signature, owner, **exact live ACL (verified, §1.4 item 10; may include PUBLIC)**, effective privileges, security mode, volatility and `search_path` all **unchanged**; attributes restated from the verified live values. No GRANT or REVOKE. Policy `medical_records_select` untouched. | Legacy NULL, v1 and v2 grants behave exactly as today, conditional on the live inventory gate (§1.4 item 9) | F1-P1/P2, F1-N1 … N6, L-ORACLE, F1-A1, harness 1–50 (§7.1a) |

### 4.3 OTP tables (Alter)

| Table | Change | Constraint / index | RLS | Compat | Tests |
|---|---|---|---|---|---|
| `emergency_otp_challenges` | `ADD purpose text NOT NULL DEFAULT 'clinician_contact_sim'`, `ADD representative_id uuid → patient_representatives(id)`, `ADD resend_seq int NOT NULL DEFAULT 0` | `ck_otp_purpose` ∈ {clinician_contact_sim, nomination_contact, representative_request}; `representative_request` / `nomination_contact` require `representative_id`; `resend_seq` 0–2 | Unchanged (svc-only) | The default keeps existing rows and 009 RPCs valid | M-otp1 |
| `emergency_otp_receipts` | `ADD purpose text NOT NULL DEFAULT 'clinician_contact_sim'`, `ADD representative_id uuid`, `ADD status text NOT NULL DEFAULT 'active'` | **Replace** the `consumed_purpose` CHECK → add `representative_decision`. `ck_receipt_status` ∈ {active, consumed, expired, superseded}. **Unique partial index `(emergency_request_id) WHERE purpose = 'representative_decision' AND status = 'active'`** (one active decision session per request) | Unchanged | 009 RPCs don't touch `status`; existing receipts get `active`, which doesn't conflict because the index is scoped to the new purpose | A17, A23 (DB part) |

### 4.4 Credentialing foundation

| Object | Change | Constraint / index | RLS | Tests |
|---|---|---|---|---|
| `emergency_actor_permissions` (Alter) | `allow_standard boolean NOT NULL DEFAULT false`, `status text NOT NULL DEFAULT 'active'`, `valid_from timestamptz`, `valid_until timestamptz`, `evidence_ref text` | `ck_perm_status` ∈ {active, suspended, revoked}; `valid_until > valid_from` when both set | **Unchanged** (existing own/admin SELECT); no new grants | M-perm |
| `emergency_permission_events` (Alter / Replace) | `actor_capability text`, `allow_standard boolean NOT NULL DEFAULT false` | **Replace** the `action` CHECK → {grant, revoke, suspend} | Unchanged; AO kept | M-perm |
| `hospital_capabilities` (New) | `id, user_id → auth.users, hospital_id → hospitals, capability, status, approved_by_process_ref, evidence_ref, approved_at, revoked_at, created_at` | `capability` ∈ {credentialing_officer, clinical_reviewer}; `status` ∈ {active, revoked}; `approved_by_process_ref` NOT NULL; unique `(user_id, hospital_id, capability) WHERE status = 'active'` | **svc-only**. No Admin write path. | M-cap1 (anon/authenticated/admin cannot select or insert) |
| `hospital_capability_events` (New, AO) | `capability_id, action, executed_by_ref, approved_by_ref, reason, at` | `approved_by_ref <> executed_by_ref` (two-person record) | svc-only | M-cap2, AO |

### 4.5 Representatives and decisions

| Object | Change | Constraint / index | RLS | Tests |
|---|---|---|---|---|
| `patient_representatives` (New) | Columns per design §8 (`contact_ciphertext`, `contact_lookup_digest`, `contact_masked`, `contact_key_version`, `lookup_key_version`, `priority`, `status`, `authority_status`, …) | `category` ∈ {family_member, trusted_person}; `status` ∈ lifecycle (§5.1); `authority_status` ∈ {not_required_by_policy, verification_required, verified, rejected}; unique `(patient_id, priority) WHERE status = 'active'`; `contact_lookup_digest` hex | **svc-only in 010** (patient-own SELECT added in 7M.3) | M-rep1 (patient isolation: no client access yet), M-rep2 (one active per priority) |
| `representative_events` (New, AO) | `representative_id, patient_id, event, policy_version, statement_version, actor_ref, at` | event list per design §10.2 | svc-only | AO |
| `emergency_request_decisions` (New, AO): **Pathway A consent only** | `request_id, decided_by_kind, decided_by_ref, decision, scope_digest NOT NULL, preference_snapshot_version NOT NULL, policy_version, verification_ref, at` | `decision` ∈ {approved, declined}; `decided_by_kind` ∈ {patient, representative} (**Update 6:** `clinician_break_glass` withdrawn); `scope_digest` 64-hex NOT NULL; **BEFORE INSERT `trg_decision_digest_bind`** (§2.6: `standard_otp` only; digest = request digest = recomputed; snapshot equal; §2.6a passes); **unique partial index `(request_id) WHERE decision = 'approved'`** | svc-only | A21 (DB part), AO, DEC-1 … DEC-7, XP-* |
| `emergency_breakglass_authorizations` (New, AO; **Update 6**): **Pathway B clinician authorization** | `id, request_id UNIQUE, clinician_id, hospital_id, permission_snapshot, authorization_basis, scope_digest NOT NULL, preference_snapshot_version NOT NULL, attestation_present, authorized_at` (§2.6) | `authorization_basis` ∈ {`credentialed_clinician_critical_break_glass`}; BEFORE INSERT **`trg_breakglass_authorization_bind`** (`critical_break_glass` v1 only; clinician = requester; hospital match; active break-glass permission; digest and snapshot equal; §2.6a passes) | svc-only | BGA-1 … BGA-8, XP-* |

### 4.6 Patient preferences and Emergency Summary provenance

| Object | Change | Constraint / index | RLS | Tests |
|---|---|---|---|---|
| `patient_emergency_preference_versions` (New, AO) | `patient_id, version, excluded_summary_items text[], excluded_categories record_type[], notification_preference, directive_ref, minor_or_guardianship boolean, created_by_ref, at` | unique `(patient_id, version)`; summary items ⊆ {allergy, current_medication, important_condition, blood_type} | svc-only | B28 (DB part), AO |
| `patient_emergency_preferences` (New) | `patient_id PK, current_version` | FK to the version row | svc-only | — |
| `patient_emergency_summary_items` (New, AO) | Per design §8.1 table (one row per fact; `source_date` vs `recorded_at`; `supersedes_id`) | `record_extracted` → `source_record_id` NOT NULL; `clinician_verified` → `verified_by` and `verified_at` NOT NULL; `source_date` NOT NULL; `source_kind` / `verification_status` enums; view `patient_emergency_summary_current` = rows not superseded | **svc-only** (no clinician SELECT; reads only via the later summary RPC) | B27 (DB part), B29, AO |

### 4.7 Grants: renewals, review, escalations, notices, flags, audit

| Object | Change | Constraint / index | RLS | Tests |
|---|---|---|---|---|
| `emergency_grant_renewals` (New, AO) | `request_id, renewal_no, justification, requested_minutes, granted_minutes, prev_expires_at, new_expires_at, actor_id, scope_digest NOT NULL, preference_snapshot_version NOT NULL, at` | `renewal_no` 1–3; unique `(request_id, renewal_no)`; minutes 15–60; (Update 6) BEFORE INSERT: `critical_break_glass` only, actor = requester, digest and snapshot equal the request, §2.6a passes | svc-only | B14 (DB part), PV-4 |
| `emergency_review_assignments` (New) | `request_id UNIQUE, hospital_id, assigned_reviewer, status, due_at, created_at, updated_at` | `status` ∈ {pending_assignment, assigned, in_review, completed}; `assigned_reviewer` NULL iff `pending_assignment` | svc-only | B24c (unique), M-rev |
| `emergency_review_escalations` (New, AO) | `assignment_id, kind, at` | `kind` ∈ {unassigned_at_activation, overdue_unassigned, overdue_review} | svc-only | AO |
| `emergency_reviews` (Alter) | `ADD outcome text` | `outcome` NULL or ∈ {appropriate, inappropriate, inconclusive} | Unchanged; AO kept | M-rev |
| `emergency_representative_notices` (New) | `id, request_id, representative_id, notice_key UNIQUE, status, attempts, next_attempt_at, suppressed_reason, created_at, updated_at` | `status` ∈ {queued, sent_simulated, failed, failed_final, suppressed}; no contact or content column | svc-only | B13(e) (unique key) |
| `emergency_request_attestations` (New, AO; F2 Option B) | `request_id` PK/FK, `immediate_need`, `delay_impracticable_reason`, `clinical_justification`, `identity_resolution_ref`, `recorded_by`, `recorded_at` | Length CHECKs (§2.3); BEFORE INSERT trigger: request must be `dual-pathway-v1` | **svc-only**; no client, Admin or same-hospital access; later RPC read by requester and assigned reviewer only | ATT-1…6 |
| `emergency_investigation_flags` (New, AO) | `request_id, flagged_by, kind, note, at` | `kind` list incl. Q7 alerts | svc-only (admin insert arrives as an RPC in 7M.7) | AO |
| `emergency_access_audit` (Alter / Replace) | `ADD pathway text` (nullable) | **Replace** `emergency_access_audit_event_type_check` with the **complete list below** (Update 14). The `outcome` CHECK is **not changed**. `pathway` NULL or ∈ the 4 pathway values. | Unchanged; AO kept | M-audit, AE-1 … AE-8 |

**Audit event types and outcomes (Update 14; complete lists).**

Existing definitions, from the migration files:
- `event_type`: constraint `emergency_access_audit_event_type_check`, created in 008 with 12 values and replaced in 009 with 16 values;
- `outcome`: an inline CHECK in 008 (`success`, `denied`, `info`), never changed since.

**Decision: map to the existing outcomes; do not expand the outcome constraint.**
- `outcome` stays a three-value status. Existing consumers (the admin audit page and the review timeline RPC in 009) keep working unchanged, and no legacy row or value is affected.
- The specific meaning is carried by the **event type**, whose constraint 010 already replaces with a superset.
- The names `authorized_prepared`, `read_failed`, `client_cancelled`, `storage_timeout`, `connection_lost`, `send_completed` and `send_failed` used in earlier updates are **not** outcome values. Each is now an event type in the table below.

**Permitted `outcome` values (complete; unchanged):** `success`, `denied`, `info`.

**Permitted `event_type` values after 010 (complete; 42 names):**

| Group | Event types |
|---|---|
| Legacy, 008 (12) | `request_created`, `request_denied`, `contact_otp_challenge_created`, `contact_otp_verified`, `contact_otp_rejected`, `authorization_granted`, `authorization_denied`, `break_glass_invoked`, `record_accessed`, `record_access_denied`, `grant_revoked`, `grant_expired` |
| Legacy, added in 009 (4) | `grant_records_listed`, `record_delivered`, `record_delivery_failed`, `review_recorded` |
| Notices and representatives (5) | `notice_enqueue_failed`, `notice_enqueue_retried`, `notice_enqueue_retry_failed`, `representative_timeout`, `late_decision_rejected` |
| Pathway decisions, Update 6 (5) | `patient_consent_decided`, `representative_consent_decided`, `clinician_breakglass_authorized`, `clinician_breakglass_renewed`, `clinician_breakglass_denied` |
| Validator and review, Update 6 (8) | `preference_version_changed`, `preference_version_unverifiable`, `missing_consent_decision`, `missing_clinician_authorization`, `cross_pathway_record_present`, `scope_digest_mismatch`, `review_pending_assignment`, `review_escalated` |
| v1 read transaction, Update 14 (2) | `record_authorized_prepared`, `summary_authorized_prepared` |
| v1 failure follow-up, Update 14 (4) | `record_read_failed`, `record_read_client_cancelled`, `record_read_storage_timeout`, `record_read_connection_lost` |
| v1 send-result follow-up, Update 14 (2) | `response_send_completed`, `response_send_failed` |

- This list is closed. The design document's §10.2 describes further event areas in prose (representative lifecycle, credentialing, challenge states) without names. Those are **not** in 010. A later phase that needs one adds it through its own reviewed superset replacement of this constraint.
- All 16 legacy values are preserved, so every existing row stays valid.

**Outcome mapping for the events introduced by this blueprint:**

| Event type | Outcome | Meaning |
|---|---|---|
| `record_authorized_prepared` | `success` | Authorization held at the read transaction's commit and the record content was prepared. **Authorization and preparation only: not confirmed receipt, and not viewing.** |
| `summary_authorized_prepared` | `success` | The same, for an Emergency Summary read |
| `grant_records_listed` (legacy name, reused for the v1 list read) | `success` | The record list was authorized and prepared |
| `record_access_denied` (legacy name, reused for **every** denied v1 retrieval, either pathway) | `denied` | The validator refused the read. The reason is a fixed code in `detail` (§2.6). `reason_code` keeps the request's clinical reason code, as in 008. |
| `record_read_failed`, `record_read_client_cancelled`, `record_read_storage_timeout`, `record_read_connection_lost` | `info` | The read transaction rolled back for a technical reason. Nothing was authorized or released. It is not an access decision, so it is not `denied`. |
| `response_send_completed` | `success` | After commit, the server finished writing the response. A **separate** event from `record_authorized_prepared`; it still does not prove receipt or viewing. |
| `response_send_failed` | `info` | After commit, the send did not complete (for example the client disconnected). The authorization recorded earlier stands. |
| `patient_consent_decided`, `representative_consent_decided` | `success` (approved) or `denied` (declined) | Pathway A decision |
| `clinician_breakglass_authorized`, `clinician_breakglass_renewed` | `success` | Pathway B |
| `clinician_breakglass_denied`, `late_decision_rejected`, `missing_consent_decision`, `missing_clinician_authorization`, `cross_pathway_record_present`, `scope_digest_mismatch`, `preference_version_unverifiable`, `preference_version_changed` | `denied` | A refusal recorded by a service RPC (authorization, activation or renewal). `preference_version_changed` is written only when an operation is refused for that reason (Update 15). |
| `representative_timeout`, `notice_enqueue_failed`, `notice_enqueue_retried`, `notice_enqueue_retry_failed`, `review_pending_assignment`, `review_escalated` | `info` | A state change or operational event |

- The legacy `record_delivered` / `record_delivery_failed` events stay in use **only** by the legacy delivery RPC (009). The v1 path never writes them, because "delivered" would overstate what the server knows.
- The database enforces the pairing for the follow-up events through `S_audit_f` (§2.6d-2h) and limits read transactions to their four event and outcome pairs through `S_audit` (§2.6d-2c). Other pairings are fixed by the writing RPCs and checked by AE-4.

### 4.8 Internal helper functions (New)

| Function | Purpose | Privileges |
|---|---|---|
| `emergency_scope_digest(...)` (IMMUTABLE STRICT, SECURITY INVOKER, `SET search_path = public, pg_temp`) | Canonical SHA-256 per design §7.5, with the exact inputs and serialization in §2.6; the **only** digest computation | Per the matrix in §2.6d-2g: `service_role` (010) and `abeha_v1_helper_owner` (7M.6); revoked from PUBLIC, anon, authenticated |
| `emergency_record_types_distinct(record_type[])` (IMMUTABLE, SECURITY INVOKER, fixed `search_path`) | Helper for `ck_dp1_categories_distinct` | Per §2.6d-2g: `service_role` only (010); revoked from PUBLIC, anon, authenticated |
| `emergency_scope_is_valid(uuid)` (**VOLATILE**, **SECURITY INVOKER** since Update 10; was SECURITY DEFINER in Update 6) | Validator for the G-SC call sites: digest, preference version (§2.6a), and the pathway-specific consent **or** clinician authorization record (§2.6) | Per §2.6d-2g: `abeha_v1_helper_owner` only (7M.6), plus the owner implicitly; **not** `service_role`; revoked from PUBLIC, anon, authenticated |
| `emergency_current_preference_version(uuid patient)` (VOLATILE, **SECURITY INVOKER** since Update 10) | Returns the current version, `0` for a verified "none", or raises / returns NULL for unverifiable state (fail closed); takes the `FOR SHARE` locks in the §2.6c order (patients row, then preferences row) | Per §2.6d-2g: same as the validator |
| (Update 7) validator item c2: current credential check | Part of `emergency_scope_is_valid`; takes `FOR SHARE` on the requester's `emergency_actor_permissions` row (§2.6b, §2.6c order 4) | — |
| `emergency_v1_read_begin` / `emergency_v1_read_finish` (**7M.6, not 010**) | Lock-and-validate plus descriptor return, and outcome audit, inside the server-held read transaction (§2.6c) | Server read role only; gate G-TX |
| Trigger functions: `trg_dp1_scope_digest_set`, `trg_decision_digest_bind`, `trg_emergency_requests_immutable_fields`, `trg_dp1_attestation_complete`, the attestation BEFORE INSERT check | Enforcement (§2.3, §2.5, §2.6) | REVOKE EXECUTE from PUBLIC, anon, authenticated |
| `emergency_v1_current_ticket()` (**7M.6, not 010**; STABLE, SECURITY INVOKER, `SET search_path = public, pg_temp`; Update 12) | Resolver for the helper-owner RLS policies. Reads **only** `emergency_v1_read_tickets`; returns the single ticket consumed in the current transaction (`ticket_id`, `actor_id`, `request_id`, `patient_id`, `record_id`, `purpose`); raises on more than one row (§2.6d-2c, §2.6d-2e) | Per §2.6d-2g: `abeha_v1_helper_owner` only (7M.6); revoked from PUBLIC, anon, authenticated, service_role |
| `emergency_v1_current_followup()` (**7M.6, not 010**; STABLE, SECURITY INVOKER, `SET search_path = public, pg_temp`; Update 13) | Resolver for the audit-only follow-up scope. Reads only `emergency_v1_ticket_followups` (and the ticket table for the mutual-exclusion check); returns the single follow-up marked in the current transaction (§2.6d-2h) | Per §2.6d-2g: `abeha_v1_helper_owner` only (7M.6) |
| `emergency_v1_ticket_consume`, `emergency_v1_ticket_followup_mark` (**7M.6, not 010**; SECURITY DEFINER, owner `abeha_v1_ticket_owner`, `LANGUAGE plpgsql`, `SET search_path = public, pg_temp`) | The only code that runs as the ticket owner (§2.6d-2f, §2.6d-2h) | Per the chain table in §2.6d-2g: `abeha_v1_fn_owner` only |
| No other new functions | Authorization RPCs belong to 7M.3–7M.7 | — |

**Privileges for every function in this table follow the single matrix in §2.6d-2g (Update 12).** Where an earlier sentence in this document differs, the matrix wins.

---

## 5. Proposed DDL outline (illustrative; not a migration file)

```sql
-- 010_emergency_dual_pathway_foundation.sql (OUTLINE ONLY: NOT CREATED)
BEGIN;
-- 0. Guards: refuse if a 010 row exists or a required prior object is missing
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '010') THEN
    RAISE EXCEPTION '010 already applied'; END IF;
END $$;

-- 1. New capability / representative tables (referenced by later FKs)
CREATE TABLE hospital_capabilities (...);           CREATE TABLE hospital_capability_events (...);
CREATE TABLE patient_representatives (...);         CREATE TABLE representative_events (...);

-- 2. emergency_requests: columns
ALTER TABLE emergency_requests
  ADD COLUMN emergency_summary_scope boolean NOT NULL DEFAULT false,
  ADD COLUMN capacity_status text, ADD COLUMN requested_duration_minutes int,
  ADD COLUMN first_granted_at timestamptz, ADD COLUMN hard_end_at timestamptz,
  ADD COLUMN renewal_count int NOT NULL DEFAULT 0,
  ADD COLUMN authorized_by_kind text, ADD COLUMN authorized_by_ref uuid,
  ADD COLUMN related_request_id uuid REFERENCES emergency_requests(id),
  ADD COLUMN scope_digest text, ADD COLUMN preference_snapshot_version int,
  ADD COLUMN incapacity_attested boolean,                      -- F2 Option B: no free text here
  ADD COLUMN identity_second_clinician uuid REFERENCES auth.users(id),  -- RV-2: only new identity column;
                                                               -- reuse identity_basis / identity_confirmed_by / identity_confirmed_at
  ADD COLUMN current_representative_id uuid REFERENCES patient_representatives(id),
  ADD COLUMN first_contacted_at timestamptz, ADD COLUMN response_deadline_at timestamptz,
  ADD COLUMN idempotency_key text;

-- 3. Replace widened CHECKs (verified live names)
ALTER TABLE emergency_requests DROP CONSTRAINT emergency_requests_pathway_check,
  ADD CONSTRAINT emergency_requests_pathway_check CHECK (pathway IS NULL OR pathway IN
    ('contact_verification','break_glass','standard_otp','critical_break_glass'));
ALTER TABLE emergency_requests DROP CONSTRAINT emergency_requests_identity_basis_check,
  ADD CONSTRAINT emergency_requests_identity_basis_check CHECK (identity_basis IS NULL OR identity_basis IN
    ('exact_simulated_abha_match','manual_two_clinician'));

-- 4. NULL-safe dual-pathway-v1 CHECKs (verbatim from design §8.1) + duration/renewal/capacity/attest/deadline/identity
ALTER TABLE emergency_requests ADD CONSTRAINT ck_dp1_pathway CHECK (...), ADD CONSTRAINT ck_new_pathway_policy CHECK (...),
  ADD CONSTRAINT ck_dp1_categories CHECK (...), ADD CONSTRAINT ck_dp1_breakglass_summary CHECK (...),
  ADD CONSTRAINT ck_dp1_standard_nonempty CHECK (...), ADD CONSTRAINT ck_manual_identity_complete CHECK (...),
  ADD CONSTRAINT ck_dp1_capacity CHECK (...), ADD CONSTRAINT ck_dp1_duration CHECK (...),
  ADD CONSTRAINT ck_dp1_renewals CHECK (...), ADD CONSTRAINT ck_dp1_hard_end CHECK (...),
  ADD CONSTRAINT ck_dp1_breakglass_attest CHECK (...), ADD CONSTRAINT ck_dp1_deadline CHECK (...),
  ADD CONSTRAINT ck_dp1_authorized_by CHECK (...), ADD CONSTRAINT ck_scope_digest_hex CHECK (...),
  ADD CONSTRAINT ck_dp1_reason_placeholder CHECK (...),       -- G-1c′ confirmed; exact NULL-safe text in §2.3 (RV-1)
  ADD CONSTRAINT ck_dp1_identity CHECK (...);                 -- RV-2, exact text in §2.3
-- ck_new_pathway_policy: exact text in §2.5 (RV-3); ck_manual_identity_complete: exact text in §2.3 (RV-2)
-- BEFORE UPDATE FOR EACH ROW trigger trg_emergency_requests_immutable_fields (Update 4 + Update 5), exact rules §2.5:
--   IM-A/B all rows: policy_version, pathway; IM-D all rows: patient_id, requester_id, hospital_id, allowed_record_types,
--   emergency_summary_scope, requested_duration_minutes, preference_snapshot_version, scope_digest;
--   IM-C v1 rows: reason_code, reason, incapacity_attested; IM-E v1 or identity-confirmed rows: identity_basis,
--   identity_confirmed_by, identity_confirmed_at, identity_second_clinician
-- BEFORE INSERT trigger trg_dp1_scope_digest_set (v1 rows; compute or reject a mismatched digest)  (§2.6)
-- CHECKs ck_dp1_scope_complete, ck_dp1_categories_distinct  (§2.6)
-- emergency_scope_digest(...), emergency_record_types_distinct(...), emergency_scope_is_valid(...)  (§2.6)
--   Update 10: logic functions are SECURITY INVOKER (scope_digest/distinct IMMUTABLE; validator and
--   emergency_current_preference_version VOLATILE); every one has SET search_path = public, pg_temp.
--   Update 12, grants per the matrix in §2.6d-2g:
--     REVOKE ALL ON all four FROM PUBLIC, anon, authenticated
--     emergency_scope_digest, emergency_record_types_distinct: GRANT EXECUTE TO service_role (CHECK / trigger evaluation)
--     emergency_scope_is_valid, emergency_current_preference_version: also REVOKE FROM service_role (owner-only in 010)
--     EXECUTE TO abeha_v1_helper_owner (digest, validator, preference version) is granted in 7M.6 when that role exists
--   7M.6 only (NOT in 010; outline): emergency_v1_current_ticket()
--     RETURNS one row (ticket_id, actor_id, request_id, patient_id, record_id, purpose)
--     LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp
--     body: reads public.emergency_v1_read_tickets ONLY, WHERE consumed_xact = pg_current_xact_id()
--           AND consumed_at IS NOT NULL; raises if more than one row; no other table, no dynamic SQL
--     REVOKE ALL FROM PUBLIC, anon, authenticated, service_role; GRANT EXECUTE TO abeha_v1_helper_owner
--   7M.6 only (NOT in 010; outline, Update 13): emergency_v1_current_followup()
--     RETURNS one row (followup_id, kind, actor_id, request_id, patient_id, record_id, purpose)
--     LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp
--     body: reads public.emergency_v1_ticket_followups WHERE marked_xact = pg_current_xact_id();
--           raises if more than one row, or if public.emergency_v1_read_tickets has a row consumed in this transaction
--     same REVOKE / GRANT as emergency_v1_current_ticket()
--   7M.6 only (NOT in 010; outline, Update 14): emergency_v1_ticket_followups
--     RLS enabled; REVOKE ALL FROM PUBLIC, anon, authenticated, service_role
--     abeha_v1_ticket_owner: GRANT INSERT, SELECT (followup_id, marked_xact, ticket_id, kind, attempt_no)
--       (Update 16: the last three are the ON CONFLICT arbiter columns; row visibility is still own-transaction only)
--       policies (permissive + restrictive): SELECT USING (marked_xact = pg_current_xact_id());
--       INSERT WITH CHECK (FI, §2.6d-2h: own transaction, scope equal to its ticket, ticket state matches kind)
--     abeha_v1_helper_owner: GRANT SELECT (columns in §2.6d-2); SELECT USING (marked_xact = pg_current_xact_id())
--     no UPDATE / DELETE privilege or policy for either role
--     abeha_v1_helper_owner gets NO privilege on emergency_request_attestations
--   7M.6 only (NOT in 010; outline, Update 15): emergency_v1_ticket_followup_mark(token, session_id, kind)
--     LANGUAGE plpgsql SECURITY DEFINER (owner abeha_v1_ticket_owner) SET search_path = public, pg_temp
--     requires READ COMMITTED; no EXCEPTION block; no dynamic SQL
--     ticket lookup by token_digest equality; kind 'fail' adds consumed_at IS NULL ... FOR SHARE
--     FOR n IN 1..max LOOP
--       INSERT ... ON CONFLICT ON CONSTRAINT emergency_v1_ticket_followups_attempt_key DO NOTHING RETURNING followup_id
--       row returned -> RETURN it; no row -> next n
--     END LOOP; then RETURN 'attempts_exhausted'
--     (Update 17) RETURNS (result text, followup_id uuid); result is one of
--       marked | consumed_by_committed_read (kind fail only) | attempts_exhausted | rejected
--       token and session digests are checked first; a mismatch is always 'rejected'
--     table constraint: CONSTRAINT emergency_v1_ticket_followups_attempt_key UNIQUE (ticket_id, kind, attempt_no)
--     ticket table policy for abeha_v1_ticket_owner: UPDATE USING (T_pre OR T_lock)
--       WITH CHECK (T_cur AND expires_at > now())
-- emergency_request_decisions (Pathway A consent ONLY): scope_digest + preference_snapshot_version NOT NULL,
--   decided_by_kind IN (patient, representative), BEFORE INSERT trg_decision_digest_bind,
--   unique (request_id) WHERE decision = 'approved'  (§2.6)
-- emergency_breakglass_authorizations (Pathway B clinician authorization; Update 6) + BEFORE INSERT
--   trg_breakglass_authorization_bind; emergency_grant_renewals + scope_digest, preference_snapshot_version  (§2.6)
-- emergency_current_preference_version(...) (fail closed) used by validator and bind triggers  (§2.6a)
-- F2 Option B: restricted attestation table + completeness
CREATE TABLE emergency_request_attestations (request_id uuid PRIMARY KEY REFERENCES emergency_requests(id), ...);
-- BEFORE INSERT trigger on attestations: parent request must be dual-pathway-v1 AND recorded_by = parent.requester_id (RV-5)
-- CREATE CONSTRAINT TRIGGER trg_dp1_attestation_complete AFTER INSERT OR UPDATE OF pathway, identity_basis, policy_version
--   ON emergency_requests DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION emergency_dp1_attestation_check();
CREATE UNIQUE INDEX ux_emergency_requests_idem ON emergency_requests (requester_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_emergency_requests_rep_deadline ON emergency_requests (response_deadline_at)
  WHERE status = 'pending' AND pathway = 'standard_otp';

-- 5. Remaining new tables (decisions, preferences, summary items + current view, renewals,
--    review assignments/escalations, notices, investigation flags)
-- 6. Alter existing: OTP challenges/receipts (+ partial unique index), actor permissions, permission events
--    (replace action CHECK), emergency_reviews.outcome, emergency_access_audit.pathway + replace event_type CHECK
--    with the complete 42-name list in §4.7 (Update 14). The emergency_access_audit outcome CHECK is NOT altered.
-- 7. Append-only triggers on every AO table (EXECUTE FUNCTION emergency_append_only_guard())
-- 8. RLS ENABLE + REVOKE ALL FROM PUBLIC, anon, authenticated + GRANT ALL TO service_role on EVERY new table/view
-- 9. Function grants exactly as in step 4 above and the matrix in §2.6d-2g (no other EXECUTE grant in 010)
-- 10. F1 (approved in principle; final SQL needs G-3): CREATE OR REPLACE has_active_emergency_access(...)
--     identical signature + LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp,
--     003 body verbatim + legacy allowlist (policy_version IS NULL OR IN ('break-glass-v1','break-glass-v2'))
--     guard: abort if live attributes / ACL differ from the §1.4-item-10 snapshot after replacement
-- 11. Post-conditions (in-transaction assertions): every existing row satisfies all CHECKs (implied by ADD CONSTRAINT
--     validation); no new object grants anon/authenticated; 004 RPCs still not authenticated-executable
INSERT INTO supabase_migrations.schema_migrations (version, ...) VALUES ('010', ...); -- same method as 007–009 (re-verify)
COMMIT;
```

`ADD CONSTRAINT` validates every existing row immediately. With one legacy row, that is cheap and acts as the
compatibility proof. If validation fails, the transaction aborts and nothing changes.

---

## 6. Dependency order

1. Guards (no `010` yet; prior objects present).
2. `hospital_capabilities`, `patient_representatives` (FK targets).
3. `emergency_requests` columns, which FK to `patient_representatives`.
4. Replaced CHECKs, then new CHECKs and indexes on `emergency_requests`.
5. Tables FK-ing to `emergency_requests` or representatives: **attestations** (with their BEFORE INSERT validity trigger), decisions, renewals, review assignments, then escalations, notices, flags, representative events, capability events. Then the deferred **`trg_dp1_attestation_complete`** on `emergency_requests` and its trigger function (REVOKE EXECUTE from clients).
6. Preference version, preference current, summary items, current view.
7. ALTERs on the OTP, permission, permission-event, review and audit tables (including CHECK replacements and the partial unique index).
8. Append-only triggers.
9. RLS, REVOKE and GRANT on every new object.
10. Helper function and its privileges.
11. F1 helper replacement (owner-approved).
12. In-transaction assertions, then the `schema_migrations` row, then COMMIT.

---

## 7. Test blueprint

### 7.1 New suite: `supabase/tests/mig010_dual_pathway_foundation_test.sql`

This is a test file, not a migration. It is one transaction, **rolled back**, with synthetic temporary actors (the 009/010 test pattern).

| Area | IDs | Assertions |
|---|---|---|
| NULL truth table | **K1–K7** | NULL pathway + v1 rejected; new pathway + NULL or other policy rejected; legacy pathway + v1 rejected; valid v1 standard and break-glass accepted; legacy-shaped inserts accepted |
| Summary combinations | **K8–K11**, B18–B21 | Break-glass summary false × {NULL, 0, 1, 3} rejected; true × {0, 3} accepted, {NULL, 4} rejected; standard false and 0 rejected; `IS TRUE` NULL-safety |
| Legacy compatibility | **B22**, M-leg | The existing legacy row and synthetic v1/v2-shaped rows still satisfy all constraints; 009/010 RPC-style inserts (`break-glass-v2`, `contact_verification`) still succeed |
| Duration / renewal / capacity / attestation / deadline | M-dur, M-cap, B14 (DB part), B5 (DB part), A16 (DB part) | Boundaries 0/1/120/121; 14/15/60/61; renewals 3/4; standard renewal > 0 rejected; `hard_end` ≠ first + 240 rejected; break-glass without attestation rejected; deadline ≠ first contact + 10 min rejected |
| Identity | **B23** (DB part), M-id | `manual_two_clinician` complete accepted; same clinician twice rejected; missing ref, second clinician or time rejected; unknown basis rejected; `exact_simulated_abha_match` unchanged |
| Provenance | **B27** (DB part), B29 | `record_extracted` without a source rejected; `clinician_verified` without a verifier rejected; missing `source_date` rejected; UPDATE/DELETE rejected (AO); supersession inserts a new row and the current view hides the old one; summary-items table empty after migration (no backfill) |
| Uniqueness / idempotency | A17, A23, B24c, B13(e) (DB part), M-idem, M-rep2 | One active decision session per request; one review task per request; `notice_key` unique; idempotency key unique per requester; one active representative per priority |
| Append-only | AO-* | UPDATE and DELETE rejected on every AO table (capability events, representative events, decisions, preference versions, summary items, renewals, escalations, flags) **and** still on `emergency_access_audit`, `emergency_permission_events`, `emergency_reviews` |
| Privileges | M-priv | For every new table and view: `has_table_privilege('anon' / 'authenticated', …, 'SELECT' / 'INSERT' / 'UPDATE' / 'DELETE')` = false. For the helper function: anon/authenticated EXECUTE = false. Existing: 004 RPCs not authenticated-executable; admin and review RPC grants **unchanged** (not widened, not yet retired) |
| Admin denial | M-admin | As an admin JWT (`SET LOCAL ROLE authenticated`): SELECT and INSERT on `hospital_capabilities`, `patient_representatives`, `patient_emergency_summary_items`, notices and assignments → permission denied or 0 rows; Admin cannot create a capability |
| Patient isolation | M-pat | As patient A: no access to patient B's representatives, preferences or summary items (no client access at all in 010) |
| Facility isolation (schema level) | M-fac | Capability unique per `(user, hospital, capability)`; review assignment carries `hospital_id`; the cross-facility checks themselves are RPC-level (7M.4–7M.7) |
| F1 | §7.1a | Full F1 test set below |
| Audit superset | M-audit | All 16 previous `event_type` values still accepted; every new name in §4.7 accepted; existing rows untouched; the `outcome` CHECK definition is unchanged (Update 14; see AE-1 … AE-8) |
| No data change | M-count | Row counts of every pre-existing table are identical before and after (inside the test) |

### 7.1b F2 Option B test set (attestations)

Deferred constraint triggers fire at COMMIT, which never happens in a rolled-back test. The tests therefore force the check
with `SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE` inside a sub-block and assert the outcome.

| ID | Setup | Expected |
|---|---|---|
| **ATT-1** | v1 `critical_break_glass` request **without** an attestation; force the check | **Error** (incomplete); no partial commit possible |
| **ATT-2** | v1 break-glass request **with** a complete attestation (`immediate_need`, `delay_impracticable_reason`, `clinical_justification`) | Passes |
| **ATT-3** | `identity_basis = 'manual_two_clinician'` without `identity_resolution_ref` in the attestation | **Error**; with the reference present → passes |
| **ATT-4** | Insert an attestation for a **legacy** (NULL / v1 / v2 policy) request | **Rejected** (BEFORE INSERT trigger) |
| **ATT-5** | UPDATE or DELETE of an attestation, including by service_role and the DB owner | **Rejected** (append-only) |
| **ATT-6** | As anon, authenticated, **admin**, a **same-hospital doctor** and **same-hospital staff**: `SELECT` on `emergency_request_attestations` | Permission denied or 0 rows. Their `SELECT` on `emergency_requests` returns **no** free-text attestation or identity-evidence column (those columns do not exist there). |
| **ATT-7** | (G-1c′) v1 row with `reason` ≠ `'reason_code:' ‖ reason_code` | **Rejected**; placeholder value → accepted |
| **ATT-8** | Legacy rows with free-text `reason` | Still valid (CHECK scoped to v1) |
| **ATT-9** | Length bounds of each attestation column (below, at and above limits) | As specified |
| **ATT-10** | `has_table_privilege` anon / authenticated on attestations (all privileges); `has_function_privilege` anon / authenticated on every new trigger function | All false |
| **ATT-11** | `recorded_by` = the parent request's `requester_id` | Accepted |
| **ATT-12** | `recorded_by` = the second identity clinician, another clinician, an admin, or NULL | **Rejected** |

**Reason-code tests (RV-1):**

| ID | v1 row | Expected |
|---|---|---|
| RC-1 | `reason_code` NULL (any `reason`) | **Rejected** |
| RC-2 | Unknown `reason_code` (for example `'other'`) | **Rejected** (008 column CHECK and `ck_dp1_reason_placeholder`) |
| RC-3 | `reason` missing (NULL) | **Rejected** (NOT NULL and CHECK) |
| RC-4 | Mismatch: `reason = 'reason_code:major_trauma'`, `reason_code = 'unable_to_communicate'` | **Rejected** |
| RC-5 | Arbitrary free text in `reason` with a valid code | **Rejected** |
| RC-6 | Placeholder with different case or spacing (`'Reason_code:major_trauma'`, `'reason_code: major_trauma'`) | **Rejected** |
| RC-7 | Each of the 5 valid codes with the matching placeholder | **Accepted** |
| RC-8 | Legacy rows (NULL / v1 / v2 policy): free text with a NULL code, and free text with a valid code | **Accepted** (unchanged) |
| RC-9 | Drift check: the code list in `ck_dp1_reason_placeholder` equals the list in `emergency_requests_reason_code_check` (parsed from `pg_get_constraintdef`) | Equal |

**Identity tests (RV-2):**

| ID | Case | Expected |
|---|---|---|
| ID-1 | v1 row, `identity_basis` NULL | **Rejected** |
| ID-2 | v1, `exact_simulated_abha_match`, `identity_confirmed_by` and `identity_confirmed_at` set, no second clinician | Accepted |
| ID-3 | v1, `exact_simulated_abha_match` with a second clinician set | **Rejected** |
| ID-4 | v1, `manual_two_clinician`, distinct clinicians, time set, and an attestation with a reference (forced trigger check) | Accepted |
| ID-5 | `manual_two_clinician` with the same clinician twice, or a missing second clinician, primary or time | **Rejected** |
| ID-6 | `manual_two_clinician` on a legacy-policy row | **Rejected** (`ck_manual_identity_complete`) |
| ID-7 | `manual_two_clinician` without `identity_resolution_ref` in the attestation (forced trigger check) | **Error** |
| ID-8 | Legacy rows with `identity_basis` NULL or `exact_simulated_abha_match` and 008-style `identity_confirmed_by/at` | Unchanged and valid |

**Attestation-read authorization tests (RV-5; required before any read RPC is granted or the feature is enabled, in 7M.6/7M.7):**

| ID | Caller | Expected |
|---|---|---|
| ATT-R1 | Requesting clinician, own request | Narrative returned |
| ATT-R2 | Assigned independent clinical reviewer (same hospital, not the requester) | Narrative returned |
| ATT-R3 | Unassigned reviewer, same hospital | **Denied** |
| ATT-R4 | Reviewer of another hospital | **Denied** |
| ATT-R5 | Admin | **Denied** (metadata only) |
| ATT-R6 | Same-hospital doctor or staff, the patient, the representative, the second identity clinician, the credentialing officer | **Denied** |
| ATT-R7 | anon / authenticated direct table access | **Denied** |
| ATT-R8 | Body-supplied actor id or role (trusted-server boundary) | **Rejected** |

**Narrative-containment tests (RV-5; 7M.6/7M.7, using a sentinel narrative string):**

| ID | Assertion |
|---|---|
| NARR-1 | The sentinel appears in `emergency_request_attestations` only. It appears in no `emergency_requests` column and in no `emergency_access_audit.detail`. |
| NARR-2 | Not in any `blockchain_audit_outbox.payload` (including the v1 delivery path) |
| NARR-3 | Not in `notifications` or `emergency_representative_notices` |
| NARR-4 | Not in any ordinary API response (request, list, review-list, dashboard endpoints); only in the restricted read RPC for ATT-R1/R2 callers |
| NARR-5 | Not in captured server logs during the flow |

### 7.1c Pathway / policy binding tests (RV-3; INSERT and UPDATE)

| ID | Operation | Expected |
|---|---|---|
| K12 | INSERT `standard_otp` with `policy_version` NULL | **Rejected** |
| K13 | INSERT `critical_break_glass` with `break-glass-v2` or `'future-x'` | **Rejected** |
| K14 | UPDATE a v1 row: set `policy_version` to NULL or `break-glass-v2`, keeping the new pathway | **Rejected** (CHECK and trigger) |
| K15 | UPDATE a legacy row: set `pathway` to `standard_otp`, keeping a legacy policy | **Rejected** (CHECK and trigger) |
| K16 | UPDATE a v1 row to a legacy shape (`pathway` NULL **and** `policy_version` NULL in one statement) | **Rejected** by `trg_emergency_requests_immutable_fields` (CHECKs alone would pass) |
| K17 | UPDATE a legacy row to v1 (`policy_version` → `dual-pathway-v1`, `pathway` → `critical_break_glass`) | **Rejected** (trigger) |
| K18 | UPDATE a v1 row's status, expiry or closure only | Accepted (when other CHECKs pass) |
| K19 | UPDATE legacy rows' status or closure, as 004/008/009 do (simulated) | Accepted. (**Superseded by Update 4:** legacy `pathway` / `policy_version` changes between legacy values are now **rejected**, see IM-9 and IM-10) |

### 7.1d Immutability tests (Update 4)

**Method for every IM test:** inside a savepoint,
1. capture `to_jsonb(row)` of the target row;
2. attempt the UPDATE;
3. assert it raised (SQLSTATE `23514`, message naming the field);
4. roll back to the savepoint;
5. re-read the row and assert `to_jsonb(row)` is **identical** to the capture (original row unmodified).

Repeat each attempt as `service_role` and as the DB owner.

| ID | Attempt | Expected |
|---|---|---|
| **IM-1** | v1 row: `policy_version` `dual-pathway-v1` → **NULL** (pathway unchanged) | Fails; row unchanged |
| **IM-2** | v1 row: `policy_version` → **`break-glass-v1`** | Fails; row unchanged |
| **IM-3** | v1 row: `policy_version` → **`break-glass-v2`** | Fails; row unchanged |
| **IM-4** | v1 row: **`standard_otp` → `critical_break_glass`** (policy unchanged; CHECKs would otherwise pass if the summary is true) | Fails (IM-B); row unchanged |
| **IM-5** | v1 row: **`critical_break_glass` → `standard_otp`** | Fails (IM-B); row unchanged |
| **IM-6** | v1 row: `pathway` and `policy_version` both → NULL in one statement | Fails; row unchanged |
| **IM-7** | **Legacy row → new-policy row**: legacy NULL-policy row → `policy_version = 'dual-pathway-v1'`, `pathway = 'critical_break_glass'`, other v1 fields set to satisfy the CHECKs | Fails (IM-A/B); row unchanged |
| **IM-8** | Legacy `break-glass-v2` row → `dual-pathway-v1` (pathway unchanged) | Fails; row unchanged |
| **IM-9** | Legacy row: `pathway` `contact_verification` → `break_glass` (legacy → legacy) | Fails (IM-B); row unchanged |
| **IM-10** | Legacy row: `policy_version` `break-glass-v1` → `break-glass-v2`, or NULL → `break-glass-v1` | Fails (IM-A); row unchanged |
| **IM-11** | v1 row: **`reason_code`** changed (for example `major_trauma` → `unable_to_communicate`) together with the matching placeholder | Fails (IM-C); row unchanged |
| **IM-12** | v1 row: **`reason`** placeholder changed (any value, including another valid placeholder or free text) | Fails (IM-C, plus the CHECK where mismatched); row unchanged |
| **IM-13** | v1 row: `reason_code` → NULL | Fails; row unchanged |
| **IM-14** | Same-value UPDATEs (`SET policy_version = policy_version, pathway = pathway, reason_code = reason_code, reason = reason`) on v1 and legacy rows, plus an `INSERT … ON CONFLICT (id) DO UPDATE` re-sending identical values | **Succeed** (not a change) |

### 7.1e Lifecycle compatibility tests (Update 4)

Each test runs the real function, or an exact replica of its UPDATE statement where the function needs an unavailable
precondition, against rows of the stated policy. It asserts success and the expected resulting state, and that `policy_version`, `pathway`,
`reason_code` and `reason` are unchanged.

| ID | Path (file:line) | Row policy | Expected |
|---|---|---|---|
| LC-1 | `rpc_authorize_emergency_access` approve (004:286) with the harness's temporary in-transaction 004 grant | NULL | Status `active`, approved_* and expires_at set |
| LC-2 | `rpc_close_emergency_session` (004:428) | NULL | Status `expired`, closed_* set |
| LC-3 | `rpc_access_emergency_record` lapsed path (004:533) | NULL | Status `expired` |
| LC-4 | `rpc_expire_lapsed_emergency_sessions` (004:677) | NULL | Lapsed rows expired and closed |
| LC-5 | `rpc_emergency_v2_authorize` deny (008:233) and grant (008:241). v2 create/authorize are revoked from service_role, so these are run as DB owner in the rolled-back test. | `break-glass-v1` | Rejected / active as before |
| LC-6 | `rpc_emergency_v2_expire_sweep` (008:355) | `break-glass-v1` | Expired |
| LC-7 | `rpc_emergency_v3_authorize` deny (009:329) and grant (009:336) | `break-glass-v2` | Rejected / active (contact_verified_at on the contact path) |
| LC-8 | `rpc_emergency_v3_expire_sweep` (009:437) | v1 and v2 | Expired |
| LC-9 | `rpc_emergency_v2_revoke` → `rpc_close_emergency_session` | v2 | Revoked and closed |
| LC-10 | `rpc_emergency_review_add` with status `reviewed` (009:525) | v2 | post_event_reviewed_* set |
| LC-11 | Seed upsert replica: `INSERT … ON CONFLICT (id) DO UPDATE` with the seed payload (`scripts/seed_local_integration.ts:504–519`) | NULL (legacy seed row) | Succeeds; row values as the seed defines |
| LC-12 | Direct test-style UPDATEs: `expires_at` (008:143, 009:197, 010-lifecycle:191 patterns) and `status = 'active'` (harness:329 …) | NULL / v1 / v2 | Succeed |
| LC-13 | v1 operational updates: status `pending → active → expired`, `pending → rejected`; renewal (`renewal_count` + 1, `expires_at` within `hard_end_at`); routing fields; `closed_*`; `post_event_*` | `dual-pathway-v1` | Succeed (subject to the CHECKs) |
| LC-14 | Existing suites `008_*` (37), `009_*` (57), `010_phase7l_*` (43), `database_integration_test.sql` (50, wrapped), `007_*` (18) | All | All pass unchanged; they exercise LC-1 … LC-10 end to end |
| LC-15 (Update 5) | Seed upsert replica re-sending identical `patient_id`, `hospital_id`, `requester_id`, `allowed_record_types` | NULL (legacy seed row) | Succeeds (IM-D: no change) |
| LC-16 (Update 5) | 008/009 legacy authorize grant paths on rows with confirmed identity (`identity_confirmed_at` set at insert) | v1 and v2 | Succeed: they never SET identity fields |
| LC-17 (Update 5, revised in Update 6) | v1 lifecycle with frozen scope. **Pathway A:** insert (digest computed) → consent decision (digest-bound) → validator TRUE → activate → expire / revoke / review. **Pathway B:** insert → clinician authorization (digest-bound) → validator TRUE → activate → renew (`renewal_count`, `expires_at`; renewal row digest-bound) → expire / revoke / review. | `dual-pathway-v1` | All succeed; scope, identity, digest and preference snapshot unchanged throughout |

### 7.1f Scope-freeze, digest-binding and identity tests (Update 5)

The IM test method (§7.1d) applies to every "rejected" row here: capture `to_jsonb(row)`, attempt the change in a savepoint,
assert SQLSTATE `23514` naming the field, roll back, and assert the row is identical. Each attempt runs as `service_role` and as the DB owner.

**Scope fields, one at a time (v1 row with an approved decision):**

| ID | Attempt | Expected |
|---|---|---|
| SC-1 | `patient_id` → another patient | Rejected (IM-D); row unchanged |
| SC-2 | `requester_id` → another clinician | Rejected; unchanged |
| SC-3 | `hospital_id` → Hospital B | Rejected; unchanged |
| SC-4 | `allowed_record_types`: add a category | Rejected; unchanged |
| SC-5 | `allowed_record_types`: remove a category; and reorder the same set | Both rejected; unchanged |
| SC-6 | `emergency_summary_scope`: true → false (Pathway A row), false → true (Pathway A row) | Rejected; unchanged |
| SC-7 | `requested_duration_minutes` changed (within the CHECK range) | Rejected; unchanged |
| SC-8 | `preference_snapshot_version` changed | Rejected; unchanged |
| SC-9 | `scope_digest` alone changed (to another valid hex value) | Rejected; unchanged |
| SC-10 | `scope_digest` → NULL | Rejected; unchanged |

**Scope fields together:**

| ID | Attempt | Expected |
|---|---|---|
| SC-11 | Several scope fields changed in one UPDATE (categories, summary, duration) | Rejected; unchanged |
| SC-12 | **Scope fields changed and `scope_digest` set to the correctly recomputed digest for the new values, in the same UPDATE** | **Rejected** (IM-D: no recompute-and-accept path); unchanged |
| SC-13 | `pathway` changed together with a recomputed digest | Rejected (IM-B); unchanged |
| SC-14 | `policy_version` changed together with a recomputed digest | Rejected (IM-A); unchanged |
| SC-15 | Same-value UPDATE of every scope field and the digest | Succeeds (no change) |
| SC-16 | Legacy row: change `allowed_record_types` or `patient_id` | Rejected (IM-D applies to all rows); unchanged. No legacy code path does this (§2.5 inventory). |

**Digest set at insert:**

| ID | Case | Expected |
|---|---|---|
| SC-INS-1 | v1 INSERT with `scope_digest` NULL | Digest computed; equals `emergency_scope_digest(<row inputs>)` |
| SC-INS-2 | v1 INSERT with a supplied **wrong** digest | Rejected (no silent override) |
| SC-INS-3 | v1 INSERT missing `requested_duration_minutes` or `preference_snapshot_version` | Rejected (STRICT, so the digest is NULL, plus `ck_dp1_scope_complete`) |
| SC-INS-4 | v1 INSERT with duplicate categories | Rejected (`ck_dp1_categories_distinct`) |
| SC-INS-5 | Determinism: the same inputs in a different category order give the same digest; any single input change gives a different digest (all 9 inputs varied one at a time) | As stated |

**Approved digest in decisions:**

| ID | Case | Expected |
|---|---|---|
| DEC-1 | Approved decision whose `scope_digest` equals the request's and the recomputed digest | Accepted |
| DEC-2 | Decision with a mismatched digest | Rejected (`trg_decision_digest_bind`) |
| DEC-3 | Decision with a NULL digest | Rejected |
| DEC-4 | Second `approved` decision for the same request | Rejected (unique partial index) |
| DEC-5 | UPDATE or DELETE of a decision row (including its digest) | Rejected (append-only); unchanged |
| DEC-6 | (Update 6) **Any** decision row on a `critical_break_glass` request; and `decided_by_kind = 'clinician_break_glass'` (or any value outside {patient, representative}) on any request | Rejected |
| DEC-8 (Update 6) | Decision whose `preference_snapshot_version` differs from the request's, or inserted after the patient's preferences changed | Rejected (`trg_decision_digest_bind`, §2.6a) |
| DEC-7 | Declined decision stores the digest of what was declined | Accepted; the digest equals the request digest |

**Validator and access denial:**

| ID | Case | Expected |
|---|---|---|
| VAL-1 | Intact v1 **standard_otp** request with one matching approved consent decision; intact v1 **critical_break_glass** request with one matching clinician authorization (Update 6) | `emergency_scope_is_valid` = TRUE for each |
| VAL-2 | Pathway A without an approved decision; Pathway B without a clinician authorization | FALSE (`missing_consent_decision` / `missing_clinician_authorization`) |
| VAL-3 | **Tampered request row.** Inside the rolled-back test only, the immutability trigger is disabled (`ALTER TABLE … DISABLE TRIGGER trg_emergency_requests_immutable_fields`) to plant a scope change without updating the digest, then re-enabled. | FALSE |
| VAL-4 | Tampered request row **and** a recomputed `scope_digest` planted the same way, while the decision keeps the original digest | FALSE (decision mismatch) |
| VAL-5 | Tampered decision digest: the AO trigger is disabled in the test only to plant it | FALSE |
| VAL-6 | Legacy row (NULL / v1 / v2 policy) | FALSE (not dual-pathway-v1); legacy paths never call it |
| VAL-7 | anon / authenticated EXECUTE on the validator and the digest function | Denied (`has_function_privilege` false) |
| **DENY-1 … DENY-5** (gate **G-SC**, run in 7M.5/7M.6 before RPC grants) | With a VAL-3/4/5-style tampered row: (1) Pathway A grant, (2) Pathway B activation, (3) renewal, (4) record list or summary, (5) record access or delivery | Each **denied**; `scope_digest_mismatch` audited; status not activated; **storage provider mock never called** |

**Identity freeze:**

| ID | Attempt | Expected |
|---|---|---|
| IDF-1 | v1 row: change `identity_basis` (exact ↔ manual) | Rejected (IM-E); unchanged |
| IDF-2 | v1 row: change `identity_confirmed_by` | Rejected; unchanged |
| IDF-3 | v1 row: change `identity_confirmed_at` | Rejected; unchanged |
| IDF-4 | v1 manual row: change or clear `identity_second_clinician` | Rejected; unchanged |
| IDF-5 | Legacy v1/v2 row with `identity_confirmed_at` set: change any identity field | Rejected; unchanged |
| IDF-6 | Legacy 004-era row with identity never confirmed (NULL): an identity-field UPDATE | Allowed (IM-E not triggered; no code does this) |
| IDF-7 | Re-verification process: revoke the request (`identity_reverification`), then create a new request with fresh identity and a new decision | Old request grants nothing (validator still TRUE, but the grant is revoked, so access is denied); new request valid only after its own approval |
| IDF-8 | Identity change combined with a recomputed digest in one UPDATE | Rejected; unchanged |

### 7.1g Pathway separation, preference invalidation and terminology tests (Update 6)

**Pathway B clinician authorization record:**

| ID | Case | Expected |
|---|---|---|
| BGA-1 | Valid authorization: v1 `critical_break_glass`, clinician = requester, hospital match, active `allow_break_glass` permission in its validity window, matching digest and snapshot, attestation present | Accepted |
| BGA-2 | `clinician_id` ≠ requester (another clinician, the second identity clinician, an admin) | Rejected |
| BGA-3 | Hospital mismatch, or the permission is inactive, suspended, revoked, expired, or lacks `allow_break_glass` | Rejected |
| BGA-4 | Digest mismatch or NULL | Rejected |
| BGA-5 | Snapshot mismatch, or preferences changed since request creation | Rejected (§2.6a) |
| BGA-6 | Second authorization for the same request | Rejected (UNIQUE `request_id`) |
| BGA-7 | UPDATE or DELETE of an authorization row | Rejected (append-only); unchanged |
| BGA-8 | anon / authenticated / admin SELECT or INSERT | Denied |

**Cross-pathway tests** (planting a forbidden row needs the bind trigger disabled **inside the rolled-back test only**):

| ID | Case | Expected |
|---|---|---|
| XP-1 | Insert a clinician authorization for a **`standard_otp`** request | Rejected (`trg_breakglass_authorization_bind`) |
| XP-2 | Insert a patient or representative consent decision for a **`critical_break_glass`** request | Rejected (`trg_decision_digest_bind`) |
| XP-3 | Pathway A request whose **only** record is a (planted) clinician authorization with a matching digest | Validator **FALSE** (`missing_consent_decision`); a clinician authorization **cannot satisfy** Pathway A consent |
| XP-4 | Pathway B request whose **only** record is a (planted) approved consent decision with a matching digest | Validator **FALSE** (`missing_clinician_authorization`); consent **cannot satisfy** Pathway B authorization |
| XP-5 | Request with valid records of **both** kinds (one planted) | Validator **FALSE** (`cross_pathway_record_present`) |
| XP-6 | `authorized_by_kind` / `authorized_by_ref` crossing pathways (for example `clinician_authorization` on a `standard_otp` row) | Rejected (`ck_dp1_authorized_by`) |
| XP-7 (7M.5/7M.6 RPC level) | Pathway A grant RPC called on a Pathway B request, and vice versa | Denied before any write |

**Audit terminology:**

| ID | Assertion |
|---|---|
| TERM-1 | `emergency_access_audit.event_type` CHECK contains the Update 6 names. A Pathway B flow (7M.6) writes `clinician_breakglass_*` events and **no** event type or detail containing `consent` for that request. |
| TERM-2 | A Pathway A flow (7M.5) writes `patient_consent_decided` / `representative_consent_decided`, never `clinician_breakglass_*` |
| TERM-3 | `emergency_request_decisions` never holds a row for a `critical_break_glass` request (catalog plus data check after the 7M.6 suites) |

**Preference-version invalidation** (010 validator level; repeated at RPC level in 7M.5/7M.6 under gate G-SC):

| ID | Stage | Setup | Expected |
|---|---|---|---|
| PV-1 | **Before approval** | Pathway A request created with snapshot N; the patient then saves preferences (N+1) | Consent decision insert **rejected**; validator FALSE (`preference_version_changed`); the request stays pending and can only expire or be cancelled. A new request with snapshot N+1 and a new approval succeeds. |
| PV-2 | **After approval, before activation** | Decision inserted at N; preferences → N+1; then activation attempted | Validator FALSE; **not activated** |
| PV-3 | **During an active grant** | Active Pathway A grant and active Pathway B grant at N; preferences → N+1 | List, summary, record access and delivery all **denied**; storage never called; old request scope and digest **unchanged** (`to_jsonb` compare) |
| PV-4 | **During renewal** | Active Pathway B grant at N; preferences → N+1; renewal attempted | Renewal insert **rejected**; validator FALSE; `expires_at` unchanged |
| PV-5 | **Immediately before retrieval** | Validator TRUE at N; preference change committed; retrieval call | Denied (`preference_version_changed`); storage never called |
| PV-6 | **Unverifiable:** a current-preferences row points at a missing version row | Any check | **FALSE** (`preference_version_unverifiable`), fail closed |
| PV-7 | **Unverifiable:** version rows exist but there is no current row | Any check | FALSE (fail closed) |
| PV-8 | **Verified none:** no preference rows at all; request snapshot 0 | Validator | TRUE (other checks passing) |
| PV-9 | No preference rows; request snapshot ≠ 0 | Validator | FALSE |
| PV-10 | **No silent update:** after PV-1 … PV-5, the old request's `preference_snapshot_version`, `scope_digest` and scope fields are unchanged; any attempt to update them | Rejected (IM-D) |
| PV-11 | **Exclusions respected:** a new request after the change carries the new exclusions; excluded summary items or categories are withheld under the new grant; the old grant returns nothing | As stated |
| PV-12 | **Concurrency** (multi-connection harness): a preference change racing (a) a grant and (b) a retrieval | Serialized by the `FOR SHARE` / `FOR UPDATE` locks; after the preference commit, every later check is FALSE; no grant is activated against a superseded version |
| PV-13 | Validator lock behaviour: the validator takes `FOR SHARE` on the `patients` row and then on the preferences row when one exists (Update 7 order) | Verified via `pg_locks` in the test transaction |

### 7.1h Read-transaction concurrency and credential revalidation tests (Update 7)

**Where they run:**
- **010 SQL (rolled back):** the validator-level CR tests and lock-acquisition checks.
- **Multi-connection harness on the disposable dry-run copy** (§9.4 rules): the TX and LO tests.
- **7M.6 server tests with a mocked slow storage provider:** the end-to-end TX tests.
- **All of them gate G-TX and G-SC** before any v1 read path is granted.

**Transaction boundary and preference-lock concurrency:**

| ID | Scenario | Expected |
|---|---|---|
| TX-1 | v1 delivery with a mocked storage fetch that takes 3 s. During the fetch, a second connection runs the preference-change writer (`FOR UPDATE` on `patients`, then preferences). | The writer **blocks** until the delivery COMMITs (`pg_locks` shows the wait). The delivery succeeds under the old version. After the writer commits, the **next** delivery is **denied** (`preference_version_changed`). |
| TX-2 | Preference change committed **before** the delivery transaction's step 2 | Delivery denied at step 2; **storage mock never called** |
| TX-3 | Same as TX-1 for **Emergency Summary** retrieval (single locked DB function) | Writer waits for the summary transaction; later summary calls denied |
| TX-4 | Same as TX-1 for the **record list** | Same |
| TX-5 | **No-preference patient:** an initial retrieval (holding `patients` `FOR SHARE`) races the creation of the first preference version (`patients` `FOR UPDATE`) | Serialized on the `patients` row. If the retrieval goes first, it succeeds and the creation proceeds after; if the creation goes first, the retrieval is denied (snapshot 0 ≠ new version). Never interleaved. |
| TX-6 | Storage fetch exceeds the 8 s timeout | `ROLLBACK`; generic 503; plaintext never produced; `record_read_storage_timeout` written in a separate follow-up transaction (Update 15; not the legacy `record_delivery_failed`); locks released (verified, a waiting writer proceeds) |
| TX-7 | Integrity failure or decryption failure inside the transaction | `ROLLBACK`; generic failure; no plaintext sent; failure audit in a separate transaction |
| TX-8 | **COMMIT failure** after the response is prepared (simulated by terminating the connection) | Response **not sent**; plaintext discarded; generic 503 |
| TX-9 | Whole-transaction deadline (15 s) or idle timeout (12 s) exceeded | Rollback; locks released; generic failure |
| TX-10 | Reader hits `lock_timeout` (2 s) behind a long writer | Read denied with a generic 503 (retryable); no partial state |
| TX-11 | **Negative control:** the legacy-style pattern (validator RPC commits, then storage) is **not** used for v1. A static check confirms the v1 route uses the transaction runner, and the v1 read functions are not executable over PostgREST. | As stated |
| TX-12 | The response body is never streamed before COMMIT (a mock transport records the send time relative to COMMIT) | Send happens strictly after COMMIT |

**Lock ordering and deadlock avoidance:**

| ID | Scenario | Expected |
|---|---|---|
| LO-1 | Concurrent mix, repeated 50× with random interleavings: v1 delivery, preference change, credential revocation (requests first, then permission), grant revocation, expiry sweep | **No deadlock errors** (SQLSTATE `40P01`). Every operation completes or fails with its defined generic error. |
| LO-2 | Static check: every 010/7M.x function that locks these rows acquires them in the §2.6c order (review checklist plus a test that inspects `pg_locks` acquisition order in instrumented runs) | Order respected |
| LO-3 | Credential revocation **during** a delivery | Revocation waits for the delivery commit; the next delivery is denied (`credential_revoked`) |

**Current credential revalidation (§2.6b):**

| ID | Scenario | Expected |
|---|---|---|
| CRV-1 | Pathway B authorized; permission **revoked** before the first retrieval | Retrieval denied (`credential_revoked`); denial audited; authorization record, permission snapshot and history **unchanged** |
| CRV-2 | Permission **suspended** between authorization and retrieval | Denied (`credential_suspended`); audited |
| CRV-3 | `valid_until` passes **during an active grant** (time advanced in the test) | The next retrieval or summary is denied (`credential_expired`) |
| CRV-4 | `valid_from` in the future at authorization | Authorization insert rejected (`credential_not_yet_valid`) |
| CRV-5 | **Hospital mismatch:** the permission is revoked and re-granted at another hospital (7M.4 flow) while the grant is active | Denied (`credential_hospital_mismatch`) |
| CRV-6 | **Renewal after revocation** | Renewal insert rejected; validator FALSE; `expires_at` unchanged; audited |
| CRV-7 | Activation after authorization when the credential was revoked in between (where activation is a separate step) | Not activated; audited |
| CRV-8 | `allow_break_glass` removed (capability) | Pathway B authorization, renewal and retrieval denied (`credential_capability_missing`) |
| CRV-9 | Pathway A: the requester's `allow_standard` removed, or credential revoked, after the request but before patient/representative approval, and again during an active grant | Decision insert rejected; retrieval denied |
| CRV-10 | Requester's `users_profile.role` changed away from doctor / emergency_personnel | Denied (`credential_role_invalid`) |
| CRV-11 | Permission row missing (deleted is impossible by policy; simulated by planting in the test) or `status` NULL | Denied (`credential_unverifiable`), fail closed |
| CRV-12 | The snapshot says "active" while the live row is revoked | Live state wins: denied |
| CRV-13 | Re-granted credential (revoked, then re-granted at the same hospital) used on a request authorized **before** the revocation | **Denied** (CR-g continuity: `granted_at` is after the authorization time); a new request under the new credential works |

### 7.1i Runner safeguard tests (Update 8; all on the disposable copy or in 7M.6 server tests; gate G-TX)

**Version and total transaction limit:**

| ID | Scenario | Expected |
|---|---|---|
| TT-0 | G-PG17 read-only check: `server_version_num` ≥ 170000; `transaction_timeout` present in `pg_settings` with `context = user` | Recorded. If it fails, **STOP** (§2.6d-1). |
| TT-CAP-1 (Update 24; the §2.6d-1 step-3 probe) | `SET LOCAL transaction_timeout = '15s'` in a rolled-back transaction on a disposable copy, then a slow probe split across statements | The session is terminated by `transaction_timeout`. **Status: verified (Update 23).** A capability check only; it does **not** satisfy TT-1. |
| TT-1 (authoritative, Update 24) | As `abeha_v1_reader` with the **role-default** timeouts (Update 9; no `SET` in the transaction): a delivery-shaped transaction of short statements plus idle gaps (each under its own limit) whose total exceeds 15 s | Terminated at about 15 s **measured from transaction start** by `transaction_timeout`. This proves `statement_timeout` and the idle timeout alone would not have stopped it, and that the role default is in effect. **Status (Updates 23 and 24): unverified.** This is the authoritative TT-1 acceptance test. The separate capability probe TT-CAP-1 was verified, which does not satisfy this test. **Prerequisite:** a genuinely isolated PostgreSQL instance or cluster, because roles are cluster-wide (§2.6d-1). **Proposed execution specification: Update 25, consolidated in Update 26 (workloads W1 and W1b, `FATAL 25P04`, 15.0 to 16.0 s, SCRAM credential, NC-D; D1 to D5 owner approved as design decisions in Update 29; not authorized to run; not executed).** |
| TT-2 … TT-4 | **Only if < 17:** the watchdog cancels, then terminates, a runner backend at 15 s; the watchdog role cannot do anything else; watchdog failure fails closed (no new v1 reads) | As stated, independently tested before any approval |

**Connection security:**

| ID | Check | Expected |
|---|---|---|
| RS-1 | `pg_roles` for `abeha_v1_reader`: not superuser, no `BYPASSRLS`, `CREATEROLE`, `CREATEDB` or `REPLICATION`; not a member of postgres, service_role, authenticated or anon; `rolconnlimit` = pool size | As stated |
| RS-2 | `has_table_privilege` for the role on every table, view and sequence in `public` and `auth` | All false |
| RS-3 | `has_function_privilege` for the role: TRUE only on the six listed functions; FALSE on validators, helpers, admin, OTP, v3 and every other function | As stated |
| RS-4 | Each listed function: `prosecdef` true, `proconfig` contains `search_path=public, pg_temp`; PUBLIC, anon, authenticated and service_role have no EXECUTE | As stated |
| RS-5 | The runner refuses to start with a hosted URL (`*.supabase.co`, `*.supabase.com`, pooler hosts), a non-loopback host, or a URL equal to the env's hosted `DATABASE_URL` | Startup refused; v1 read path 503 |
| RS-6 | The connection string never appears in logs, error responses or the client bundle (build-output grep; log capture) | Absent |
| RS-7 (Update 9) | `pg_roles` for `abeha_v1_fn_owner`: `rolcanlogin` false; not superuser, no `BYPASSRLS`, `CREATEROLE`, `CREATEDB` or `REPLICATION`; owns no database or schema (`pg_database.datdba`, `pg_namespace.nspowner`); no memberships; `abeha_v1_reader` is **not** a member of it (`pg_auth_members`) | As stated |
| RS-8 (Update 9) | `has_table_privilege` / `has_sequence_privilege` for `abeha_v1_fn_owner` on every relation in `public` and `auth` | All false |
| RS-9 (Update 9) | `has_function_privilege('abeha_v1_fn_owner', …)` is TRUE only on the listed internal helpers; every entry point is owned by `abeha_v1_fn_owner` (`proowner`), `prosecdef` true, `search_path` pinned; no internal helper is executable by `abeha_v1_reader`, PUBLIC, anon, authenticated or service_role | As stated |
| RS-10 (Update 9) | **Direct table access as the reader:** `SELECT` / `INSERT` / `UPDATE` / `DELETE` against `medical_records`, `emergency_requests`, `emergency_v1_read_tickets`, `emergency_access_audit`, `patients`, `auth.users` | Each fails with `permission denied` (`42501`) |
| RS-11 (Update 9) | **Unapproved functions as the reader:** call the validator, the descriptor helper, the ticket-consume helper, the ticket **issuer**, an admin RPC, an OTP RPC, a v3 RPC, `has_active_emergency_access` (if its ACL excludes the reader) | Each fails with `permission denied` |
| TT-5 (Update 9) | Connection checkout check: a connection whose `transaction_timeout`, `statement_timeout`, `idle_in_transaction_session_timeout` or `lock_timeout` differ from the role defaults (simulated by a session `SET`) is **destroyed** and not used | As stated. **Proposed case matrix: Update 25 §25.4** (looser and tighter values, fresh and reused connections); **retry policy D6: Update 26** (owner approved as a design decision in Update 29; not implemented). **Not executable yet:** no PostgreSQL client, pool or runner exists (Update 25 §25.5). |

**Identity binding and anti-impersonation (Update 9):**

| ID | Scenario | Expected |
|---|---|---|
| IB-1 | Valid flow: the clinician's authenticated route issues a ticket (PostgREST, user JWT), then the runner consumes it in `read_begin` | Identity = ticket `actor_id` = `auth.uid()` at issue; the read proceeds |
| IB-2 | **Impersonation by fabricated ticket:** the reader calls `read_begin` with a random token | Denied with the generic `ticket_rejected` (no such ticket); logged server-side without ticket metadata; **no database audit row** (there is no ticket to attribute it to, §2.6d-2h); no storage call |
| IB-3 | **Impersonation by another clinician's ticket:** clinician B's valid ticket (for B's request) presented in a flow intended for clinician A's request or record | Denied (ticket bound to B's request, record and purpose). There is no actor-id parameter to override it. |
| IB-4 | Ticket **replay** (second `read_begin` with the same token), and an **expired** ticket (> 30 s) | Denied |
| IB-5 | Purpose or record mismatch: a ticket issued for `summary` used for `record`, or for record X used for Y | Denied |
| IB-6 | **GUC spoofing:** the reader sets `request.jwt.claims` to `{"sub":"<victim>","role":"service_role"}` on its direct connection, then calls every entry point and tries every service-role function | Entry points ignore it (identity still from the ticket); service-role, issuer and helper functions remain `permission denied` (no EXECUTE) |
| IB-7 | Ticket issuer called **without** a user JWT (anon) or by a non-requester clinician | Denied (`auth.uid()` NULL, or not the requester) |
| IB-8 | Ticket token never appears in browser responses, URLs or logs (response capture, log capture) | Absent |

**Pooled-connection identity isolation (Update 9):**

| ID | Scenario | Expected |
|---|---|---|
| POOL-1 | Pool of 1 connection: request A (clinician A) completes, then request B (clinician B) on the **same** backend PID | B's transaction has no trace of A: no open transaction, `request.jwt.claims` empty, no custom settings, A's ticket already consumed. B acts only as B (via B's ticket). |
| POOL-2 | Request A fails mid-transaction (storage error); the same backend is then used by B | The connection was rolled back cleanly and passed the health check, or was destroyed. B sees no state from A. |
| POOL-3 | A connection whose session was dirtied (test-only plain `SET request.jwt.claims` / `SET abeha.actor`) is returned to the pool | The next checkout's clean-session assertion fails, so it is **destroyed**, never used |
| POOL-4 | After A's transaction, B tries to use A's ticket on the reused connection | Denied (consumed or bound to A) |
| POOL-5 | Concurrent A and B on different pooled connections | Each sees only its own ticket's identity; audit rows carry the correct actor and session digest |

**Helper privilege chain (Update 10):**

| ID | Check | Expected |
|---|---|---|
| RS-12 | `pg_roles` / `pg_class` for `abeha_v1_helper_owner`: not superuser, no `BYPASSRLS`, `CREATEROLE`, `CREATEDB` or `REPLICATION`, `NOLOGIN`, no memberships; owns **no** table, database or schema; neither the reader nor `fn_owner` is a member | As stated |
| RS-13 | Effective table and column privileges of `abeha_v1_helper_owner` (`has_table_privilege`, `has_column_privilege` over every relation in `public` and `auth`) equal **exactly** the §2.6d-2 list | Exact match; nothing extra |
| RS-14 | **(Amended in Update 12.)** EXECUTE matrix by direct grant: reader → the six entry points only; `fn_owner` → the helpers, `emergency_v1_ticket_consume` and `emergency_v1_ticket_followup_mark` only; `ticket_owner` → `extensions.digest` only; `helper_owner` → exactly its column in §2.6d-2g, `extensions.digest`, and any helper-owner-only grant on set F; PUBLIC, anon, authenticated, service_role → none of the entry points, helpers, the two ticket functions or the two resolvers | Exact match |
| RS-15 | As `abeha_v1_helper_owner` inside a valid ticket transaction: `SELECT … FOR SHARE` succeeds on the scoped rows, but an `UPDATE` of `updated_at` / `note` fails (`WITH CHECK (false)`); `DELETE` fails (no privilege) | As stated |
| HC-1 | **(Amended in Update 12.)** **Complete chain:** reader → `emergency_v1_read_begin` → `emergency_v1_ticket_consume` → helper → validator (INVOKER) → resolver → descriptor helper. A test hook in each layer records `session_user` and `current_user`. | Hook values: (reader, fn_owner) in the entry point; (reader, ticket_owner) in the consume function; (reader, helper_owner) in the helpers, the validator **and** the resolver. The read succeeds for a valid ticket. |
| HC-2 | Reader calls each **helper** directly (`emergency_v1_ticket_consume`, `_descriptor_for`, `_audit_write`, …) | `permission denied` |
| HC-3 | **Cross-patient denial:** inside a valid transaction for patient P, a deliberately buggy test helper (owned by `helper_owner`, test-only) selects `medical_records` / `patients` / summary items of patient Q | **0 rows** (role-specific RLS scope) |
| HC-4 | `helper_owner` context **before** any ticket is consumed in the transaction | Sees 0 patient rows; cannot insert audit (`WITH CHECK` fails) |
| HC-5 | `fn_owner` context (a test-only function owned by `fn_owner`) attempts a direct `SELECT` from any table | `permission denied` |
| HC-6 | The same INVOKER validator called from a 7M.5-style RPC (owner = migration owner) | Behaves as before (DEC/VAL/PV/CRV tests still pass) |
| HC-7 | Audit insert as `helper_owner` with an `actor_id` or `patient_id` different from the consumed ticket's | Rejected (`WITH CHECK`) |
| HC-8 | The caller sets `request.jwt.claims` or any `abeha.*` setting before `read_begin` | No effect on the scope or identity (scope uses `pg_current_xact_id()` and ticket rows) |
| HC-9 | Existing browser-facing and legacy policies unchanged: `pg_policies` diff for all non-helper-owner policies, before and after the 7M.6 migration | Identical |

**Identity ticket hardening (Update 10):**

| ID | Check | Expected |
|---|---|---|
| TK-1 | Token generation uses `crypto.randomBytes(32)` (256 bits); a unit test asserts the length and source; no `Math.random` | As stated |
| TK-2 | Issuer stores only `token_digest` (64-hex), with no plaintext column. Catalog check: `emergency_v1_read_tickets` has no column able to hold the token; data check: no stored value equals any issued token | As stated |
| TK-3 | Issuer called by `authenticated` (the requester) with a valid digest | Row created; returns only `ticket_id` |
| TK-4 | Issuer called by anon, `abeha_v1_reader` (direct connection, even with a forged `request.jwt.claims`), service_role, or a non-requester clinician | Denied (no EXECUTE, or `auth.uid()` mismatch) |
| TK-5 | Issuer with the JWT missing `session_id` (crafted test token signed by the local test signing key) | Denied (no claim invented) |
| TK-6 | Consumption exactly once: valid consume → success; second consume → denied | As stated |
| TK-7 | **Concurrent replay:** 10 connections consume the same token simultaneously (multi-connection harness, barrier) | **Exactly one** success; 9 denied; one `consumed_xact` |
| TK-8 | **Expiry:** consume after 30 s | Denied |
| TK-9 | **Wrong session:** consume with a `session_id` different from the issuing session (another session of the same user, or another user's) | Denied |
| TK-10 | **Cross-clinician:** clinician B's token used in clinician A's flow (A's request or record) | Denied (bound to B's request, record and purpose); no actor parameter exists |
| TK-11 | Purpose or record mismatch | Denied |
| TK-12 | Arbitrary session settings (`request.jwt.claims`, `role` where permitted, `abeha.*`, `search_path` on the caller side) cannot change the identity used after consumption | Identity = ticket `actor_id` in every case |
| TK-13 | Token absent from browser responses, headers, cookies, URLs, client bundle, error messages and server logs (capture plus grep) | Absent; logs show `ticket_id` only |
| TK-14 | Consumption rolled back (transaction aborted after consume) | Ticket is consumable again within its window; the rollback is audited; no content released |
| TK-15 | Open-ticket limit: a 6th unconsumed ticket for the same actor | Denied |
| RA-1 | Live `pg_policies` for every helper-owner table equals the §2.6d-2c inventory plus the new helper-owner policies (names, cmd, roles, permissive / restrictive) | Exact match |
| RA-2 | **PUBLIC-policy interaction (forged claims):** the reader sets `request.jwt.claims` / `request.jwt.claim.sub` to an **admin** uuid, then to a **doctor** uuid, before calling an entry point for patient P. A test-only helper (owned by `helper_owner`) then selects patient Q's rows from `patients`, `medical_records`, `users_profile`, `emergency_actor_permissions`, `emergency_requests` and preferences. | **0 rows** each: the restrictive cap ANDs with PUBLIC `patients_select`, `medical_records_select`, `users_profile_select_own` and the others |
| RA-3 | Forged admin claims plus the helper's `UPDATE (updated_at)` grant: `UPDATE patients SET updated_at = now() WHERE id = P` (in scope) and `… = Q` (out of scope) | **Both rejected** (restrictive `WITH CHECK (false)` overrides permissive `patients_update_own`); rows unchanged |
| RA-4 | Forged claims: INSERT into `access_logs` / `emergency_access_audit` for patient Q, another actor, or another request (`access_logs_insert` is PUBLIC) | Rejected by the restrictive `WITH CHECK` |
| RA-5 | **Role inheritance:** `pg_auth_members` has no rows for `helper_owner`; a test-only policy `TO authenticated USING (true)` and one `TO service_role USING (true)` on a helper table (rolled back) | Neither applies; the helper sees only scoped rows |
| RA-6 | **Effective-result matrix:** for each helper table × command (SELECT, lock, UPDATE, INSERT, DELETE) × {in-scope row, out-of-scope row} × {no claims, forged admin, forged doctor, forged patient-owner} | In-scope rows visible or allowed exactly where §2.6d-2c permits; out-of-scope never; UPDATE, DELETE never (since Update 12 the helper owner does not consume tickets) |
| RA-7 | Restrictive cap without the helper permissive (test-only drop in a rolled-back transaction) | 0 rows (at least one permissive is required), proving the permissive is needed and is narrow |
| RA-8 | **Other roles unchanged:** `pg_policies` diff for every non-helper-owner policy is empty; harness 1–50, 007–010 lifecycle and the consent and doctor suites pass for authenticated, anon and service_role | As stated |
| RA-9 | **Future-proofing:** a test-only `TO PUBLIC USING (true)` permissive policy added to each helper table (rolled back) | The helper owner's access is still ⊆ the ticket scope |
| RA-10 | **(Rewritten in Update 12.)** Functional policy evaluation. As `abeha_v1_helper_owner` inside a valid ticket transaction, run the in-scope SELECT, `FOR SHARE` and INSERT on every helper table, with the applicable PUBLIC policies in place. Also assert `has_function_privilege` for every function in set F and `has_column_privilege` for every column in the §2.6d-2c subquery table. | **Every in-scope statement succeeds and returns the expected rows.** Any `42501` (function or table) **fails the test and blocks implementation**; it is never counted as a successful denial. The ACLs of PUBLIC, anon, authenticated and service_role on set F are identical before and after. Any grant added is to `abeha_v1_helper_owner` only. |
| RA-11 | Claim neutralization: after entering any helper, `auth.uid()` returns NULL for the rest of that transaction | As stated |
| OT-1 | **Second ticket in the same transaction:** consume A (patient P), then call `read_begin` with valid ticket B (patient Q) | B rejected (`second_ticket_in_transaction`); the transaction still sees only A's scope |
| OT-2 | **No combined scopes:** after OT-1, the helper selects P's and Q's rows | Only P's (A's) rows; Q's invisible |
| OT-3 | Direct attempt (test-only helper) to set B's `consumed_xact` to the current transaction id while A is consumed | **Unique-index violation**; nothing changed |
| OT-4 | **Rollback:** consume A, then roll back (whole transaction, and a savepoint variant) | No index entry remains; A is consumable in a new transaction within its window; no scope survives |
| OT-5 | **Expiry and later transactions:** A consumed and committed; a later transaction (new xid) on any connection | `K` is empty, so no scope; A is not reusable |
| OT-6 | **Connection reuse:** the same backend PID runs request A, then request B | B's transaction sees only B's ticket scope; A's `consumed_xact` does not match |
| OT-7 | **Concurrency:** (a) 10 consumers of one ticket, so exactly one wins; (b) two different tickets consumed concurrently in two transactions | (a) one success; (b) both succeed (distinct xids), with no false unique conflict |
| OT-8 | **Scope beyond the xid:** with a consumed ticket K: purpose `summary` → `medical_records` invisible; purpose `record` for X → record Y invisible; purpose `list` → only `allowed_record_types`; another clinician's `emergency_actor_permissions` / `users_profile` rows invisible; another request's decision, authorization or renewal rows invisible | As stated |
| OT-9 | Live index check: unique, partial `WHERE consumed_xact IS NOT NULL`, column type `xid8` | Present |
| OT-10 | `emergency_v1_current_ticket()` with two rows forced to match (test-only: index disabled in a rolled-back transaction) | Raises (fail closed); no data returned |
| RG-1 | **Resolver returns exactly the current ticket.** Before consumption: no row. After consuming A, with tickets B and C pending and D consumed in another transaction: exactly A's `ticket_id`, `actor_id`, `request_id`, `patient_id`, `record_id`, `purpose`. Catalog and plan check: the resolver references only `emergency_v1_read_tickets`. | As stated |
| RG-2 | **`emergency_requests` SELECT without recursion.** As the helper owner in a valid ticket transaction, select the request row. | Exactly the one in-scope row; no `42P17`, no `54001`, no `42501` |
| RG-3 | **Locks without recursion.** `SELECT … FOR SHARE` on `emergency_requests`, `patients`, preferences and `emergency_actor_permissions`, in the §2.6c order. | Each succeeds and locks the in-scope row; no `42P17` |
| RG-4 | **In-scope retrieval succeeds.** Purpose `record` for record X: the patient row and record X (with its descriptor) are returned. Purpose `list`: every record of the approved categories is returned. | As stated |
| RG-5 | **Denials.** In the same transaction: another patient's rows; another request of the same clinician for the same patient; another clinician's request; a record outside the approved categories; record Y under a `record` ticket for X. | 0 rows each; audit or log inserts for them are rejected |
| RG-6 | **Summary-only ticket.** Purpose `summary`. | Summary items are visible; `medical_records` returns 0 rows for every record of the patient |
| RG-7 | **Restrictive policies still effective.** Re-run RA-2, RA-3, RA-4, RA-6 and RA-9 against the rewritten predicates. `pg_policies` shows a restrictive helper-owner policy for every helper table and command in §2.6d-2c, including `doctors` and `hospital_staff`. | All pass |
| RG-8 | **Graph is acyclic.** Derive the dependency graph from live `pg_policies` (`qual`, `with_check`) and the bodies of INVOKER functions for every node in §2.6d-2e, and compare with the documented graph. Plan (`EXPLAIN`, no execution) every helper table × command as the helper owner. | Graphs match; no cycle; no plan raises `42P17` |
| RG-9 | **Negative control.** In a rolled-back transaction, replace the `patients` helper policy with one that queries `emergency_requests` inline. | Selecting `patients` raises `42P17`, proving that RG-2, RG-3 and RG-8 would detect recursion |
| RG-10 | **Ticket and request disagree.** A ticket planted with a `patient_id` different from its request's. | The read is denied (`ticket_request_mismatch`); 0 rows; nothing delivered |
| RG-11 | **`doctors` / `hospital_staff`.** As the helper owner, with and without forged claims. | 0 rows from both tables in every case; the `emergency_requests` read raises no `42501` |
| TV-1 | **No pending-ticket visibility.** Three other clinicians hold pending tickets. As the helper owner: before consumption, and after consuming ticket A. | 0 ticket rows before; only A after |
| TV-2 | Column and command privileges of the helper owner on the ticket table. | No privilege on `token_digest` or `session_digest`; no UPDATE, INSERT or DELETE |
| TV-3 | **(Amended in Update 13.)** `abeha_v1_ticket_owner` catalog check: attributes as in §2.6d-2f; privileges on `emergency_v1_read_tickets` and `emergency_v1_ticket_followups` only (`has_table_privilege` FALSE for every other relation in `public` and `auth`); owns exactly two functions (`emergency_v1_ticket_consume`, `emergency_v1_ticket_followup_mark`). | As stated |
| TV-4 | **Consumption does not expose other tickets.** Consume A while B and C are pending. Then try an unknown token, an expired token, an already consumed token, and B's token with the wrong session. | The success returns only A's `ticket_id`. Every rejection raises the identical generic `ticket_rejected`, with no actor, session, request or record value of any ticket in the message, detail or hint. B and C are unchanged. |
| TV-5 | A deliberately buggy test-only helper (owned by the helper owner) selects all ticket rows. | Only the ticket consumed in this transaction; no digest columns |
| TV-6 | Reader, `fn_owner` and `helper_owner` select directly from the ticket table; reader and `helper_owner` call `emergency_v1_ticket_consume`. | Reader and `fn_owner`: `42501` on the table. `helper_owner`: only `T_cur`. Reader and `helper_owner`: `42501` on the function. |
| TV-7 | A test-only function owned by `abeha_v1_ticket_owner` selects from `patients`, `emergency_requests` and `medical_records`. | `42501` on each |
| PM-1 | `has_function_privilege` for each of `abeha_v1_reader`, `abeha_v1_fn_owner`, `abeha_v1_helper_owner`, `abeha_v1_ticket_owner`, `service_role`, `anon`, `authenticated` and a role with PUBLIC rights only, on each function in §2.6d-2g. | Equals the matrix exactly |
| PM-2 | `prosecdef`, `provolatile`, owner and `proconfig` (`search_path`) of each function in §2.6d-2g. | As documented |
| PM-3 | (a) A direct `service_role` UPDATE of a legacy `emergency_requests` row, rolled back. (b) A direct `service_role` call to `emergency_scope_is_valid`. | (a) Succeeds: the CHECK functions are executable. (b) `42501`. |
| FU-1 | **Send result after a committed read.** A separate transaction calls `emergency_v1_read_send_result` for a completed send, then (another read) for a failed send. | The follow-up is marked; exactly one audit row per call (`response_send_completed` / `success`, then `response_send_failed` / `info`), with the ticket's actor, patient and request |
| FU-2 | **Failure after a rolled-back read.** The read transaction is rolled back, then `emergency_v1_read_fail` runs. | The failure audit row is written. The ticket is still unconsumed and still consumable within its original window. |
| FU-3 | **Audit-only (helper-owner step; reworded in Update 16).** Inside a follow-up transaction, after the mark, a test-only helper (owned by the helper owner) selects from, and tries `FOR SHARE` on, `patients`, `emergency_requests`, `medical_records`, summary items, preferences, `users_profile`, `emergency_actor_permissions` and the ticket table. `pg_locks` is inspected for the whole follow-up transaction. | 0 rows from every table; the helper owner locks nothing. The only row lock in the transaction is the ticket owner's `FOR SHARE` on the one matched ticket (kind `fail`), or none (kind `send_result`). No patient, request, record, preference or credential row is locked. |
| FU-4 | **Out-of-scope audit rows.** In a follow-up transaction, insert an audit row for another actor, another patient or another request; a `record_authorized_prepared`, `summary_authorized_prepared` or legacy `record_delivered` row; a send event under a `fail` follow-up; a failure event under a `send_result` follow-up; a permitted event with the wrong outcome. | Every insert is rejected by the `WITH CHECK` |
| FU-5 | `access_logs` insert in a follow-up transaction. | Rejected |
| FU-6 | **Scopes never combine.** (a) Consume a ticket, then mark a follow-up. (b) Mark a follow-up, then consume a ticket. (c) Both states forced by a test-only plant in a rolled-back transaction. | (a) and (b): the second step is rejected and the first scope is unchanged. (c): the follow-up resolver raises; no audit row is written. |
| FU-7 | **One follow-up per transaction.** A second mark in the same transaction; a direct plant of a second row with the same `marked_xact`. | Rejected; unique-index violation |
| FU-8 | **Per-ticket limits and concurrency.** A second `send_result` for one ticket; a fourth `fail`; ten concurrent `send_result` marks for one ticket. | `attempts_exhausted`; `attempts_exhausted`; exactly one `marked` (details in FR-6 … FR-9, MS-1 … MS-8) |
| FU-9 | **Windows and states (amended in Updates 14 and 17).** (a) `send_result` 61 s after `consumed_at`. (b) `send_result` for a ticket that was never consumed. (c) `fail` later than `expires_at` + 60 s. (d) `fail` for a consumed ticket inside its window. | (a), (b), (c): result `rejected`, no row. (d): result `consumed_by_committed_read`, no row. The client response is the same generic one in all four. |
| FU-10 | **No metadata exposure.** An unknown token and a wrong session, for both kinds, against tickets in every state. The helper owner selects all follow-up rows while other clinicians have follow-ups. | Result `rejected` in every case, whatever the ticket's state, with no ticket value in any message, detail or hint. Only the row marked in this transaction is visible. |
| FU-11 | **Rollback and connection reuse.** A follow-up transaction is rolled back; then a new transaction runs on the same backend. | No follow-up row and no audit row remain; the attempt can be repeated; the new transaction has no follow-up scope |
| FU-12 | **Catalog.** The helper owner has no INSERT, UPDATE or DELETE on the follow-up table. The mark function is executable by `abeha_v1_fn_owner` only. The follow-up resolver matches §2.6d-2g. RG-8 re-run with the Update 13 nodes. | As stated; the graph is still acyclic; no `42P17` on the follow-up audit insert |
| FU-13 | **End to end.** Re-run FC-1 … FC-4 and CD-1, CD-2 and CD-4 with the real roles and policies. | Every failure and send-result audit row those tests expect is actually persisted |
| FR-1 | **Follow-up table catalog.** RLS enabled; policies exactly as in §2.6d-2h (names, command, role, permissive and restrictive); `has_table_privilege` / `has_column_privilege` for `abeha_v1_ticket_owner`, `abeha_v1_helper_owner`, `abeha_v1_reader`, `abeha_v1_fn_owner`, `service_role`, `anon`, `authenticated` and a PUBLIC-only role. | Ticket owner: INSERT and SELECT of `followup_id`, `marked_xact`, `ticket_id`, `kind`, `attempt_no` only (Update 16). Helper owner: its SELECT columns only. Everyone else: nothing. No role has UPDATE, DELETE or TRUNCATE. |
| FR-2 | **Ticket-owner SELECT policy.** Other clinicians hold committed follow-ups. A test-only function owned by the ticket owner selects all rows, before and after inserting its own. | 0 rows before; exactly its own row after; `42501` on any column other than `followup_id`, `marked_xact`, `ticket_id`, `kind` and `attempt_no` (Update 16) |
| FR-3 | **Ticket-owner INSERT policy (`FI`).** Test-only inserts, run by a test-only SECURITY DEFINER function owned by `abeha_v1_ticket_owner`, with: a `marked_xact` that is not the current transaction; an `actor_id`, `request_id`, `patient_id`, `record_id` or `purpose` different from the ticket's; a `ticket_id` that does not exist; a `kind` outside `fail` / `send_result`; `fail` for a consumed ticket; `send_result` for an unconsumed ticket; either kind outside its window. | Every insert is refused by the policy with `42501`, **before** any foreign-key or CHECK constraint is evaluated (Update 17); a correct row is accepted |
| FR-4 | **No update or delete.** The ticket owner and the helper owner try UPDATE and DELETE on a follow-up row. | `42501` |
| FR-5 | **Other roles.** `service_role`, `anon`, `authenticated`, the reader and `fn_owner` select from and insert into both ticket tables. No role is a member of `abeha_v1_ticket_owner`. | `42501` for each; `pg_auth_members` has no row for the role |
| FR-6 | **Attempt allocation.** Three sequential `fail` follow-ups for one ticket (three rolled-back reads), then a fourth. The rows are checked against the constraint `emergency_v1_ticket_followups_attempt_key`. | Attempt numbers 1, 2, 3 in order; the fourth returns `attempts_exhausted` and inserts nothing |
| FR-7 | **Allocation after a rolled-back mark.** A `fail` mark is rolled back, then repeated. | The repeat gets the same attempt number; no gap |
| FR-8 | **Concurrent, same ticket** (conflicts arbitrated by `emergency_v1_ticket_followups_attempt_key`). (a) Ten concurrent `send_result` marks. (b) Three concurrent `fail` marks. (c) Two concurrent `fail` marks where the first then rolls back. | (a) Exactly one is `marked`, nine are `attempts_exhausted`. (b) All three are `marked` with numbers 1, 2 and 3, each used once. (c) The second is `marked` with the number the first released. |
| FR-9 | **Cross-ticket isolation.** Concurrent marks for two different tickets of two clinicians. Then a test-only function owned by the ticket owner tries to read ticket B's follow-up from ticket A's transaction. | Both marks succeed with attempt 1 and neither waits on the other; the read returns 0 rows |
| FR-10 | **Function boundary (refined in Updates 15 and 17).** Catalog: the ticket owner owns exactly `emergency_v1_ticket_consume` and `emergency_v1_ticket_followup_mark`, and has privileges on exactly the two ticket tables. The follow-up table has a unique constraint named exactly `emergency_v1_ticket_followups_attempt_key` on `(ticket_id, kind, attempt_no)`. Body check: the mark function reads `emergency_v1_ticket_followups` only through `RETURNING followup_id` and the own-transaction check (`marked_xact = pg_current_xact_id()`); both functions read the ticket table only by equality on `token_digest` or on the current transaction id. | As stated |
| AE-1 | **Outcome constraint unchanged.** Compare the `outcome` CHECK definition before and after 010. | Identical: `success`, `denied`, `info` |
| AE-2 | **Event list is exactly §4.7.** Parse the new `event_type` CHECK. | Exactly the 42 names; all 16 legacy names present |
| AE-3 | **Legacy rows.** Every existing audit row, and a new row for each legacy event with each legacy outcome it uses. | All valid |
| AE-4 | **Old names are not outcomes.** Insert a row with `outcome` = `authorized_prepared`, `read_failed`, `client_cancelled`, `storage_timeout`, `connection_lost`, `send_completed`, `send_failed`, `approved` or `declined`. | Each rejected by the outcome CHECK |
| AE-5 | **Mapping.** For each event in the §4.7 mapping table, the writing function stores the mapped outcome. | As in the table |
| AE-6 | **Unknown event.** Insert `response_send_attempted` and an arbitrary unknown name. | Rejected by the event CHECK |
| AE-7 | **Wording.** A successful v1 read. Search the audit rows, the API response and the UI strings. | `record_authorized_prepared` then `response_send_completed` as two rows; the words "received", "viewed" and "delivered" do not appear for the v1 read |
| AE-8 | **Existing consumers.** The admin audit page and the review timeline RPC (009) with rows of the new event types. | They render; outcome is one of the three values |
| AT-1 | **No attestation privilege.** `has_table_privilege` and `has_column_privilege` for `abeha_v1_helper_owner`, `abeha_v1_ticket_owner`, `abeha_v1_fn_owner` and `abeha_v1_reader` on `emergency_request_attestations`; `pg_policies` for that table. | FALSE for every column and privilege; no policy names any of these roles |
| AT-2 | **Read chain never touches it.** In a valid read transaction for a Pathway B request with an attestation containing a sentinel string, a test-only helper selects from the attestation table; then run the record, list and summary reads. | `42501` on the direct select. All three reads succeed. The sentinel is absent from every result, audit row and log. |
| AT-3 | **G-AR unchanged.** No attestation-read RPC exists or is executable by any role before ATT-R1 … ATT-R8 and NARR-1 … NARR-5 pass. | As stated |
| FS-1 | **Rollback.** A read transaction rolls back; then `emergency_v1_read_fail`. | The ticket is unconsumed; one `record_read_*` event with outcome `info`; no `record_authorized_prepared` row exists |
| FS-2 | **Committed read, send fails.** A read commits; the client disconnects during the send. | `record_authorized_prepared` stands; `send_result` writes `response_send_failed`; a `fail` call for the same ticket returns `consumed_by_committed_read` and writes nothing (Update 17) |
| FS-3 | **No fail for a consumed ticket.** A read commits; `emergency_v1_read_fail` is called. | Result `consumed_by_committed_read`; no follow-up row; no failure event |
| FS-4 | **No send result for an unconsumed ticket.** A read rolls back; `emergency_v1_read_send_result` is called. | Result `rejected`; no row |
| FS-5 | **No follow-up event inside a read transaction.** In a transaction that consumed a ticket, the helper inserts each of the six follow-up events; and the mark function is called. | Every insert is rejected by `S_audit`; the mark is rejected |
| FS-6 | **Duplicate attempts.** The same `send_result` call repeated; the same `fail` call repeated four times. | One `send_result` row only, the repeat returns `attempts_exhausted`; `fail` rows 1 to 3, the fourth returns `attempts_exhausted` |
| FS-7 | **Ambiguous commit (refined in Updates 15, 16 and 17).** The connection is terminated while `COMMIT` is in flight: (a) the commit succeeded; (b) it did not; (c) the commit is still in progress when `emergency_v1_read_fail` is called (held with a test hook). | Nothing is sent in any run. (a) The `fail` mark returns `consumed_by_committed_read`, then `response_send_failed` is written. (b) The `fail` mark returns `marked` and the failure event is written. (c) The `fail` mark waits on its `FOR SHARE` lock of the one matched ticket row, then behaves as (a) or (b). The later `send_result` mark takes no row lock. Never both a `record_authorized_prepared` row and a failure event for the same read. See MS-5 and MS-6 for the exhausted case. |
| FS-8 | **Rejections and connection reuse.** An unknown token, a wrong session and an expired ticket for both kinds; then a normal read on the same backend. | Result `rejected` each time, the same generic client response, and no ticket metadata; the next transaction has neither a read scope nor a follow-up scope left over |
| AN-1 | **Shape of the mark function.** Catalog and source: `LANGUAGE plpgsql`, SECURITY DEFINER, fixed `search_path`; the source has no `EXCEPTION` keyword and no `EXECUTE`; the insert is `ON CONFLICT ON CONSTRAINT emergency_v1_ticket_followups_attempt_key DO NOTHING`. `pg_constraint` has a unique constraint of exactly that name on `(ticket_id, kind, attempt_no)`. The function returns the two-column result of §2.6d-2h. | As stated |
| AN-2 | **Simultaneous callers, first commits.** Two connections mark `fail` for one ticket; the first is held open after its insert, then commits. | The second waits, then is `marked` with attempt 2. For `send_result`, the second waits, then returns `attempts_exhausted`. |
| AN-3 | **Simultaneous callers, first rolls back.** As AN-2, but the first rolls back. | The second waits, then gets the **same** attempt number the first had. No gap. |
| AN-4 | **Retry exhaustion.** A fourth `fail` and a second `send_result`. | Result `attempts_exhausted`; no row; nothing raised; the calling transaction is still usable |
| AN-5 | **Constraint and policy failures (rewritten in Update 17).** PostgreSQL checks the RLS `WITH CHECK` before ordinary constraints. Cases (a) to (d) run on the disposable copy, in a rolled-back transaction, as a **test-only SECURITY DEFINER function owned by `abeha_v1_ticket_owner`** that issues the same `INSERT … ON CONFLICT ON CONSTRAINT emergency_v1_ticket_followups_attempt_key DO NOTHING` directly, with the real policies in force. **(a)** `ticket_id` that matches no ticket. **(b)** `kind` that is neither `fail` nor `send_result`, for a real ticket. **(c)** `attempt_no` = 4 with a valid in-window unconsumed ticket, kind `fail` and a matching scope. **(d)** A `followup_id` equal to an existing row's, with every `FI` condition satisfied and a free attempt number. **(e) Isolated constraint test:** as the **table owner** (the migration owner, which bypasses RLS), in a rolled-back transaction, insert a row whose `ticket_id` matches no ticket. | (a) `42501` (RLS, policy `FI`); the foreign key is never reached. (b) `42501` (RLS, policy `FI`); the `kind` CHECK is never reached. (c) `23514` (CHECK on `attempt_no`). (d) `23505` on the primary key, not treated as an attempt conflict. (e) `23503`. This proves the foreign key exists; it is **not** reachable through the ticket owner's insert path. In every case: no retry, no "taken", no row inserted, and the error propagates unchanged. |
| AN-6 | **Second follow-up in one transaction.** Call the mark twice; then, with the explicit check bypassed in a test-only copy, insert twice. | First case: `second_followup_in_transaction`. Second case: the `marked_xact` unique violation propagates and is not treated as an attempt conflict. |
| AN-7 | **RLS and permission errors propagate.** A test-only copy that skips the state check inserts `fail` for a consumed ticket; a copy run by a role without INSERT. | `42501` in both; not retried; no row |
| AN-8 | **No enumeration during allocation.** With committed follow-ups of the same ticket and of other tickets present, capture every row the function reads (statement log on the disposable copy). | It reads no follow-up row of another transaction; it still allocates the correct number |
| AN-9 | **Lock timeout while waiting.** The first caller holds its insert open for longer than `lock_timeout`. | The second gets a lock-timeout error; no row; nothing recorded as a success |
| AN-10 | **Isolation level.** Call the mark inside a REPEATABLE READ and a SERIALIZABLE transaction. | Rejected before any insert |
| AN-11 | **`FOR SHARE` on the ticket (refined in Update 16).** (a) A consume is in flight when `fail` is marked. (b) A `fail` mark holds the lock when a consume starts. (c) The ticket owner tries to consume an expired ticket through a test-only update. (d) `pg_locks` during a `fail` mark and during a `send_result` mark, with other tickets pending. | (a) The mark waits, then is rejected if the consume commits. (b) The consume waits, then proceeds. (c) Rejected by the `WITH CHECK`. (d) `fail`: exactly one row lock, on the ticket matched by the supplied token; no other ticket and no row of any other table is locked. `send_result`: no row lock. |
| AE-9 | **Denied retrieval (Update 15).** A v1 read denied by the validator, for a Pathway A and a Pathway B request, for each reason code. Then the helper tries to insert `clinician_breakglass_denied`, `authorization_denied`, `scope_digest_mismatch`, and `record_access_denied` with outcome `success`, in a read transaction. | One `record_access_denied` / `denied` row per denial, with the reason code in `detail` and the request's clinical code in `reason_code`. Every other insert is rejected by `S_audit`. |
| AN-12 | **Arbiter column privileges without row visibility (Update 16).** (a) `has_column_privilege` for the ticket owner on `ticket_id`, `kind` and `attempt_no` of the follow-up table. (b) With committed follow-ups present for the same ticket (earlier attempts) and for other clinicians' tickets, a test-only function owned by the ticket owner selects `ticket_id, kind, attempt_no` from the table, before and after its own insert. (c) The mark runs when attempt 1 is already committed by an earlier transaction. (d) A test-only copy of the role without SELECT on one arbiter column runs the same insert. | (a) TRUE for all three. (b) 0 rows before; only its own row after; no earlier attempt and no other clinician's row is ever returned. (c) The insert does nothing for attempt 1 and takes attempt 2, and the earlier row is still not readable. (d) `42501`. |
| MS-1 | **Result `marked`.** A read rolls back; `emergency_v1_read_fail` is called. A read commits; `emergency_v1_read_send_result` is called. | `marked` with a `followup_id` in both; the audit event is written. In the first case the read still failed: `marked` only confirms the follow-up row (Update 19). |
| MS-2 | **Result `consumed_by_committed_read`.** A read commits; `emergency_v1_read_fail` is called with the correct token and session, inside the window. | `consumed_by_committed_read`; no follow-up row; no failure event |
| MS-3 | **Result `attempts_exhausted`, ticket unconsumed.** Three rolled-back reads of one ticket, each with a `fail` follow-up; then a fourth rolled-back read and `fail` call. | `attempts_exhausted`; the ticket is still unconsumed; exactly three failure events exist; the server log has the fourth with `ticket_id` and the result only |
| MS-4 | **Result `rejected`.** Unknown token; correct token with a wrong session; expired ticket outside the window; an invalid kind value. Each is tried against tickets that are unconsumed, consumed, and exhausted. | `rejected` every time, identical whatever the ticket's state; no row |
| MS-5 | **Ambiguous commit after three earlier `fail` follow-ups, commit failed.** Three failure follow-ups exist; a fourth read loses its connection during `COMMIT` and the commit did not happen. | The `fail` mark returns `attempts_exhausted`. The server does **not** call `send_result`. No `response_send_failed` row and no fourth failure event exist; nothing was sent; the log and counter record it. |
| MS-6 | **Ambiguous commit after three earlier `fail` follow-ups, commit succeeded.** As MS-5, but the commit happened. | The `fail` mark returns `consumed_by_committed_read` (decided before attempt allocation). The server calls `send_result` and `response_send_failed` is written. |
| MS-7 | **Only one result starts recovery (rewritten in Update 18).** Drive the runner with each result of the **initial** `emergency_v1_read_fail` call (stubbed), and with a lock-timeout error. | `marked`: the failure event is written, no retry. `consumed_by_committed_read`: `send_result` is called, no retry. `attempts_exhausted`: log and counter only, no retry, no `send_result`. `rejected` and the lock-timeout error: **no `send_result` is called on that result**, and exactly one retry is made (its outcomes are MS-9 … MS-13). |
| MS-8 | **All four results stay on the server (rewritten in Update 19).** Drive the runner so that the follow-up returns each of `marked`, `consumed_by_committed_read`, `attempts_exhausted` and `rejected`, on a failure path with the client **still connected**, and again with the client **disconnected**. Capture the HTTP response, headers, cookies, URLs, the client bundle and the server log. | (1) **Connected:** the client receives the identical generic failure response (same status, headers and body) for all four results, including `marked`. (2) **Disconnected:** no response is delivered in any of the four cases; the follow-up still runs. (3) No internal result name, token value, ticket identifier or ticket metadata appears in any browser-visible location. (4) The server log holds only the permitted fields (`ticket_id` and the result name). (5) `marked` is not treated as success anywhere: with a `marked` failure follow-up there is no `record_authorized_prepared` row, no content was sent, and no UI or report shows the read as authorized, retrieved or delivered. |
| MS-9 | **Initial `rejected`, retry `consumed_by_committed_read`.** | `send_result` is called after the retry and `response_send_failed` is written. No failure event exists. One retry only. |
| MS-10 | **Initial lock-timeout error, retry `consumed_by_committed_read`.** The first call times out behind an in-flight commit; the commit then succeeds. | `send_result` is called after the retry and `response_send_failed` is written. No failure event exists. |
| MS-11 | **Initial `rejected`, retry `marked`.** | The failure audit event is written after the retry. `send_result` is not called. |
| MS-12 | **Retry `attempts_exhausted`.** Initial `rejected` or lock-timeout error; three `fail` follow-ups already exist for the unconsumed ticket. | No fourth database event; structured log entry and operational counter only; no `send_result`; no further retry |
| MS-13 | **Retry inconclusive.** Initial `rejected` or error; the retry returns `rejected`, and separately errors again. | No `send_result`; **no second retry** (the mark function is called exactly twice in total); server log entry only; no database event |
| MS-14 | **No direct trigger.** For an initial `rejected` and an initial lock-timeout error, record every call the runner makes before the retry returns. | `emergency_v1_read_send_result` is not called before the retry's result is known. It is called afterwards only if that result is `consumed_by_committed_read`. |
| MS-15 | **Never both events for one committed read.** Run every path of MS-1 … MS-14, FS-1 … FS-8 and the ambiguous-commit cases against real tickets, including a lost reply to an initial call that had already written its failure event. Then, for each read, list its audit rows. | No read has both a `record_authorized_prepared` row and a `record_read_*` failure event. No read that committed has a failure event; no read that did not commit has a `response_send_*` event. The lost-reply case may leave two failure events (attempts 1 and 2) for one failed read and nothing else. |
| SW-1 | **Inside the window.** A read whose transaction took 14 s; the send result becomes known 40 s after commit. | `marked`; the `response_send_*` event is written |
| SW-2 | **Outside the window.** The send result becomes known 61 s after the read transaction started (and, separately, 50 s after commit of a 14 s transaction). | `rejected`; no `response_send_completed` or `response_send_failed` row; `record_authorized_prepared` unchanged; a server log entry with `ticket_id`, the observed result and "outside follow-up window" |
| SW-3 | **Reading a missing event.** The admin audit view and any report over a read that has `record_authorized_prepared` but no send-result event. | Shown as "send result not recorded". Never shown as sent, failed, received or viewed. |
| SW-4 | **No invented deadline.** Static check of the runner and this blueprint. | No send timeout is configured or asserted unless the owner approves one under G-TX; the window is measured from `consumed_at` (read-transaction start) and is not extended |
| TK-16 | Pooled isolation with tickets: after request A (actor A) on a connection, request B (actor B) on the same backend sees no row with `consumed_xact` of B's transaction except B's own | As stated |

**Failure, cancellation and pool hygiene:**

| ID | Scenario | Expected |
|---|---|---|
| FC-1 | **Connection loss** mid-transaction (backend terminated via `pg_terminate_backend`) during the storage fetch | Storage request aborted; plaintext never produced or discarded; generic 503; the connection is **destroyed**, not returned (the pool's total count drops, then refills); failure audit written on a fresh connection |
| FC-2 | **`transaction_timeout`** fires during a slow storage fetch | Same as FC-1 (the session is terminated by the server) |
| FC-3 | **Client cancellation** before commit (the HTTP request is aborted during the storage fetch) | Storage fetch aborted (the mock observes the AbortSignal); `ROLLBACK`; event `record_read_client_cancelled` (outcome `info`); no plaintext retained |
| FC-4 | **Storage timeout** (8 s) | Abort; rollback; generic 503; connection healthy and returned |
| FC-5 | **Pool exhaustion:** 20 concurrent requests against a pool of 5 | At most 5 open transactions (`pg_stat_activity` for the role ≤ 5). Queued requests wait at most 2 s; the excess gets an immediate 503 "busy"; no transaction is opened without a slot; the per-user limit of 2 is enforced. |
| FC-6 | Health gate: after a `ROLLBACK` whose acknowledgement failed, the connection is not reused | Destroyed |
| FC-7 | Plaintext hygiene: on every failure path the buffer is zeroed and dereferenced (instrumented test hook) | As stated |

**Deadlock detection and recovery:**

| ID | Scenario | Expected |
|---|---|---|
| DL-1 | **Forced deadlock:** a test-only writer deliberately locks in **reverse** order against a v1 read transaction | PostgreSQL raises `40P01` within about `deadlock_timeout`. If the reader is aborted, it returns a generic 503 and **no content**. If the writer is aborted, it retries (bounded) and succeeds or fails visibly. |
| DL-2 | Reader aborted by deadlock **after** storage and decryption but before commit | Plaintext discarded; **no response content**; at most one optional retry within 15 s total |
| DL-3 | Writer deadlocked 4 times in a row (forced) | 3 retries with back-off, then a visible failure with an audit row; no partial writes |
| DL-4 | Deadlock counter and alert emitted | As stated |

**Commit and delivery semantics:**

| ID | Scenario | Expected |
|---|---|---|
| CD-1 | Successful read | Event `record_authorized_prepared` (outcome `success`) written **in** the read transaction; after the send, a separate `response_send_completed` event, provided the send result is known inside the 60 s follow-up window (Update 17; see SW-1 … SW-4). Nowhere is "received" or "viewed" recorded. |
| CD-2 | Client disconnects **after** commit, during send | `record_authorized_prepared` stands; `response_send_failed` recorded best-effort, inside the 60 s follow-up window only (Update 17); no claim of receipt |
| CD-3 | Preference change (or credential revocation) committed **after** the read commit but before or during the send | That response is still sent (not retroactively revoked); the **next** read is denied |
| CD-4 | Commit failure | Nothing sent; no `record_authorized_prepared` row persists (it was in the rolled-back transaction); failure audit only |

### 7.1a F1 test set (conditions C4, C5, C6, C7)

**Actors (synthetic, temporary, rolled back):**
- **Clinician X:** a `doctor` at Hospital A, **not** the patient's owner, with **no** consent rows for the patient.
- **Patient P:** a synthetic patient with records of ≥ 3 types (lab_report, radiology, discharge_summary).

Queries run **as X** (`SET LOCAL ROLE authenticated` plus JWT claims).

| ID | Setup | Expected |
|---|---|---|
| **F1-P1** | Precondition: X has no owner relation to P (`is_patient_record_owner` false for every P record) and **0** active consents for P | Holds, or the test aborts |
| **F1-P2** | Control: with **no** emergency grant, X selects P's `medical_records` | 0 rows (proves no other path) |
| **F1-N1** | Active `dual-pathway-v1` break-glass grant for X/P, `allowed_record_types` **NULL**. A NULL scope cannot pass `ck_dp1_categories`, so inside the rolled-back test only that one CHECK is temporarily dropped to plant the row (defence-in-depth). | Direct `SELECT` = **0 rows** |
| **F1-N2** | Same, scope **`'{}'`** (empty; valid summary-only break-glass) | **0 rows** |
| **F1-N3** | Same, scope **`{lab_report}`**, querying lab reports | **0 rows** |
| **F1-N4** | Same, scope **all three types**; `SELECT id, ipfs_cid, encryption_key_ref FROM medical_records WHERE patient_id = P` | **0 rows**: no row, CID or key reference via direct RLS (C6) |
| **F1-N5** | Active `dual-pathway-v1` **standard_otp** grant (summary true, 0–3 categories) | **0 rows** |
| **F1-N6** | Active row with an **unknown** policy (`'future-policy-x'`, pathway NULL) | **0 rows** (fail closed) |
| **F1-S1** | Sensitivity check: the **same** X/P with an active **legacy** grant (`break-glass-v2`, scope `{lab_report}`) | Lab reports visible (proves F1-N* fail because of the policy, not the setup) |
| **L-ORACLE** | Copy the **verbatim 003 body** into `pg_temp.legacy_has_active_emergency_access`. For every combination of `policy_version` ∈ {NULL, `break-glass-v1`, `break-glass-v2`} × scope ∈ {NULL, `'{}'`, `{lab_report}`, all types} × status ∈ {approved, active, pending, expired, rejected} × {closed, open} × {expired, unexpired} × {same hospital, other hospital (doctors / staff mismatch)} × {requester, other user} × record_type ∈ the 3 types, compare `has_active_emergency_access` against the oracle. | **Identical for every legacy combination** (C1, C5) |
| **L-ORACLE-v1** | Same matrix with `dual-pathway-v1` | Live function **false** everywhere (the oracle may be true; that difference is the intended narrowing) |
| **L-LIVE** | The pre-migration behaviour snapshot (§1.4 item 11) recomputed after migration | Identical |
| **F1-A1** | `pg_proc` before and after: identity arguments, return type, `prolang`, `prosecdef`, `provolatile`, `proconfig`, `proowner`, **`proacl::text`** and the **`aclexplode(proacl)`** rows (including any PUBLIC entry) | All identical to the verified live snapshot (C7, RV-4) |
| **F1-A2** | `has_function_privilege(…, 'EXECUTE')` for `anon`, `authenticated`, `service_role` and `postgres`, plus the PUBLIC entry from `aclexplode` (`grantee = 0`), before and after | **Identical to the verified pre-migration results.** No assumed values. |
| **H-1…50** | Existing `database_integration_test.sql` (wrapped), especially the emergency-session RLS cases | All 50 pass |

### 7.2 Existing suites that must keep passing (unchanged files)

| Suite | Last result |
|---|---|
| `supabase/tests/007_synthetic_demo_persistence_test.sql` | 18 |
| `008_emergency_access_authorization_test.sql` | 37 |
| `009_emergency_admin_otp_review_test.sql` | 57 |
| `010_phase7l_emergency_lifecycle_test.sql` | 43 |
| `database_integration_test.sql` (temporary in-transaction 004 grant wrapper) | 50 |
| Phase 7L multi-connection concurrency harness (disposable copy DB) | all races single-winner |
| Jest | 809 |
| Python `ai-service` | 243 |
| `tsc`, lint | clean |

The application code is unchanged in 7M.2, so Jest, Python and `tsc` act as regression checks only.

---

## 8. Migration risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Auto-named constraint mismatch (F5) | Medium | Verify live names; fail the transaction if the names differ (no silent `IF EXISTS` drop without a re-add) |
| An existing row violates a new CHECK | Low (all new CHECKs are v1-scoped; one legacy row) | Live pre-scan; `ADD CONSTRAINT` validation aborts safely |
| Default privileges expose new objects (F3) | High if forgotten | Explicit REVOKE on every object plus M-priv tests |
| Live DB holds a `policy_version` outside the verified legacy set | Low (none written by repo code) | Stop-gate §1.4 item 9; owner decides; never silently change legacy access |
| `CREATE OR REPLACE` drops an attribute (for example SECURITY DEFINER), so the policy fails or behaves differently | Medium if attributes are not restated | Restate every attribute; F1-A1 / F1-A2 before and after comparison; in-migration guard aborts on mismatch |
| A future policy version is unintentionally excluded from the direct path | Intended (fail closed) | A future policy must opt in via a reviewed migration; documented in §2.1 |
| SEC-F4 remains open | Known | Tracked pre-production blocker (§2.2) |
| F2 exposure of new free-text columns | Resolved by design | Option B: free text only in the svc-only `emergency_request_attestations`; ATT-6 / ATT-10 tests |
| Deferred completeness trigger not exercised in rolled-back tests | Medium | Force it with `SET CONSTRAINTS … IMMEDIATE` (ATT-1/3); the dry run also commits a scenario on the disposable copy |
| Free-text narrative entering the legacy `reason` column on v1 rows | Resolved by design | `ck_dp1_reason_placeholder` (G-1c′ confirmed); ATT-7/8 |
| Design doc out of sync (fields placed on `emergency_requests` in design §7.2 / §8.1) | Certain until revised | Design-doc revision required before 7M.6 |
| `emergency_otp_receipts.status` default on existing rows | Low | Partial index scoped to the new purpose; 009 RPCs unaffected; 009 suite must pass |
| Audit CHECK replacement drops a value | Low | Superset built from the live definition; M-audit asserts every old value |
| FK cycle (`emergency_requests` ↔ `patient_representatives`) | Low | Representatives do not FK to requests; one direction only |
| Lock time on `emergency_requests` | Low (tiny table) | Single transaction; local only |
| Later RPCs forget to set `policy_version` | Medium | `ck_new_pathway_policy` rejects new pathways without v1 |

---

## 9. Execution and rollback plan (for the approved apply, later)

### 9.1 Preconditions (approval gates G-1 … G-3)
- **G-1:** owner approves this blueprint. F1 is approved in principle, F2 = Option B is chosen and G-1c′ is confirmed; the allowlist confirmation is pending (§11). **Update 20:** the owner has stated that G-1a is approved. **Update 32:** the G-1b allowlist predicate is confirmed (OD-30-5), and drafting of 010 is authorized (OD-30-3, drafting only).
- **G-2:** owner authorizes live verification and the dry run against the Docker stack that is already running (Update 16). This phase did not start, stop, restart or reconfigure it, and no restart is required or requested. **Update 21:** G-2 remains open; item 10c is only partially verified (§1.3a). **Update 22:** item 10g has been verified on a disposable copy (17 Nov 2026); G-2 still remains open. **Update 23:** the §2.6d-1 step-3 `SET LOCAL` probe has been verified on a disposable copy; the §7.1i role-default TT-1 remains unverified; G-2 still remains open. **Update 24:** that probe is the capability probe TT-CAP-1; the authoritative TT-1 (§7.1i) remains unverified and needs an isolated PostgreSQL instance or cluster; G-2 still remains open. **Update 26:** proposals D1 to D8 are recorded, all awaiting owner approval; the isolated environment (D8) is not provisioned or authorized; G-2 still remains open. **Update 29:** D1 to D8 owner approved as design decisions only; no stage is authorized; G-2 still remains open. **Update 31 (OD-30-1):** G-2 is narrowed to Migration 010; it now waits only on the §9.4 dry run; TT-1 and the 10c RPC check move to 7M.6 readiness (G-PG17, G-TX). G-2 still remains open.
- **G-3:** after the live verification (§1.4), owner approves the drafted `010_*.sql` and the new test file.

### 9.2 Baseline (record before anything)
- `git status --porcelain`; `schema_migrations`.
- Row counts: `emergency_requests`, `emergency_access_audit`, `emergency_actor_permissions`, `emergency_permission_events`, OTP challenges and receipts, `emergency_reviews`, `emergency_contacts`, `users_profile` by role, `access_logs`, outbox by status, `blockchain_transactions`, consents, `medical_records`.
- Live definitions of the constraints and the function to be replaced.
- Grant snapshot (`has_function_privilege` / `has_table_privilege` for anon, authenticated, service_role).
- `emergency_contacts` policies.
- AI file hashes.

### 9.3 Backups
- `pg_dump` **schema** and **data** of the application database, saved to the scratchpad (the 7K pattern). Record the file sizes.
- Docker volume `supabase_db_ABEHA` is preserved. **Never** `supabase db reset`, volume removal, or hosted Supabase.

### 9.4 Dry run (disposable database)
**Safety rules (RV-6):**
- **Never** `DROP DATABASE` on a pre-existing or unidentified database.
- **Never** touch Docker volumes (`docker volume rm/prune`), `supabase db reset` or `supabase stop`.
- The application database `postgres`, `_supabase`, `template0`, `template1` and any database not created by the current run are **protected**.

**Procedure:**
1. **Generate a unique name for this run:** `abeha_p7m2_dryrun_<UTC yyyymmddThhmmss>_<8 random hex>`, plus a run id (a random UUID) recorded in the run log.
2. **Pre-check:** `SELECT 1 FROM pg_database WHERE datname = <name>` must return **no row**. If the name exists, **abort**: do not reuse it and do not drop it.
3. **Create** the database, then **immediately** mark it: `COMMENT ON DATABASE <name> IS 'abeha-dryrun run_id=<uuid> created_at=<ts> creator=phase7m2'`. Record the name, run id and the database `oid` in the run log.
4. **Populate it** from a `pg_dump` of public, auth and extensions (the 7L method: extensions pre-created, restored as `supabase_admin`). Reads from `postgres` only; **no write to `postgres`**.
5. Apply 010 there, then run the new suite plus 007, 008, 009, 010-lifecycle, the wrapped harness, and the 7L concurrency harness if relevant. Also rehearse the corrective path (§9.6) there.
6. **Cleanup, only after a positive identity check.** All of these must hold:
   - the name matches the generated pattern **and** equals the run-log name;
   - the database `oid` equals the run-log oid;
   - `shobj_description(oid, 'pg_database')` equals the marker written in step 3;
   - the name is not on the protected list.

   Only then: `DROP DATABASE <name> WITH (FORCE)`. **If any check fails, do not drop**; leave the database and report it to the owner.
7. Verify afterwards: the `pg_database` listing equals the pre-run listing, `postgres` row counts equal the baseline, and the volume list is unchanged (read-only `docker volume ls`).

### 9.5 Transactional application
- On `postgres`: `BEGIN;` → 010 body (with guards and assertions) → `schema_migrations` row → `COMMIT;`, using the same method as 007–009. Re-verify the method from the 7K evidence before running.
- Then run all suites (rolled back) and compare against the baseline. Everything must match, apart from the new objects and the `schema_migrations` row.

### 9.6 Failure handling and forward correction
- **During apply:** any error aborts the transaction, so nothing changes. Fix the draft, re-run the dry run, and re-request approval.
- **After commit:** **forward corrective migration** (`011_…`) only, reviewed and dry-run first.
  - The new objects hold no data until 7M.3+, so a corrective migration may drop **empty** new objects, but only after an assertion that they are empty.
  - **Never** drop or rewrite rows in `emergency_access_audit`, permission events, reviews or any append-only table.
- If **F1** misbehaves (for example, a legacy regression is found): first disable the affected feature. Then apply a reviewed corrective migration that fixes the **allowlist or body** while keeping `dual-pathway-v1` excluded. Restoring the original 003 body is allowed **only** when an assertion proves no `dual-pathway-v1` rows exist, because it re-opens the empty-scope path.
- **Never**, in any rollback:
  - restore broad `emergency_contacts` policies;
  - re-grant `rpc_admin_grant/revoke_emergency_permission`, the v3 contact branch, or v3 create/authorize;
  - use retired permissive functions as a fallback (design §13.2).
- Application impact is nil: no app code uses the new objects in 7M.2. `ENABLE_EMERGENCY_ACCESS` stays false.

---

## 10. Runtime verification checklist (at apply time)

| # | Check | When |
|---|---|---|
| R1 | The existing Docker stack is running (it is not restarted); containers and volume confirmed healthy by read-only checks, with the owner's authorization | Before |
| R2 | `schema_migrations` = `001…009` | Before |
| R3 | Live constraint names and definitions match §1.4 items 2–3; the legacy row's `pathway` recorded | Before |
| R4 | Default privileges confirmed; `has_active_emergency_access` = 003 body | Before |
| R4a | **Legacy `policy_version` inventory ⊆ {NULL, `break-glass-v1`, `break-glass-v2`}**, otherwise STOP (§1.4 item 9) | Before |
| R4b | Function attribute and ACL snapshot plus legacy behaviour snapshot recorded (§1.4 items 10–11) | Before |
| R9a | F1-A1 / F1-A2 identical; L-ORACLE and L-LIVE identical for legacy; F1-N1 … N6 = 0 rows | After |
| R5 | Baseline counts, grants, policies and hashes captured; backups written | Before |
| R6 | Dry run on the disposable copy: new suite plus all existing suites pass; copy dropped | Before |
| R7 | Owner approval of the exact SQL (G-3) | Before |
| R8 | Apply in one transaction; `schema_migrations` = `001…010` | During |
| R9 | All suites (new plus 007–010-lifecycle plus harness) pass on the live DB, rolled back | After |
| R10 | Counts identical to the baseline; no new object grants to anon/authenticated; `emergency_contacts` policies unchanged (4); admin/review grants unchanged; 004 RPCs not authenticated-executable | After |
| R11 | `ENABLE_EMERGENCY_ACCESS=false`; no accounts, capabilities, permissions or secrets created | After |
| R12 | Evidence written to `docs/evidence/test-results/phase7m2-*.txt` and a 7M.2 report | After |

## 11. Explicit approval gates

| Gate | Decision needed from the owner |
|---|---|
| **G-1a** | ✔ **Approved, as stated by the owner in the G-2 instruction of 16 Nov 2026.** That approval covered the blueprint through Update 19. Update 20 adds live verification results and one correction from them (set F grants, §2.6d-2c), which the owner should confirm. |
| **G-1f** | ✔ **Decided (Update 5):** freeze the disclosure scope after creation (IM-D), bind the approved digest in decisions, validate on every grant and retrieval, freeze identity once confirmed (IM-E) |
| **G-SC** (future, 7M.5/7M.6) | No grant, renewal, list, summary, access or delivery RPC is granted until DENY-1 … DENY-5, **PV-1 … PV-5, XP-7 (RPC level) and CRV-1 … CRV-13** pass, and each RPC is shown to call `emergency_scope_is_valid` (digest, preference version, **current credential**, and the pathway-correct consent **or** clinician-authorization record) before activation or storage |
| **G-TX** (Update 7, extended in Update 8; before 7M.6 read paths; **pending**) | Owner approval of: (a) adding a server-side PostgreSQL client dependency and a **local-only** server connection string (never the hosted URLs in `.env.local`); (b) the dedicated roles `abeha_v1_reader` (LOGIN), `abeha_v1_fn_owner` (NOLOGIN) and `abeha_v1_helper_owner` (NOLOGIN), their exact grants, the role-specific **restrictive plus permissive** RLS policies (§2.6d-2c, Update 11), the one-ticket-per-transaction index (§2.6d-2d), the acyclic dependency graph (§2.6d-2e), the ticket-only owner `abeha_v1_ticket_owner` (§2.6d-2f) and the privilege matrix (§2.6d-2g), and the audit-only follow-up scope (§2.6d-2h, Update 13; closes O-12-1); (c) the timeout values as role defaults; (d) pool, semaphore, queue and per-user limits; (e) the identity-ticket design (§2.6d-2b); (f) acceptance that a send result outside the 60 s follow-up window is not recorded in the database (best-effort audit, §2.6d-2h, Update 17), or instead an owner-approved send deadline. No v1 read path is enabled until **G-PG17** passes and **TX-1 … 12, LO-1 … 3, TT-0 … 1 and TT-5 (or TT-2 … 4 for the watchdog), RS-1 … 15, HC-1 … 9, TK-1 … 16, RA-1 … 11, OT-1 … 10, RG-1 … 11, TV-1 … 7, PM-1 … 3, FU-1 … 13, FR-1 … 10, AN-1 … 12, MS-1 … 15, SW-1 … 4, AE-1 … 9, AT-1 … 3, FS-1 … 8, IB-1 … 8, POOL-1 … 5, FC-1 … 7, DL-1 … 4 and CD-1 … 4** pass. **Update 31:** the 10c PostgREST RPC readability check is tracked here (moved from G-2), to be demonstrated by the issuer tests TK-3 and TK-5; still unverified. |
| **G-PG17** (Update 8; at live verification) | `server_version_num` ≥ 170000 and `transaction_timeout` available. If not: **STOP**, no upgrade; owner decides on the watchdog alternative. **Update 20:** steps 1 and 2 pass live (170011; setting present, context `user`). Step 3, the behavioural probe (then labelled TT-1; the capability probe TT-CAP-1 since Update 24) on a disposable copy, is **not run**. The gate stays **pending**. **Update 23:** step 3, the `SET LOCAL` probe, is **verified** on a disposable copy (17 Nov 2026; `FATAL 25P04` at about 15 s). The §7.1i role-default TT-1 is **unverified**, and the two TT-1 definitions conflict. **G-PG17 is not closed:** it awaits the owner's resolution of the TT-1 definitions and the required role-default verification. **Update 24:** the owner resolved the conflict: **TT-1 is the authoritative §7.1i role-default test**, and the verified step-3 probe is the capability probe TT-CAP-1. TT-1 and the connection-runner checkout verification (TT-5) are **unverified**; TT-1 needs a genuinely isolated PostgreSQL instance or cluster. **G-PG17 remains open.** **Update 25:** a consolidated TT-1 and TT-5 specification is proposed (owner decisions D1 to D8 pending); no test was executed and no status changed. **Update 26:** D1 to D8 consolidated into one decision record, all **awaiting owner approval**; Stage B provisioning not authorized. **G-PG17 remains open.** **Update 29:** D1 to D8 **owner approved as design decisions**; Stages B to E not authorized; TT-1 unverified. **G-PG17 remains open.** **Update 31:** TT-1 is tracked here as a 7M.6 readiness item (no longer under G-2); still unverified. **G-PG17 remains open.** |
| **G-1b** | F1 Option 1: ✔ **approved in principle** (conditions C1–C8). **Remaining:** confirm the explicit allowlist predicate (§2.1) replacing `IS DISTINCT FROM`; final approval of the exact SQL at G-3. **Update 32: ✔ allowlist predicate confirmed by the owner (OD-30-5).** Remaining: final approval of the exact SQL at G-3. |
| **G-1b′** | ✔ **Confirmed live (16 Nov 2026):** the legacy inventory is {NULL} only, one row, inside the verified set {NULL, `break-glass-v1`, `break-glass-v2`}. |
| **G-1c** | F2: ✔ **Option B chosen** (separate restricted `emergency_request_attestations`, §2.3) |
| **G-1c′** | ✔ **Confirmed (11 Nov 2026):** `ck_dp1_reason_placeholder`. For v1 rows, `reason = 'reason_code:' ‖ reason_code`; the clinical narrative lives only in `emergency_request_attestations.clinical_justification` |
| **G-1e** | Schedule the **design-doc revision** aligning design §7.2 / §8.1 with Option B and the RV-2 identity field names, **plus Update 5**: the canonical digest form (§2.6), the scope and identity freeze, and the revoke-and-recreate re-verification; **plus Update 6**: the separate Pathway B clinician authorization record (replacing the withdrawn `clinician_break_glass` decision), the preference-version invalidation that supersedes design §7.5's restrict-only rule, and the audit terminology (before 7M.6) (pending) |
| **G-1a** note | Every update is part of the complete-document review for G-1a: Updates 3 to 6 (010 objects: corrections, immutability, scope and identity freeze, pathway separation, preference invalidation) and Updates 7 to 19 (read transaction, runner safeguards, role separation, identity ticket, RLS audit, one ticket per transaction, acyclic RLS, ticket-only owner, privilege matrix, audit-only follow-up scope, the Update 14 corrections: follow-up RLS, audit event and outcome lists, no attestation access for the read helper, exclusive `fail` / `send_result`; and the Update 15 verification corrections: exact `attempt_no` allocation, the ambiguous-commit lock, and read-denial events; and the Update 16 corrections: `ON CONFLICT` column privileges, the follow-up locking boundary, and the Docker status; and the Update 17 corrections: internal mark results for the ambiguous-commit flow, the AN-5 test contexts, the frozen constraint name, and the send-result window; the Update 18 clarification of the two-attempt result flow; and the Update 19 client-response consistency correction). From Updates 7 to 19, the only effects on 010 are the validator's credential and lock behaviour, the SECURITY INVOKER attribute of the logic functions, their grants (§2.6d-2g), and the complete audit event list with the unchanged outcome constraint (§4.7). The runner, the four roles, the two ticket tables, the two resolvers and the dependency are 7M.6 (G-TX, G-PG17). **Update 20:** the owner has stated that G-1a is approved (see the G-1a row); G-TX and G-PG17 stay pending. |
| **G-AR** (future, 7M.6/7M.7) | No attestation-read RPC is granted and no feature using it is enabled until **ATT-R1 … ATT-R8** and **NARR-1 … NARR-5** pass |
| **G-F4-outbox** (future, 7M.6) | v1 record delivery must not write `ipfsCid` (or any descriptor) to the outbox; part of SEC-F4 |
| **G-1d** | F4: ✔ tracked as **SEC-F4**, a pre-production blocker (§2.2). Its separate hardening phase needs its own approval later. |
| **G-2** | Authorize live verification and the dry run on the **already running** Docker stack (Update 16). Docker is not to be started, stopped, restarted or reconfigured for this. **Update 20:** the read-only part was run on 16 Nov 2026 (§1.3a). **Update 21:** item 10c partially verified (claim-to-session binding verified on 17 Nov 2026). **Update 22:** item 10g verified on a disposable copy (17 Nov 2026; all six tests PASS). **Update 23:** the §2.6d-1 step-3 `SET LOCAL` probe verified (17 Nov 2026). **Update 24:** TT-1 definition conflict resolved; the verified probe is TT-CAP-1. **Still pending under G-2:** the PostgREST RPC part of item 10c, the authoritative §7.1i role-default TT-1 (isolated instance required), and the full §9.4 Migration 010 disposable-copy dry run. **Update 31 (owner decision OD-30-1): G-2 narrowed to Migration 010.** Still pending under G-2: **only the §9.4 dry run**. TT-1 moves to G-PG17 and the 10c RPC check to G-TX, both still open. **G-2 remains open.** |
| **G-3** | Approve the drafted `010_emergency_dual_pathway_foundation.sql` and `mig010_dual_pathway_foundation_test.sql` after the dry run. **Update 32:** drafting of both files is authorized (OD-30-3, drafting only); nothing is drafted yet; the dry run and G-3 itself are pending. |
| **G-4** | Approve applying to the local application database |

Hospital governance items Q1, Q3, Q8, Q9 and Q10 stay open and are **not** required for 010, because 010 enables nothing.
**SEC-F4 must be closed before any production or operational enablement** (it does not block 010).

---

## 12. Restrictions honoured in this phase
- Read-only file inspection and `git status` only. **No SQL was run against any database.**
- Docker was already running in the background according to the owner. It was neither started, stopped, restarted nor reconfigured, and its health was not verified (Update 16).
- No `010_*.sql` created; no source code or existing migration modified.
- No accounts, permissions, credentials, keys or flags; no Pinata or Besu; no git staging, commit, push, reset or clean.
- **Only file created:** `docs/PHASE_7M_2_MIGRATION_BLUEPRINT.md`.
- **Amendment (Update 30):** the statements above describe the documentation-only work up to Update 19. Later, separately authorized G-2 work did run SQL: read-only queries against the ABEHA database in `READ ONLY` transactions (Updates 20 and 21), and tests on two disposable copy databases that were created, tested and dropped after identity checks (Updates 22 and 23). Docker health was checked read-only from Update 20 onwards. No write to the ABEHA application database, no migration, no role creation in the ABEHA cluster and no Docker change occurred.
