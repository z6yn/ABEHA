# ABEHA — Screenshot Evidence Index

Academic prototype. All screens use synthetic data only. These screenshots are not evidence of a production, clinical, or government (ABDM/ABHA) system.

## Capture method

- **Date:** 2 November 2026, 01:23–01:27 IST. All images were captured in a single fresh run.
- **Application:** the running local application.
  - Next.js dev server on `localhost:3000`.
  - Local Supabase (Postgres 17, migrations 001–006).
  - Local FastAPI AI service on `localhost:8000`.
- **Browser:** headless Microsoft Edge, driven over the Chrome DevTools Protocol by `scratch/phase6e_capture_screenshots.mjs`. No new dependencies were added.
- **Viewport:** 1440 × 900, device scale factor 1. No image was cropped or edited after capture.
- **Sign-in:** the real dev-only endpoint `POST /api/auth/demo-login`. It performs a genuine Supabase password sign-in for the four existing synthetic seed accounts.
  - Credentials are held server-side in the git-ignored `.env.development.local`.
  - No authentication or RLS bypass and no mocked sessions were used. Cookies were cleared between roles.
- **Next.js overlay:** the development-tools overlay (the `<nextjs-portal>` element) was hidden with injected CSS before each capture. Application content was not altered.
- **Privacy:** only the seed `@abeha.local` synthetic identities appear.
  - No passwords, JWTs, keys, or OTP values are visible.
  - Exception: Figure 4.23, the Admin Users page, was captured later at the owner's request. It contains non-seed personal data (see its caption).
- **Data state (Figures 4.1–4.17):** no database writes, Pinata operations, or Besu transactions were made to produce these screens.
- **Owner-approved writes (Figures 4.18–4.22):** one synthetic account was registered, and one synthetic PDF was uploaded to Pinata public IPFS. The upload's owner download added one `access_logs` row.
- **Owner-approved transaction (Figures 4.24–4.25):** exactly one Besu transaction, relaying the single pending outbox event.
  - The live data shown, including access logs and the outbox event, was produced by earlier phases.
  - The identity and risk results are live responses from the local AI service.

> **ID note:** screenshot filenames follow the capture list (FT-00 to FT-15). Those numbers are **not** the same as the functional-test IDs in `docs/ABEHA_FUNCTIONAL_TEST_EVIDENCE.md`. The column "Matrix test ID" gives the mapping.

## Figures

| Fig. | File | Matrix test ID | Screen / function | Role | Classification |
|---|---|---|---|---|---|
| 4.1 | `screenshots/FT-00-login-role-shortcuts.png` | FT-13 | Login page with four demo role shortcuts | Unauthenticated | Browser |
| 4.2 | `screenshots/FT-01-patient-dashboard.png` | FT-13, FT-05 | Patient dashboard | Patient (Alice, synthetic) | Browser |
| 4.3 | `screenshots/FT-02-patient-consent.png` | FT-05 | Patient consent management | Patient | Browser |
| 4.4 | `screenshots/FT-03-doctor-dashboard.png` | FT-13 | Doctor dashboard and workflow | Doctor (Dave, synthetic) | Browser |
| 4.5 | `screenshots/FT-04-identity-ranking.png` | FT-08, FT-12 | Identity candidate ranking | Doctor | Browser |
| 4.6 | `screenshots/FT-05-identity-confirmation.png` | FT-08, FT-12 | Confirmation assessment, human review | Doctor | Browser |
| 4.7 | `screenshots/FT-06-ai-risk-assessment.png` | FT-11 | Synthetic risk score and factors | Doctor | Browser |
| 4.8 | `screenshots/FT-07-medical-records.png` | FT-03, FT-05 | Consented records available to doctor | Doctor | Browser |
| 4.9 | `screenshots/FT-08-access-denied.png` | FT-05 | Download refused for revoked consent | Doctor | Browser (raw API response) |
| 4.10 | `screenshots/FT-09-staff-dashboard.png` | FT-13 | Hospital staff dashboard | Hospital staff (Carol, synthetic) | Browser |
| 4.11 | `screenshots/FT-10-admin-dashboard.png` | FT-13 | Admin dashboard | Admin (synthetic) | Browser |
| 4.12 | `screenshots/FT-11-audit-access-logs.png` | FT-14 | PostgreSQL access-log section | Admin | Browser |
| 4.13 | `screenshots/FT-12-audit-outbox.png` | FT-14, FT-10 | Outbox (staged) beside confirmed on-chain events | Admin | Browser |
| 4.14 | `screenshots/FT-13-audit-blockchain.png` | FT-14 | Confirmed on-chain section (empty) | Admin | Browser |
| 4.15 | `screenshots/FT-14-emergency-disabled.png` | FT-06, FT-07 | Patient emergency page, disabled state | Patient | Browser |
| 4.16 | `screenshots/FT-14b-emergency-api-disabled.png` | FT-06, FT-07 | Emergency API returns 503 | Doctor | Browser (raw API response) |
| 4.17 | `screenshots/FT-15-otp-demo.png` | FT-15 | Emergency-contact verification simulation | Doctor | Browser |
| 4.18 | `screenshots/FT-01a-registration-form.png` | FT-01 | Completed registration form (passwords masked) | Unauthenticated | Browser |
| 4.19 | `screenshots/FT-01b-registration-dashboard.png` | FT-01 | New synthetic patient's first dashboard | Patient (new synthetic account) | Browser |
| 4.20 | `screenshots/FT-03a-upload-form.png` | FT-03 | Upload form with synthetic PDF selected | Patient (Alice) | Browser |
| 4.21 | `screenshots/FT-03b-upload-success.png` | FT-03 | Upload success with live IPFS CID | Patient (Alice) | Browser |
| 4.22 | `screenshots/FT-03c-patient-records-after-upload.png` | FT-03 | Records list including the new upload | Patient (Alice) | Browser |
| 4.23 | `screenshots/FT-10b-admin-users.png` | FT-13 | Admin Users page (unedited, owner-approved) | Admin | Browser |
| 4.24 | `screenshots/FT-11b-audit-overview-after-relay.png` | FT-14, FT-10 | Audit counters after relay: 6 logs, 0 staged, 1 confirmed | Admin | Browser |
| 4.25 | `screenshots/FT-13b-audit-blockchain-confirmed.png` | FT-14, FT-10 | Outbox event confirmed by relay; on-chain row with tx hash and block | Admin | Browser |

