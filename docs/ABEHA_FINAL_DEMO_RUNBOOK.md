# ABEHA — Final Live Demo Runbook (7–10 minutes)

Phase 6E (update), 1 November 2026. Synthetic data only. Every step names the role, the exact
path, what to click, what should appear, what to say, the time, the subsystem, whether it was
browser-tested, and a backup.

> Never show `.env*` files, passwords, keys or dashboards on screen. Emergency break-glass access
> is **disabled** and is not demonstrated. No new blockchain transactions or IPFS uploads or
> deletions are performed during the demo.

**Browser-test legend**
- **Tested (5.8)**: seen working in the Phase 5.8 walkthrough on 31 Oct 2026, before the Phase 6E
  styling changes.
- **Rendered (6E)**: the Phase 6E page was opened in a browser, but without Supabase, so no
  sign-in.
- **Not browser-tested**: built and covered by automated tests only.

## 0. Before the session (presenter, 10 minutes earlier)

### 0.1 Services
Start them in this order. Exact commands; none were run in Phase 6E.

1. Start Docker Desktop. Check that the containers are up:

```bash
docker ps --format "{{.Names}} {{.Status}}"
```

2. If the relay is not "Up", start the existing container (never recreate it):

```bash
docker start abeha-supabase-api-proxy
```

3. Check Supabase. Expect `200`:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:44321/auth/v1/health
```

4. Start the AI service, from `D:\ABEHA\ai-service`:

```bash
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

5. Start the web app, from `D:\ABEHA`:

```bash
npm run dev
```

Never run `supabase db reset`, `supabase stop`, `docker compose down -v` or any volume prune.

### 0.2 One-click role login (development only): CONFIGURED on 1 Nov 2026
The ignored file `D:\ABEHA\.env.development.local` already contains the nine variables below,
pointing at the existing seed accounts. Password values are single-quoted, because a `#` in an
unquoted value is read as a comment. All four shortcuts were tested in the browser. Nothing more
to do unless the file is replaced. The variable layout, for reference (never show the values):

```text
ABEHA_DEMO_LOGIN_ENABLED=true
ABEHA_DEMO_PATIENT_EMAIL=alice.patient@abeha.local
ABEHA_DEMO_PATIENT_PASSWORD=<seed password>
ABEHA_DEMO_DOCTOR_EMAIL=dave.doctor@abeha.local
ABEHA_DEMO_DOCTOR_PASSWORD=<seed password>
ABEHA_DEMO_HOSPITAL_EMAIL=carol.supervisor@abeha.local
ABEHA_DEMO_HOSPITAL_PASSWORD=<seed password>
ABEHA_DEMO_ADMIN_EMAIL=admin@abeha.local
ABEHA_DEMO_ADMIN_PASSWORD=<seed password>
```

Restart `npm run dev` after editing. Each login card then reads "Continue as demo user →". If
this is not configured, each card prefills nothing and says "Demo account not configured". Click
the card, then type the email and password manually; normal login always works.

These are the existing seeded synthetic accounts. Doctor `dave.doctor` holds one active, one
revoked and one expired consent for Alice's records.

### 0.2b Emergency-contact verification code (owner action): CONFIGURED by the owner on 1 Nov 2026
Add two lines to `.env.development.local`. Choose your own six-digit code and never show or say
it. Restart `npm run dev` afterwards.

```text
ABEHA_DEMO_OTP_ENABLED=true
ABEHA_DEMO_OTP_CODE=<your six-digit code>
```

If these are absent, the page **Contact Verification** says "not available in this environment"
and step B8 is skipped. No SMS or email is ever sent: the code is simply known to the presenter.

### 0.3 Screen setup
- Use a desktop-width browser window (≥ 1280 px) so the sidebar and **Sign out** are visible.
- A thin amber banner reads "ABEHA Academic Demo — Synthetic Data". Keep it visible.
- Open `http://localhost:3000/login` in one tab.

## 1. Primary path

Total about 10 minutes (9 without the optional step B8). Sign out between journeys using the **Sign out** button at the bottom of
the sidebar.

### A. Patient journey (about 2 min)

