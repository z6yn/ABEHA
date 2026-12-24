# Phase 6E — Final Presentation, Demo Workflow and UX Readiness

1 November 2026 (update of the earlier Phase 6E report). Branch `dev/besu-phase2-verification`,
HEAD `8e45870`. Nothing staged, committed or pushed. No services, databases, blockchain state or
IPFS objects were changed.

## 1. Deliverables

| File | Status |
|---|---|
| `docs/ABEHA_FINAL_PRESENTATION.pptx` | **Rebuilt.** 14 slides in the requested order (title, problem, objectives, architecture, stack, identity matching, urgency assessment prototype, medical-history highlights *future*, consent access, encrypted storage/IPFS, Besu audit, security, testing/results/limitations, conclusion). Speaker notes on every slide. Uses two **real** screenshots: the Phase 5.6B-6 AI risk capture (captioned as earlier styling) and the Phase 6E login page. No fabricated screenshots. OOXML validator passed; all 14 slides rendered and reviewed in PowerPoint |
| `docs/ABEHA_FINAL_PRESENTATION_NOTES.md` | Regenerated from the same source: per-slide notes plus 10 plain-language explanations (adds the MedGemma future-work item) |
| `docs/ABEHA_FINAL_DEMO_RUNBOOK.md` | **Rewritten** as a 7–10 minute primary path (Patient → Doctor → Hospital Staff → Admin → storage and blockchain evidence), plus a 5-minute fallback. Every step lists role, path, click, expected screen, script, time, subsystem, browser-test status and backup |
| `docs/PHASE_6E_FINAL_READINESS_REPORT.md` | This report |

**Scope corrections in the deck and notes:**
- AI is presented as (A) an experimental urgency-assessment prototype with contributing factors,
  which a doctor reviews, and (B) medical-history highlights (for example MedGemma) as **future
  work, not implemented**.
- No disease or deterioration prediction branches.
- The risk score is never called a validated triage score. Identity similarity is never called
  verification.

## 2. UX changes (no backend, AI, encryption, RLS, RPC or schema changes)

| Area | Change |
|---|---|
| Design system | Brand palette changed from purple to clinical teal through CSS tokens (`app/globals.css`), with contrast-safe primary `186 72% 29%` on white. The Tailwind `brand` scale and four inline gradients were re-hued to match |
| Login (`app/(auth)/login`, `components/auth/LoginForm.tsx`, `app/(auth)/layout.tsx`) | Four role cards (Patient, Doctor, Hospital Staff, Admin), each with an icon, description and action. Optional dev quick login (§3). Manual form unchanged. Brand panel copy corrected ("consent-controlled emergency healthcare access"; "AI Decision Support"; "Besu Audit Ledger") |
| Demo indicator | `components/shared/DemoModeBanner.tsx`: an amber strip reading "ABEHA Academic Demo — Synthetic Data · not a clinical or certified product" on auth and dashboard layouts, **development only** |
| Navigation (`components/layout/Sidebar.tsx`) | "AI Decision Support (SYNTHETIC)" link added for doctor, staff and admin (all already allowed on `/emergency/identify`). Emergency badges changed from "LIVE"/"PREVIEW" to "DISABLED". Broken "Help & Docs" link to the nonexistent `/help` removed. The "Settings" link, which sent every role to `/patient/profile` (403 for non-patients), is now a patient-only "Profile" |
| Doctor dashboard | New "Emergency clinical workflow" card: 1 Identify → 2 Consent → 3 Records, with chips "Similarity score ≠ verified identity · Synthetic risk score ≠ diagnosis · Only patient consent authorizes record access". Overclaims removed ("Verified Clinical Staff", "ABDM Healthcare Provider Portal") |
| AI page (`/emergency/identify`) | Renamed "AI Decision Support". New stage strip: Ranking → Confirmation assessment → Authorization (not done by AI). Existing confirmation and input-assessment panels unchanged |
| Admin audit (`/admin/audit`) | **Rewritten into three separate sections**: PostgreSQL access logs (real count), blockchain outbox (real statuses labelled "Staged · not on chain"), and confirmed on-chain events (from `blockchain_transactions`; shows "No relay-confirmed events yet" when empty). Removed the fabricated "Ledger State: Synchronized" and "100% Policy Compliance" |
| Other copy corrections | `/audit`: removed "100% SHA-256 … matched with IPFS CIDs", "EVM Blockchain Ready" and the incorrect "client-side AES-256-CBC" (it is server-side AES-256-GCM). Upload page and landing page: CBC → GCM. Admin dashboard: removed "ABDM sandbox integration" and "blockchain telemetry". Staff dashboard: "ABDM Ready" → "ABDM-inspired", and the description now states that staff cannot open records without consent |