**Figures 4.18–4.23** were captured on 2 Nov 2026 between 01:55 and 02:05 IST, after the owner approved them.
- **Script:** `scratch/phase6e_capture_extra.mjs`, using the same method as above.
- **Database:** before these captures, a data-only backup of the local database was saved outside the repository.

## Captions and limitations

**Figure 4.1:** ABEHA login page showing the development-only demonstration shortcuts for the Patient, Doctor, Hospital Staff and Administrator roles. Captured using synthetic demonstration data.
*Limitations:*
- Shows UI only.
- Successful sign-in for each role is evidenced by Figures 4.2, 4.4, 4.10 and 4.11, and by `test-results/jest-full-safe.txt` (`demo-login`, `login-role-cards`).
- The shortcuts exist only in development mode.

**Figure 4.2:** Patient dashboard for the synthetic patient persona, showing record and consent summaries and the emergency-access status marked as disabled.
*Limitations:* UI state only. Counts are read from the local synthetic database.

**Figure 4.3:** Patient consent-management screen listing pending and active consent grants for the synthetic patient.
*Limitations:*
- No pending requests existed at capture time.
- The approval and revocation logic is evidenced by automated tests (`consent-api`, `consent-authorization`), not by this image.

**Figure 4.4:** Doctor dashboard presenting the emergency-identification workflow and navigation to AI decision support. Captured using synthetic demonstration data.
*Limitations:* the Registered Patients list includes one non-seed patient profile named "test", left from earlier local testing. No email or identifier for it is shown.

**Figure 4.5:** Identity candidate ranking for an ambiguous synthetic case, where two fixtures share the same name. The scores are presented as similarity measures, not probabilities or verified identity.
*Limitations:* the case uses synthetic fixtures only. Similarity is not identity verification.

**Figure 4.6:** Confirmation assessment, shown separately from the ranking. Human review is required because no complete simulated identifier or unmasked mobile number was supplied and the ranking is ambiguous.
*Limitations:* the confirmation assessment is decision support only. It grants no consent, record access, or emergency access.

**Figure 4.7:** Experimental synthetic urgency score of 92.17/100 (CRITICAL), with the model baseline, the contributing synthetic factors, and the separate input assessment.
*Limitations:*
- The linear model reproduces formula-generated synthetic labels.
- It is not clinically validated and is not a diagnosis or probability.

**Figure 4.8:** Doctor records view listing the medical record that the synthetic patient has consented to share, with the download action available.
*Limitations:*
- The screen shows authorization state only.
- The encrypted round-trip and integrity checks are evidenced by automated tests and by the earlier Phase 5.7D live storage test.

