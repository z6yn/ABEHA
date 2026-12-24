# Phase 5.8 — Final Integration and Demo Stabilization

31 October 2026. Project `D:\ABEHA`. Synthetic data only. No commit, no push, no deployment.

Status legend: **PASS**, **FAIL**, **NOT TESTABLE** (missing prerequisite), **NOT RUN** (out of scope).

## 1. Git branch and preservation

| Item | Value | Status |
|---|---|---|
| Branch | `dev/besu-phase2-verification` (unchanged) | PASS |
| HEAD | `8e45870` (unchanged) | PASS |
| Staged files | 0 before, 0 after | PASS |
| `git status --short` | 124 entries before. The only new line is `?? tests/integration/medical-file-formats.test.ts`. Other new files are under already-untracked `scratch/`, `docs/` and `.claude/` | PASS |
| Besu Phase 2 diff (`blockchain/`) | 5 files, +32/−6, unchanged | PASS |
| reset/clean/stash/restore/rebase/merge | none | PASS |

## 2. Migration 006 verification (read-only; not reapplied)

Report referenced: `docs/PHASE_5_7D_LIVE_TEST_RESULTS.md`.

| Check | Evidence | Status |
|---|---|---|
| History | `001…006`, each version exactly once (`006 \| fix_owner_record_download_rpc \| 1`) | PASS |
| Installed body vs migration file | normalized `prosrc` equals the `$$` body of `006_fix_owner_record_download_rpc.sql` (md5 `13674b54a90f` for both). It differs from 005 | PASS |
| Signature / result | `p_record_id uuid, p_actor_user_id uuid, p_event_id text -> jsonb`, single overload, plpgsql | PASS |
| SECURITY DEFINER / search_path | `prosecdef=true`, `search_path=public, pg_temp` | PASS |
| Grants | EXECUTE: `authenticated`, `service_role`, `postgres` (owner). `anon`=false, PUBLIC=false | PASS |
| Behaviour (rolled-back txn, 7 cases) | owner ×2 OK; doctor active consent OK with outbox staged; inactive / expired / no consent / actor mismatch → Forbidden. Counts identical before and after (`5/1/0/0`) | PASS |

Infrastructure (read-only `docker inspect`):

| Component | Identity | Status |
|---|---|---|
| DB `supabase_db_ABEHA` | `42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115`, healthy | PASS |
| Volume | `supabase_db_ABEHA` → `/var/lib/postgresql/data`, created `2026-10-26T14:44:27Z` | PASS |
| Network | `supabase_network_ABEHA` `91bc3baf4912ab4501a13983e9c5b9c160276b4af13624932b744c4d9ce12ada` | PASS |
| Gateway (Kong) | `0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582`, healthy | PASS |
| Relay | `abeha-supabase-api-proxy` `58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b`, `127.0.0.1:44321->8000/tcp`, restart policy `no` | PASS |
| Health via relay | `/auth/v1/health` 200, `/rest/v1/` 200 | PASS |

## 3. Synthetic record cleanup — **PASS (executed with user approval)**

- `medical_records.is_active` is the supported soft-delete flag. The consent RPC requires
  `is_active = true`, and `GET /api/records` filters on it. The only trigger is `set_updated_at`.
- Provider objects: read-only `GET https://api.pinata.cloud/v3/files/public/{id}` returned **404**
  for both `01a1915e-…` and `01a19166-…` (`scratch/phase5_8_pinata_readonly_check.ts`).
- SQL file: `scratch/phase5_8_soft_delete_synthetic.sql`. It is a guarded `UPDATE … SET is_active = false`
  on the two IDs, requires the synthetic title and currently active rows, and raises unless
  `ROW_COUNT = 2`.
- Dry run (`ROLLBACK`): 2 rows, access_logs unchanged. Executed after explicit approval:
  `BEGIN / DO / COMMIT`.
- After: `b0cadf78-…` and `1f604532-…` are `is_active=false`. 3 active / 5 total. `access_logs` kept
  (5). No hard delete.

## 4. Regression and quality gates (run in this phase)

| Command | Result | Status |
|---|---|---|
| `npx jest --runInBand` (final) | **507 passed / 507, 26/26 suites** (includes the new 22-test format suite) | PASS |
| `npx jest --runInBand` (before format suite) | 485/485, 25/25 | PASS |
| `ai-service: .\.venv\Scripts\python.exe -m pytest -q` (documented command) | 54 passed, **1 error**: `PermissionError … Temp\pytest-of-ACER` in the `tmp_path` fixture, a sandbox temp-dir permission issue | Environmental |
| same, with `-p no:cacheprovider --basetemp=<session scratchpad>` | **55 passed** | PASS |
| `npx tsc --noEmit` | exit 0 (after fixing 2 type errors in the new test file) | PASS |
| `npm run lint` (official, `next lint`) | exit 0. 0 errors, 3 warnings, all in pre-existing files | PASS |
| `npm run build` | success. All routes compiled (middleware 118 kB) | PASS |