Patient and staff dashboards keep their layout; only copy was corrected. No new packages.

## 3. Role shortcuts and quick-login security

**Implementation:**
- `services/auth/demo-login.ts` (server-only module).
- `POST /api/auth/demo-login`.
- `middleware.ts` allows that single path unauthenticated (exact match).
- The login page receives only `{role, quickLogin: boolean, prefillEmail}`.

**Environment variables** (server-only; placeholders added to `.env.example` with no values):
```
ABEHA_DEMO_LOGIN_ENABLED
ABEHA_DEMO_PATIENT_EMAIL     ABEHA_DEMO_PATIENT_PASSWORD
ABEHA_DEMO_DOCTOR_EMAIL      ABEHA_DEMO_DOCTOR_PASSWORD
ABEHA_DEMO_HOSPITAL_EMAIL    ABEHA_DEMO_HOSPITAL_PASSWORD
ABEHA_DEMO_ADMIN_EMAIL       ABEHA_DEMO_ADMIN_PASSWORD
```
**Status: implemented, not configured.** No credentials were populated anywhere. To enable it,
follow runbook §0.2 (ignored `.env.development.local`).

| Requirement | How it is met | Evidence |
|---|---|---|
| Development only | `NODE_ENV === 'development'` **and** `ABEHA_DEMO_LOGIN_ENABLED === 'true'`; otherwise 404 | unit tests (flag off; `production`; `test`) |
| Unavailable in production even if flagged | Next.js inlines `NODE_ENV`; production test returns 404 | unit test; `npm run build` |
| No secrets to the client | credentials read only in the route; client gets booleans and an email | unit test; build scan: **0** `ABEHA_DEMO_`/`_PASSWORD` hits in `.next/static`; the seed password string appears in **0** build files |
| No tokens or passwords in responses | response is only `{redirect}`; session set via existing Supabase httpOnly cookies | unit test asserts absence of password, email and access token |
| Allowlisted role, no IDs or claims | strict zod `{role}` with 4 values; extra fields or other roles → 400 | unit tests (6 invalid bodies) |
| Role verification | after sign-in, reads `users_profile.role`; mismatch or missing → `signOut()` + 403 | unit tests |
| Same-origin | `Origin` must equal the request origin; `Sec-Fetch-Site` must be same-origin if present | unit tests (missing, foreign, cross-site) |
| No account creation or changes | only `signInWithPassword` and `signOut`; no admin or service-role client | code review |
| Normal login unaffected | manual form unchanged; cards fall back to manual entry ("Demo account not configured") | UI tests; browser render |

**Existing demo accounts.** These are known from the seed script and the Phase 5.8 read-only DB
query; the DB was not reachable in this phase:
- patient `alice.patient@abeha.local`
- doctor `dave.doctor@abeha.local` (also `bob.doctor@abeha.local`)
- hospital staff `carol.supervisor@abeha.local`
- admin `admin@abeha.local`

