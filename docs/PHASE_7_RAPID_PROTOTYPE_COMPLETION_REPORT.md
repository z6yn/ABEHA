# Phase 7: Rapid Synthetic Prototype Completion

- **Date:** 9 Nov 2026.
- **Branch:** `dev/besu-phase2-verification`.
- **Scope:** academic prototype with **synthetic data only**. It is not clinically validated and not production-ready.
- **Data and models:** no new dataset was downloaded and no model was trained. MIMIC and Kaggle remain blocked (Phase 7B).

## 1. Features implemented

| Feature | Where | Notes |
|---|---|---|
| **Multi-patient emergency queue** | FastAPI `GET /api/v1/queue/synthetic` (`ai-service/app/queue.py`); Next `GET /api/demo/queue`; page `/doctor/queue` | 6 fictional arrivals scored by the **unchanged** risk model and ordered by synthetic score, highest first. Labelled "Experimental AI-assisted queue suggestion — synthetic model, not clinically validated." Not ESI. |
| **Doctor controls** | `POST /api/demo/queue/decision`; `EmergencyQueueBoard` | **Mark reviewed** (reviewer and time); **manual priority override** (Immediate, Urgent, Standard, Non-urgent) with a **required reason** of at least 10 characters; **reassessment notes** with timestamps; last-assessed time; assigned doctor (pseudonymous tag). The AI suggestion and the doctor's decision are shown side by side; refreshing the AI suggestion never changes the decision. |
| **Medical-history highlights** | FastAPI `GET /api/v1/history[/{ref}]` (`ai-service/app/history.py`); Next `GET /api/demo/history`; page `/doctor/history` | Deterministic, source-linked extraction (section 7). Shows conditions, previous diagnoses and findings, historical medications, abnormal labs (plus a count of normal results), allergies, dates, source document, doc ID and page, missing information, conflicting or outdated statements, and verification status ("not verified by a doctor"). |
| **Emergency-contact OTP** | Existing routes from Phase 6E (`/api/emergency/contact-verification/start`, `/verify`) and `/doctor/emergency-verification` | Reused. Successful UI wording is now "Verification successful". A successful verification now also issues a **single-use receipt** for the simulation below. |
| **Synthetic emergency-access simulation** | `POST /api/emergency/contact-verification/simulate-access` | A separate simulated authorization check (synthetic patient, verified-contact receipt, documented reason, permitted role). It returns a **fixed synthetic preview** and logs a demonstration event. Production emergency access stays disabled. |
| **Integrated doctor workflow** | Doctor sidebar and the dashboard workflow card | Five steps: Emergency Queue → Patient Identification → History Highlights → Emergency Verification → Medical Records (consent-based). Teal design. |
| **Patient emergency contact status** | `/patient/emergency` | The existing synthetic contact (Bob Guardian) plus a "Contact status" line: registered; a clinician may run a simulated code check. Consent settings and records were not changed. |
| **Admin audit, section 4** | `/admin/audit` | "Synthetic emergency simulation events", badged **DEMO · NOT AUDIT RECORDS**, separate from PostgreSQL access logs, the outbox and on-chain events. |

## 2. Features only simulated

- **OTP delivery.** There is no SMS or email provider; the code is owner-configured in the git-ignored `.env.development.local` and never returned or logged. The UI says delivery is simulated.
- **Emergency authorization.** It is a simulation: it returns only the static `SYNTHETIC_EMERGENCY_PREVIEW` from `lib/emergency-demo.ts`. It never reads Supabase `medical_records`, never decrypts IPFS content and never calls the real emergency RPCs.
- **Queue decisions and demonstration events** are held in an isolated in-memory store on the dev server process (lost on restart). They are not written to PostgreSQL, the outbox or Besu. This is a deliberate choice: persisting them would mean writing to real patient or audit tables.

## 3. Existing synthetic data reused

