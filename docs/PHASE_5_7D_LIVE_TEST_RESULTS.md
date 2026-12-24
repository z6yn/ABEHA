# Phase 5.7D — Single synthetic live test results (Pinata public IPFS)

31 October 2026. User authorized one synthetic upload → download → delete after adding
`STORAGE_PROVIDER=pinata` and `PINATA_NETWORK=public` (and `PINATA_GATEWAY=gateway.pinata.cloud`)
to `.env.local`. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. No commit or push.

Script: `scratch/phase5_7d_live_test.ts` (modes `upload`, `verify`, `delete`). It runs against
`next dev` on `localhost:3000` with dev env precedence. It aborts unless Supabase is
`127.0.0.1`. The patient is the seeded synthetic `alice.patient@abeha.local`. The seed password
is read from the seed script and never printed. The file is a 76-byte synthetic text with a
random nonce.

## Results

| Step | Result | Status |
|---|---|---|
| Live V3 public upload via `POST /api/records` | HTTP 200, 7.3 s, `isMock=false` | **Live-verified** |
| Pinata receipt | file ID `01a1915e-1454-74d1-b7df-c035ede19e14`, CID `bafkreigcxiozy7qbhmrzbtdndxg5lxwz7vn4mfdp3knqpf2mfa5n6eyj4i` | **Live-verified** |
| DB row | record `b0cadf78-c198-49f0-802a-ab177b7107cc`, `ipfs_url` NULL, `gcm:v1;kid=env:AES_SECRET_KEY;prov=pinata;net=public;fid=…;sha256=c2ba1d9c…09e2`; file ID ≠ CID ≠ record ID | **Live-verified** |
| Client response | no `encryption_key_ref`, no `ipfs_url`, no gateway URL | **Live-verified** |
| Public gateway `gateway.pinata.cloud/ipfs/{cid}` | 200. SHA-256 equals the stored digest. No plaintext nonce, patient ID, record ID or filename in the bytes | **Live-verified** (no Gateway scope needed) |
| Authorized route `GET /api/records/{id}/download` | **HTTP 500 `Internal audit processing error`** | **Failed — pre-existing DB bug, see below** |
| Server-side retrieval + decrypt (`retrieveRecordEnvelope` → `decryptMedicalDocument`) | `ok`, 5.6 s. 76 bytes decrypted, synthetic marker present | **Live-verified** (HTTP/RPC layer bypassed) |
| Wrong record ID on live ciphertext | rejected (GCM/AAD) | **Live-verified** |
| Tampered stored digest | `integrity_error` before decryption | **Live-verified** |
| `DELETE /v3/files/public/{fileId}` | `{deleted:true}`. A repeat call returns 404 → `{notFound:true}` | **Live-verified** (`org:files:write` covers delete) |
| Gateway after delete | still 200 (cache / public copies) | Expected. Deletion does not erase public copies |

Counts (records / access_logs / outbox / tx): `3/0/0/0` before, `4/0/0/0` after. The failed
download rolled back, so no access log or outbox row was written. Migrations remain `001–005`.

## Blocker found: owner download RPC fails on the live DB

`rpc_access_consent_record` (migration `005_record_download_audit.sql`) raises, for the owning
patient:

```
ERROR:  record "v_consent" is not assigned yet
CONTEXT:  ... "NOT v_is_owner AND v_consent.id IS NOT NULL" ... line 78 at IF
```

The `RECORD` variable `v_consent` is only assigned in the non-owner branch (`SELECT … INTO`,
line 80). Lines 110, 121 and 149 then read `v_consent.id`. Every patient-owner download fails
on a real PostgreSQL. Mocked route tests could not catch this. It is independent of the
storage change. It was reproduced with a rolled-back transaction under `role authenticated`.

### Fix prepared — `supabase/migrations/006_fix_owner_record_download_rpc.sql` (NOT applied)

The fix replaces `v_consent RECORD` with `v_consent_id UUID := NULL`
(`SELECT c.id INTO v_consent_id`). Everything else is the same as 005: signature, SECURITY
DEFINER, search_path, locking, audit, outbox, returned fields and grants.

Validation on local PostgreSQL. Migration 006 and 7 cases ran in one `BEGIN … ROLLBACK`.
Nothing was committed.

