# ABEHA Phase 7M.1 — Representative Authorization and Dual Emergency Access Architecture

**Status:** design proposal. The inspection below was **performed** against the live repository and local database.
**Revision 3 (10 Nov 2026)** records the project owner's decisions on Q2, Q4, Q5, Q6 and Q7 and on G4 (see §0). Q1, Q3,
Q8, Q9 and Q10 remain open as hospital governance gates (§15).
**Revision 4 (10 Nov 2026)** applies the owner's correction review R4-1 … R4-11 (§0.1). It is document-only, and no
accepted decision is reopened.
**Revision 5 (11 Nov 2026)** applies the final consistency corrections R5-1 … R5-8 (§0.2) from the Revision 4
consistency check. It is document-only; owner decisions are preserved, and the backup-routing decision is applied.
**Date:** 10 November 2026 · **Branch:** `dev/besu-phase2-verification` · **HEAD:** `8e45870`
**Scope:** patient-designated representatives, hospital credentialing, standard OTP-backed emergency access, critical
emergency break-glass, retrospective review, and Admin audit-only controls.

> **Execution boundary.** Design only. No application code, migration, database row, account, role, permission,
> feature flag, Docker state, external storage object, SMS or Besu state was changed in 7M.1. Every object named below
> was **verified** by read-only inspection (§2) unless it is marked *proposed*.
> - Revision 2 reconciles the user-supplied 7M.1 brief (reuse-first data model, richer nomination lifecycle, encrypted representative contacts, forward-only rollback, India legal notes) with that inspection.
> - Revision 1's parallel-table proposal is withdrawn in favour of extending existing structures.

ABEHA is an academic prototype that uses synthetic data only. This document is technical guidance; it is not legal advice
or a clinical protocol.

---

## 0. Decision log (project owner, Revision 3)

All durations and thresholds below are **configurable prototype policy, subject to hospital clinical and legal approval**.

| Item | Decision | Where applied |
|---|---|---|
| Confirmed | Family member or trusted person; one primary plus ordered backups; Admin audit-only; credentialing officer separate from Admin; two separate pathways; ABEHA never delays treatment; break-glass needs an authenticated, hospital-credentialed clinician, reliable ID, recorded justification, limited read-only access and retrospective review | §1, §4, §5–§7 |
| **Q2** | **Accepted.** 10-minute primary non-response timeout (Pathway A only), then the next active backup. **An explicit decline ends the request**; it is never re-routed for a different answer. `authority_status = verification_required` blocks authorization. Minors and guardianship are unsupported and routed to an approved external hospital process. The timeout never delays break-glass. | §5.3, §6.2–§6.3 |
| **Q4** | **Accepted with clarification.** One fixed **Emergency Summary** scope (allergies, current medications, important conditions, and blood type only with a displayable recorded value and source) **plus up to 3 additional record categories**. Exclusions are honoured per summary item and per category, shown as "withheld by patient preference" without content. Each item shows source, date and verification status. Blood type is labelled historical, needing clinical verification. | §7.5, §8.1 |
| **Q5** | **Accepted, revised values.** Break-glass: 30 min default (15–60), ≤ 3 renewals, **4 h hard cap from first activation, including the original grant**, new justification and audit per renewal, unused time not carried forward. Pathway A: 30 min default, **120 min maximum**, exact duration approved, no renewal. | §6.4, §7.4 |
| **Q6** | **Approved in principle only.** One synthetic Hospital A credentialing officer, designed but **not created**. 7M.4 must ask separately before creating the account. | §4.2 |
| **Q7** | **Accepted.** 100% of break-glass reviewed within 72 h. Alerts for: > 3 activations per clinician per 24 h; > 2 per patient per 24 h; break-glass within 30 min after a declined standard request. **Alerts never deny or block.** Requester never self-reviews. | §7.6 |
| **G4** | **Separate security mini-step (7M.2b)** before any representative-facing UI | §13, §13.3 |
| Q1, Q8, Q9, Q10 | Hospital legal/clinical governance gates | §15 |
| Q3 | Two-clinician manual identity resolution remains the proposed default for 7M.6 | §7.1, §15 |
| Operations | No pathway is operationally enabled before hospital approvals and the Phase 7N readiness checks | §13 |

### 0.1 Revision 4 corrections (owner review)

| # | Correction | Where applied |
|---|---|---|
| R4-1 | Pathway B rows **must** have `emergency_summary_scope = true`. Pathway A summary is optional and must be explicitly requested and approved. Both pathways allow 0–3 additional categories, separate from the summary. Category arrays are non-null on new-policy rows. Legacy rows are untouched. Authorization scope digest defined. | §7.2, §7.5, §8.1, §12 |
| R4-2 | **No automatic Emergency Summary backfill**, in any phase. Synthetic fixtures only where source and date are known. | §8.1, §13 |
| R4-3 | **G4 rollback corrected.** Never restore broad contact SELECT, Admin UPDATE/DELETE, or unmasked browser access. Disable and fix forward. | §13.2 |
| R4-4 | One absolute `response_deadline_at` per representative contact; OTP and receipt never outlive it; resend limits; atomic supersession before backup routing; late approval rejected; at most one active decision session | §5.3, §6.2, §6.5, §12 |
| R4-5 | Clinical reviewer bootstrap defined. A missing reviewer never blocks a grant: `pending_assignment` plus escalation. | §4.3, §7.6, §8 |
| R4-6 | Summary provenance strengthened: one row per fact, source date vs insertion time, append-only versions, server-assigned source and verification, no direct clinician SELECT, preference snapshot in scope | §7.5, §8.1, §10 |
| R4-7 | Key lifecycle expanded: separate keys, AAD, versions, rotation, backup, KMS, fail closed, no secrets generated | §8.2 |
| R4-8 | Manual identity-resolution evidence fields; trusted-server actor binding for every service-role RPC, including G4 | §7.2, §9.1 |
| R4-9 | Notification intent (durable, in the grant transaction) vs asynchronous delivery; failure never blocks | §7.2, §7.7, §12 |
| R4-10 | Canonical terminal status: a decline uses existing `rejected` plus a decision of `declined`. No new `declined` status. | §6.6 |
| R4-11 | Plan, tests, gates, checklist and definition of done updated. Q1, Q3, Q8, Q9, Q10 governance status unchanged. | §12, §13, §17 |

### 0.2 Revision 5 corrections (consistency check of Revision 4)

| # | Correction | Where applied |
|---|---|---|
| R5-1 | NULL-safe pathway constraints: new-policy rows need a non-NULL supported pathway, new pathway values need `policy_version = 'dual-pathway-v1'`, legacy rows stay valid; truth table added | §8.1, §12 |
| R5-2 | Pathway B summary requirement re-stated as NULL-safe; no category count can bypass it; full combination tests | §7.5, §8.1, §12 |
| R5-3 | Accurate savepoint semantics for the notice-intent insert, plus an idempotent recovery sweep; an aborted transaction never commits | §7.2, §7.7, §9, §12 |
| R5-4 | Review task **and** initial escalation intent inserted atomically with the grant; failure of either rolls back the whole grant; worker handles delivery and re-raise | §4.3, §7.2, §7.6, §8, §12 |
| R5-5 | §13.2 rewritten: **no permissive re-grant path of any kind** | §13.2 |
| R5-6 | **Owner decision:** no early backup routing. Wait for the absolute 10-minute deadline even after resend or attempt exhaustion. | §5.3, §6.5, §12 |
| R5-7 | `identity_basis` CHECK extended additively with `manual_two_clinician`; requirements for that value enforced | §7.2, §8, §8.1, §12 |
| R5-8 | Tests, stage gates, checklist and definition of done updated. Q1, Q3, Q8, Q9, Q10 remain open governance items. | §12, §13, §13.4, §17 |

## 1. Executive decision

ABEHA will support **two independent emergency-record authorization pathways**.

**A. Standard Emergency Access (OTP Approval)**
- For use when time permits.
- The **capable patient** approves or declines directly.
- If the patient cannot decide, an **applicable patient-designated representative** approves or declines that specific request.
- The OTP proves control of the registered contact channel only. A **separate explicit Approve** is mandatory.

**B. Critical Emergency Break-Glass (Immediate Clinician Authorization)**
- For use when the patient cannot decide and waiting could cause dangerous clinical delay.
- An already-authenticated clinician with **pre-incident, hospital-specific credentialing** obtains a narrowly scoped, read-only grant after the identity, credential and emergency-attestation checks.
- No patient OTP, representative OTP, representative approval, Admin approval, or credentialing-officer approval at request time.

**Separation:**
- These are **separate server-side and database authorization operations**.
- A failed, expired or unanswered Pathway A flow **never** turns into break-glass. The clinician must explicitly start Pathway B and independently meet its criteria.
- There is no client flag such as `skip_otp`. Client-supplied role, representative status, hospital permission, urgency or outcome is never trusted.

**Roles:**

| Role | Responsibility |
|---|---|
| Patient | Controls nominations; decides while capable |
| Nominated representative | Request-specific approve or decline, where the authority policy permits |
| Emergency clinician | Requests access; may use break-glass if pre-credentialed and clinically justified |
| Hospital Credentialing Officer | Facility-scoped staff eligibility, managed before any incident |
| Clinical reviewer | Independent retrospective review |
| System Admin | Audit and monitoring only |

**Operational status:** disabled. `ENABLE_EMERGENCY_ACCESS=false` is unchanged and stays false until implementation,
testing, clinical and legal governance, credentialing and operational readiness are approved.

---

## 2. Inspection results (7M.1, read-only)

**Method:**
- `git status`, `git log`, file listings.
- `SELECT` against the catalog (`information_schema`, `pg_policies`, `pg_proc`, `pg_constraint`, `has_function_privilege`).
- Row counts.

No writes of any kind.

### 2.1 Repository and migrations

| Item | Verified |
|---|---|
| Working tree | 206 porcelain lines, nothing staged. Since the end of 7L the only changes are `README.md`, `docs/PHASE_7L_FINAL_INTEGRATION_REPORT.md` and this document. All earlier dirty and untracked work is preserved. |
| `supabase/migrations/` | `001` … `009` (`009_emergency_admin_otp_review.sql` is the last) |
| `supabase_migrations.schema_migrations` | `001…009`, matching the files |
| `supabase/tests/` | `007_*`, `008_*`, `009_*`, **`010_phase7l_emergency_lifecycle_test.sql` (a test, not a migration)**, `database_integration_test.sql`, `phase7l_concurrency/` |
| Next migration identifier | **`010`** in `supabase/migrations/`. To avoid confusion with the test file of the same prefix, name it descriptively (for example `010_emergency_dual_pathway_foundation.sql`). Re-verify immediately before 7M.2. |
| Flags | `ENABLE_EMERGENCY_ACCESS=false`, `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS=false` |

### 2.2 Accounts, permissions, data

| Item | Verified |
|---|---|
| `user_role` enum | `patient, doctor, hospital_staff, emergency_personnel, admin`. No credentialing-officer, reviewer or representative roles. |
| Accounts by role | admin 1, doctor 3, hospital_staff 1, patient 3. **emergency_personnel 0.** |
| `emergency_actor_permissions` / `emergency_permission_events` | **0 / 0 rows.** No live permission exists to migrate or revoke. |
| `emergency_requests` | 1 legacy row (`policy_version` NULL, `expired`). Status enum: `pending, approved, active, expired, rejected`. `pathway` CHECK: NULL, `contact_verification`, `break_glass`. |
| `emergency_access_audit` | 11 rows. Columns: `event_type, actor_id, patient_id, emergency_request_id, reason_code, scope, outcome, detail, created_at`. |
| `emergency_otp_challenges` / `_receipts` | 1 / 0 rows. Digest-only CHECKs. `actor_id` FK → `auth.users`. Receipt `consumed_purpose` ∈ {`authorize_contact_pathway`, `synthetic_simulation`}. |
| `emergency_reviews` | 0 rows. Append-only; `status` ∈ {reviewed, follow_up_required, flagged_for_investigation}. |
| `emergency_contacts` | 1 row (synthetic) |
| `notifications` | 0 rows. `user_id` is required, so it can only address ABEHA account holders. |
| Representative / nomination / credentialing objects | **None.** No such tables. A function-name search for `%represent%`, `%nomin%`, `%credential%` returned 0. |
| Other | `access_logs` 14 · outbox `confirmed=2` · `blockchain_transactions` 2 · consents 3 (2 active) |

### 2.3 Grants on emergency RPCs (verified with `has_function_privilege`)

| Function(s) | `authenticated` | `service_role` | `anon` |
|---|---|---|---|
| `rpc_admin_grant_emergency_permission`, `rpc_admin_revoke_emergency_permission`, `rpc_admin_list_emergency_personnel` | **yes** | yes | no |
| `rpc_emergency_review_add`, `rpc_emergency_review_list` | **yes** | yes | no |
| `rpc_emergency_v3_*`, `rpc_otp_*`, `rpc_emergency_v2_revoke` / `_expire_sweep` / `_record_otp_event`, 004 RPCs, helper functions | no | yes | no |
| v2 `create_request` / `authorize` / `access_record` | no | no | no |

### 2.4 RLS (verified policy names and conditions)