- **Queue:** the four existing `ai-service/data/demo.json` risk cases (`stable`, `partial`, `ambiguous`, `conflict`) plus two new deterministic fixtures in `ai-service/data/queue_demo.json` (SYN-ED-005; SYN-ED-006 is a deliberate tie with SYN-ED-001). None of them is linked to real profiles or record tables.
- **History:** `ai-service/data/history_demo.json` transcribes lines from the owner-provided **synthetic** demo pack (files 01–05; each page is watermarked "SYNTHETIC DEMO DATA – NOT A REAL PATIENT"). Every line is verbatim from the documents, and nothing was invented.
- **OTP:** the existing seeded synthetic patient (Alice) and synthetic contact (Bob Guardian).

## 4. Did MedGemma run?

**No.** It was not downloaded, installed or run, and no hosted inference was used.

## 5. Hardware and model-access constraints

- **CPU:** Intel i5-1235U with integrated graphics and **no NVIDIA/CUDA GPU** (`nvidia-smi` not present).
- **Memory:** 7.7 GB total.
- **Disk:** about 10.7 GB free on C: and 220 GB on D:.
- **Model access:** no Hugging Face token or login.
- **The model:** `google/medgemma-1.5-4b-it` is 4B parameters in BF16 (about 8 GB of weights). It is **gated** behind the Health AI Developer Foundations terms, and its examples assume a CUDA GPU.

**Conclusion:** it isn't feasible locally in this phase. The history service has a grounding gate (`validate_extraction`) that any future model output must pass.

## 6. Queue workflow and sorting policy

1. FastAPI scores each fixture by calling `assess_risk(request, model)`. `risk.py` is untouched: same formula, features, coefficients and thresholds.
2. **Sort:** synthetic score descending, then earlier arrival, then reference. The result is deterministic and independent of fixture order.
3. **Current order:** SYN-ED-004 (92.17, critical) → 002 (31.71) → 005 (29.93) → 003 (17.29) → 001 (5.0) → 006 (5.0, later arrival).
4. **Next.js:** validates the response with Zod, which rejects out-of-order entries and any `access_authorized: true`. It then shows the AI suggestion and the clinician decision side by side. **Doctor overrides never reorder the AI suggestion and are never overwritten by it.**
   - **Browser-verified:** after an override on SYN-ED-005, refreshing the AI suggestion kept "Doctor priority: Immediate", the AI score 29.93 (moderate) and queue position 3.

## 7. History summary method

`deterministic-structured-extraction-v1`, rule-based and **not an LLM**:
- **Conditions:** matched against a fixed vocabulary in History, Diagnosis and Course lines, including severity qualifiers.
- **Diagnoses and findings:** from Diagnosis, Impression, Interpretation and Reason-for-admission lines.
- **Medications:** parsed into name, dose, frequency and duration. Courses with a fixed number of days are flagged "time-limited"; the same medicine in several records is flagged "repeated".
- **Labs:** only values flagged H or L are highlighted; normal results are counted.
- **Allergies:** consolidated, with a mismatch reported as a conflict.
- **Conflicts:**
  - severity changes across statements, e.g. "mild intermittent" → "mild persistent" asthma, with the older one flagged *outdated*;
  - allergy mismatches;
  - investigation-date mismatches between records.
- **Missing information:** immunisation, surgical history, family history, renal function and medication reconciliation.
- **Grounding gate:** every item's evidence must be a verbatim source line, its date must equal the source date, and its text must come from that line. Any treatment recommendation is rejected.
- **Output labelling:** marked `historical_only`, `human_verification_status: not_verified`, `doctor_verification_required: true`, `llm_used: false`. No current conditions, current medicines or recommendations are produced.

## 8. OTP security controls

**Unchanged from Phase 6E and covered by `tests/unit/emergency-otp.test.ts`:**
- requires `NODE_ENV=development`, `ABEHA_DEMO_OTP_ENABLED=true` and a six-digit server-only code (otherwise 404);
- same-origin only, authenticated, and only the existing emergency requester roles;
- challenge valid for 5 minutes, at most 5 attempts, single-use, and bound to user and patient;
- `crypto.timingSafeEqual` comparison;
- the code is never returned or logged.