## 5. Medical file format handling (offline, mocked) — `tests/integration/medical-file-formats.test.ts`

Current validation:
- Client: `components/records/RecordUploadForm.tsx` `accept` = `application/pdf, image/jpeg,
  image/png, image/dicom, application/dicom`. Size cap 50 MB, checked on file select only. The
  drop handler skips the size check.
- Server: `POST /api/records` has **no MIME allowlist** (any type is accepted). The size limit is
  **25 MB** (`MAX_FILE_SIZE_BYTES`, returns 413).
- Download: `validateSafeMimeType` and `sanitizeDownloadFileName` set headers;
  `Content-Disposition: attachment`; `no-store`.

| Format (synthetic fixture) | Signature + size | GCM before upload, ciphertext only | SHA-256 vs descriptor | Byte-identical decrypt | MIME / attachment / no-store | Tamper → 500 | RPC denial → 404, no fetch | Status |
|---|---|---|---|---|---|---|---|---|
| PDF medical report | `%PDF-` | yes | match | yes | `application/pdf` | yes | yes | PASS |
| PNG image | PNG magic | yes | match | yes | `image/png` | yes | yes | PASS |
| JPEG image | `FFD8FF` | yes | match | yes | `image/jpeg` | yes | yes | PASS |
| DICOM/MRI sample (Part 10) | `DICM` at 128 | yes | match | yes | `application/dicom` | yes | yes | PASS |
| ECG report as PDF | `%PDF-` | yes | match | yes | `application/pdf` | yes | yes | PASS |
| ECG waveform (SCP-ECG, HL7 aECG XML, EDF) | — | — | — | — | — | — | — | NOT SUPPORTED by the upload form; not tested |

Also tested: an unauthenticated upload gets 401 with no provider call. A file over 25 MB gets 413
with no provider call. **22/22 pass.** This covers secure file handling only. No AI interpretation
of MRI, DICOM or ECG exists or is claimed. No file was uploaded to Pinata.

Limitations (documented, not changed): there is no server-side MIME or magic-byte allowlist. The
client limit (50 MB) disagrees with the server limit (25 MB). Drag-and-drop skips the client size check.

## 6. Integrated demo rehearsal (browser pane, `next dev` plus local FastAPI, synthetic seed accounts)

| # | Item | Evidence | Status |
|---|---|---|---|
| 1 | Sign-ins | `alice.patient` → `/patient`, `dave.doctor` → `/doctor`, `carol.supervisor` (hospital_staff) → `/staff`, `admin` → `/admin`; each signed out afterwards | PASS |
| 2 | AI identity matching | "Unconscious transfer · ambiguous name": SYN-P001 and SYN-P002 at 65 %, then P003 35.86 %, P004 31.38 %. "Human review required" shown. Similarity labelled as not a probability | PASS |
| 3 | Risk score and explanations | 92.17/100 CRITICAL, baseline 5, factor contributions (SpO₂ +25, unresponsive +20, SBP +10.5, …). Model `synthetic-linear-v1-seed42`, disclaimers shown | PASS |
| 4 | Owner download | Alice: seeded `…0001` and `…0002` → 200 `application/pdf` `%PDF-1.4`. `1f604532` → 200 `text/plain`. All with `attachment` and `no-store`. Page has no `ipfs`/`pinata` hrefs | PASS |
| 5 | Doctor download with valid consent | Dave on `…0001` → 200 PDF. Outbox `MedicalRecordAccessed` staged (`pending`) | PASS |
| 6 | Denials | Dave: inactive `…0002` → 404, expired `…0003` → 404, no consent `b0cadf78` → 404. Staff → 404. Admin → 404 | PASS |
| 7 | Ciphertext integrity and AES-GCM | Offline suites (§5, 5.7C). Live 5.7D (gateway SHA-256 match, wrong-record rejection, tampered digest → `integrity_error`) | PASS |
| 8 | Audit-log generation and view | `access_logs` +4 during the walkthrough (5 total, accessor emails match). `/admin/audit` lists 5 download events | PASS |
| 9 | Besu ledger read-only | see §7 | PASS (ledger reads) / FAIL (strict status check) |
| 10 | AI never grants access | After the CRITICAL score, Dave's no-consent download is still 404. `/api/emergency/active` and `/api/emergency/request` return 503 (workflow inactive) | PASS |
| — | Emergency-personnel browser flow | No authorized emergency account or profile exists. None was created | NOT TESTABLE |

Observation: `1f604532-…` still downloaded (200) for its owner although its Pinata object was
deleted in 5.7D. `gateway.pinata.cloud` keeps serving the cached public copy. This is consistent
with the documented limit that public IPFS deletion is not erasure. The row is now inactive, so the
route no longer serves it.