| Table | Finding |
|---|---|
| `emergency_contacts` | SELECT: owning patient **OR `is_admin()` OR role ∈ {emergency_personnel, doctor}**, so every doctor can read every patient's contacts. UPDATE and DELETE: owner **or admin**. |
| `emergency_actor_permissions` | SELECT own or admin; writes only via RPC |
| `emergency_requests` | SELECT policy; INSERT and UPDATE are service-role only |
| `emergency_reviews` | SELECT admin only |
| `medical_records` | Zero-trust SELECT policy (harness: admin and unconsented doctor get 0 rows) |

### 2.5 Gaps against the decision

| # | Gap | Evidence | Resolution |
|---|---|---|---|
| G1 | Admin provisions emergency personnel | `rpc_admin_grant_emergency_permission` (authenticated; `emergency_require_admin`) | 7M.4: transfer to the credentialing capability, then revoke `authenticated` EXECUTE |
| G2 | Admin can record clinical reviews | `emergency_reviewer_may_review` admits admin | 7M.7: independent reviewer capability; Admin can view and flag only |
| G3 | The 009 "contact_verification" pathway sends the OTP to an **ordinary emergency contact**. A verified receipt plus the clinician's own authorize call grants access. There is no representative, nomination or explicit Approve. | `rpc_emergency_v3_authorize` contact branch | 7M.5: replace it with Pathway A, then retire the v3 contact branch |
| G4 | Over-broad contact visibility; Admin can change a patient's contacts | `emergency_contacts_*` policies | Representative data goes in a separately protected entity. **Owner decision:** fix in the standalone security mini-step **7M.2b** (§13, §13.3, tests §12.4) before any representative-facing UI, preserving the doctor OTP workflow. |
| G5 | Both pathways are decided inside one function (`rpc_emergency_v3_authorize`), branching on the stored `pathway` | 009 | 7M.5/7M.6: one distinct RPC per pathway |
| G6 | No capacity status, patient direct approval, requested duration, renewal, emergency summary, primary/backup representatives, or atomic invalidation on revocation | schema | 7M.2 onward |
| G7 | Fixed 30-minute grant (clamped 5–60); no renewal | 009 | Configurable per pathway; renewal is a new authorization event (§6.4) |
| G8 | Seeded `medical_records.file_size` placeholders | 7L finding | Not blocking; fix before binding size at delivery |
| G9 | Representatives may not be ABEHA users, but `notifications` requires `user_id` and OTP challenges FK `actor_id` → `auth.users` | constraints | Add a representative reference column (§8). Representative notices use a separate server-only queue. |
| G10 | The Emergency Summary (Q4) **cannot be represented safely in the current schema**. (a) `allowed_record_types` is a `record_type[]` of file categories, and the "≤ 3" limit is enforced only inside `rpc_emergency_v3_create_request`, with no table CHECK. (b) `patients.allergies`, `current_medications` and `chronic_conditions` are free text, and `blood_type` is an enum, with **no per-item source, date or verification status** (only the row's `updated_at`). | `pg_constraint` on `emergency_requests`; `patients` columns; 009 line 285 | Required adjustment, documented in §8.1. Do **not** add the summary as a `record_type` value and do **not** bypass the category limit. |

### 2.6 Existing foundations to reuse

| Foundation | Status |
|---|---|
| `emergency_requests` (grant lives on the request row: `status active`, `expires_at`, `allowed_record_types`, `closed_at`) | Reuse |
| `emergency_actor_permissions` + `emergency_permission_events` | Reuse as the credentialing permission store; 0 rows, so extension is safe |
| `emergency_otp_challenges` / `_receipts` (digest-only, attempt lock, `FOR UPDATE`, atomic consume; **real multi-connection race-tested in 7L**) | Reuse and extend with purpose and representative binding |
| `emergency_access_audit` (append-only guard) | Reuse; widen `event_type` |
| `emergency_reviews` (append-only) | Reuse; add assignment |
| v3 read path (`rpc_emergency_v3_list_records`, `_access_record`, `_record_delivery`) plus `services/emergency/record-delivery.ts` (descriptor server-only, AES-256-GCM with AAD, name/MIME binding, no-store, deny before storage) | Reuse for both pathways |
| `rpc_emergency_v3_expire_sweep`, `rpc_emergency_v2_revoke` | Reuse |
| `services/emergency/demo-otp.ts` (HMAC secret, session digest, dev-only code, simulation labelling) | Reuse with new purposes |

---

## 3. Architectural principles

1. **Emergency treatment never depends on ABEHA.** The hospital's approved clinical and records fallback stays available. Every failure fails closed **for disclosure**, never for care.
2. Break-glass avoids avoidable human approval delay. It keeps pre-incident credentialing, server-side checks, minimum-necessary scope, and after-the-event accountability.
3. **Incapacity is a clinical fact attested by the treating clinician.** It is never inferred from a blank field, age, a match score, or an unavailable representative.
4. **Identity confidence ≠ authorization.** Fuzzy candidates never expose a record. Ambiguity goes through an approved manual resolution process and returns no content.
5. Nomination, ordinary emergency contact, treatment decision-maker, and authorization to disclose specific records are **distinct concepts**. There is no `consent=true` shortcut.
6. **OTP proves channel control only.** It does not prove identity, legal authority, understanding, or consent.
7. Grants are one patient, one clinician, one facility, read-only, limited scope, expiring, revocable, and fully audited.
8. Admin, credentialing, clinical review and patient-specific authorization are **never combined** in one role.
9. AI scores, identity similarity or MedGemma output never grant access or decide clinical necessity.
10. Synthetic data only. No real SMS, no external storage uploads in development.
11. **Record-disclosure authorization is not consent to treatment.** The UI and audit say so.

---

## 4. Roles and responsibility boundaries

| Actor | Permitted | Explicitly prohibited |
|---|---|---|
| Patient | Nominate, confirm, reorder, replace and revoke representatives. Approve or decline direct requests while capable. Revoke an active Pathway A grant they approved. View own designation and emergency history. | A nomination is never consent to every future disclosure or to treatment |
| Nominated representative | Verify the registered channel; view limited request details; approve or decline **that** request when the authority policy permits | No standing chart access. No approval for another patient or request. Cannot override a capable patient's current decision. |
| Emergency clinician (`doctor` or `emergency_personnel` **plus** an active facility credential) | Identify the patient; submit a Pathway A request; start Pathway B if credentialed for it; document necessity and scope; revoke own grant | Cannot credential self. Cannot widen scope after a grant without a new authorization. Cannot self-review. |
| Hospital Credentialing Officer (facility-scoped capability) | Verify institutional eligibility; grant, suspend and revoke facility-specific emergency eligibility with reason and evidence reference; view history | Cannot authorize a patient request, approve a representative decision, read records, or credential self |
| Clinical reviewer (facility-scoped capability) | Review justification, pathway, scope, duration, renewal and follow-up; record findings and flags | Cannot review own event or a conflicted event. Reviewer status alone grants **no** record-content access. |
| System Admin | Read-only audit metadata, monitoring, **flag for investigation**, technical health | No credential grant or revoke, no approval, no break-glass, no nomination change, no review outcome, no record content by role |
| Storage/API service | Enforce a valid scoped grant at every retrieval and decryption; record the outcome | Never trusts client role, path, CID, patient, or authorization flags |

### 4.1 Representative nomination choices

- Categories: `family_member` or `trusted_person`.
- **One active primary plus optional ordered backups** (unique order per patient). The initial UI makes one primary easiest; the schema allows backups.
- An emergency contact is **not** automatically a representative. The same person may hold both purposes only when the patient explicitly records each purpose separately.

### 4.2 Credentialing officer bootstrap

- Capability rows are provisioned through an **institution-approved, out-of-band procedure**: a reviewed seed or migration step with recorded approver and evidence reference, and a two-person rule (governance Q6).
- **No in-app path lets Admin assign it**, including to themselves.
- If no officer exists, no emergency permission can be granted. This is a **safe unavailable state**, and Admin does not fill the gap.
- **Approval status (Q6): approved in principle only.** Verified 2026-11-10: no credentialing officer, capability table or role exists. The only DB table matching "credential" is Supabase's internal `auth.webauthn_credentials`.

**Plan for the single synthetic officer:**

| Aspect | Plan |
|---|---|
| Account | New synthetic account (for example `credentialing.officer@abeha.local`, `users_profile.role = hospital_staff`). **Not** the existing staff reviewer candidate (Carol). **Not created in 7M.1.** At 7M.4, ask for separate explicit permission before creating it. |
| Hospital | Hospital A only (`11111111-1111-4111-a111-000000000001`) |
| Provisioning | Out-of-band, independently reviewed seed run by the DB owner. Records `approved_by_process_ref`, an evidence reference, and an append-only `hospital_capability_events` row. |
| May | List, issue, suspend and revoke Hospital A emergency credentials, with reason and evidence |
| May not | Credential self, act at another hospital, approve requests, use either pathway, read records, create accounts or change roles |
| Admin | No RPC or UI writes capabilities; browser roles have no write path; credentialing RPCs check capability rows, not `role = admin`. **Admin can never self-grant credentialing authority.** |
| Production | No production credentialing officer is created by ABEHA |

Tests use only rolled-back temporary officers.

### 4.3 Clinical reviewer bootstrap (R4-5)

**Status:** designed only. **No reviewer account or capability is created in 7M.1.** Verified 2026-11-10: no
`clinical_reviewer` capability exists.

| Aspect | Design |
|---|---|
| Who approves the first synthetic reviewer | The project owner, with **separate explicit approval at 7M.7**, the same way as the credentialing officer (Q6). In production: hospital clinical governance (Q7). |
| Who provisions it | The DB owner, through an **out-of-band, independently reviewed seed** (not an app UI and not an Admin RPC). It inserts `hospital_capabilities (capability = 'clinical_reviewer', hospital_id, status = active, approved_by_process_ref, evidence_ref)` and an append-only `hospital_capability_events` row. |
| Hospital scope | One `hospital_id` per capability row. Reviews are only assignable for events at that hospital. |
| Independent verification and two-person process | Two distinct people are recorded in the evidence reference: one approves (the owner, or hospital governance in production) and one executes the seed. The executor cannot be the approved reviewer, and the approval reference is mandatory (CHECK). |
| Existing same-hospital reviewer candidate (Carol, `hospital_staff`, Hospital A) | **May be used only after separate explicit approval at 7M.7.** She must not also hold the credentialing-officer capability (the officer is a different, new account, §4.2). |
| Independence enforcement | The database rejects assignment or completion when the reviewer is the requester (`reviewer_id <> requester_id`), when the reviewer holds the credential that authorized the event as its issuing officer (`reviewer_id <> permission.granted_by`), or when a conflict has been declared. Checked in both `emergency_review_assign` and `_complete`, under row locks. |
| Admin | Cannot grant the reviewer capability: no RPC or UI writes `hospital_capabilities`, and browser roles have no write path. Admin cannot complete reviews. |

**No reviewer available at activation** (no active reviewer at the hospital, or every reviewer is conflicted):
- The critical grant **is not blocked** merely because no reviewer is assigned. Reviewer availability is never an authorization input.
- **In the same authorization transaction (R5-4):**
  - insert one `emergency_review_assignments` row with `status = 'pending_assignment'`, `assigned_reviewer = NULL`, `due_at = activated_at + 72 h`;
  - insert the **initial** `emergency_review_escalations` intent row (`kind = 'unassigned_at_activation'`).
  - Both are plain inserts into owned tables, with no external call and no exception sub-block.
- **Failure of either insert rolls back the entire grant transaction.** No request, grant, audit row or review obligation is committed. There is never a partial critical grant without a durable audit and review obligation. The API returns an error, and the clinician uses the **hospital fallback** (ABEHA is never the sole route to care).
- A separate asynchronous worker (`emergency_representative_timeout_sweep` / escalation sweep, §9) delivers the escalation to Admin and governance views. It **re-raises** overdue unassigned tasks by inserting a new escalation row (`kind = 'overdue_unassigned'`). It never creates a second task.
- When a reviewer is assigned later, the **same** task row moves `pending_assignment → assigned → in_review → completed`. A partial unique index (`request_id`) prevents duplicate tasks.
- The 72-hour requirement is unchanged. An overdue `pending_assignment` task raises an additional overdue alert. It never revokes or blocks emergency care.
- If a reviewer *is* available at activation, the task is created as `assigned` in the same transaction, and no initial escalation row is needed.

---

## 5. Patient representative lifecycle

### 5.1 States (`patient_representatives.status`, *proposed*)

```
pending_contact_verification
  → pending_representative_acknowledgement
  → pending_patient_confirmation
  → active ──→ revoked | expired | suspended
```

`authority_status` is a **separate column**: `not_required_by_policy | verification_required | verified | rejected`. A
nomination can be `active` as a patient preference while its authority is still `verification_required`. Such a
nomination **cannot authorize** a request until the authority policy is satisfied (Q2).

### 5.2 Registration

1. The authenticated patient opens **Emergency Healthcare Representatives**.
2. The patient enters name, category, relationship description, and contact channel. No unnecessary identity data.
3. The nominee verifies channel control with a time-limited, rate-limited challenge (purpose `nomination_contact`). This proves the channel only.
4. The nominee acknowledges the designation and its responsibilities (versioned statement). This does not prove legal proxy status.
5. The patient confirms and activates.
6. The system records who created and confirmed, timestamps, statement and policy version, and verification outcomes (append-only `representative_events`).
7. While capable, the patient can reorder, replace or revoke. Revocation takes effect immediately.

### 5.3 Selection for a request (Q2: accepted)

1. Contact the **primary** first.
2. If the primary gives **no final decision before its absolute `response_deadline_at`** (contacted at + 10 min; prototype, configurable; §6.5), the server atomically supersedes the primary's challenge, receipt and decision session, records `primary_timeout`, and may contact the **next active backup** in order. Each backup gets its own fresh 10-minute deadline. The same rule repeats down the list.
   - "No final decision" means no Approve or Decline committed before the deadline, including OTP verified but no decision.
   - An OTP lockout, exhausted resends or an unreachable channel is also non-response. **Routing always waits for the absolute deadline** (owner decision R5-6). There is no early advance to a backup.
3. **An explicit Decline ends the request.** The request becomes terminal (canonical status `rejected` with decision `declined`, §6.6). It is **never** re-routed to another representative to obtain a different answer. More access needs a new request, which is audited and visible to reviewers.
4. A backup never widens authority. Each nominee is independently verified and must have an applicable authority basis.
5. Only nominations with `status = active` **and** `authority_status ∈ {verified, not_required_by_policy}` are eligible. **`verification_required` blocks representative authorization.**
6. **Minors and patients under guardianship are unsupported in the prototype.** If the patient record is flagged minor or guardianship, Pathway A's representative branch is unavailable, and the UI routes the clinician to the approved external hospital process.
7. No active, applicable nominee means Pathway A is unavailable for that request. **Never auto-authorize.**
8. The 10-minute timeout exists **only in Pathway A**. Pathway B has no representative step and no timer.

### 5.4 Revocation and capacity changes

- `representative_nomination_revoke` runs **in one transaction** that:
  1. locks the nomination;
  2. sets the status;
  3. marks all open challenges for that nomination `superseded`;
  4. expires all unconsumed receipts and decision sessions;
  5. appends events.
- A test proves a revoked nominee's in-flight approval fails.
- **A capable patient who declines cannot be overridden** by any representative.
- **Regained capacity:** the clinician or patient records the capacity change. Further retrieval under a representative-approved grant is **suspended** until the patient decides (the grant-validation check reads current capacity and decision state). Existing deliveries are not retracted, but new retrievals stop.
- Known advance directives, documented refusals and other applicable wishes (`patient_emergency_preferences`, *proposed*) are **surfaced** to the clinician and reviewer. An ordinary nominee approval never overrides them (Q2, Q4).

---

## 6. Pathway A — Standard Emergency Access (OTP Approval)

### 6.1 Patient-capable flow

1. The clinician authenticates and selects **Standard Emergency Access (OTP Approval)**.
2. The clinician identifies the patient (approved identifier; the server resolves `patient_id`) and enters reason, facility (must match the credential), requested categories, requested duration, and `capacity_status = has_capacity`.
3. The request appears to the patient through an authenticated channel (`/patient/emergency-requests`). The patient explicitly approves or declines.
4. `rpc_patient_decide_standard_request` (`auth.uid()` → `patients.user_id`) re-checks patient, clinician, facility, scope and status, and only then issues the grant.
5. Decline is terminal for that request. No representative path opens.

### 6.2 Incapacitated-patient representative flow

1. The clinician submits with `capacity_status = lacks_capacity` and records why the representative pathway is appropriate.
2. The server selects an eligible nominee (§5.3) and checks status, revocation, contact verification, and authority status.
3. An OTP challenge is created with purpose `representative_request`.
   - Bound to patient, request, representative, representative-session digest and expiry.
   - Keyed digest only; 5 attempts; `expires_at = min(created_at + 5 min, response_deadline_at)`; resend limits per §6.5.
4. The representative opens a single-use approval link (no ABEHA account required) and verifies the code.
   - This creates a **decision receipt**: a random token returned once, stored as a digest, single-use, bound to `(request, representative, patient, challenge, session)`.
   - Its expiry is `min(verified_at + 10 min, response_deadline_at)`, so it **never outlives the absolute deadline**.
   - **Verification grants nothing.**
5. The page shows only what's needed: a masked patient identity sufficient to distinguish the patient, the clinician and facility, the reason, categories, duration, and the authority statement.
6. The representative presses **Approve** or **Decline** (a separate request).
7. `rpc_representative_decide` locks the request, nomination and receipt and re-checks every binding plus nomination status, authority, **current patient decision and capacity**, hospital, clinician, scope, challenge state and expiry. It appends the decision.
   - **Only on Approve, in the same transaction**, it issues the restricted read-only grant on the request row.

### 6.3 Failure conditions (never a grant)

- Wrong or expired OTP, lockout, or resend abuse.
- No explicit approval, or Decline.
- Expired, revoked, suspended, unverified or authority-unverified nominee.
- Request, patient, facility, clinician or session mismatch.
- Out-of-scope categories.
- Capable patient declined.
- Request expiry.
- Any authorization-service error.
- **Timeout or an unavailable representative is never approval.** A timeout only moves contact to the next active backup (§5.3). When the list is exhausted, the request expires. If the clinical situation worsens, the clinician independently decides whether Pathway B criteria are met and explicitly starts it.
- A representative's explicit Decline is terminal. It is never re-routed to a backup.

### 6.4 Grant (Pathway A)

- Request row: `status active`, `pathway 'standard_otp'`, `authorized_by_kind ∈ {patient, representative}`, `authorized_by_ref`, approved categories and duration.
- Every retrieval re-validates the grant.
- **Duration (Q5, accepted):** default **30 min**, maximum **120 min** (configurable prototype policy, pending hospital approval).
  - The clinician requests a duration of at most 120 min.
  - The patient or representative sees and approves **exactly that duration**.
  - `expires_at = approved_at + requested_duration`, and it can never exceed the approved value.
- **No renewal of any kind.** Additional access needs a new request and a new approval.
- The patient can revoke at any time.
- **Emergency Summary in Pathway A** is optional. The clinician must explicitly request it (`emergency_summary_scope = true`), and the approver sees it as a separate line item. A summary that was not requested and approved is never included (§7.5).

### 6.5 Representative response timing (R4-4)

| Value | Rule (prototype, configurable) |
|---|---|
| `first_contacted_at` | Set when the first OTP for this representative on this request is issued |
| `response_deadline_at` | `first_contacted_at + 10 min`. **Absolute.** Stored on the request (`current_representative_id`, `response_deadline_at`). Never extended by resends, verification or receipts. |
| OTP challenge expiry | `min(issued_at + 5 min, response_deadline_at)` |
| Resend | At most **2 resends** per representative per request (3 challenges in total). At least **60 s** between issues. Each resend supersedes the previous open challenge. The deadline is unchanged. |
| Attempts | 5 per challenge; a lock ends that challenge only |
| Decision receipt / session expiry | `min(verified_at + 10 min, response_deadline_at)` |
| Active sessions | **At most one active representative decision session per request** (partial unique index on `request_id WHERE status = 'active'`) |

**Exhaustion does not advance routing (owner decision R5-6).** If the representative has used both resends and every
attempt before the deadline, no new code can be issued to them, and the request simply **waits until
`response_deadline_at`**. Nothing is skipped early.

**At the deadline (and only then), one transaction:**
1. Locks the request row (`FOR UPDATE`).
2. Re-checks that no final decision exists.
3. Marks the representative's open challenges `superseded`, unconsumed receipts `expired`, and the decision session `superseded`.
4. Appends `representative_timeout`.
5. Selects the next active, authority-eligible backup, sets the new `current_representative_id`, `first_contacted_at` and `response_deadline_at`, and issues its first challenge.
6. If there is no backup, sets the request terminal: `expired` with `decision_reason = 'no_representative_response'`.

This runs from the expiry/escalation sweep and also lazily on any access to the request.

**Late or concurrent actions:**
- `emergency_representative_decide` re-checks, under the request lock, that the receipt's representative equals `current_representative_id`, that `now() < response_deadline_at`, and that the session is active.
- A **late primary approval after backup activation is rejected** (`superseded`) and audited.
- A decision and a timeout racing each other serialize on the request row. Exactly one commits:
  - If the decision commits first, the timeout finds a final decision and does nothing.
  - If the timeout commits first, the decision is rejected.
- **An explicit Decline commits a terminal state, so no backup is ever contacted for that request.**

### 6.6 Canonical terminal statuses (R4-10)

Uses the existing `emergency_requests.status` enum values, verified as `pending, approved, active, expired, rejected`. **No new `declined` status
is added.**

| Outcome | `emergency_requests.status` | Distinguishing field | `emergency_request_decisions.decision` |
|---|---|---|---|
| Patient declines | `rejected` | `decision_reason = 'patient_declined'` | `declined` (`decided_by_kind = patient`) |
| Representative declines | `rejected` | `decision_reason = 'representative_declined'` | `declined` (`decided_by_kind = representative`) |
| Policy or validation denial | `rejected` | `decision_reason = <denial code>` | none |
| No response or no eligible representative | `expired` | `decision_reason = 'no_representative_response'` / `'no_eligible_representative'` | none |
| Approved | `active` (grant) | `authorized_by_kind` | `approved` |

- "Declined" anywhere in this document means status `rejected` with a `*_declined` decision reason.
- The Q7 alert "break-glass within 30 min after a declined standard request" matches exactly those rows.
- A `decision_reason` CHECK for `dual-pathway-v1` rows enumerates the allowed codes.

---

## 7. Pathway B — Critical Emergency Break-Glass

### 7.1 Preconditions

- The clinician is authenticated.
- The clinician holds an **active** facility permission with `allow_break_glass`, within its validity window, not suspended or revoked.
- Patient identity is reliable, or resolved through the approved manual procedure (Q3).
- The request is for the minimum necessary information.

### 7.2 Immediate flow (one atomic operation)

1. The clinician selects **Critical Emergency Break-Glass**.
2. **Identity (R4-8):**
   - **Fast path:** an exact reliable-identifier match (today: exact simulated ABHA; one row).
   - **Otherwise:** the approved two-clinician manual resolution (Q3, proposed default), which records:
     - `identity_resolution_method` (`exact_identifier` / `manual_two_clinician`);
     - `identity_resolved_by` (primary resolving clinician, from the session);
     - `identity_second_clinician` (a different, active clinician at the same hospital, who confirms through their own authenticated action);
     - `identity_resolution_ref` (free-text reference to the bedside evidence, no documents stored);
     - `identity_resolved_at`.
   - Both clinicians must differ (CHECK).
   - Stored in the existing `identity_basis` column as `manual_two_clinician`. The CHECK is extended additively, R5-7, §8.1.
   - The RPC also verifies that **both** clinicians are authenticated, are active `doctor` / `emergency_personnel` users, and hold an active credential at the **request hospital**. A cross-facility second clinician is rejected.
   - **AI similarity alone never authorizes retrieval.** An unresolved or ambiguous identity returns no data.
3. Short form:
   - current incapacity (explicit attestation; never inferred);
   - emergency category;
   - why waiting for Pathway A is not practicable;
   - brief clinical justification (at least 30 characters);
   - 0–3 additional categories. The **Emergency Summary is always included and cannot be deselected** on Pathway B.
4. **Trusted-server boundary (§9.1):**
   - The API route verifies the Supabase session.
   - It derives the actor id **from the session, never from the request body**.
   - It checks the active role and hospital permission.
   - It then calls `rpc_emergency_critical_breakglass_authorize` (service-role only). The RPC **re-validates the server-provided actor** against `users_profile` and `emergency_actor_permissions` and checks:
     - role ∈ {doctor, emergency_personnel};
     - active facility permission with break-glass;
     - request facility = permission facility;
     - patient resolution (fast path or complete manual-resolution record);
     - attestations present;
     - `emergency_summary_scope = true` and additional categories 0–3 (§8.1 CHECKs);
     - patient exclusions applied per item and per category from the **preference snapshot** (§7.5);
     - switch on.

   It **never** waits on a timer, representative, reviewer availability, notification or alert threshold.

   **In one transaction** it:
   - creates the request (`pathway 'critical_break_glass'`, `policy_version 'dual-pathway-v1'`);
   - computes and stores the **authorization scope digest** (§7.5);
   - appends audit and issues the grant;
   - **creates the review task** (`assigned` or `pending_assignment`), plus the initial escalation intent when unassigned (§4.3). These are **mandatory**: a failure rolls back everything;
   - attempts the **notification intent** inside an exception sub-block (savepoint). This is the **only** optional step (§7.7).

   **Commit semantics:** either everything mandatory commits together, or nothing does. A failed commit, or an
   unhandled error (query cancellation, assertion failure, or any error not caught by the notice sub-block), rolls
   back the request, grant, audit and review task. The clinician then uses the hospital fallback.

   **It never calls OTP functions.**
5. Return **the Emergency Summary first** (§7.5), then relevant recent records in the authorized additional categories. Show provenance and date. Label missing, stale or withheld data.
6. Notify the representative separately when appropriate and safe (Q5). Delivery is asynchronous and **never blocks or gates access** (§7.7).

### 7.3 Bypasses vs. retained controls

| Bypassed | Retained |
|---|---|
| Patient and representative OTP and approval; request-time Admin or credentialing approval | Clinician authentication; pre-incident credentialing; identity controls; facility scope; attestation; server-side authorization; minimum-necessary scope; audit; expiry; retrospective review |

A failed Pathway A request can be referenced (`related_request_id`) for audit only. **It carries no authorization.**

### 7.4 Grant, renewal and duration calculation (Q5: accepted)

**Policy** (configurable prototype values, subject to hospital clinical and legal approval):

| Setting | Value |
|---|---|
| Default initial grant | 30 min |
| Allowed duration per grant or renewal | 15–60 min |
| Maximum renewals | 3 |
| Hard cumulative cap | **4 h from first activation; the original grant counts toward it** |

- One patient, clinician, facility and request per grant. Read-only.

**Calculation (enforced in the database, not the client):**

```
first_granted_at = time of activation (stored, immutable)
hard_end         = first_granted_at + 240 min
activation:  expires_at = first_granted_at + d0                 (15 ≤ d0 ≤ 60, default 30)
renewal k:   allowed only if k ≤ 3, grant still active (now < expires_at, not revoked/suspended),
             new clinical justification present, credential still valid
             expires_at = min(now + dk, hard_end)               (15 ≤ dk ≤ 60)
```

**Examples:**

| Case | Calculation | Total |
|---|---|---|
| Default | 30 + 30 + 30 + 30 | 120 min |
| Maximum | 60 + 60 + 60 + 60 | 240 min, exactly the cap |
| Early renewal | Renewing at minute 20 of a 30-minute grant with dk = 30 gives a new end of minute 50. The 10 unused minutes are **not carried forward.** | — |
| Cap reached | `hard_end` is reached even if renewals remain | Grant ends |

- **Renewal** (`rpc_emergency_critical_breakglass_renew`) is a **new authorization event** with its own justification and audit row. It is never a silent extension.
- **After expiry or the cap:** more access needs a **new activation** with fresh attestation. That counts toward the Q7 alerts.
- Revocation and expiry stop retrievals at the API and storage boundary.
- A recorded regained-capacity event suspends further retrieval pending re-evaluation.
- On identity, connectivity, authorization, decryption or storage failure, the clinician follows hospital fallback.

### 7.5 Emergency Summary scope (Q4: accepted with clarification)

**Scope model (corrected in R4-1):**
- The **Emergency Summary** is **one fixed, predefined scope**.
- It is **not** a `record_type` and does **not** count toward the record-category limit.
- **Both pathways** allow **0–3 additional record categories** (`record_type` values), separate from the summary. On new-policy rows the category array is **never NULL** (empty array = none).

| Pathway | `emergency_summary_scope` | Additional categories | Valid? |
|---|---|---|---|
| B (`critical_break_glass`) | **must be `true`** | 0–3 | Summary false is always rejected, with or without categories |
| A (`standard_otp`) | `true` **only if explicitly requested by the clinician and explicitly approved** by the patient or representative; otherwise `false` | 0–3 | A request with summary false and 0 categories is rejected (nothing requested) |

**Authorization scope digest (R4-1, R4-6):**

```
scope_digest = SHA-256 over canonical JSON {
  policy_version, pathway, patient_id, clinician_id, hospital_id,
  emergency_summary_scope, sorted(allowed_record_types),
  duration_minutes, preference_snapshot_version
}
```

- Computed by the database on request creation and stored on the request.
- For Pathway A, it is shown, digested into the decision receipt, and stored in `emergency_request_decisions.scope_digest`.
- At decision and grant time, the database **recomputes** it from the locked request row.
- **Any change after approval** (summary flag, categories, duration, patient, clinician, hospital or policy) gives a mismatch, so the grant is denied. A new request is needed.

**Patient preferences vs existing grants (R4-6):**
- The request stores `preference_snapshot_version`, the version of `patient_emergency_preferences` used at authorization.
- At every retrieval, the **current** preferences are applied as an **additional restriction** only: effective scope = authorized scope minus current exclusions.
- A newly added exclusion takes effect immediately.
- **Removing an exclusion never expands an existing grant.** Items or categories excluded in the snapshot stay withheld until a new authorization.

| Summary item | Shown only when |
|---|---|
| Allergies | A recorded value exists |
| Current medications | A recorded value exists |
| Important medical conditions | A recorded value exists |
| Blood type | **A recorded value and its source can both be displayed.** Labelled *"Recorded historical information — requires clinical verification; not authorization or sufficient evidence for transfusion."* With no displayable source, it is shown as "not available from a verifiable source". |

**Every item and every additional category:**
- Shows **source** (patient-reported / clinician-recorded / extracted from record X), **date**, and **verification status** (unverified / clinician-verified).
- **Patient exclusions are honoured individually** (per summary item and per category). A withheld item shows *"Withheld by patient preference"*, with no value, length or hint.
- Whether a life-threatening need may override an exclusion is not decided (§15). The prototype honours exclusions.

**Schema adjustment required (G10; documented, not implemented):**
- the summary flag and pathway CHECKs (§8.1);
- a table-level limit of 3 categories;
- per-fact provenance;
- per-item exclusions;
- the scope digest and preference snapshot.

**Retrieval rules:**
- The summary is served **only** from `patient_emergency_summary_items` with explicit provenance.
- **Existing `patients` free-text values are never shown in the Emergency Summary and are never backfilled** (R4-2). A patient with no provenance rows shows each item as "not available from a verifiable source".
- The existing category limit must not be bypassed.

### 7.6 Repeated-use alerts and review (Q7: accepted)

| Alert | Threshold (prototype) |
|---|---|
| Clinician frequency | **> 3** break-glass activations by one clinician within 24 h |
| Patient frequency | **> 2** break-glass activations for one patient within 24 h |
| Decline-then-break-glass | Break-glass for a patient **within 30 min after a declined Pathway A request** |

- Alerts are computed **after** the grant commits (or in the same transaction as a pure insert into `emergency_investigation_flags`). They are **never** an input to the authorization decision, so they **never deny, delay or block** critical access.
- **Review:** 100% of break-glass activations get a review task at activation, due within **72 h**. The reviewer is independent, and **the requester can never review their own event** (enforced in the database, §4.3).
  - If no eligible reviewer exists, the task is `pending_assignment`, and the initial escalation intent is inserted **in the same transaction**. The grant is not blocked by the missing reviewer, but a failure to insert the task or the escalation rolls back the whole grant. The 72-hour clock is unchanged (§4.3).
- Admin and reviewers see alerts. Admin can flag but cannot change grants or decisions.

### 7.7 Notification: durable intent vs asynchronous delivery (R4-9)

| Step | Where | Failure handling |
|---|---|---|
| **1. Intent** | An insert into `emergency_representative_notices` (`status = 'queued'`, no contact value, no record content; references the representative id; **`notice_key` = stable idempotency key `'breakglass_notice:' ‖ request_id`, UNIQUE**), attempted inside the grant transaction within a PL/pgSQL `BEGIN … EXCEPTION WHEN OTHERS` sub-block, which is a savepoint. It is a plain insert, with no external call. | See **transaction semantics** below |
| **1a. Recovery** | `emergency_notice_recovery_sweep` (service-role, scheduled; idempotent) finds **committed** critical grants that have no notice row and retries `INSERT … ON CONFLICT (notice_key) DO NOTHING` | Each retry outcome is recorded in `emergency_access_audit` (`notice_enqueue_retried` / `notice_enqueue_retry_failed`). The stable key prevents duplicate notices. Retries are bounded, then raise an alert. |
| **2. Delivery** | **Asynchronous** worker, outside the authorization path. Decrypts the contact server-side and calls the (simulated) provider. | Provider error, timeout or unreachable channel gives `status = 'failed'`, `attempts + 1`, retried with back-off up to N; then `failed_final` plus an alert. **Never affects the grant**, which has already committed. |
| Safeguarding | If the clinician records a safeguarding exception, the intent is created as `suppressed` with a reason | — |

**Transaction semantics of step 1 (R5-3, stated precisely):**
1. The notice-intent insert runs inside an exception sub-block. In PostgreSQL this is a **savepoint**.
2. If that insert raises a **caught** error, PostgreSQL rolls back **to the savepoint only**. The notice row is not written, and the **outer transaction stays healthy** (it is not in an aborted state).
3. The handler then inserts `notice_enqueue_failed` into `emergency_access_audit` in the outer transaction. This is durable once the outer transaction commits.
4. If **that failure-audit insert also fails**, the error is not caught (it is outside the sub-block). The outer transaction aborts, and **no grant commits**.
5. Errors that the `WHEN OTHERS` handler does not catch (`query_canceled`, `assert_failure`) or that end the session abort the **whole** outer transaction. **No partial grant.**
6. If the final COMMIT fails, the request, grant, audit and review task are all rolled back.
7. **An aborted transaction never commits.** Only case 2 + 3 lets the grant commit without a notice row, and the recovery sweep (1a) then creates it.

There is no representative wait, poll or callback anywhere in `rpc_emergency_critical_breakglass_authorize`.

---

## 8. Data model — reuse first (*proposed* changes on top of the verified schema)

| Logical entity | Plan | Changes |
|---|---|---|
| **Emergency request and grant** | **Reuse `emergency_requests`** | `pathway` CHECK widened with `standard_otp` and `critical_break_glass` (legacy values kept for history). New columns: `capacity_status`, `requested_duration_minutes` (CHECK: Pathway A 1–120; Pathway B 15–60), `first_granted_at`, `hard_end_at` (break-glass: `first_granted_at + 240 min`), `authorized_by_kind`, `authorized_by_ref`, `renewal_count` (CHECK 0–3), `related_request_id`, `emergency_summary_scope` (boolean, §8.1), `scope_digest`, `preference_snapshot_version`, attestation fields (`incapacity_attested`, `delay_impracticable_reason`), identity-resolution fields (`identity_resolution_method`, `identity_resolved_by`, `identity_second_clinician`, `identity_resolution_ref`, `identity_resolved_at`; §7.2), representative routing state (`current_representative_id`, `first_contacted_at`, `response_deadline_at`; §6.5), `policy_version 'dual-pathway-v1'`, `idempotency_key` (unique per actor). `decision_reason` CHECK for new-policy rows (§6.6). Separate state checks per pathway (§8.1). The existing `emergency_requests_identity_basis_check` is **replaced additively** to allow `NULL`, `exact_simulated_abha_match` (unchanged) **and** `manual_two_clinician` (R5-7, §8.1). |
| Renewal history | **New** append-only `emergency_grant_renewals` | `request_id`, renewal number, justification, requested and granted minutes, previous and new `expires_at`, actor, time |
| **Hospital credentialing permission** | **Reuse `emergency_actor_permissions`** (0 rows) | Add `allow_standard`, `status` (active / suspended / revoked), `valid_from`, `valid_until`, `evidence_ref`. `granted_by` must be a credentialing officer of the same facility (enforced in the RPC). `allow_contact_verification` is kept but unused after retirement. |
| Credentialing history | **Reuse `emergency_permission_events`** | Rename semantics: `admin_id` → actor (add `actor_role_capability`); add the `suspend` action |
| Credentialing officer, clinical reviewer | **New** `hospital_capabilities (user_id, hospital_id, capability ∈ {credentialing_officer, clinical_reviewer}, status, approved_by_process_ref, approved_at, revoked_at)` plus append-only `hospital_capability_events` | Capability rows, not enum roles. No in-app creation (§4.2). |
| **Patient representative** | **New** `patient_representatives` | `patient_id`, optional `user_id`, `display_name`, `category`, `relationship`, `contact_ciphertext` (§8.2), `contact_lookup_digest`, `contact_masked`, `priority` (1 = primary; unique among active), `status` (§5.1), `authority_status`, `authority_basis`, `scope_categories`, `statement_version`, `verified_at`, `acknowledged_at`, `confirmed_at`, `valid_until`, `revoked_at`, `revoke_reason` |
| Representative events | **New** append-only `representative_events` | Nominated / verified / acknowledged / confirmed / reordered / replaced / revoked / expired / suspended, with policy version |
| **Representative verification challenge** | **Reuse `emergency_otp_challenges` / `_receipts`** | Add `purpose ∈ {clinician_contact_sim, nomination_contact, representative_request}` and `representative_id` FK. `actor_id` holds the initiating patient or clinician. `session_hash` holds the digest of the representative link session. Widen `consumed_purpose` with `representative_decision`. |
| **Representative decision** | **New** append-only `emergency_request_decisions` | `request_id`, `decided_by_kind ∈ {patient, representative}`, `decided_by_ref`, decision, `scope_digest`, `policy_version`, `verification_ref`, `at` |
| **Audit** | **Reuse `emergency_access_audit`** | Widen `event_type` (§10.2); add a `pathway` column. No content, secrets or contacts. |
| **Clinical review** | **Reuse `emergency_reviews`** + new `emergency_review_assignments` + append-only `emergency_review_escalations` | Assignment: request, hospital, assigned reviewer (NULL while `pending_assignment`), status ∈ {`pending_assignment`, `assigned`, `in_review`, `completed`}, `due_at` (activation + 72 h). Reviews add outcome `appropriate / inappropriate / inconclusive`. Requester ≠ reviewer and issuing officer ≠ reviewer enforced (§4.3). **Unique `request_id`** (one task per event). Escalations: `kind` ∈ {`unassigned_at_activation`, `overdue_unassigned`, `overdue_review`}; the initial row is inserted in the grant transaction (R5-4). |
| Admin investigation flags | **New** append-only `emergency_investigation_flags` | Admin can insert a flag only; no mutation elsewhere |
| Patient wishes | **New** `patient_emergency_preferences` | **Per-item exclusions** for each summary item (allergies, medications, conditions, blood type) **and per-category exclusions** (`record_type[]`), notification preference, known directive reference (metadata only), minor or guardianship flag (routes to the external process) |
| Emergency Summary provenance | **New** `patient_emergency_summary_items` (§8.1) | One row per fact, with source date, insertion time, provenance, verification and version chain |
| Patient preference versions | **New** append-only `patient_emergency_preference_versions` | Immutable snapshot per change; `version` referenced by `emergency_requests.preference_snapshot_version` |
| Representative decision sessions | **Reuse `emergency_otp_receipts`** (purpose `representative_decision`) + `status` | Partial unique index: at most one `active` session per request (§6.5) |
| Representative notices | **New** server-only `emergency_representative_notices` (durable intent / outbox, §7.7) | `status` ∈ {`queued`, `sent_simulated`, `failed`, `failed_final`, `suppressed`}, `attempts`, `next_attempt_at`, **`notice_key` UNIQUE** (idempotency, R5-3). No contact value or content. `notifications` cannot address non-users (G9); patient-facing notices **reuse** `notifications`. |

### 8.1 Emergency Summary schema adjustment (G10; required before 7M.6)

1. **Scope flag, not a category (corrected, R4-1).**
   - Add `emergency_requests.emergency_summary_scope BOOLEAN NOT NULL DEFAULT FALSE`. The default applies to legacy rows and is harmless there; legacy policies never read it.
   - CHECKs **apply only to rows with `policy_version = 'dual-pathway-v1'`** (plus one complementary check that binds the new pathway values to that policy). **Historical rows and legacy policy versions are untouched and need no backfill.**
   - **Every expression is written NULL-safe (R5-1, R5-2).** A PostgreSQL CHECK passes when its expression is NULL, so each condition uses explicit `IS NOT NULL`, `IS DISTINCT FROM` or `IS TRUE`, and no row can satisfy a check by evaluating to NULL:

```sql
-- R5-1: new-policy rows need a non-NULL, supported pathway
CONSTRAINT ck_dp1_pathway CHECK (
  policy_version IS DISTINCT FROM 'dual-pathway-v1'
  OR (pathway IS NOT NULL AND pathway IN ('standard_otp', 'critical_break_glass'))
),
-- R5-1 (complementary): new pathway values only under dual-pathway-v1
CONSTRAINT ck_new_pathway_policy CHECK (
  pathway IS NULL
  OR pathway NOT IN ('standard_otp', 'critical_break_glass')
  OR (policy_version IS NOT NULL AND policy_version = 'dual-pathway-v1')
),
-- categories: non-NULL, 0..3
CONSTRAINT ck_dp1_categories CHECK (
  policy_version IS DISTINCT FROM 'dual-pathway-v1'
  OR (allowed_record_types IS NOT NULL AND cardinality(allowed_record_types) BETWEEN 0 AND 3)
),
-- R5-2: Pathway B summary mandatory; no category count bypasses it
CONSTRAINT ck_dp1_breakglass_summary CHECK (
  policy_version IS DISTINCT FROM 'dual-pathway-v1'
  OR pathway IS DISTINCT FROM 'critical_break_glass'
  OR emergency_summary_scope IS TRUE
),
-- Pathway A must request something (summary and/or ≥ 1 category)
CONSTRAINT ck_dp1_standard_nonempty CHECK (
  policy_version IS DISTINCT FROM 'dual-pathway-v1'
  OR pathway IS DISTINCT FROM 'standard_otp'
  OR emergency_summary_scope IS TRUE
  OR (allowed_record_types IS NOT NULL AND cardinality(allowed_record_types) >= 1)
)
```

   - `emergency_summary_scope` is also `NOT NULL`; `IS TRUE` keeps the summary check safe even without that.
   - The existing `emergency_requests_pathway_check` (NULL, `contact_verification`, `break_glass`) is **replaced additively** by one that also allows `standard_otp` and `critical_break_glass`. The legacy values stay allowed.

**Truth table (pathway / policy constraints together; `v1` = `'dual-pathway-v1'`; "legacy" = NULL, `break-glass-v1` or `break-glass-v2`):**

| `pathway` | `policy_version` | `ck_dp1_pathway` | `ck_new_pathway_policy` | Result |
|---|---|---|---|---|
| NULL | NULL | pass (policy ≠ v1) | pass (pathway NULL) | **valid**: legacy 004-era rows (the one existing row has `policy_version` NULL; its `pathway` must be re-verified in 7M.2) |
| NULL | v1 | **fail** (pathway NULL) | pass | **rejected** |
| `contact_verification` / `break_glass` | legacy | pass | pass (not a new value) | **valid**: legacy 008/009 rows |
| `contact_verification` / `break_glass` | v1 | **fail** (not a new value) | pass | **rejected** |
| `standard_otp` / `critical_break_glass` | NULL | pass | **fail** (policy NULL) | **rejected** |
| `standard_otp` / `critical_break_glass` | legacy | pass | **fail** | **rejected** |
| `standard_otp` / `critical_break_glass` | v1 | pass | pass | **valid**, subject to the summary and category checks |

**Pathway B summary combinations (all with `policy_version = v1`, `pathway = critical_break_glass`):**

| `emergency_summary_scope` | Categories | Result |
|---|---|---|
| false | NULL | rejected (`ck_dp1_categories` and `ck_dp1_breakglass_summary`) |
| false | 0 | rejected (`ck_dp1_breakglass_summary`) |
| false | 1–3 | rejected (`ck_dp1_breakglass_summary`): **no category count bypasses it** |
| NULL (only if the NOT NULL were ever removed) | any | rejected (`IS TRUE`) |
| true | NULL | rejected (`ck_dp1_categories`) |
| true | 0 | valid |
| true | 1–3 | valid |
| true | 4+ | rejected (`ck_dp1_categories`) |

**Manual identity resolution (R5-7):**

```sql
-- replaces emergency_requests_identity_basis_check additively; legacy value unchanged
CONSTRAINT emergency_requests_identity_basis_check CHECK (
  identity_basis IS NULL
  OR identity_basis IN ('exact_simulated_abha_match', 'manual_two_clinician')
),
CONSTRAINT ck_manual_identity_complete CHECK (
  identity_basis IS DISTINCT FROM 'manual_two_clinician'
  OR (identity_resolution_method = 'manual_two_clinician'
      AND identity_resolved_by IS NOT NULL
      AND identity_second_clinician IS NOT NULL
      AND identity_resolved_by <> identity_second_clinician
      AND identity_resolution_ref IS NOT NULL AND char_length(btrim(identity_resolution_ref)) >= 5
      AND identity_resolved_at IS NOT NULL)
)
```

   - Clinician **eligibility** cannot be a table CHECK, because it depends on other tables. The authorize RPC enforces it under row locks: both clinicians are authenticated and active, both are `doctor` or `emergency_personnel`, both hold an active credential at the **request hospital**, and the second clinician confirmed through their own authenticated action. A cross-facility or ineligible clinician is denied.
   - `exact_simulated_abha_match` rows keep their existing semantics. No legacy check is weakened.
   - AI similarity is never an `identity_basis` value.
   - Pathway A approval of the summary is enforced by the **scope digest** (§7.5). The approver's decision row carries the digest of a scope whose `emergency_summary_scope` value they saw, and any later change gives a mismatch and a denial.
   - Today the 3-category limit is only enforced inside `rpc_emergency_v3_create_request`. The new CHECKs add a database guarantee; they relax nothing.
   - **No new `record_type` enum value.**
2. **Provenance (strengthened, R4-6).** `patient_emergency_summary_items`, **one row per individual fact**, so a patient can have many allergies, medications and conditions:

| Column | Rule |
|---|---|
| `id`, `patient_id`, `item_kind` ∈ {allergy, current_medication, important_condition, blood_type} | `blood_type`: at most one *current* row |
| `value_text` | The fact. Never copied into audit. |
| `source_kind` ∈ {patient_reported, clinician_recorded, record_extracted} | **Assigned by the server** from the authenticated actor and the RPC used, never from a client field |
| `source_record_id` | **Required when `source_kind = record_extracted`** (CHECK); FK to `medical_records` of the same patient (validated in the RPC) |
| `source_date` | Original clinical or source date; required, never defaulted from `patients.updated_at` |
| `recorded_at` | ABEHA insertion timestamp (`DEFAULT now()`); distinct from `source_date` |
| `recorded_by` | Server-set from the session |
| `verification_status` ∈ {unverified, clinician_verified} | Server-set. `clinician_verified` **requires `verified_by` and `verified_at`** (CHECK), set only by a clinician RPC |
| `version`, `supersedes_id`, `superseded_at` | Append-only. Correcting or removing a fact inserts a new version (or a retraction row) that supersedes the old one. No UPDATE or DELETE (append-only trigger). A "current facts" view shows the unsuperseded rows. |

   - **No direct clinician SELECT.** RLS lets the owning patient read their own facts only. Clinicians get facts **only** through `emergency_breakglass_summary` / `emergency_grant_summary`, which validate the grant, apply the scope digest and preference restrictions, and return `{item_kind, status: available | withheld_by_patient | not_available, value?, source_kind, source_date, verification_status}`.
   - Writes happen only through RPCs: patient (`patient_reported`), clinician (`clinician_recorded`, verify), and extraction service (`record_extracted`).
   - **No automatic backfill (R4-2).** Existing `patients` free-text columns stay unchanged for existing pages and are **never** migrated into this table, because their original source and clinical date are unknown and `patients.updated_at` is not the clinical fact date. Synthetic test fixtures may be seeded only with a known source and date (for example, `record_extracted` from a synthetic record with a known record date). Otherwise the item is "not available from a verifiable source".
3. **Exclusions** live in `patient_emergency_preferences` (current) with immutable `patient_emergency_preference_versions`, per item and per category. Withheld items carry no value, length or hint.
4. **Blood type** is returned only with `source_kind` and `source_date`, always with the historical / verify-before-transfusion label.

### 8.2 Sensitive fields and cryptography

**Key lifecycle (R4-7).** Documentation only: **no secret is generated, displayed or configured in 7M.1.**

| Item | Rule |
|---|---|
| `ABEHA_REPRESENTATIVE_CONTACT_KEY` | 256-bit key, AES-256-GCM, for `contact_ciphertext` only |
| `ABEHA_REPRESENTATIVE_LOOKUP_HMAC_KEY` | Separate 256-bit key, HMAC-SHA-256, for `contact_lookup_digest` (matching or deduplication without decrypting). Never an unsalted or plain hash. |
| Separation | **Neither key may equal or derive from** `AES_SECRET_KEY` (medical records) or `ABEHA_OTP_HMAC_SECRET` (OTP). Startup refuses a configuration where any two are equal. |
| AAD | `"abeha-rep-contact" ‖ representative_id ‖ patient_id ‖ contact_key_version`. A ciphertext moved to another row or version fails authentication. |
| Stored versions | `contact_key_version`, `lookup_key_version` on each row |
| Rotation | Key ring `…_V1`, `…_V2` and a `…_CURRENT` pointer. New writes use current. A server job re-encrypts (decrypt old, encrypt new with the new AAD version) and recomputes lookup digests in batches. An old key is retired only when zero rows reference it. Rotation is audited by metadata only. |
| Server-only | Read only in server modules (`typeof window` guard). Never `NEXT_PUBLIC_`, never in DB rows, logs, audit, browser bundles or git. |
| Fail closed | A missing, short or duplicate key makes representative features return 503. **Never fall back to plaintext storage or display.** |
| Local development | The owner generates values out-of-band and appends them to the git-ignored `.env.development.local` when 7M.3 is approved. Tests use random per-run keys. |
| Production | KMS/HSM with envelope encryption (wrapped data keys), least-privilege access, access logging, per-environment keys, a rotation schedule |
| Backup and recovery | Key material is backed up **separately** from database backups (secret manager or escrow), never in the same backup. Losing a key makes those contacts unrecoverable: patients re-register, and nominations fail closed meanwhile. The 7N restore drill includes key recovery. |

- Clinicians and the representative UI see only `contact_masked`.
- Keys are never stored in Postgres rows, logs, browser bundles, audit or source control.
- OTP stores digests only. Challenges and receipts are one-time and bound to request, session and representative.
- **No copies of legal identity documents.** Store evidence type, verifier, decision and an evidence reference unless hospital policy requires more (Q8).
- Every representative and authorization event carries `policy_version` and `statement_version`, so history is never rewritten.

---

## 9. Server-side function boundaries (*proposed*; mapped to existing objects)

**Common rules for every function:**
- `SECURITY DEFINER`, `SET search_path = public, pg_temp`, explicit authorization.
- **Caller identity from `auth.uid()`**, or from a server-supplied actor validated by `emergency_v2_require_service`. **Never `current_user`.**
- REVOKE from PUBLIC and anon; narrow GRANTs.
- `FOR UPDATE` on rows involved in single-use transitions. Denials persisted.

| Function | Caller | Replaces / reuses |
|---|---|---|
| `representative_nomination_create`, `_confirm`, `_reorder`, `_revoke`, `_list` | authenticated patient (`auth.uid()`) | new |
| `representative_contact_verify` | service_role (link session) | reuses OTP tables (purpose `nomination_contact`) |
| `emergency_standard_request_create` | service_role, actor from session | supersedes v3 create for this pathway |
| `rpc_patient_decide_standard_request` | authenticated patient | new |
| `emergency_representative_otp_issue` / `_verify` | service_role | reuses `rpc_otp_*` patterns with the new purpose |
| `emergency_representative_decide` | service_role (receipt digest) | **the only representative grant path** |
| `emergency_critical_breakglass_authorize`, `_renew` | service_role, actor from session | **the only Pathway B grant path**; replaces the v3 break-glass branch |
| `emergency_grant_validate_for_record` | service_role | evolves `rpc_emergency_v3_access_record` (adds pathway, capacity and preference checks) |
| `emergency_grant_list_records`, `emergency_breakglass_summary` | service_role | evolves `rpc_emergency_v3_list_records` |
| `emergency_grant_revoke_or_expire` | service_role / authenticated patient | reuses `rpc_emergency_v2_revoke`, `rpc_emergency_v3_expire_sweep` |
| `hospital_emergency_permission_grant`, `_suspend`, `_revoke`, `_list` | authenticated credentialing officer (same facility) | **replaces** `rpc_admin_grant_/revoke_emergency_permission` |
| `emergency_review_assign`, `_complete`, `_queue` | authenticated clinical reviewer | replaces `emergency_reviewer_may_review` logic in `rpc_emergency_review_add` / `_list` |
| `admin_emergency_audit_read`, `admin_emergency_audit_flag` | authenticated admin | read plus flag insert only |
| `emergency_grant_summary` / `emergency_breakglass_summary` | service_role | grant-validated Emergency Summary (§8.1); the only clinician read path for summary facts |
| `emergency_representative_timeout_sweep` | service_role (scheduled) | atomic supersession and backup routing **at the absolute deadline only** (§6.5); review escalation delivery and overdue re-raise (§4.3) |
| `emergency_notice_recovery_sweep` | service_role (scheduled) | idempotent re-enqueue of missing notice intents (`ON CONFLICT (notice_key) DO NOTHING`); delivery retries; retry outcomes audited (§7.7) |
| `emergency_contact_masked_for_verification` (7M.2b) | service_role | **replaces** the RLS read in `/api/emergency/contact-verification/start`; returns name, relationship, masked phone |

There is **no client parameter** that selects a weaker check. The pathway is fixed by which function is called.

### 9.1 Trusted-server actor binding (R4-8)

Applies to **every service-role-only function**, including the G4 contact-verification RPC:

1. The API route verifies the user's Supabase session (`auth.getUser()` and `getClaims().session_id`). No session gives 401.
2. The route **derives the actor id from the session**. Any `actor_id`, role, hospital, permission or decision field in the request body is **rejected** by strict schemas, never used.
3. The route checks the active role and hospital permission (an early, user-friendly denial).
4. The route calls the RPC through the server-only service client, passing the session-derived actor id and a session digest.
5. The RPC calls `emergency_v2_require_service`, which requires the service-role JWT or the DB owner session. It **re-validates the actor** against `users_profile`, `emergency_actor_permissions` and `hospital_capabilities` under row locks, and **never** uses `current_user` as the caller.
6. Browser clients cannot execute these functions: no `authenticated` or `anon` EXECUTE (verified pattern from 008/009). The service-role key exists only server-side, so actor spoofing would need server compromise.
7. Representative flows have no ABEHA user. The "actor" is the representative bound to the receipt digest and link-session digest, validated by the RPC. The initiating clinician id is taken from the request row, not from input.

---

## 10. RLS, privileges and audit

### 10.1 Privilege matrix

| Data / action | Patient | Representative | Emergency clinician | Credentialing officer | Clinical reviewer | System Admin |
|---|---|---|---|---|---|---|
| Read own nomination | Yes | Own invitation and status only | Masked request-relevant fields via RPC | No | No | Metadata only |
| Create / revoke nomination | Yes (RPC) | No | No | No | No | No |
| Read request details | Own | Exact request presented only | Own and same-facility | No | Assigned review metadata | Audit metadata |
| Approve a Pathway A request | Direct (capable) | Exact request only | No | No | No | No |
| Create critical grant | No | No | Only with an active facility break-glass permission | No | No | No |
| Grant / revoke clinician eligibility | No | No | No | Same facility only | No | No |
| Read medical record | Own (existing policy) | No | Only through a validated grant (or normal consent) | No | Only with separate clinical authorization | No |
| Review a critical event | No | No | Never own | No | Assigned, not requester | View status only |
| Flag for investigation | No | No | No | No | Yes (in review) | Yes |
| Read audit metadata | Own history | Own decisions | Own events | Own credentialing events | Review scope | Read-only monitoring |
| Read Emergency Summary facts | Own (RLS) | No | **Only via the grant-validated summary RPC; no direct table SELECT** | No | No (unless separately authorized) | No |
| Read emergency contacts (after 7M.2b) | Own (RLS) | — | Masked, via server RPC only | No | No | No |
| Change a patient's emergency contacts | Own | No | No | No | No | **No** (removed in 7M.2b) |

**Rules:**
- **Direct table writes are denied** to browser roles; every transition goes through an RPC.
- `patient_emergency_summary_items`, `patient_emergency_preference_versions`, `emergency_representative_notices`, `emergency_review_escalations`: RLS on. No clinician or admin SELECT policy on fact or contact values. Admin sees notice and escalation **status metadata** only via `admin_emergency_audit_read`.
- RLS is supplemented by the server-route and delivery checks. **RLS alone is never relied on** for the emergency download path.
- Service-role credentials are never exposed to the browser.

### 10.2 Audit events (append-only; reuse `emergency_access_audit` + widened `event_type`)

| Area | Events |
|---|---|
| Pathway A | standard request created; challenge issued / resent / verified / failed / expired / locked / superseded; representative timeout; backup contacted; late decision rejected; patient or representative approved / declined; scope-digest mismatch; standard authorization granted / denied |
| Pathway B | critical requested / granted / denied / renewed / accessed / expired / revoked; identity resolved (method only); notice enqueued / enqueue failed / delivery failed (metadata only); review pending assignment / escalated |
| Representatives | nominated / acknowledged / verified / confirmed / reordered / replaced / revoked / expired / suspended (also in `representative_events`) |
| Credentialing | grant / suspend / revoke |
| Review | assigned / completed / flagged / follow-up |

**Metadata:** event id, pathway, request and grant id, pseudonymous patient reference, actor, facility, reason code,
categories, decision, timestamps, expiry, review status, correlation id.

**Never stored in audit, application logs or notifications:** plaintext OTP, receipt or session secrets, keys, access
tokens, medical content, representative contacts, patient names or raw identifiers. The emergency audit stays separate
from the blockchain outbox and confirmed Besu events (verified separation in 7L).

### 10.3 Admin audit-only view

- Filters separate Standard OTP approvals and declines; Critical activations; grants and expiry; review status and findings; repeated-use flags.
- Read-only, with a **flag-for-investigation** action.
- **No** grant, revoke, approval, nomination, credentialing or record-content controls.

---

## 11. UI and state transitions

| Surface | Contents |
|---|---|
| **Patient → Emergency Healthcare Representatives** | Add a family member or trusted person; set primary and backup order. Contact verification, nominee acknowledgement and patient confirmation are shown as **separate steps**. Status badges: active / pending / revoked / expired / authority-review-required. Reorder, replace and revoke. Explains that a nomination gives no routine chart access, and that authority depends on hospital policy and circumstances. |
| **Patient → Emergency Requests** | Approve or decline pending requests; revoke active grants; history |
| **Representative link** | Step 1: verify channel (dev label "Simulated delivery — no SMS sent"; "Verification does not approve access"). Step 2: request summary plus **separate Approve and Decline**. No chart view. |
| **Clinician → Emergency Dashboard** | Two distinct actions: **"Standard Emergency Access (OTP Approval)"** with waiting / declined / expired states, and **"Critical Emergency Break-Glass"** with a short attestation form, **no OTP waiting UI**, a notice that it will be reviewed, and a fallback reminder. **No one-click fallback** from a failed Pathway A request: the critical form needs fresh attestations. The break-glass action is hidden or disabled without a break-glass permission. |
| **Active grant panel** | Emergency summary first (with provenance), records, download, countdown, renew (new justification), revoke |
| **Credentialing console** | Own-facility clinicians; grant / suspend / revoke with reason and evidence reference; expiry; append-only history. No patient approvals, no record content. |
| **Clinical review console** | Queue of critical cases; reviewer ≠ requester enforced; justification and audit metadata; findings, compliance result, follow-up, flag. Record content only through separate clinical authorization. |
| **Admin audit console** | §10.3 |

**What happens to the existing UI:**
- `/emergency/dashboard`, the admin emergency-personnel page and the review boards (7K/7L) are refactored, not duplicated.
- The admin personnel page becomes read-only in 7M.4.

---

## 12. Test matrix

**Vehicles:**
- SQL suites, rolled back, with synthetic temporary actors.
- The 7L multi-connection harness on a disposable database copy.
- Jest route and UI tests with mocks.
- Browser walkthroughs with synthetic accounts.

### 12.1 Representative lifecycle and Pathway A

| # | Test |
|---|---|
| R1 | Patient nominates a family member and a trusted person; categories are stored |
| R2 | Only one active primary; backup routing only after a recorded primary unavailability |
| R3 | An unverified contact cannot activate |
| R4 | Nominee acknowledgement and patient confirmation are distinct required steps |
| R5 | Patient revocation atomically invalidates open challenges, unconsumed receipts and decision sessions; an in-flight approval fails |
| R6 | An expired, suspended, revoked or authority-unverified nomination cannot authorize |
| A1 | OTP success without explicit Approve → no grant |
| A2 | Explicit Decline → denied, audited, terminal |
| A3 | Wrong or expired OTP, resend abuse, lockout, timeout → no grant |
| A4 | Approval cannot be replayed for another patient, request, clinician, hospital, scope or session |
| A5 | A capable patient who declined cannot be overridden by a representative |
| A6 | Regained capacity or a changed patient decision → subsequent retrievals suspended and re-evaluated |
| A7 | No eligible or an unavailable representative → never auto-grants; no Pathway B created |
| A8 | Capable patient approves → grant with `authorized_by_kind = patient` |
| A9 | Primary does not respond within 10 min → next active backup is contacted; timeout is audited |
| A10 | Representative explicit Decline → request terminal; **no backup is contacted** for that request |
| A11 | `authority_status = verification_required` nominee → cannot authorize; skipped for routing |
| A12 | Minor or guardianship patient → representative branch unavailable; routed to the external process |
| A13 | Pathway A duration > 120 min rejected; grant duration equals the exact approved duration; no renewal RPC exists for Pathway A |
| A14 | Pathway A with summary true: the summary appears only if the clinician requested it **and** the approval's scope digest includes it; summary false plus 0 categories → rejected |
| A15 | Pathway A summary flag (or categories, duration, patient, clinician, hospital, policy) changed after approval → digest mismatch → denied |
| A16 | OTP and receipt expiry never exceed `response_deadline_at`; a third resend or a resend within 60 s → rejected; resends do not extend the deadline |
| A17 | At the deadline: primary challenge, receipt and session superseded **in one transaction** before the backup's first challenge; exactly one active decision session per request (partial unique index) |
| A18 | **Late primary approval after backup activation → rejected (`superseded`)** and audited |
| A19 | **Concurrency (multi-connection harness):** primary Approve racing the timeout sweep → exactly one commits; if the timeout wins, the approval is rejected; if the approval wins, no backup is contacted |
| A20 | Primary explicit Decline racing the deadline → request `rejected` / `representative_declined`; no backup contacted |
| A21 | Canonical status: every decline is `rejected` plus a `*_declined` reason plus a decision row of `declined`; no `declined` status value exists |
| A22 | **No early routing (R5-6):** primary exhausts both resends and all attempts at minute 3 → no backup contacted until `response_deadline_at`; at the deadline, the primary's code, receipt and session are invalidated in the same transaction that contacts the backup |
| A23 | No overlapping representative decision sessions: the backup's session cannot exist while the primary's is active (partial unique index plus supersession order) |

### 12.2 Pathway B

| # | Test |
|---|---|
| B1 | A valid pre-credentialed clinician at the correct facility is granted **with zero OTP calls** (asserted by OTP-table and audit counts) |
| B2 | A clinician without an active permission is denied; the doctor role alone is insufficient |
| B3 | Admin and credentialing officer cannot start a patient-specific grant |
| B4 | Wrong or ambiguous identity → no data |
| B5 | Missing incapacity attestation, reason, delay rationale or scope → denied |
| B6 | A failed Pathway A request never auto-creates a critical grant |
| B7 | Wrong hospital, or a revoked, suspended, expired or inactive permission → denied; cross-facility patient per policy |
| B8 | Scope cannot expand after the grant without a new decision |
| B9 | Grant is read-only, one patient, one clinician, one facility, limited categories, and expires |
| B10 | Renewal needs a new justification and a distinct event, and is bounded |
| B11 | Repeated activations are counted and flagged, not blocked |
| B12 | A review task is created in the same transaction as the grant |
| B13 | Notification semantics (R5-3): (a) provider or delivery failure **after authorization** → grant unaffected, notice `failed` then retried then `failed_final` plus alert; (b) **caught** notice-insert failure **and** successful `notice_enqueue_failed` audit → grant commits without a notice row; (c) notice-insert failure **and** failure-audit insert failure → **no grant commits** (no request, grant, audit or review rows); (d) unhandled `query_canceled` / `assert_failure` inside the authorize call → **no partial grant**; (e) recovery sweep finds the committed grant without a notice and enqueues exactly one notice (`notice_key` UNIQUE); a second sweep run creates no duplicate; retry failures audited; (f) no representative wait in the critical path |
| B14 | Duration math: d0 / dk outside 15–60 rejected; 4th renewal rejected; `expires_at` never > `first_granted_at + 240 min`; early renewal does not carry unused time; renewal after expiry rejected (new activation required) |
| B15 | Each Q7 alert (> 3 per clinician / 24 h, > 2 per patient / 24 h, within 30 min after a declined A request) is raised **and the grant still succeeds** |
| B16 | Emergency Summary: withheld items show "withheld by patient preference" with no value; blood type without a displayable source shows "not available from a verifiable source"; each item carries source, date and verification status; summary does not count toward the 3-category limit; a 4th category is rejected by the table CHECK |
| B17 | No timer or representative wait anywhere in the break-glass path (measured: single round trip) |
| B18 | Pathway B with summary **false and 0 categories → rejected** (`ck_dp1_breakglass_summary`) |
| B19 | Pathway B with summary **false and 1–3 categories → rejected** |
| B20 | Pathway B with summary **true and 0 categories → accepted** when all other checks pass |
| B21 | Pathway B with summary **true and 3 categories → accepted**; 4 → rejected; NULL category array → rejected |
| B22 | Legacy rows (`policy_version` NULL / `break-glass-v1` / `break-glass-v2`) unaffected by the new CHECKs; no backfill performed |
| B23 | Manual identity resolution (R5-7): valid two-clinician record (distinct, both active and credentialed at the request hospital) → accepted; **same clinician supplied twice** → rejected (CHECK); **cross-facility second clinician** → denied (RPC); ineligible role or inactive clinician → denied; missing second clinician, reference or timestamp → rejected (`ck_manual_identity_complete`); exact-identifier fast path needs none; `identity_basis` outside {NULL, `exact_simulated_abha_match`, `manual_two_clinician`} → rejected; legacy `exact_simulated_abha_match` rows still valid; no AI-similarity basis exists |
| B24 | No reviewer available (R5-4) → grant commits with task `pending_assignment`, `due_at` = activation + 72 h, **and** the initial escalation row in the same transaction; overdue → escalation sweep adds `overdue_unassigned`; grant unaffected |
| B24a | Review-task insert failure → **whole grant rolls back** (no request, grant or audit) |
| B24b | Initial escalation-intent insert failure → **whole grant rolls back** |
| B24c | Reviewer assigned later → the **same** task row progresses (`pending_assignment → assigned → in_review → completed`); a duplicate task insert → rejected (unique `request_id`) |
| B24d | Requester (or the issuing officer) cannot be assigned to, or complete, the review of their own event |
| B25 | Reviewer independence: requester, or the officer who issued the requester's credential, cannot be assigned or complete the review |
| B26 | Actor binding: body-supplied `actor_id`, role or hospital → rejected by the route schema; browser `authenticated` cannot EXECUTE the authorize RPC; the RPC rejects a server-supplied actor without an active permission |
| B27 | Summary provenance: clinician direct SELECT on `patient_emergency_summary_items` → 0 rows; `record_extracted` without `source_record_id` → rejected; `clinician_verified` without `verified_by` / `verified_at` → rejected; client-supplied `source_kind` / `verification_status` ignored (server-assigned); UPDATE / DELETE → rejected (append-only); supersession creates a new version |
| B28 | Preference snapshot: a new exclusion added after the grant → withheld immediately; an exclusion removed after the grant → item **stays withheld** until a new authorization |
| B29 | No existing `patients` free-text value appears in any Emergency Summary response (no backfill) |

### 12.2a Constraint truth-table tests (R5-1, R5-2; SQL, rolled back)

| # | Row | Expected |
|---|---|---|
| K1 | `pathway` NULL + `dual-pathway-v1` | **rejected** (`ck_dp1_pathway`) |
| K2 | `standard_otp` or `critical_break_glass` + `policy_version` NULL | **rejected** (`ck_new_pathway_policy`) |
| K3 | `standard_otp` or `critical_break_glass` + `break-glass-v1` / `break-glass-v2` (or any other) | **rejected** |
| K4 | `contact_verification` / `break_glass` + `dual-pathway-v1` | **rejected** |
| K5 | Valid `standard_otp` + `dual-pathway-v1` (summary true and/or ≥ 1 category, ≤ 3) | **accepted** when other requirements pass |
| K6 | Valid `critical_break_glass` + `dual-pathway-v1` + summary true + 0–3 categories | **accepted** when other requirements pass |
| K7 | Legacy rows: pathway NULL + policy NULL; `contact_verification` / `break_glass` + `break-glass-v1` / `-v2` | **remain valid** (existing rows unaffected; a fresh legacy-shaped insert passes the new CHECKs) |
| K8 | `critical_break_glass` + v1 with summary false × categories {NULL, 0, 1, 3} | **all rejected** |
| K9 | `critical_break_glass` + v1 with summary true × categories {NULL, 4} | **rejected**; {0, 3} **accepted** |
| K10 | `standard_otp` + v1 with summary false and 0 categories | **rejected**; summary false and NULL → rejected |
| K11 | The summary check cannot pass via a NULL `emergency_summary_scope` (checked by expression evaluation with `IS TRUE`, in addition to NOT NULL) | **rejected** |

### 12.3 Common delivery, concurrency and audit

| # | Test |
|---|---|
| C1 | Unauthorized access never reaches IPFS, storage or decryption (storage mock not called) |
| C2 | Wrong patient, record, category, grant or facility is denied at the retrieval boundary |
| C3 | Tampered ciphertext or metadata, or mismatched record identity, is rejected (7L tests retained) |
| C4 | A revoked or expired grant blocks subsequent retrieval |
| C5 | Concurrent OTP verify, decide, receipt consume and grant creation → exactly one winner (multi-connection harness) |
| C6 | **Concurrent revoke vs retrieval:** retrieval takes a `FOR SHARE` lock on the request row inside the validation transaction, and revoke takes `FOR UPDATE`. Whichever commits first wins. After a committed revocation, every new retrieval fails. A retrieval that validated first completes that one delivery and is audited. Documented and tested with the harness. |
| C7 | Audit rows are append-only (Admin and requester cannot update or delete) |
| C8 | No OTP, receipt secret, key, token, contact or medical content in audit, logs or notices |
| C9 | Admin can read and flag only; any mutation RPC → denied |
| C10 | Credentialing officer cannot approve a request or retrieve a record |
| C11 | Reviewer cannot review own request; Admin cannot record a review |
| C12 | Storage, network or database failure is never fail-open |
| C13 | Retired RPCs (admin grant/revoke, v3 contact branch, v3 create/authorize) are not executable after their replacement lands |
| C14 | `ENABLE_EMERGENCY_ACCESS=false` blocks grants and reads on both pathways |
| C15 | Key handling: a missing, short or duplicate representative key → representative features fail closed (503); no plaintext fallback; ciphertext with a mismatched AAD (other representative, patient or version) fails |

### 12.4 G4 emergency-contact hardening (7M.2b)

| # | Test |
|---|---|
| G4-1 | Doctor and emergency-personnel clients cannot `SELECT` `emergency_contacts` directly (0 rows) **after** the switch |
| G4-2 | The existing doctor OTP page (`/doctor/emergency-verification`) still starts and verifies a challenge; the response carries only name, relationship and **masked** phone |
| G4-3 | The 7K dashboard contact step and the 7H simulation still work (existing Jest and route suites pass unchanged) |
| G4-4 | Admin cannot UPDATE or DELETE a patient's contacts; the patient can still insert, update and delete their own |
| G4-5 | No raw phone or email in any API response, log or audit row |
| G4-6 | The masking RPC is not executable by `anon` or `authenticated` (server-only); the route derives the actor from the session; a body-supplied actor is rejected (§9.1) |
| G4-7 | After 7M.2b, no migration or script re-creates the broad SELECT or the Admin UPDATE/DELETE policies (catalog check in every later SQL suite) |
| G4-7a | Catalog check in every later SQL suite: `authenticated` has no EXECUTE on `rpc_admin_grant_emergency_permission` / `_revoke_` (after 7M.4); `service_role` has no EXECUTE on `rpc_emergency_v3_create_request` / `rpc_emergency_v3_authorize` (after 7M.5/7M.6); no rollback script contains a GRANT on any of them (R5-5) |
| G4-8 | Disabling the contact-verification route (rollback mode) keeps owner-only policies and shows the hospital-fallback notice |

---

## 13. Implementation sequence and gates

Small, reviewable, forward-only migrations. Backups, dry-run in a transaction, SQL tests, and **explicit user approval before each apply**.

| Stage | Scope | Gate before proceeding |
|---|---|---|
| **7M.1** Architecture and schema inspection | This document (inspection §2 performed; Revision 3 decisions recorded) | Read-only; no mutations ✔ |
| **7M.2** Additive foundation and RLS | `010_emergency_dual_pathway_foundation.sql`: widen pathway, status and audit CHECKs; add request columns including the duration, renewal and cap columns (§7.4) and `emergency_summary_scope`; table CHECK for ≤ 3 categories on new rows (§8.1); permission and OTP columns; new tables (§8, including `patient_emergency_summary_items`, `patient_emergency_preference_versions`, `emergency_grant_renewals`, `emergency_review_escalations`, `emergency_representative_notices`, per-item exclusions) with RLS and append-only triggers; NULL-safe `dual-pathway-v1`-scoped CHECKs plus the complementary `ck_new_pathway_policy` (§8.1 truth table, §6.6) that leave legacy rows untouched; additive replacement of the pathway and `identity_basis` CHECKs (legacy values kept); `ck_manual_identity_complete`; unique review task per request; `notice_key` UNIQUE; partial unique index for one active decision session. **No client grants yet. No data backfill of any kind** (including the Emergency Summary, R4-2). | SQL tests prove no privilege widening; K1–K11 pass; existing suites 007–010 and the harness still pass; backups; **user approval to apply** |
| **7M.2b** Emergency-contact hardening (G4) | Separate small migration plus a route change, **before any representative-facing UI**: (1) server-only masking RPC returning name, relationship and masked phone for a permitted caller and synthetic patient, with trusted-server actor binding (§9.1); (2) switch `/api/emergency/contact-verification/start` to it; (3) **only after** G4-2 and G4-3 pass, narrow `emergency_contacts_select` to the owning patient; (4) remove the Admin UPDATE/DELETE clauses; (5) keep patient self-management | G4-1 … G4-8, G4-7a; no existing doctor page broken; user approval to apply; **rollback is disable plus fix-forward only; no permissive re-grant** (§13.2) |
| **7M.2c** UI label fix | Patient dashboard "Emergency Contact" card shows `patients.phone_number`; relabel it (UI only, separate task) | Visual check; no data or policy change |
| **7M.3** Patient representatives | Nomination RPCs (create / verify / acknowledge / confirm / reorder / revoke with atomic invalidation), contact encryption, primary-plus-backup ordering, minor/guardianship flag, patient UI | SQL + browser; R1–R6; no nominee chart access; **requires 7M.2b complete** |
| **7M.4** Credentialing separation | Capability bootstrap procedure (evidence recorded); credentialing RPCs and console; **then** revoke `authenticated` EXECUTE on the admin grant/revoke RPCs; admin personnel page read-only. **Ask separately before creating the synthetic Hospital A officer account** (§4.2). | Admin-negative tests; facility boundary; **no existing permission silently deleted or reassigned** (verified 0 rows today; re-verify) |
| **7M.5** Pathway A | Patient direct decision, representative OTP issue/verify with the absolute `response_deadline_at`, resend limits, timeout sweep with atomic supersession then backup routing, terminal decline (`rejected` / `*_declined`), decision receipt, scope digest, `emergency_representative_decide`, exact-duration grant (≤ 120 min), optional approved summary, `/r/approve`; **then** retire the v3 contact branch | A1–A23 (A19 in the multi-connection harness; A22 no early routing); simulated SMS clearly labelled |
| **7M.6** Pathway B | Critical authorize/renew with the §7.4 calculation, mandatory Emergency Summary with provenance, preference snapshot and exclusions (§7.5, §8.1), manual identity-resolution record (`manual_two_clinician`), review task plus initial escalation inserted atomically (`pending_assignment` allowed), savepoint-guarded notice intent plus recovery sweep plus async delivery, Q7 alerts; **then** retire v3 create/authorize (never re-granted) | B1–B29, B24a–d, B13(a–f), K6/K8/K9 (zero OTP calls proven); C1–C6, C15 |
| **7M.7** Audit and review | Reviewer capability (**separate explicit approval before any synthetic reviewer account or capability; Carol only with that approval**, §4.3), assignments (72 h due), escalations, findings, admin flags, admin read-only console; replace the reviewer predicate | C7–C11, B24–B25; requester cannot self-review |
| **7N** Integration and security verification | Role walkthroughs, threat tests, lifecycle and concurrency, **backup / restore drill (including key recovery)**, operational runbook, governance checklist | **Explicit clinical and legal approval before enabling any live pathway** |

### 13.1 Migration hygiene

- Re-verify `supabase/migrations/` and `schema_migrations` before choosing each identifier (today: next is `010`; the `010_*` file in `supabase/tests/` is a test).
- Never edit an applied migration. Forward-only additive migrations.
- Back up schema and data and record baseline counts before each apply. Use a transaction. Destructive or rollback rehearsals happen only in a disposable copy database (the 7L pattern).
- Never reset or clean the working tree, overwrite dirty files, or discard staged or untracked work.
- In 7M.1: no `ENABLE_EMERGENCY_ACCESS` change, no emergency-personnel accounts, no real permissions.

### 13.2 Rollback approach

**Rewritten in Revision 5 (R5-5). There is no permissive re-grant path of any kind.**

**Absolute prohibitions (every phase, every rollback):**
- **Never** re-grant EXECUTE on the legacy Admin emergency grant/revoke RPCs (`rpc_admin_grant_emergency_permission`, `rpc_admin_revoke_emergency_permission`).
- **Never** re-grant the v3 ordinary-contact authorization branch (`rpc_emergency_v3_create_request` / `rpc_emergency_v3_authorize` contact path) or v3 create/authorize generally.
- **Never** restore broad doctor / emergency-personnel `emergency_contacts` SELECT policies.
- **Never** restore Admin `emergency_contacts` UPDATE/DELETE.
- **Never** restore direct unmasked contact access through browser RLS.
- **Never** use any retired permissive function as a live fallback.
- **Never** drop or rewrite append-only emergency audit, representative events, decisions, reviews or escalations as a rollback shortcut.

Retired functions are retired by REVOKE (kept for history, not dropped). Their SQL definitions and the old policy text may
remain in migration comments or version history **for historical reference only**. They are **not** a valid rollback
action and must never be re-applied.

**Rollback of a new pathway (A, B, or the 7M.2b contact-verification change):**
1. **Disable** its feature flag (`ABEHA_STANDARD_EMERGENCY_ENABLED`, `ABEHA_CRITICAL_BREAKGLASS_ENABLED`, or the contact-verification route) and its UI entry points. `ENABLE_EMERGENCY_ACCESS` remains the global off switch.
2. **REVOKE EXECUTE** on that pathway's **new** authorization RPCs.
3. **Keep** all retired permissive functions revoked.
4. **Keep** `emergency_contacts` owner-only policies (after 7M.2b).
5. **Preserve** append-only audit and decision records.
6. Clinicians use the **hospital fallback procedure**.
7. **Repair forward** with a reviewed corrective migration (and route change), re-run the relevant tests (G4-1 … G4-8 for 7M.2b), and re-enable only with owner approval.

**Other rules:**
- Restoring a pre-change backup is allowed **only in a disposable local test copy** for diagnosis. Never on the application database as a rollback.
- The Phase 7J–7L foundations stay in place until their impact is understood. No live permission is revoked or migrated without explicit inspection and approval.

### 13.3 G4 detail: why the separate hardening step

| | Today (verified, `001_initial_schema.sql:497–520`) | After 7M.2b |
|---|---|---|
| SELECT | Owning patient, **any admin, any doctor, any emergency_personnel**, for every patient | Owning patient only; others via the server-only masking RPC |
| UPDATE / DELETE | Owner **or any admin** | Owner only |
| INSERT | Owner only | Owner only (unchanged) |

**What depends on the current visibility:**
- `/api/emergency/contact-verification/start` reads contacts with the caller's RLS client (`start/route.ts:31`). This serves the doctor OTP page and the 7K dashboard contact step.
- `/patient/emergency` (owner read) is unaffected.

**Concern:** least privilege. Raw phone and email are currently readable through the Supabase API by every doctor and
emergency-personnel session, even though the UI masks them.

### 13.4 Phase 7M.2 readiness checklist

| # | Item | Status |
|---|---|---|
| 1 | Owner decisions on Q2, Q4, Q5, Q7 recorded; Revision 4 corrections applied | ✔ (§0, §0.1) |
| 2 | Schema adjustments for Q4 (summary flag, `dual-pathway-v1`-scoped CHECKs incl. **B ⇒ summary true**, non-null categories, per-fact provenance, preference versions, scope digest) and Q5 (duration, cap and renewal columns) designed | ✔ (§7.4, §7.5, §8, §8.1) |
| 2a | Representative timing columns (`first_contacted_at`, `response_deadline_at`), one-active-session index, canonical terminal-status CHECK designed | ✔ (§6.5, §6.6) |
| 2b | Notice outbox (`notice_key` UNIQUE, recovery sweep), review `pending_assignment` (unique per request) and escalation tables designed; atomicity rules fixed | ✔ (§4.3, §7.2, §7.7) |
| 2c | NULL-safe pathway/policy CHECKs and truth table; additive `identity_basis` extension plus `ck_manual_identity_complete` | ✔ (§8.1, R5-1, R5-7) |
| 2d | Re-verify the `pathway` value of the one legacy `emergency_requests` row (truth table assumes legacy shapes) | Pending at 7M.2 start |
| 3 | Re-verify `supabase/migrations/` and `schema_migrations` immediately before drafting (next `010`, descriptive name) | Pending at 7M.2 start |
| 4 | Record baseline counts and git status; take schema and data backups | Pending at 7M.2 start |
| 5 | Draft migration: additive only; no client grants; **no data backfill of any kind**; legacy rows untouched; no change to existing policies (G4 is 7M.2b) | Pending |
| 6 | Dry run in a transaction; new SQL tests (privilege, RLS, append-only, K1–K11, all `ck_dp1_*` / `ck_new_pathway_policy` / `ck_manual_identity_complete` CHECKs incl. B18–B22, provenance CHECKs from B27); suites 007–010 and the harness still pass | Pending |
| 7 | **Explicit user approval before applying** | Pending |
| 8 | `ENABLE_EMERGENCY_ACCESS` stays false; no accounts, permissions, capabilities (officer or reviewer) or secrets created in 7M.2 | Required |
| 8a | No existing RLS policy restored or widened; G4 changes only in 7M.2b with disable-and-fix-forward rollback; **no permissive re-grant path anywhere** (§13.2) | Required |
| 9 | Hospital governance (Q1, Q8, Q9, Q10) is **not** required to start 7M.2, but **is** required before any operational enablement | Noted |

---

## 14. Patient wishes, directives and fallback (cross-cutting)

- **Wishes:** `patient_emergency_preferences` surfaces per-item and per-category exclusions and known directives to the clinician and reviewer on both pathways. The prototype **honours** exclusions (Q4 accepted) and shows "withheld by patient preference". Whether a life-threatening need may ever override an exclusion remains a hospital governance question; no override path is built.
- **Fallback:** every emergency screen states that hospital fallback records and processes remain available and that ABEHA failure must not delay treatment. This is part of the 7N operational runbook (Q9).

---

## 15. Governance decisions required before production

Status as of Revision 3. **"Owner-accepted"** means it is accepted as prototype policy for implementation. Every item
still needs hospital legal and clinical approval before operational enablement.

| # | Question | Prototype policy | Status |
|---|---|---|---|
| Q1 | Which Indian law, state rules, hospital policies and professional requirements govern disclosure to a patient-nominated representative in the deployment setting? | None assumed; the pathway stays disabled | **Open: hospital governance gate** |
| Q2 | When is a trusted person merely a designated contact versus an applicable representative? Evidence for minors, guardianship, conflicting family claims, advance directives. Backup-routing timeout. | Nomination + verified channel + acknowledgement; `verification_required` blocks authorization; 10-minute primary timeout then next active backup (Pathway A only); explicit decline terminal; minors and guardianship routed to the external hospital process | **Owner-accepted**; legal approval pending |
| Q3 | Who can attest incapacity and urgency, which credentials qualify for break-glass, and the manual identity-resolution procedure | Credentialed clinician attestation; two-clinician manual identity resolution; never AI similarity | **Proposed default for 7M.6**; governance pending |
| Q4 | Minimum emergency summary; categories needing separate justification; whether patient exclusions can be overridden | One fixed Emergency Summary (allergies, medications, conditions, blood type with source) + ≤ 3 additional categories; per-item and per-category exclusions honoured; provenance on every item (§7.5) | **Owner-accepted with clarification**; schema adjustment G10 (§8.1); override question remains governance |
| Q5 | Initial grant duration, renewal rule, Pathway A durations, notification timing | Break-glass 30 min default (15–60), ≤ 3 renewals, 4 h hard cap from first activation including the original grant, no carry-forward; Pathway A 30 min default, 120 min max, exact approved duration, no renewal; notify unless a safeguarding exception is recorded | **Owner-accepted (revised values)**; clinical approval pending |
| Q6 | Who provisions the first credentialing officer and reviewers; independent verification and audit evidence | Out-of-band, independently reviewed seed; one synthetic Hospital A officer; separate permission before account creation at 7M.4 | **Approved in principle only**; no account created |
| Q7 | Independent reviewer identity, review SLA, flag handling, repeated-use thresholds | 100% break-glass review within 72 h; alerts at > 3 per clinician / 24 h, > 2 per patient / 24 h, break-glass within 30 min after a declined A request; alerts never block; no self-review | **Owner-accepted**; clinical approval pending |
| Q8 | Retention, correction, grievance, disclosure, breach response, patient notification for nominations and audit | To be set by hospital policy | **Open: hospital governance gate** |
| Q9 | Fallback clinical-records procedure when ABEHA, network, database, key service or IPFS is unavailable | Hospital-defined; referenced in the runbook | **Open: hospital governance gate** |
| Q10 | Legal basis applying **at the actual deployment date**; re-check commencement notifications and rules immediately before activation | Re-verify at go-live | **Open: hospital governance gate** |

Hospital legal and compliance leadership and clinical governance must approve the authority rules, patient-safety criteria
and operational policy before activation.

## 16. India-specific legal and context notes (from the 7M.1 brief; **not independently verified in this phase**; verify at deployment)

- **DPDP Act:** the brief states that Gazette notification G.S.R. 843(E) (13 November 2025) schedules Sections 7–10 of the DPDP Act to commence eighteen months after publication (13 May 2027). On that basis, Section 7(f) should not be described as in force as of 10 November 2026. Source given: https://egazette.gov.in/WriteReadData/2025/267647.pdf.
- **NMC Code of Medical Ethics Regulations, 2002, clause 2.1.1:** a physician must treat an emergency patient and must not arbitrarily refuse treatment. This supports avoiding treatment delay. It is **not** blanket authority to disclose or retrieve digital health records. Source given: https://www.nmc.org.in/rules-regulations/code-of-medical-ethics-regulations-2002/1000/.
- ***Common Cause v. Union of India* (9 March 2018), para 135:** discusses treatment where consent is impracticable and life is in danger. Do not extrapolate it to unrestricted record disclosure. Source given: https://indiankanoon.org/doc/184449972/.

These notes are recorded as supplied. Phase 7M.1 did not fetch or validate the sources. Legal counsel must confirm them (Q1, Q10).

## 17. Definition of done for Phase 7M.1

| Criterion | Status |
|---|---|
| Actual repository and database inspection performed by the implementation agent | ✔ §2 |
| Current schema, permissions, migration history, dirty files, OTP and authorization functions documented | ✔ §2.1–§2.4 |
| Objects to reuse and actual gaps identified | ✔ §2.5–§2.6, §8 |
| Family / trusted-person nomination, primary and ordered backups, revocation lifecycle specified | ✔ §4.1, §5 |
| Pathways A and B separate; no automatic fallback | ✔ §1, §6, §7, B6 |
| Admin audit-only; credentialing independently scoped with bootstrap | ✔ §4, §4.2, §10.3 |
| Data model, RPC boundaries, RLS matrix, UI, tests, migration order, rollback, governance finalized for implementation | ✔ §8–§15 (governance answers still open) |
| Owner decisions Q2, Q4, Q5, Q6 (in principle), Q7 and G4 recorded; Q1, Q8, Q9, Q10 kept as governance gates; Q3 proposed default | ✔ §0, §15 (Revision 3) |
| Q4 schema fit checked; required adjustment documented without bypassing the category limit | ✔ G10, §8.1 |
| Phase plan updated (7M.2b G4 hardening, 7M.2c label fix) and 7M.2 readiness checklist written | ✔ §13, §13.4 |
| Revision 4: Pathway B summary mandatory; Pathway A summary explicit; scope digest; no backfill; corrected G4 rollback; absolute representative deadline; reviewer bootstrap and `pending_assignment`; strengthened provenance and preference snapshot; key lifecycle; identity-resolution evidence and actor binding; notice intent vs delivery; canonical terminal status | ✔ §0.1, §4.3, §6.5, §6.6, §7.2, §7.5–§7.7, §8–§10, §12, §13 |
| Revision 5: NULL-safe pathway/policy constraints with truth table; Pathway B summary NULL-safe; accurate savepoint and commit semantics plus idempotent notice recovery; review task and escalation atomic with the grant; §13.2 with no permissive re-grant path; no early backup routing (owner decision); `manual_two_clinician` identity basis | ✔ §0.2, §4.3, §5.3, §6.5, §7.2, §7.6, §7.7, §8, §8.1, §9, §12, §13, §13.2, §13.4 |
| No application code, migration, row, account, permission, flag, secret, storage object, SMS or Besu state modified | ✔ Only this document was written |

**Stop point:** Phase 7M.1 ends here. 7M.2 needs explicit user approval, plus backups and a dry run before any migration
is applied. **No emergency pathway is operationally enabled before hospital approvals and the Phase 7N readiness checks.**