**Figure 4.9:** Server response (`{"error":"Record not found or access denied"}`) returned when the signed-in doctor requests a record whose consent was revoked.
*Limitations:*
- This is a raw JSON response rendered by the browser, not an application page.
- It shows one denied case. Expiry and scope cases are covered by automated tests.

**Figure 4.10:** Hospital Administration Hub for the synthetic hospital staff account, showing facility metadata. Staff are restricted to metadata and cannot open medical records without patient consent.
*Limitations:* UI state only. The restriction on staff access is enforced and tested server-side, not demonstrated by this image.

**Figure 4.11:** Administrator dashboard showing live counts from the local database, with navigation to the audit trail.
*Limitations:*
- The counts include two non-seed accounts, shown as numbers only.
- The image was captured before the owner-approved registration and upload, so it shows 7 users and 5 records.

**Figure 4.12:** Administrative audit monitor with the authoritative PostgreSQL access-log section. Each entry records a consent-checked record access.
*Limitations:* the five entries were produced by earlier phases (Phase 5.7D and 5.8). No access was generated for this capture.

**Figure 4.13 (before the relay; see Figure 4.25):** The blockchain-outbox section shows one `MedicalRecordAccessed` event labelled "Staged · not on chain", beside the confirmed on-chain section, which is empty.
*Limitations:*
- The staged event has not been relayed to Besu, and it is not presented as a blockchain transaction.
- Figures 4.13 and 4.14 show the same viewport, because the page cannot scroll past this position at 1440 × 900.

**Figure 4.14 (before the relay; see Figure 4.25):** The confirmed on-chain events section reports "No relay-confirmed events yet". Confirmed counts are taken only from relay-recorded Besu transactions.
*Limitations:*
- The image shows the same viewport as Figure 4.13.
- Besu QBFT network and contract verification is documented separately in `BLOCKCHAIN_PHASE2_REVERIFICATION_2026-10-28.md` and the Phase 5.8 report. It is not demonstrated by this screen.

**Figure 4.15:** Patient emergency-preferences page stating that emergency access and the break-glass policy are disabled in this prototype. It shows the synthetic emergency contact and a historical synthetic audit fixture.
*Limitations:*
- The page copy was corrected in this phase, before capture, to remove claims of automatic SMS/email alerts and a "4h" policy that were not implemented.
- The "expired" history row is a seeded synthetic fixture, not evidence of a working emergency flow.

**Figure 4.16:** Response from `GET /api/emergency/active` for a signed-in doctor. The workflow is inactive pending application of database migration 004, and the server fails closed.
*Limitations:* the browser renders the raw JSON response; the HTTP 503 status is recorded in `test-results/otp-live-api.txt`.

**Figure 4.17:** Local emergency-contact verification simulation after successful server-side verification of the owner-configured demonstration code. The screen states that no records were opened and that emergency authorization remains disabled.
*Limitations:*
- This is a simulation: a fixed, development-only code with no SMS delivery.
- The code was typed by the capture script and is not visible.
- Successful verification grants no record or emergency access (see `test-results/otp-live-api.txt`, 18/18).

**Figure 4.18:** ABEHA registration form completed for a synthetic patient (`ft.registration@abeha.local`), with both password fields masked.
*Limitations:*
- The password was generated randomly in memory by the capture script and was never displayed, printed or stored.
- The account cannot be signed into without resetting it.

**Figure 4.19:** First dashboard of the newly registered synthetic patient. It shows that public signup created the authenticated account and a patient profile (`users_profile.role = patient`), and that the user was routed to the patient dashboard.
*Limitations:*
- The age and gender values ("36 Yrs · Prefer Not_to_say") are profile defaults created automatically. The user did not enter them.
- This is one successful registration. Validation and rejection cases are covered by automated tests.

**Figure 4.20:** Medical-record upload form completed by the synthetic patient, with a synthetic one-page PDF selected.
*Limitations:*
- The file says "SYNTHETIC EVIDENCE RECORD"; it is not a real patient record.
- The info panel reading "IPFS Mock Mode" is static text that always appears. The upload was live (see Figure 4.21).

**Figure 4.21:** Successful encrypted upload. The server encrypted the file with AES-256-GCM, pinned the ciphertext to public IPFS through Pinata, and returned the content identifier `bafkreiaym2sw…kw3pze`.
*Limitations:* `test-results/live-upload-roundtrip.txt` records the following:
- The owner download returned HTTP 200 (`application/pdf`), and its SHA-256 matches the original.
- The public gateway copy is 1,087 bytes of ciphertext: no PDF header, no plaintext marker, and a different hash.