The single pending outbox row was not relayed. No outbox worker was run, so no blockchain
transaction was created (`blockchain_transactions` = 0).

## 7. Besu audit verification (user-approved start → read-only checks → stop)

`network.py start --network-dir ~/abeha-besu` (preserved chain, PIDs 1759–1762). Then the
read-only `scratch/phase5_8_besu_readonly_verify.js` (JSON-RPC reads only, no signer), then
`network.py stop` ("Managed validators stopped; all keys and chain data preserved").

| Check | Result | Status |
|---|---|---|
| chainId | 1337 on all 4 nodes | PASS |
| Block production | heights advanced (3532 → 3536 in 15 s) on all 4 nodes, period 5 s | PASS |
| Contract `0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840` | runtime bytecode == compiled `deployedBytecode` (2872 bytes) | PASS |
| `totalEventsRecorded()` | 10 | PASS |
| Logs | 13: RoleGranted 3, ConsentGranted 1, MedicalRecordAccessed 5, EmergencyAccessRequested 1, EmergencyAccessGranted 1, EmergencyAccessExpired 1, ConsentRevoked 1 | PASS |
| `network.py status` strict check | failed twice: first "Blocks did not advance on every node", then "Chain ID or full local peering mismatch". Nodes 2 and 3 reported 2 peers instead of 3 shortly after start | FAIL (peering), not investigated further. No config changed |

No transactions, deployments or key changes.

## 8. Remaining limitations

1. Besu full-mesh peering is unstable right after start (nodes 2 and 3 have 2/3 peers). Consensus
   still advances. Needs a separate look.
2. The documented pytest command fails in this sandbox on the system temp dir. It passes with
   `--basetemp` set.
3. Upload hardening is open (no server MIME allowlist, 50 MB vs 25 MB mismatch, drop path skips
   the size check). ECG waveform formats are not supported.
4. Public IPFS: deleted objects stay cached and fetchable by CID (ciphertext only).
5. The relay restart policy is `no`. It must be restarted manually after a Docker restart.
6. The emergency workflow is disabled, and emergency-personnel flows are NOT TESTABLE.
7. The outbox → Besu relay was not exercised in this phase (1 pending event).
8. The local `auth.users` table holds 2 accounts with non-`abeha.local` emails that are not part of
   the synthetic seed. They were not touched. The owner should confirm they are test accounts.

## 9. Exact commands (main)

```text
git branch --show-current; git status --short; git diff --stat; git diff --cached; git ls-files --others --exclude-standard
docker exec supabase_db_ABEHA psql -U postgres -At -c "<read-only SELECTs on schema_migrations, pg_proc, information_schema.routine_privileges>"
{ BEGIN; <validate006_tail.sql>; ROLLBACK } | docker exec -i supabase_db_ABEHA psql -U postgres -At -v ON_ERROR_STOP=1
npx tsx scratch/phase5_8_pinata_readonly_check.ts
docker exec -i supabase_db_ABEHA psql -U postgres -At -v ON_ERROR_STOP=1 < scratch/phase5_8_soft_delete_synthetic.sql
npx jest --runInBand
ai-service\.venv\Scripts\python.exe -m pytest -q [-p no:cacheprovider --basetemp=<scratchpad>]
npx tsc --noEmit ; npm run lint ; npm run build
npx jest --runInBand tests/integration/medical-file-formats.test.ts
wsl -d Ubuntu: python3 besu/scripts/network.py start|status|stop --network-dir ~/abeha-besu
wsl -d Ubuntu: node scratch/phase5_8_besu_readonly_verify.js 0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840
```

Dev servers came from `.claude/launch.json` (`abeha-dev`: `npm run dev`; `abeha-ai`: uvicorn on
127.0.0.1:8000). Both were stopped after the walkthrough.

## 10. Files added or changed in this phase

- `tests/integration/medical-file-formats.test.ts` (new, 22 tests)
- `scratch/phase5_8_pinata_readonly_check.ts`, `scratch/phase5_8_soft_delete_synthetic.sql`,
  `scratch/phase5_8_besu_readonly_verify.js`, `scratch/phase5_8_besu_heights.sh` (new)
- `.claude/launch.json` (added the `abeha-ai` configuration)
- `docs/PHASE_5_8_FINAL_INTEGRATION_REPORT.md` (this report)

## 11. Confirmations

- No live Pinata writes. Only 2 read-only file GETs, plus 1 gateway read through the owner
  download.
- No API key, encryption secret or emergency permission change. No remote Supabase use.
- No `supabase db reset`, volume prune, `compose down -v` or stack teardown. Migrations
  `001–006` were preserved and 006 was not reapplied.
- One approved data change: 2 synthetic rows soft-deleted.
- No blockchain transaction or deployment. Besu was started and stopped with the documented
  script; keys and data were preserved.
- No commit or push.