**New in Phase 7:**
- the receipt is a random 48-hex value, valid 5 minutes, **single-use**, and bound to the same user and patient;
- a mismatching receipt is not consumed;
- the simulation route uses the same gate.

## 9. OTP verification vs authorization

- **OTP verification** proves only that the emergency contact supplied the code. The verify route always returns `access_authorized: false` and opens nothing.
- **Simulated authorization** is a separate request. It re-checks four conditions:

  | Check | Meaning |
  |---|---|
  | `synthetic_patient` | Patient is an allow-listed synthetic patient |
  | `contact_verified_receipt` | A valid, unused receipt from contact verification |
  | `documented_reason` | A reason of at least 20 characters |
  | `permitted_role` | The user holds a permitted clinical role |

  It returns only the synthetic preview, with `real_record_access_authorized: false` and `access_authorized: false`.
- **Real emergency access** (break-glass RPCs, `ENABLE_EMERGENCY_ACCESS`) is **not** touched. Nothing in this phase grants real record access based on an OTP.

## 10. Tests and exact results

Raw logs are in `docs/evidence/test-results/`.

| Run | Result |
|---|---|
| Python, full `ai-service` pytest (`phase7-ai-service-pytest.txt`) | **204 passed**, 0 failed (1 library deprecation warning), including 27 new Phase 7 tests. New: `test_queue.py`, `test_history.py`, `test_phase7_baseline.py` (identity and risk outputs equal the pre-change baseline), `test_phase7_contract_fixture.py` |
| Jest, safe subset, final sequential run (`phase7-jest-safe.txt`) | **33/33 suites, 674/674 tests** passed. New: `phase7-demo-queue` (16), `phase7-emergency-simulation` (17), `phase7-history` (10); existing OTP suites 28 + 2 |
| Jest, earlier run 1 (`phase7-jest-safe-run1-FAILED.txt`) | **7 failures**, all in `emergency-api.test.ts`'s static check that migration 004 exists (it resolves the path via `process.cwd()`). That run was concurrent with the pytest run in another shell. The suite passed alone (39/39) and in both later sequential runs. Classified as environmental, not hidden |
| `tsc --noEmit` (`phase7-typecheck-lint.txt`) | 0 errors |
| `npm run lint` | 0 errors; the same 3 warnings as before, all in files not touched in this phase |
| Browser (headless Edge, real demo-login; `scratch/phase7_capture.mjs`) | Queue order as expected; override, note and review worked; the override survived an AI refresh; history rendered; OTP → simulated authorization granted with the synthetic preview; admin section 4 listed the events; patient contact status shown. Screenshots: `docs/evidence/screenshots/phase7/P7-01…P7-08.png` |

**Excluded test suites (scope):**
- `supabase-auth-flow`: creates and deletes accounts.
- `outbox-postgres-persistence`: writes outbox rows.

**Test changes:** `tests/unit/emergency-otp-ui.test.tsx` was updated for the new wording ("Verification successful"). Its existing safeguard that the screen never mentions SMS was kept, so the UI note was reworded instead.

## 11. Remaining limitations