| Case | Result |
|---|---|
| a. Owner, live-test record | OK, isOwner=true, hasConsent=false, no outbox event |
| b. Owner, seeded record | OK, isOwner=true, hasConsent=false |
| c. Doctor, active consent | OK, hasConsent=true, `pending:record:access:…` outbox staged |
| d. Doctor, inactive consent | `Forbidden: Access denied` |
| e. Doctor, expired consent | `Forbidden: Access denied` |
| f. Doctor, no consent | `Forbidden: Access denied` |
| g. Actor ID ≠ caller | `Forbidden: Actor user ID must match authenticated caller` |

After the rollback, the function `md5(prosrc)` was still `31a892fa…2cd2` (the 005 version).
Counts were still `4/0/0/0`. Migration history was still `001–005`.

Static test: `tests/unit/migration-006-owner-download.test.ts`, 4/4 pass. It checks that 006
equals 005 except for the variable rename, and that grants are kept. Full Jest: **485/485, 25/25
suites**. `tsc --noEmit` is clean.

To apply (owner action, not done): run `supabase migration up` against the local stack only.
Then re-run the authorized route download with `scratch/phase5_7d_live_test.ts`. That needs a
new synthetic upload, because the first test object was deleted.

## Remaining

- Synthetic test row `b0cadf78-…` stays in local `medical_records`. Its Pinata object is
  deleted. Owner decision: keep it as evidence, or soft-delete it (`is_active=false`).
- Re-run the authorized route download after the RPC fix.
- `.claude/launch.json` (untracked) was added to start `next dev` from the app. The dev server
  was stopped after the test.

## Confirmations

Exactly 1 Pinata upload, 2 deletes on that same file ID (the second returned 404), and 4
gateway reads of that CID (upload check, verify, tampered-digest verify, post-delete curl). No other provider calls. No API key or scope change. No remote
Supabase use. Migration 006 was prepared and validated only in a rolled-back transaction, not
applied. No Docker change, no blockchain action. Emergency access is still
disabled. No secrets printed.

## Update — migration 006 applied locally and route re-tested (user-authorized)

**Apply.** `supabase migration up` was not usable here: the DB container publishes no host port,
and `54322` is unreachable. That is why the relay exists. The history row for 005 had 0
statements, which suggests it was also applied manually. 006 was applied through
`docker exec … psql -v ON_ERROR_STOP=1` in one `BEGIN … COMMIT`, together with
`INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('006',
'fix_owner_record_download_rpc', '{}')`.

| Check after apply | Result |
|---|---|
| Migration history | `001,002,003,004,005,006` |
| Function | `md5(prosrc)` `3a0596b3…1e8e` (was `31a892fa…`), contains `v_consent_id`, `SECURITY DEFINER`, `search_path=public, pg_temp` |
| EXECUTE grants | `authenticated`, `postgres` (owner), `service_role`; none for PUBLIC/anon |
| Relay / auth health | `58e1f9809fef` Up / 200 |

**Second live test.** One new synthetic upload, the authorized route download, then a delete.

| Step | Result |
|---|---|
| Upload `POST /api/records` | 200. Record `1f604532-ef33-4784-beb4-6a2c8e7114a4`, CID `bafkreieesw42libnyjkw4ecizkmouowh4umgqni5jb7iztt7lz6mymdu44`, file ID `01a19166-b32c-7c1b-b6e4-4986fdd768cb`. `ipfs_url` NULL. Response leaks no key ref, URL or gateway |
| **Route download `GET /api/records/{id}/download`** | **200**, 7.4 s, bytes equal plaintext, `Cache-Control: no-store, no-cache, must-revalidate, private` — **live-verified end to end** |
| Audit | 1 `access_logs` row (`download`, accessor = owner). No outbox event (owner access, as designed) |
| Gateway check | 200. SHA-256 matches the descriptor. No plaintext or identifiers |
| Delete by file ID | `{deleted:true}`. Repeat call returns `{notFound:true}` |

Counts (records / access_logs / outbox / tx): `4/0/0/0` before, then `5/1/0/0`.

Local DB now holds 2 synthetic test rows (`b0cadf78-…`, `1f604532-…`). Their Pinata objects
are both deleted. Rows were kept as evidence; they are not soft-deleted.

Provider calls in this update: 1 upload, 2 deletes on the same file ID, 1 gateway read. No other
provider calls, no key change, no remote Supabase, no Docker change, no blockchain action. No
commit or push.
