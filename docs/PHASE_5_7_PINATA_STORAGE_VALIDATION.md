# Phase 5.7 — Controlled Pinata storage validation

29 October 2026, Asia/Calcutta. Project `D:\ABEHA`.
Branch `dev/besu-phase2-verification`; HEAD
`8e45870cc009784408efc6188423047813d8cbbd`. No commit or push.

## Outcome

**BLOCKED AT PREFLIGHT. No live file upload or end-to-end storage lifecycle was
performed.** The requested private lifecycle cannot be claimed from passing
offline tests. The upload was deliberately not attempted because cleanup
permissions could not be verified and the active upload/download paths are
incompatible with the intended private-envelope lifecycle.

Actual external requests were read-only:

- Pinata authentication check: **HTTP 200**.
- Pinata API-key permission inspection: **HTTP 403**.
- File uploads, signed-link creation, provider deletions and database test-record
  creation: **zero**.

The original application code and environment files were left unchanged. A
local-only validation helper and this report were written.

## Preflight findings

### Active storage and upload/download paths

The reusable `services/storage/pinata.ts` adapter implements the intended v3
upload and server-side private retrieval:

- Upload: `POST https://uploads.pinata.cloud/v3/files`, multipart private network
  when selected, generic `abeha-envelope.json` filename and non-identifying
  project/schema/encrypted metadata.
- Before serialization, `toOpaqueEnvelope` strips record/patient IDs, original
  filename, MIME and file-size metadata from the encrypted envelope.
- Retrieval: `POST https://api.pinata.cloud/v3/files/private/download_link`, then
  a bounded server-side fetch of the signed URL. The URL is validated and is
  not returned by the adapter or download route to the client.
- Development defaults to private network inside the Pinata adapter; production
  requires explicit network configuration and, for private storage, a dedicated
  gateway. Network selection remains configurable, so not every construction of
  the adapter is inherently private.