**Figure 4.22:** Patient records list after the upload, with the new record shown first. Its CID is a real IPFS identifier, while the seeded fixtures show `mock:` CIDs.
*Limitations:* the record date shows 1 November 2026. The form's default date is computed in UTC, and the upload happened shortly after midnight IST.

**Figure 4.23:** Administrator user and role list, captured unedited at the owner's request. It shows the seed synthetic accounts and two pre-existing non-seed accounts.
*Limitations:*
- **This image shows a real-looking personal name and two non-synthetic email addresses.** Remove or obtain consent before including it in any shared or published report.
- The image was captured before the synthetic registration in Figure 4.19, so it lists 7 profiles. There are now 8.

**Figure 4.24:** Administrative audit monitor after the single owner-approved relay run. It shows 6 PostgreSQL access-log entries, 0 staged outbox events and 1 relay-confirmed Besu transaction.
*Limitations:* the relay was run once, manually, for one event. No continuous relay worker runs in this prototype.

**Figure 4.25:** The outbox event `MedicalRecordAccessed` is now marked "Confirmed by relay". The confirmed on-chain section lists transaction `0x0be64a40…` in block 3699 on the `besu_qbft` network.
*Evidence:* the confirmation was checked independently through read-only JSON-RPC (`test-results/live-besu-relay.txt`):
- the receipt status is success;
- the transaction was sent to the ABEHA contract `0xF922…4840`;
- the contract emitted one log containing the event ID;
- `totalEventsRecorded` went from 10 to 11.

*Limitations:*
- The confirmed row's type label reads `consent`, although the event is a record access (`MedicalRecordAccessed`). It was fixed after capture: `outbox.ts` hard-coded `consent`. It now maps each event to the matching enum value, and the stored row now reads `access_log`.
- Only the hashed event identifier is on-chain. No patient data is.

## Not captured

| Screen | Reason |
|---|---|
| Successful emergency (break-glass) access | **Owner approved, but blocked.** Migration 004 is already applied; the only gate is `ENABLE_EMERGENCY_ACCESS`. When I set the flag to `true` and tried to restart the dev server, the session's automated permission check refused it as weakening security. The flag was reverted to `false` immediately. No emergency request was created, and the API still returns 503. |
| Medical-history summarization (MedGemma) | Not implemented; future work. |
| Multi-patient priority queue | Not implemented; the risk demo scores one synthetic case at a time. |

**Configuration note:** in `.env.local`, `NEXT_PUBLIC_SUPABASE_URL` and `DATABASE_URL` point to a hosted supabase.co project.
- The dev server is unaffected, because `.env.development.local` overrides both with local values.
- `scripts/run_outbox_worker.ts` preloads only `.env.local` and `.env`. The relay run (Figures 4.24–4.25) therefore set the local values in the process first, following the procedure Codex documented, and refused any non-loopback Supabase URL.
- Nothing was run against the hosted project.

**Besu connectivity note:**
- **Cause:** Windows could not reach the Besu RPC because Java bound it as an IPv4-mapped IPv6 socket (`[::ffff:127.0.0.1]`), which WSL localhost forwarding does not relay.
- **Workaround:** for the relay run, Besu was started with `JAVA_OPTS=-Djava.net.preferIPv4Stack=true`. The bind (127.0.0.1) and host allowlist were unchanged, and no file was modified.
- **Suggested permanent fix:** add the option to `blockchain/besu/scripts/network.py`.

## Test-result logs

| Log | Command | Result |
|---|---|---|
| `test-results/jest-full-safe.txt` | `npx jest --ci --verbose --json … --testPathIgnorePatterns supabase-auth-flow outbox-postgres-persistence` | 30/30 suites, 631/631 tests passed |
| `test-results/ai-service-pytest.txt` | `python -m pytest -v -p no:cacheprovider tests` (in `ai-service`) | 177/177 passed, 1 deprecation warning |
| `test-results/otp-live-api.txt` | `npx tsx scratch/phase6e_otp_live_test.ts` (live, against the dev server) | 18/18 checks passed |
| `test-results/typecheck.txt` | `npx tsc --noEmit` | 0 errors |
| `test-results/live-besu-relay.txt` | Dry runs, then `run_outbox_worker.ts --live --limit=1 --target-event-id=<row>`, then a read-only RPC check | `DRY_RUN_VALIDATED`, then 1 transaction confirmed (block 3699, receipt success, event count 10→11) |
| `test-results/live-upload-roundtrip.txt` | `node scratch/phase6e_capture_extra.mjs … upload`, plus a read-only gateway GET | 1 live upload; download 200, SHA-256 match; gateway copy is ciphertext |
