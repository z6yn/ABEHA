# Phase 5.7C — Pinata Public IPFS Implementation (offline)

31 October 2026. Project `D:\ABEHA`. No commit, push or live provider call.

## 1. Initial state and preservation

| Item | Value |
|---|---|
| Branch | `dev/besu-phase2-verification` (unchanged) |
| HEAD | `8e45870cc009784408efc6188423047813d8cbbd` (unchanged) |
| Staged files | 0 before, 0 after |
| `git status --short` entries | 118 before; after, the only new listed line is `?? tests/integration/public-ipfs-storage.test.ts` (other new files are inside already-untracked `services/storage/`) |
| Besu / `blockchain/` changes | Pre-existing 5-file diff preserved; not touched |
| Migrations | `001–005` only; no new migration file; none applied |
| `.env.local` | Not read for values, not modified |

No reset/clean/stash/restore/rebase/merge. Pre-existing edits in `app/api/records/route.ts`
(tracked, modified) and untracked `services/storage/*`, download routes were extended in place.

## 2. Storage decision

Pinata **public** IPFS network for the academic prototype. Private IPFS entitlement and key
scopes remain unverified (see 5.7B). Consequence: anyone with a CID can fetch the
**ciphertext envelope**; confidentiality rests entirely on AES-256-GCM and server-held
`AES_SECRET_KEY`. Unpinning/deletion cannot guarantee erasure of public copies already fetched.

## 3. Call paths

**Old upload** (removed from route): `POST /api/records` → `services/encryption/aes.ts::encryptBuffer`
(AES-256-CBC) → `services/ipfs/pinata.ts::uploadToIPFS` (legacy `pinFileToIPFS`) → stored
gateway URL in `ipfs_url`, `<keyRef>:iv:<iv>` in `encryption_key_ref`.

**New upload:**
```text
POST /api/records (auth: supabase.auth.getUser; insert under existing RLS)
  -> crypto.randomUUID() record ID (allocated before encryption)
  -> encryptMedicalDocument  AES-256-GCM, HKDF per-record DEK, AAD(recordId, patientId, name, mime, size)
  -> getStorageAdapter()     Pinata (STORAGE_PROVIDER=pinata / production) or synthetic (dev default)
       PinataStorageAdapter.uploadEnvelope -> POST https://uploads.pinata.cloud/v3/files
         multipart: file=abeha-envelope.json (opaque envelope), network=<PINATA_NETWORK>,
                    name=abeha-envelope.json, keyvalues={project,schema,encrypted}
         requires data.id AND data.cid; returns sha256 of exact uploaded bytes
  -> medical_records insert: id, ipfs_cid=CID, ipfs_url=NULL, encryption_key_ref=gcm:v1 descriptor
  -> on insert failure: deleteEnvelope(fileId) compensation (this request's object only)
  -> response strips encryption_key_ref and ipfs_url
```

**New download** (`/api/records/[id]/download`; emergency route uses same resolver):
```text
auth -> rpc_access_consent_record (owner/consent + audit)  [unchanged, runs first]
  -> services/storage/record-retrieval.ts::retrieveRecordEnvelope
       synthetic CID      -> local fixture store (unchanged)
       gcm:v1 (pinata)    -> GET https://<PINATA_GATEWAY>/ipfs/<cid>  (public; network from record)
                             arraybuffer, maxRedirects 0, size bound, sha256 == stored digest
       legacy CBC key ref -> 409, no fetch
       none/unversioned   -> previous forced-Pinata GCM path (unchanged)
  -> decryptMedicalDocument (GCM tag + AAD from trusted DB metadata) -> no-store response
```
Emergency access remains disabled; its RPC does not return `encryption_key_ref`/`ipfs_cid`, so it
behaves as before.

## 4. Encryption and compatibility

- New records: AES-256-GCM only. No CBC fallback. `encryption_key_ref` holds a strict descriptor:
  `gcm:v1;kid=env:AES_SECRET_KEY;prov=pinata;net=public;fid=<fileId>;sha256=<hex>`
  (synthetic: `gcm:v1;kid=…;prov=synthetic;sha256=…`). Parser rejects unknown/duplicate fields,
  missing Pinata file ID/network, bad digest. Column is server-only (already stripped from all
  client responses and already returned by the consent RPC), so **no schema migration needed**.
- Legacy CBC (`…:iv:<hex>`, not `gcm:`): classified `legacy-cbc`, never parsed as GCM, never
  rewritten/deleted. The authenticated download route never supported CBC before this phase;
  it now returns explicit 409 instead of a misleading gateway/decrypt error. Seeded synthetic
  records (placeholder CBC-like refs, GCM fixtures) keep working via the synthetic-CID branch.
- Records with no/unknown key ref keep the prior retrieval behaviour.

## 5. Identifier handling

| Identifier | Where | Use |
|---|---|---|
| ABEHA record ID | `medical_records.id` | DEK derivation, AAD, authorization |
| IPFS CID | `medical_records.ipfs_cid` | gateway `/ipfs/{cid}` fetch |
| Pinata file ID | descriptor `fid` | `DELETE /v3/files/{network}/{id}` only |
| Key reference | descriptor `kid` | master-key reference, never key material |
| Ciphertext digest | descriptor `sha256` | byte integrity before parse/decrypt |

Provider receives none of: record ID, patient ID, uploader ID, original filename, plaintext.

## 6. Deletion

`PinataStorageAdapter.deleteEnvelope(fileId, {network})` → `DELETE https://api.pinata.cloud/v3/files/{network}/{fileId}`,
Bearer auth, no redirects; 2xx → deleted, 404 → `notFound`. File ID validated `^[A-Za-z0-9-]{1,128}$`
(rejects CIDs with paths, `?`, `/`, spaces). Used only for upload compensation. No admin delete route added.
Official docs do not document the success status/body; 2xx is assumed.