The [official upload API](https://docs.pinata.cloud/api-reference/endpoint/upload-a-file)
and [private download-link API](https://docs.pinata.cloud/api-reference/endpoint/get-signed-url)
match those endpoint shapes and identify the required file-write resource scope.

**However, the application upload route does not use that adapter:**

```text
POST /api/records
  -> services/encryption/aes.ts::encryptBuffer (AES-256-CBC)
  -> services/ipfs/pinata.ts::uploadToIPFS
  -> POST https://api.pinata.cloud/pinning/pinFileToIPFS (legacy public IPFS)

GET /api/records/[id]/download
  -> rpc_access_consent_record (server authorization/audit)
  -> getStorageAdapter({ forcePinata: true }) for non-synthetic CIDs
  -> AES-256-GCM opaque-envelope retrieval and authenticated decryption
```

The legacy upload service already sanitizes its outgoing filename/metadata; the
finding is **not** that it sends plaintext medical content. It encrypts first,
but targets public IPFS and produces a different encrypted format from the
download route's GCM envelope. Calling that route to satisfy the requested
private test would violate the selected network and would not prove the desired
round trip. It was not called.

The storage abstraction exposes `uploadEnvelope` and `retrieveEnvelope` but has
**no v3 file deletion operation**. The old `unpinFromIPFS` helper calls a legacy
CID-based unpin endpoint; it is not the v3 private file-ID cleanup operation.
No unsupported cleanup substitution was attempted.

### Environment inspection without disclosing values

Loaded precedence was `.env.development.local`, then `.env.local`, using the
existing `@next/env` loader. Only presence/format/selection booleans were emitted.

- `PINATA_JWT`: present, decodable JWT form, not expired according to its local
  expiry claim. Authenticity was then checked against Pinata, not inferred from
  decoding alone.
- `AES_SECRET_KEY`: present and passes the encryption service's 64-hex-character
  key-format check. Format validation does not establish key-generation entropy.
- `PINATA_GATEWAY`: absent. No explicit dedicated private gateway is available
  to the running application; the adapter otherwise uses its default host.
- `PINATA_NETWORK`: absent. This defaults to private in development; absence
  alone is not reported as an invalid development setting.
- `STORAGE_PROVIDER`: absent. The development factory actually returns
  **synthetic** storage unless explicitly forced to Pinata. The existing download
  route does force Pinata for a non-synthetic CID; the legacy upload route bypasses
  this factory entirely.
- `PINATA_API_URL`, `PINATA_UPLOADS_URL`, `PINATA_GATEWAY_TOKEN`: absent. Official
  API defaults apply. A gateway token is not assumed mandatory merely because
  the optional variable is absent.
- Local Supabase selection verified as `127.0.0.1:44321`; credentials unchanged.
- Both emergency-enable flags remain false.

No credentials, decoded JWT payload, signed links, AES keys, IVs or tags were
printed or written into this report. No API keys were created or modified.

### Authentication and permissions: distinguish accepted credentials from scope

The existing JWT was loaded in memory and sent only to official HTTPS Pinata
endpoints, with redirects disabled and a 15-second request bound:

1. `GET https://api.pinata.cloud/data/testAuthentication`: **200**.
2. `GET https://api.pinata.cloud/v3/api_keys`: **403**.

The [key-list endpoint](https://docs.pinata.cloud/api-reference/endpoint/v3-list-api-keys)
requires `org:write`; this is different from `org:files:write`, documented for
file upload, download-link creation and deletion. Consequently the 403 does
**not** establish that the JWT is invalid or lacks file-write permission. It
means this read-only scope-inspection route was unavailable. No usable permission
claims were available in the locally decoded token either.

Upload, signed-link and cleanup permissions therefore remain **UNVERIFIED**.
After the 403, no further authenticated provider calls were made. Per the task's
cleanup gate, an external file was not created merely to find out whether it
could later be deleted. There is no recommendation to grant broad organization
permissions solely to make the introspection request succeed: the developer can
confirm the existing key's necessary file-resource scope in Pinata's dashboard.

## Offline encryption and privacy proof

Executed `scratch/phase5_7_offline_preflight.ts`, which uses the **existing**
`encryptMedicalDocument`, `toOpaqueEnvelope` and `decryptMedicalDocument`
implementations and the existing local `AES_SECRET_KEY`. It contains no parallel
cryptography and makes no database or provider request.

One in-memory fictitious fixture used fresh random AAD identifiers. It was not
inserted as a medical record and was not transmitted externally. Output:

```text
Original synthetic bytes: 90
Serialized opaque encrypted envelope bytes: 302
Ciphertext SHA-256:
666993d23740af97695a9899c2516bca9cb937a7f188a750210844d0bc66c08f
Original plaintext/identifiers/filename absent from serialized envelope: true
Existing-service decryption matches original fixture: true
Factory provider: synthetic
Explicit Pinata adapter can be instantiated: true (not proof of working retrieval)
Database records created: 0
External writes: 0
```

The helper's first sandboxed invocation failed before execution because tsx's
Node user-info lookup returned `uv_os_get_passwd ENOMEM`. Rerunning the same
offline command outside the sandbox completed with **exit 0**; no application
fix or dependency change was needed.

Focused tests also verified GCM authentication/AAD rejection, opaque multipart
privacy, v3 private request construction, signed-URL validation and sanitization,
authorized/unauthorized downloads, and independent AI authorization boundaries.
Pinata transport is mocked in those tests. They are not evidence of a live upload,
private retrieval or deletion.

## Live lifecycle results

- Create local synthetic medical-record row: **NOT RUN**, preflight gate unmet.
- Encrypt through existing service: **PASS OFFLINE ONLY**.
- Live private upload: **NOT RUN**. No provider file ID/CID exists for this run.
- Live retrieval through authorized application route: **NOT RUN**.
- Uploaded-versus-retrieved ciphertext integrity: **UNVERIFIED LIVE**.
- Live downloaded/decrypted payload comparison: **UNVERIFIED LIVE**.
- Unauthorized access to this new provider-backed record: **NOT RUN**.
- Direct public retrieval bypass check: **NOT RUN**, no uploaded object.
- Private storage/public visibility and signed-link non-disclosure:
  **STATIC/OFFLINE COVERAGE ONLY**, not verified against a live file.
- AI scores granting access: existing boundary tests passed and emergency flags
  remain disabled; no new live storage-backed access result is claimed.
- Provider deletion and follow-up confirmation: **NOT RUN**.
- Test-record/metadata cleanup: **NOT APPLICABLE**, none created.

Cleanup is not labelled successful: no object was uploaded and no DELETE request
was issued. No original patient data was used.

## Cleanup procedure required before any future upload

The supported provider operation is
`DELETE https://api.pinata.cloud/v3/files/private/{fileId}`;
see [Delete File by ID](https://docs.pinata.cloud/api-reference/endpoint/delete-file-by-id).
The cleanup capability must be established before a later test writes anything.
That operation was documented, not exercised here.

For a resumed single-object test, retain only that run's returned file ID/CID in
a local non-secret evidence journal, then use a `finally` cleanup path targeting
that exact newly created file ID. Require the provider's successful deletion
response and a supported follow-up absence check, such as
`GET /v3/files/private/{fileId}` returning not found. Do not substitute a legacy
public unpin, delete an unrelated object to test credentials, or treat an
unverified DELETE as successful cleanup.

Only the local record and associated test metadata created by that run may be
removed. Record their exact IDs before using the download flow, which inserts
an access audit row and can stage a local outbox event for clinician consent
access. Do not run the blockchain worker or broadcast. Preserve existing audit
rows, consent rows and all unrelated records. No such rows were created here.

The existing authorized download route intentionally returns the **decrypted
document**, not ciphertext. A future ciphertext-integrity check must compare
server-side retrieved envelope bytes separately, then compare the authorized
HTTP document against the original fixture. Do not weaken the route to expose
signed links or bypass authorization for the test.

## Tests actually rerun

From `D:\ABEHA`:

```powershell
npm test -- --runInBand tests/unit/encryption-envelope.test.ts tests/unit/storage-pinata.test.ts tests/unit/storage-synthetic.test.ts tests/integration/record-download-api.test.ts tests/unit/emergency-authorization.test.ts tests/integration/ai-demo-api.test.ts
```

**195 passed, 0 failed, 6 suites; exit 0.** These focused tests use mocked provider
transport and mocked authorization/database boundaries where applicable. They
are not the full application suite.

```powershell
node node_modules/tsx/dist/cli.mjs scratch/phase5_7_offline_preflight.ts
npm run type-check
```

Offline helper: **exit 0** on the unsandboxed retry. `npm run type-check`:
**exit 0**.

No application/storage implementation was changed, and live execution was
blocked before cleanup; the full application/Python suites, lint and build were
not rerun. Historical latest results remain **454 application tests / 23 suites**,
**55 Python tests**, and successful lint/build from Phase 5.6B-5. No historical
result is presented as a fresh Phase 5.7 pass.

## Database, relay and migration preservation

Read-only before/after checks match the Phase 5.6B reports:

```text
Relay ID:
58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b
StartedAt: 2026-10-28T18:05:24.320109305Z
Forwarding: TCP4-LISTEN:8000,fork,reuseaddr -> TCP4:kong:8000
Configured/active publication: 127.0.0.1:44321 -> 8000/tcp only
State: running

Database ID:
42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115
StartedAt: 2026-10-28T14:52:14.150403323Z
Volume: supabase_db_ABEHA -> /var/lib/postgresql/data
Source: /var/lib/docker/volumes/supabase_db_ABEHA/_data

Gateway ID:
0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582
StartedAt: 2026-10-28T15:03:08.823780707Z

Network ID:
91bc3baf4912ab4501a13983e9c5b9c160276b4af13624932b744c4d9ce12ada
Name: supabase_network_ABEHA
```

Migration history remained **001–005**. Before and after: medical records **3**,
access logs **0**, audit outbox **0**, blockchain transactions **0**. Supabase auth
health remained **200**. No database writes were made for this validation.

Active `medical_records` SELECT RLS was inspected and remains owner OR active
consent OR active emergency-policy access. The authorized download RPC checks
caller identity and owner/active consent before returning record metadata and
auditing access. Neither path consults AI similarity or risk scores. No policy
was edited; emergency enable flags remain false.

No gateway/database restart, relay removal, volume deletion, network recreation,
pruning, migration, remote Supabase change or blockchain broadcast occurred.

## Changes, blockers and next boundary

Created only:

- `docs/PHASE_5_7_PINATA_STORAGE_VALIDATION.md`.
- `scratch/phase5_7_offline_preflight.ts` (local-only helper).

Existing uncommitted application, blockchain and environment work was preserved.
No packages, keys or configuration were added/changed.

Before live validation can resume:

1. Confirm the current JWT's required file-resource permissions, including
   private download-link creation and deletion. Do not infer them from the
   successful authentication check or grant broad key-management scope merely
   for introspection.
2. Configure an existing dedicated private Pinata gateway server-side and select
   the intended private provider/network deliberately; keep credentials local.
3. Align the real upload path with the existing GCM envelope/private v3 adapter
   and the existing authorized download path. This is an integration correction,
   not something a successful mock upload can establish.
4. Provide a scoped v3 private file-ID cleanup operation and a verified cleanup
   plan before the one-object upload.

Work stops at these preflight blockers. No live storage success, live permission
failure for file operations, private deletion, or complete integration is claimed.