- **Queue model:** the score comes from a synthetic, formula-labelled model with **no clinical validation**. It is not ESI and not suitable for real triage.
- **Demo state:** queue decisions and demonstration events are in memory and lost on restart, and the assigned doctor is a pseudonymous tag.
- **History extraction:** rule-based. It covers only the transcribed synthetic fixture (one patient, five documents) and doesn't parse arbitrary PDFs. MedGemma has not been integrated.
- **OTP:** a fixed development code and simulated delivery. The simulation preview is static.
- **Users page:** the Admin Users page still shows two non-seed accounts (unchanged).
- **Unexplained on-chain event:** the admin audit page shows a **second** relay-confirmed transaction: `0xf90dcce8…`, block 4639, created 2 Nov 2026 06:58 UTC. It was **not** created in this phase (no Besu transactions were made, and Besu wasn't started). It most likely came from the optional manual relay suggested for the 2 Nov presentation.

## 12. Production emergency access status

**Disabled.**
- `ENABLE_EMERGENCY_ACCESS` and `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS` are `false`.
- The emergency APIs return 503, and the simulation reports `production_emergency_access: "disabled"`.
- No emergency RPCs, migrations, roles or accounts were changed.

## 13. Identity matching and risk calculations unchanged

- **File hashes:** SHA-256 was recorded before any edit and compared after. These files are **byte-identical**:
  - `ai-service/app/risk.py`, `identity.py`, `confirmation.py`, `risk_inputs.py`, `schemas.py`;
  - `ai-service/data/demo.json`;
  - `lib/ai-demo.ts`, `services/ai/demo-service.ts`.
- **Output baseline:** `ai-service/tests/fixtures/phase7_baseline.json` holds model coefficients, intercept and the full identity and risk outputs for all four demo cases, recorded before editing. `test_phase7_baseline.py` asserts equality: scores 5.0, 31.71, 92.17 and 17.29, with the same rankings and explanations.
- **Contract check:** the existing Phase 6D contract fixture test still passes.
- **Additive changes only:** `ai-service/app/main.py` gained new routes and loaders; `/health`, `/identity/match` and `/risk/assess` are unchanged.

## 14. Git status and changed files

- **Branch:** `dev/besu-phase2-verification`. Nothing staged, committed, pushed, stashed, reset or cleaned; the staged diff is empty.
- **Other work:** all earlier dirty and untracked work is preserved.

**Modified tracked files (additive edits):**
- `components/layout/Sidebar.tsx`: doctor navigation.
- `app/(dashboard)/doctor/page.tsx`: five-step workflow card.
- `app/(dashboard)/patient/emergency/page.tsx`: contact status line.
- `app/(dashboard)/admin/audit/page.tsx`: section 4.

**Previously untracked files edited** (they were already untracked):
- `ai-service/app/main.py`: new routes.
- `services/emergency/demo-otp.ts`: receipt functions appended.
- `app/api/emergency/contact-verification/verify/route.ts`: receipt and demo event.
- `components/emergency/EmergencyContactVerification.tsx`: simulation step and wording.
- `tests/unit/emergency-otp-ui.test.tsx`: wording.
- `scratch/phase6e_capture_screenshots.mjs`: wording.

**New files:**
- **AI service code and data:** `ai-service/app/queue.py`, `ai-service/app/history.py`, `ai-service/data/queue_demo.json`, `ai-service/data/history_demo.json`, `ai-service/evaluation/phase7_contract_fixtures.py`.
- **AI service tests:** `ai-service/tests/test_queue.py`, `test_history.py`, `test_phase7_baseline.py`, `test_phase7_contract_fixture.py`, `ai-service/tests/fixtures/phase7_baseline.json`.
- **Next.js services and contracts:** `lib/emergency-demo.ts`, `services/emergency/demo-audit.ts`, `demo-queue.ts`, `demo-history.ts`.
- **API routes:** `app/api/demo/shared.ts`, `app/api/demo/queue/route.ts`, `app/api/demo/queue/decision/route.ts`, `app/api/demo/history/route.ts`, `app/api/emergency/contact-verification/simulate-access/route.ts`.
- **UI:** `components/emergency/EmergencyQueueBoard.tsx`, `HistoryHighlightsPanel.tsx`, `app/(dashboard)/doctor/queue/page.tsx`, `app/(dashboard)/doctor/history/page.tsx`.
- **Jest tests:** `tests/unit/phase7-demo-queue.test.ts`, `phase7-history.test.ts`, `phase7-emergency-simulation.test.ts`, `tests/fixtures/phase7-ai-contracts.json`.
- **Evidence:** `scratch/phase7_capture.mjs`, `docs/evidence/screenshots/phase7/*`, `docs/evidence/test-results/phase7-*`, and this report.

**Not touched:**
- Supabase schema, RPCs and RLS; no migrations; no database reset.
- Besu contracts and transactions; Pinata.
- Encryption and consent.
- Accounts and roles.
- Docker (already running; not started or reconfigured).