## 7. Files changed

| File | Change |
|---|---|
| `app/api/records/route.ts` | POST: GCM envelope + storage adapter + descriptor + compensation; strips `ipfs_url` |
| `app/api/records/[id]/download/route.ts` | Uses shared resolver; 409 legacy, 500 integrity |
| `app/api/emergency/[id]/records/[recordId]/download/route.ts` | Uses shared resolver |
| `services/storage/descriptor.ts` | **New** — gcm:v1 descriptor build/parse/classify |
| `services/storage/record-retrieval.ts` | **New** — post-authorization retrieval resolver |
| `services/storage/pinata.ts` | Strict V3 receipt (requires `data.id`), sha256, network override, raw-byte digest check, `deleteEnvelope`, `CiphertextIntegrityError` |
| `services/storage/synthetic.ts` | Stores opaque envelope; returns digest |
| `services/storage/types.ts` | `ciphertextSha256`, retrieve options, optional `deleteEnvelope` |
| `services/storage/index.ts` | Re-exports descriptor |
| `.env.example` | `PINATA_NETWORK=public`, gateway placeholder, scope note |
| `tests/integration/public-ipfs-storage.test.ts` | **New** — 27 offline tests |

Not changed: `services/ipfs/pinata.ts`, `services/encryption/aes.ts` (legacy, now unused by the route),
blockchain, migrations, Supabase config.

## 8. Tests (all offline; axios + Supabase mocked; real crypto)

| Command | Result |
|---|---|
| `npx jest --runInBand tests/integration/public-ipfs-storage.test.ts` | **27 passed / 27** |
| Prior 6-suite focused baseline (envelope, storage-pinata, storage-synthetic, record-download, emergency-authorization, ai-demo) | **195 passed / 195**, 6 suites (run after core edits) |
| `npx jest --runInBand tests/integration/public-ipfs-storage.test.ts tests/unit/storage-synthetic.test.ts` | 33 passed / 33 (after synthetic change) |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | 0 errors; pre-existing warnings only |
| `npx next lint --dir app --dir services --dir components --dir lib --file <new test>` | 1 error, **pre-existing**: `services/storage/index.ts` `prefer-const` on `cachedAdapter` (line not modified); `any` warnings |
| `npx jest --runInBand` (full, first run) | 467 passed, 14 failed, 481 total; 22/24 suites |
| `npx jest --runInBand supabase-auth-flow outbox-postgres-persistence` (rerun) | **20 passed / 20**, 2 suites |
| `npx jest --runInBand` (full, rerun) | **481 passed / 481, 24/24 suites** |

First-run failures (`supabase-auth-flow`, `outbox-postgres-persistence`) were `fetch failed` to
`127.0.0.1:44321`: Docker Desktop was off. The user then started Docker. The relay
`abeha-supabase-api-proxy` (same ID `58e1f9809fef`, binding `127.0.0.1:44321->8000/tcp`) had
exited (255, restart policy `no`); with user approval it was restarted via
`docker start abeha-supabase-api-proxy` (not recreated). Auth health then returned 200.

Coverage map for the 13 required items: 1–4 upload multipart capture; 5 descriptor/insert row
assertions; 6 `/ipfs/{cid}` URL, no `download_link` POST, network from record; 7 digest + GCM
round trip; 8 zeroed tag → 500, byte-mutated payload → 500; 9 401 and RPC denial with zero
gateway calls; 10 upload 403, CID-only receipt, gateway 503, gateway 404, missing master key;
11 DELETE URL, 404, invalid IDs, 403 sanitized, insert-failure compensation; 12 POST response
and `RecordList` hrefs; 13 CBC classification + 409 with no HTTP.

## 9. Required Pinata configuration (server-side only)

```
STORAGE_PROVIDER=pinata
PINATA_JWT=<server-only>          # scope org:files:write (upload + delete); never NEXT_PUBLIC_
PINATA_NETWORK=public
PINATA_GATEWAY=<gateway>.mypinata.cloud
PINATA_GATEWAY_TOKEN=             # only if gateway access controls require it
AES_SECRET_KEY=<64 hex, server-only>
```
A dedicated gateway by default serves only files pinned to the account — suitable here.
JWT authentication success (earlier 200) does **not** prove `org:files:write`.

## 10. Status labels

| Label | Items |
|---|---|
| **Implemented and offline-tested** | GCM-before-upload route, V3 public multipart, strict receipt, descriptor, public gateway fetch, digest verification, GCM decrypt, delete-by-file-ID, compensation, legacy CBC 409, client response stripping |
| **Implemented but unverified** | Real V3 response shape for this account; DELETE success code/body (undocumented); gateway raw-byte content-type behaviour; RLS acceptance of client-supplied `id` on insert |
| **Waiting for account permissions** | Confirmation that the key holds `org:files:write`; dedicated gateway hostname for this account |
| **Not tested against live Pinata** | Everything above. No upload, fetch or delete was sent to Pinata |

## 11. Remaining live-test blockers

1. Account owner confirms key scope `org:files:write` (dashboard, without revealing the JWT).
2. Gateway hostname configured in `.env.local` by the owner.
3. Relay restart policy is `no`; after any Docker restart, restart the relay before live tests.
4. Explicit authorization for a live synthetic upload → download → delete cycle.

## 12. Confirmations

No live Pinata uploads, gateway fetches or deletions. No API key created/modified. No remote
Supabase change, no migration created or applied, no `supabase stop/start`, no prune/volume action.
Only Docker action: user-approved `docker start` of the existing exited relay (same container ID).
Database, gateway, volumes, network: not modified. Emergency access remains disabled. No blockchain
transaction/deployment, no Besu edits. No commit, no push.