| # | Navigation and click | Expected screen | Say | Time | Subsystem | Browser-tested? | Backup |
|---|---|---|---|---|---|---|---|
| A1 | `/login` → **Patient** card | Login page with four role cards: Patient, Doctor, Hospital Staff, Admin | "ABEHA has four roles; each sees only what its role allows." | 0:20 | Next.js, Supabase Auth | **Tested (6E, 1 Nov)**: all four shortcuts signed in to the right dashboard and role; sign-out and re-login worked | Type email and password manually |
| A2 | Lands on `/patient` | "Alice Patient (Synthetic Persona)", simulated ABHA, blood group, allergies, record and consent counters, recent records | "Synthetic persona; the ABHA number is simulated, not a real ABDM ID." | 0:20 | Supabase, RLS | **Tested (5.8)** | Slide 9 |
| A3 | Sidebar → **Medical Records** (`/patient/records`) → **Download** on "Complete Blood Count & Liver Function Diagnostic Panel (Synthetic)" | PDF downloads | "The server checks ownership, logs the access, decrypts AES-256-GCM in memory and returns the file. No IPFS link reaches the browser. These seeded records come from the local synthetic store; the live Pinata test is shown later." | 0:30 | Consent RPC, encryption | **Tested (5.8)**: owner 200 | Slide 10 |
| A4 | Sidebar → **Consent Management** (`/patient/consent`) | Consent requests with status: approved, revoked, expired | "The patient decides who sees which record and for how long. Without an active, unexpired consent a doctor gets nothing." **Do not click approve/reject** (it would change the doctor demo) | 0:30 | Consent tables | **Not browser-tested** (page not visited in 5.8) | Slide 9 |
| A5 | Sidebar → **Audit & Activity** (`/patient/audit`) | "Record Views & Decryptions" and "Consent Decisions" lists | "Every access to my records is logged in the database." | 0:20 | `access_logs` | **Not browser-tested** | Admin audit (D3) |

### B. Doctor journey (about 4 min)

| # | Navigation and click | Expected screen | Say | Time | Subsystem | Browser-tested? | Backup |
|---|---|---|---|---|---|---|---|
| B1 | Sign out → `/login` → **Doctor** card | `/doctor` dashboard with the new **Emergency clinical workflow** card: 1 Identify, 2 Consent, 3 Records, plus chips "Similarity score ≠ verified identity · Synthetic risk score ≠ diagnosis · Only patient consent authorizes record access" | "These are three separate steps. AI only helps with step 1." | 0:30 | Next.js | **Tested (6E)**: dashboard and workflow card rendered live | Slide 6 |
| B2 | Step 1 **Open AI decision support** (or sidebar **AI Decision Support**) → `/emergency/identify` | Stage strip "1 Ranking · 2 Confirmation assessment · 3 Authorization (not done by AI)" | "Ranking, confirmation and authorization are visibly different." | 0:15 | FastAPI AI | Page **Tested (5.8)**; stage strip **not browser-tested** | Slide 6 |
| B3 | Case selector → **Unconscious transfer · ambiguous name** → **Run identity match** | Two "Demo Arjun Nair" candidates at 65% similarity, flagged ambiguous. Confirmation panel: "Human review required: no complete simulated ID or unmasked mobile supplied; ranking is ambiguous." | "65% is similarity, not probability. Two people share the name, so a human must decide." | 0:40 | AI identity and confirmation policy | Ranking **Tested (5.8)**; confirmation panel **not browser-tested** (6D jsdom only) | `scratch/phase5_6b6/doctor-identity.png` |
| B4 | Case selector → **Stable transfer · exact identifiers** → **Run identity match** | "Strong identifier support for SYN-P004 (Simulated ID, Non-dialable mobile) — not identity verification." | "Even the strongest result is support, not verification." | 0:25 | AI confirmation policy | **Not browser-tested** (6D contract fixture) | Slide 6 |
| B5 | Case **Unconscious transfer** → **Assess synthetic risk** | **92.17 / 100**, Synthetic urgency category **CRITICAL**, factor points (SpO₂ +25, unresponsive +20 …), Input assessment "Review recommended: heart-rate measurement context not provided" | "Experimental score from a synthetic formula: not clinically validated, not a diagnosis. It helps a doctor see what may need attention first; the doctor decides." | 0:45 | AI risk and input assessment | Score and factors **Tested (5.8)**; input-assessment panel **not browser-tested** | `scratch/phase5_6b6/doctor-risk.png`, `doctor-explanations.png`; slide 7 |
| B6 | Sidebar → **Records** (`/doctor/records`) → **Download** on the consented CBC record | PDF downloads | "Access exists only because the patient approved it." | 0:30 | Consent RPC | **Tested (5.8)** via authenticated request (UI button path not separately recorded) | Slide 9 |
| B7 | Address bar: `/api/records/44444444-4444-4444-a444-000000000002/download` (revoked consent) | `{"error":"Record not found or access denied"}` | "Revoked consent means no access, even right after a CRITICAL AI score: AI never grants access." | 0:30 | Authorization boundary | **Tested (5.8)**: 404 | Slide 13 |
| B8 | Sidebar → **Contact Verification** (`/doctor/emergency-verification`) → patient "Alice Patient (Synthetic Persona)" → **Start contact verification** → type the code → **Verify code** | Registered emergency contact "Bob Guardian (Synthetic Next-of-Kin)", Spouse, phone masked to the last 4 digits, 5-minute countdown → "Code verified · No records were opened" | "Before any emergency request, the doctor verifies the patient's emergency contact. This step verifies the contact only; emergency authorization is separate and disabled here." If asked: "Delivery is simulated locally; no SMS is sent." | 0:45 | Local verification simulation | **Tested live (1 Nov, code configured)**: 18/18 live API checks (correct code, wrong code, lockout, replay, user binding, roles, no record access); in the browser the masked contact, countdown and wrong-code message rendered. The success screen with your code was not typed by Claude, so do one dry run yourself | Skip; describe from slide notes |