No emergency-personnel account exists. Two non-seed accounts with real-looking emails also exist
locally (not touched; don't show `/admin/users` unless they are confirmed test accounts).

## 4. Tests and checks (run in this phase)

| Command | Result |
|---|---|
| `npx jest --runInBand tests/unit/demo-login.test.ts tests/unit/login-role-cards.test.tsx` | **25 passed** (20 route/helper tests, 5 login UI tests) |
| `npx jest --runInBand` with the 4 existing AI suites + the 2 new suites | **157 passed**, 6 suites |
| `npx jest --runInBand tests/unit/audit-page-auth.test.ts tests/unit/ai-demo-page-auth.test.tsx` (after the `/audit` fix) | **27 passed** |
| `npx jest --runInBand` (full, final) | **607 passed, 14 failed, 621 total** (28/30 suites). Before the `/audit` fix: 597 passed, 14 failed, 611 total. The failures are only `supabase-auth-flow` and `outbox-postgres-persistence`: local Supabase unreachable (Docker not running). Same environmental cause as before |
| `npx tsc --noEmit` | 0 errors |
| `npm run lint` | 0 errors |
| `npm run build` | success; `/api/auth/demo-login` built as a dynamic route |
| Client-bundle credential scan | 0 hits |
| PPTX validation | "All validations PASSED"; PowerPoint render reviewed for all 14 slides |

Python AI tests were not rerun: no Python code changed (last result 177 passed, Phase 6D).

## 5. Browser walkthrough (Phase 6E)

| Check | Result |
|---|---|
| `/login` rendered at 1440×900 with `npm run dev` (Supabase offline) | **PASS**: four role cards, demo banner, teal theme; cards show "Demo account not configured" (env not set) |
| `POST /api/auth/demo-login` through real middleware | **PASS**: 404 `NOT_AVAILABLE` (flag off), not redirected; `GET` → 405; no `ABEHA_DEMO_` text in page scripts |
| Quick login with real accounts, session persistence and logout, role journeys A–D, new doctor workflow card, new admin audit sections, AI stage strip | **NOT BROWSER-TESTED**: Docker and Supabase were offline and this phase did not allow starting infrastructure |

Earlier browser evidence (Phase 5.8, before the styling changes) still covers sign-in for the four
roles, consent-gated downloads and denials, AI rendering, and the admin audit listing.

## 6. Demo prerequisites

Docker Desktop with the existing `supabase_*_ABEHA` containers; relay `abeha-supabase-api-proxy`
started (restart policy `no`); FastAPI on `127.0.0.1:8000`; `npm run dev`. The demo env lines are
optional. Exact commands are in runbook §0.

## 7. Known limitations (preserved)

1. Emergency access is disabled (APIs return 503). The emergency-personnel browser flow is not
   testable.
2. The outbox → Besu relay has not been exercised end to end. The admin audit now shows staged
   events as "not on chain".
3. Besu full-mesh peer reporting was unstable in previous verification.
4. Public IPFS ciphertext may remain cached after deletion.
5. Synthetic AI metrics do not prove clinical accuracy. Identity similarity is not verification.
6. MedGemma medical-history highlights and a multi-patient urgency worklist are future work.
7. The Phase 6D browser walkthrough was not completed, and the Phase 6E UI changes are not
   browser-tested with live data.
8. 14 Supabase-dependent Jest tests fail when Docker is down.

## 8. New findings (reported, not changed)

1. **`/audit` page data scope: FIXED (user-approved).** The page read all patients' `access_logs`
   and `consent_requests` with the service-role client but allowed every role.
   - It is now **admin-only** at both layers: the page uses `requireRole(['admin'])`, and
     `middleware.ts` has `'/audit': ['admin']`.
   - Role audit pages (`/patient/audit`, `/doctor/audit`, `/admin/audit`) keep their own policies.
     No RLS, RPC or database change.
   - Test: `tests/unit/audit-page-auth.test.ts`. Patient, doctor, hospital_staff and
     emergency_personnel are denied at both guards without the service client being created.
     Admin is allowed. Unauthenticated users are sent to login. Sibling audit pages are unaffected.
     Only the exact `/api/auth/demo-login` path bypasses the auth redirect.
2. **Form accessibility.** `components/ui/form-field.tsx` labels are not linked to their inputs
   (no `htmlFor`). This is pre-existing and was found while writing the tests.
3. **Untracked `ABEHA_Final_Architecture.png` at the repo root** (created 21:58, not by this
   phase). It shows a Deterioration Prediction Model, a Triage Classification Model and an
   Emergency Patient Queue, and says the Pinata "live round-trip verification [is] pending". Those
   conflict with the requested scope and the evidence: the live round trip was done in 5.7D. It was
   left untouched and is not used in the deck.

## 9. Git summary

- Branch `dev/besu-phase2-verification`, HEAD `8e45870`, **0 staged**.
- Newly modified tracked files:
  - `app/(auth)/layout.tsx`, `app/(auth)/login/page.tsx`;
  - `app/(dashboard)/layout.tsx`;
  - `app/(dashboard)/{admin/audit,admin,audit,doctor,patient/records/upload,staff}/page.tsx`;
  - `app/globals.css`, `app/page.tsx`, `tailwind.config.ts`;
  - `components/layout/{DashboardShell,Sidebar}.tsx`.
- Edited in place, already dirty before this phase: `components/auth/LoginForm.tsx`,
  `middleware.ts`.
- Edited, untracked: `components/ai/EmergencyIntelligenceDemo.tsx`,
  `app/(dashboard)/emergency/identify/page.tsx`, `.env.example`.
- New untracked: `services/auth/demo-login.ts`, `app/api/auth/demo-login/route.ts`,
  `components/shared/DemoModeBanner.tsx`, `tests/unit/demo-login.test.ts`,
  `tests/unit/login-role-cards.test.tsx`, `tests/unit/audit-page-auth.test.ts`, plus the
  regenerated docs.
- No stash, reset, clean, commit or push. `.env.local` and `.env.development.local` were not
  modified.

Phase 6E stops here; Phase 7 was not started.

---

## 10. Update (1 Nov 2026, evening): demo accounts and emergency-contact verification

### 10.1 Docker / Supabase
- Docker Desktop was running (engine 29.9.2). The `supabase_*_ABEHA` containers were healthy.
  The relay `abeha-supabase-api-proxy` had exited (255) after the Docker restart; its restart
  policy is `no`.
- The relay, database (`42860ab7…`), Kong (`0abe05fc…`), volume `supabase_db_ABEHA` and network
  (`91bc3baf…`) IDs were verified against the baseline. Only `docker start abeha-supabase-api-proxy`
  was run.
- Afterwards: auth health **200**, migrations `001–006` unchanged. No reset, recreate, prune or
  migration.

### 10.2 Existing demo accounts (found and verified; no account created, changed or reset)

| Role label | Account | Sign-in | Stored role |
|---|---|---|---|
| Patient | seed patient (Alice) | OK | `patient` |
| Doctor | seed doctor (Dave) | OK | `doctor` |
| Hospital Staff | seed staff (Carol) | OK | `hospital_staff` |
| Admin | seed admin | OK | `admin` |

Verified with `scratch/phase6e_verify_demo_accounts.ts`, which prints booleans only. The two
non-seed accounts were neither used nor displayed.

**Configuration.**
- The nine `ABEHA_DEMO_*` login variables were appended to the ignored `.env.development.local`,
  using the existing seed credentials. No values were printed.
- A pre-change backup is kept in the session scratchpad, not the repo.
- Password values are **single-quoted**. With an unquoted value, Next's dotenv parser treats `#`
  as a comment and truncates the password. That produced the one live 401 before the fix.

### 10.3 Role shortcuts: live browser results (`npm run dev`, local Supabase)

| Shortcut | Result |
|---|---|
| Patient | **PASS**: `/patient`, "Alice Patient (Synthetic Persona)"; response body only `{"redirect":"/patient"}` |
| Doctor | **PASS**: `/doctor`, new workflow card rendered; sidebar shows Doctor |
| Hospital Staff | **PASS**: `/staff`; record download still 404; `/audit` redirects (admin-only) |
| Admin | **PASS**: `/admin`; `/admin/audit` shows 5 access logs, 1 staged outbox event, 0 confirmed on-chain |
| Sign-out and re-login | **PASS** across all four in sequence |
| Role mismatch, missing credentials, flag off, production, invalid role | unit-tested (`tests/unit/demo-login.test.ts`); flag-off 404 also observed live earlier |

Accessibility fix: the role cards now carry `aria-label`s ("Doctor: continue as demo user").

### 10.4 Emergency functionality: four separate things

| # | Item | Status |
|---|---|---|
| 1 | **Existing emergency workflow** (migration 004 tables and RPCs; `/api/emergency/*`; requester roles doctor, emergency_personnel, admin via `validateEmergencyRequesterRole`) | Implemented but **disabled** (`ENABLE_EMERGENCY_ACCESS=false`, APIs return 503). Unchanged |
| 2 | **New local emergency-contact verification simulation** | **Implemented and tested** (see 10.5). Development only. Needs the owner to set the code |
| 3 | **Real SMS or email delivery** | **Not implemented.** No provider and no sending; the UI never claims a message was sent |
| 4 | **Emergency authorization** | **Remains disabled.** A verified code sets nothing and opens nothing (`access_authorized: false`). No emergency-personnel account exists, so the break-glass path stops after contact verification |

### 10.5 Contact-verification simulation design and tests

**Files:**
- `services/emergency/demo-otp.ts`;
- `app/api/emergency/contact-verification/{shared.ts,start/route.ts,verify/route.ts}`;
- `components/emergency/EmergencyContactVerification.tsx`;
- `app/(dashboard)/doctor/emergency-verification/page.tsx`;
- a sidebar link "Contact Verification" for doctors.

**Required environment-variable names** (owner sets them in `.env.development.local`; values
never documented): `ABEHA_DEMO_OTP_ENABLED`, `ABEHA_DEMO_OTP_CODE`. **Not configured by Claude**;
there is no default code in source.

**Safeguards:**
- Enabled only when `NODE_ENV=development`, the flag is `true` and the code is exactly 6 digits.
- Requires an authenticated session and the **existing** emergency requester role check (doctor,
  emergency_personnel, admin; patient and hospital_staff are refused).
- Same-origin checks; strict bodies; only allowlisted seeded synthetic patient IDs.
- The contact must carry the "(Synthetic" marker. The phone is masked to its last 4 digits.
- The code is compared on the server in constant time; it is never returned or logged.
- Challenges are in memory only (no database writes): 5-minute expiry, 5 attempts then locked,
  single-use (replay → 404), bound to the user and patient, and replaced when the same user starts
  a new one.
- It reads only `users_profile`, `patients` and `emergency_contacts`, through the caller's
  RLS-scoped client.

**Audit integration:** not added. The existing emergency audit (access logs and outbox) belongs to
the disabled break-glass RPCs, and this phase did not allow database writes.

| Tests | Result |
|---|---|
| `tests/unit/emergency-otp.test.ts` | **28 passed**: correct code; incorrect code with remaining attempts; 5 invalid formats; expiry; reuse; lock after 5 attempts; wrong user; wrong patient; replacement; flag off; missing or short code; production; test env; unauthenticated; patient, hospital_staff and missing role refused; doctor, admin and emergency_personnel allowed; cross-origin; non-synthetic patient; extra fields; masked contact never includes the code; no record, consent or emergency tables touched; no `NEXT_PUBLIC_` or default code in source |
| `tests/unit/emergency-otp-ui.test.tsx` | **2 passed**: masked contact, digits-only input, "Code verified" with "No records were opened", no "SMS"/"sent"/"access granted" wording; remaining-attempts message |
| Live | page shows "not available in this environment" and the start API returns 404 while the code is unset (as designed). **Live code entry not browser-tested**, because the owner has not configured a code |

### 10.6 Final checks (this update)

| Command | Result |
|---|---|
| `npx tsc --noEmit` / `npm run lint` | 0 / 0 errors |
| `npm run build` | success; seed password in `.next`: **0** files; `ABEHA_DEMO_` in client chunks: **0** |
| `npx jest --runInBand` (full, Supabase up) | **651 passed, 0 failed, 32 suites**. The 14 earlier environment failures pass with the relay running |
| PPTX | rebuilt (notes only changed: simulation disclosure); validator passed |

### 10.7 Files changed in this update
- **New:**
  - `services/emergency/demo-otp.ts`;
  - `app/api/emergency/contact-verification/shared.ts`, `start/route.ts`, `verify/route.ts`;
  - `components/emergency/EmergencyContactVerification.tsx`;
  - `app/(dashboard)/doctor/emergency-verification/page.tsx`;
  - `tests/unit/emergency-otp.test.ts`, `tests/unit/emergency-otp-ui.test.tsx`;
  - `scratch/phase6e_verify_demo_accounts.ts`.
- **Edited:**
  - `components/auth/LoginForm.tsx` (aria-labels);
  - `components/layout/Sidebar.tsx` (Contact Verification link);
  - `.env.example` (OTP variable names, empty values);
  - `docs/ABEHA_FINAL_DEMO_RUNBOOK.md`, `docs/ABEHA_FINAL_PRESENTATION.pptx`,
    `docs/ABEHA_FINAL_PRESENTATION_NOTES.md`, this report.
- **Ignored local file:** `.env.development.local` (demo login variables appended, passwords
  quoted).
- No database, policy, migration, Besu, Pinata, AI-model or encryption change. Nothing staged or
  committed.

### 10.8 Live verification-code test (owner configured the code, 1 Nov 2026)

**Configuration check** (booleans only): `ABEHA_DEMO_OTP_ENABLED` is `true`, the code is exactly
6 digits, and there are 0 `NEXT_PUBLIC_*OTP*` variables. The code value was never printed, logged
or written to any repository file.

**Live API test** (`npx tsx scratch/phase6e_otp_live_test.ts` against `npm run dev` and local
Supabase, through the real middleware, demo login and routes). The script reads the code from the
env file and prints statuses only. **18/18 passed:**

| Check | Result |
|---|---|
| Start as doctor | 200; synthetic contact masked; no code; `access_authorized:false` |
| Wrong code | 401, 4 attempts left |
| Invalid format | 400 |
| Configured code | 200 verified; no code echoed; `access_authorized:false` |
| Replay of used challenge | 404 |
| Five wrong codes | 401×4 then 429; the locked challenge rejects even the right code (404) |
| Another user's session | 404; original user can still verify (200) |
| Cross-origin | 403 |
| Patient / hospital staff | 403 / 403 |
| Unauthenticated | 307 to `/login` (middleware) |
| After a verified code, revoked-consent record download | still **404** |
| `/api/emergency/active` | still **503** (emergency workflow disabled) |

**Browser:**
- Doctor demo login → sidebar **Contact Verification** → **Start contact verification** shows
  "Bob Guardian (Synthetic Next-of-Kin)", Spouse, the phone masked to its last 4 digits, and a
  5-minute countdown.
- A wrong code shows "Incorrect verification code · 4 attempts remaining".
- The success screen was **not typed by Claude**, so that it never handled the code value. Its
  server path is live-verified (200) and its rendering is jsdom-tested. The presenter should do
  one dry run.

**Server log:** only HTTP statuses; no code value. One transient
`SyntaxError: Unexpected end of JSON input` occurred on the first compile of `/` right after
startup (the `.next` folder had just been rebuilt by `npm run build`). The following `GET /`
returned 200; it is unrelated to this feature.

No database writes by the simulation; it keeps challenges in memory.

## 11. Functional-test evidence (2 Nov 2026)

Report evidence collection only; no new features.

- Matrix FT-01…FT-17: [`ABEHA_FUNCTIONAL_TEST_EVIDENCE.md`](ABEHA_FUNCTIONAL_TEST_EVIDENCE.md)
- 17 genuine 1440×900 screenshots + figure captions (Figs. 4.1–4.17):
  [`evidence/SCREENSHOT_INDEX.md`](evidence/SCREENSHOT_INDEX.md)
- Raw logs: [`evidence/test-results/`](evidence/test-results/) — Jest 631/631 (30 suites; two
  DB-writing suites excluded by scope), pytest 177/177, live OTP API 18/18, `tsc` 0 errors.

Status summary: browser-verified FT-05, 08, 11–15; automated-test-verified FT-01–04, 09;
partially implemented FT-10 (no notification delivery); disabled FT-06/07; not implemented FT-16/17.

Update to §10.8: the OTP success screen (Fig. 4.17) was captured by the screenshot script, which
read the configured code from the env file and typed it into the real form without printing it.

Presentation-only fixes made during capture: hydration error in
`components/ai/EmergencyIntelligenceDemo.tsx` (`<p>` → `<div>` wrapper); patient emergency page
copy no longer claims SMS/email alerts, a 4-hour policy or "ABDM Protected".

### 11.1 Owner-approved additions (2 Nov 2026, 01:50–02:10 IST)

- **Backup:** before any writes, a data-only backup of the local database (public and auth schemas) was saved outside the repository, in the session scratchpad.
- **FT-01, now Verified — browser** (Figs. 4.18–4.19): one synthetic patient (`ft.registration@abeha.local`) was registered through `/register`. The password was random, in memory only, and never shown.
- **FT-03, now Verified — browser** (Figs. 4.20–4.22, `evidence/test-results/live-upload-roundtrip.txt`):
  - One synthetic PDF was uploaded live to Pinata, giving CID `bafkreiaym2sw…kw3pze`.
  - The owner download returned 200 with a matching SHA-256.
  - The public gateway copy is ciphertext.
- **Admin Users page** (Fig. 4.23): captured unedited at the owner's request. It shows two non-seed personal email addresses; do not publish it without consent.
- **Emergency access:** blocked by the session's permission check when restarting with the flag enabled. The flag was reverted to `false`; no emergency request exists. Migration 004 is in fact applied, so the "pending migration 004" API message is out of date.
- **Besu relay:** Besu was started and stopped with the chain preserved. The RPC is reachable only inside Ubuntu, so no relay or transaction was possible. The outbox still holds 1 pending event, and there are 0 transactions.
- **Configuration risk:** `.env.local` points `NEXT_PUBLIC_SUPABASE_URL` and `DATABASE_URL` at a hosted supabase.co project. `scripts/run_outbox_worker.ts` loads only `.env.local`, so it would target that project.

### 11.2 Besu relay completed (2 Nov 2026, following Codex's documented procedure)

This supersedes the Besu line in §11.1.

**Connectivity fix**
- **Root cause:** Java bound the Besu RPC as `[::ffff:127.0.0.1]:8545`, and WSL localhost forwarding does not relay that socket type.
- **Fix used:** Besu was restarted with `JAVA_OPTS=-Djava.net.preferIPv4Stack=true`. The loopback bind and allowlist were unchanged, and no file was modified.
- **Not done:** `network.py` has not been changed; it is the place to make this permanent.

**Supabase relay container**
- `abeha-supabase-api-proxy` had stopped after a Docker restart (restart policy `no`).
- I restarted it with `docker start`. The first dry run returned `TARGET_NOT_FOUND`/`fetch failed` before the restart, and changed nothing.

**Run**
1. The worker ran on Windows, with the local Supabase values from `.env.development.local` set in the process. The hosted values in `.env.local` were not used.
2. The dry run reported `ready=true`, `isWriter=true`, 1 row, `DRY_RUN_VALIDATED`.
3. One live run with `--limit=1 --target-event-id=f28342c6-…`.

**Result**
- The outbox row is `confirmed`, with tx `0x0be64a40…8297` in block 3699.
- Read-only RPC confirms receipt success, a single ABEHA contract log carrying the event ID, and `totalEventsRecorded` going from 10 to 11.
- Besu was stopped afterwards, with chain data preserved.
- Evidence: `evidence/test-results/live-besu-relay.txt`, Figs. 4.24–4.25.

**Finding (reported, not changed)**
- `blockchain_transactions.event_type` stores `consent` for this `MedicalRecordAccessed` event.

**Emergency access**
- Still disabled: the flag is `false` and the API returns 503.
- A later retry of the owner-approved live flow was interrupted before any request was made. Nothing was created.

### 11.3 Blockchain operability fixes (2 Nov 2026, before presentation)

**Changes**
- `blockchain/besu/scripts/network.py`: added `-Djava.net.preferIPv4Stack=true` to `BESU_OPTS`. Windows can now reach the WSL Besu RPC; it stays bound to loopback only.
- `scripts/run_outbox_worker.ts`: outside production, the worker now loads `.env.development.local` before `.env.local`, so it targets the local Supabase by default.
  - Checked: the resolved Supabase and database URLs are both loopback.
- `services/blockchain/outbox.ts`: the transaction `event_type` is no longer hard-coded as `consent`. Events now map to `consent`, `emergency_access` or `access_log`.
  - The one existing row was corrected to `access_log`. No schema change.
- Docker: `abeha-supabase-api-proxy` restart policy set to `unless-stopped`.

**Checks:** Jest 631/631 (the same two database-writing suites excluded); `tsc` 0 errors; `network.py` compiles.

**Still manual by design:** the relay is not continuous. Run it once per batch:

```
npx tsx scripts/run_outbox_worker.ts --live --limit=<n>   # requires CONFIRM_LIVE_EXECUTION=true and Besu running
```