### C. Hospital Staff journey (about 1 min)

| # | Navigation and click | Expected screen | Say | Time | Subsystem | Browser-tested? | Backup |
|---|---|---|---|---|---|---|---|
| C1 | Sign out → **Hospital Staff** card → `/staff` | Facility overview; description says staff see the facility, patient directory and record metadata only | "Staff manage the facility side but cannot open medical records without patient consent." | 0:30 | RBAC | Landing **Tested (5.8)**; new wording **not browser-tested** | Slide 12 |
| C2 | Sidebar → **Records** (`/staff/records`) | Record metadata list (titles, types, dates) | "Metadata only; a staff download returns access denied, which we verified." | 0:30 | Consent RPC | Staff download 404 **Tested (5.8)** | Slide 13 |

### D. Admin journey (about 1.5 min)

| # | Navigation and click | Expected screen | Say | Time | Subsystem | Browser-tested? | Backup |
|---|---|---|---|---|---|---|---|
| D1 | Sign out → **Admin** card → `/admin` | Live counts of users, hospitals, patients and records; subtitle "no live ABDM integration" | "Counts come straight from the local database." | 0:20 | Supabase | Landing **Tested (5.8)** | — |
| D2 | **Skip unless confirmed safe.** Sidebar → **Users** (`/admin/users`) | Registered users and roles | "Roles drive every page and database check." | 0:20 | `users_profile` | **Not browser-tested** | Skip. The local database also holds 2 non-seed accounts with real-looking email addresses (found in Phase 5.8); don't put them on screen unless you've confirmed they're test accounts |
| D3 | Sidebar → **Audit Trail** (`/admin/audit`) | Three separate sections: **1 PostgreSQL access logs** (downloads with timestamps); **2 Blockchain outbox** (for example `MedicalRecordAccessed` with "Staged · not on chain"); **3 Confirmed on-chain events** ("No relay-confirmed events yet" if the table is empty) | "Database logs are authoritative. Outbox events are staged for Besu but not on-chain, because the relay hasn't run end to end. We don't show staged events as confirmed." | 0:50 | Audit, outbox | **Tested (6E)**: live counts 5 access logs, 1 staged outbox event, 0 confirmed on-chain | Slide 11 |

### E. Storage and blockchain evidence (about 1 min, slides or reports, no live writes)

| # | Show | Say | Evidence |
|---|---|---|---|
| E1 | Slide 10 and `docs/PHASE_5_7D_LIVE_TEST_RESULTS.md` | "Files are encrypted before IPFS. Two synthetic files did the full cycle live: upload, gateway fetch, SHA-256 match, decrypt, delete by file ID. Deleted public ciphertext can stay cached." | Live (5.7D) |
| E2 | Slide 11 and `docs/PHASE_5_8_FINAL_INTEGRATION_REPORT.md` §7 | "Four Besu validators on chain 1337; deployed bytecode matches the compiled contract; 21 contract tests. The relay from the outbox to Besu is not yet run end to end; peer reporting was unstable." | Read-only (5.8); contract tests |

## 2. Fallback path (about 5 minutes, when Docker or Supabase is unavailable)

1. Show the login page if `npm run dev` runs. The four role cards render without Supabase
   (**Rendered (6E)**). Explain the roles.
2. Present slides 6, 7 and 9 to 13 instead of journeys A to D.
3. Show the real earlier screenshots in `scratch/phase5_6b6/`: `doctor-identity.png`,
   `doctor-risk.png`, `doctor-explanations.png`, `admin-results.png`, `patient-denied.png`.
4. Run offline tests that need no services:

```bash
npx jest --runInBand tests/integration/ai-contract.test.ts tests/unit/login-role-cards.test.tsx tests/unit/demo-login.test.ts
```

5. If only the AI service is down, the AI page shows "Local AI service unavailable… no
   prediction was substituted". This is the designed safe failure, so present it as such.

## 3. Do not demonstrate
- emergency break-glass (APIs return 503) or the emergency-personnel login (no such account);
- approving, rejecting or revoking consents (this changes demo data);
- uploading files (it would create Pinata objects);
- the generic `/audit` page. It is now admin-only; use `/admin/audit` (step D3) instead;
- remote Supabase or any secrets.

## 4. Likely questions
- **Is identity verified?** No. Ranking is similarity; the confirmation assessment can only say a
  strong identifier supports the top candidate; a human confirms.
- **Is the risk score a triage score?** No. It is an experimental synthetic model reproducing a
  formula we wrote (R² = 1). It is not clinically validated.
- **What will medical-history highlights do?** Future work: a model such as MedGemma would read
  only consented records and cite sources and dates. It is not implemented.
- **What is on the blockchain?** Only opaque hashed references and event metadata, never files or
  names.
- **Why is emergency access off?** It overrides consent; it needs a reviewed policy, an
  authorized emergency role, approval and expiry, none of which has been demonstrated.
