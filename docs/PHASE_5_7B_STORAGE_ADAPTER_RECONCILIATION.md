# Phase 5.7B — Storage adapter reconciliation assessment

29 October 2026, Asia/Calcutta. Project `D:\ABEHA`.
Branch `dev/besu-phase2-verification`; HEAD
`8e45870cc009784408efc6188423047813d8cbbd`. No commit or push.

## Result and implementation gate

**Implementation is blocked by unverified account entitlement and permissions.**
The legacy/V3 incompatibility remains in application code. This report defines
the proposed reconciliation; it does not claim that the routes were reconciled.

The request permits selecting the preferred private design only after Private
IPFS availability is confirmed. That account-level condition could not be
established. No runtime, adapter, schema, environment, account or permission
change was made, and no alternative provider/network was silently selected.
There were **no live uploads, signed-link requests or deletions**.

## Account capability and permission evidence

The current official [Private IPFS documentation](https://docs.pinata.cloud/files/private-ipfs)
states that the service is available on **Enterprise plans**. It describes a
separate private network accessed with temporary links. This establishes the
documented product capability, not this account's subscription or entitlement.

- Actual account plan: **UNVERIFIED**.
- Private IPFS enabled for this workspace: **UNVERIFIED**; no assumption of
  either availability or absence, including possible account-specific terms.
- Existing key's upload, private access-link and deletion scopes: **UNVERIFIED**.
- Dedicated private gateway: **not configured in the active local environment**.
- Pinata dashboard: **not available in accessible automation contexts**. The
  controlled browser contains only local ABEHA pages. Native Windows inspection
  could not connect to the Computer Use helper pipe, so no existing signed-in
  Pinata billing/key dashboard could be inspected. Another browser profile was
  not copied, searched for credentials or used to bypass login.

The preceding Phase 5.7 report records actual read-only provider responses:
authentication **200**, API-key listing **403**. Those requests were **not rerun
in 5.7B**. No new authenticated provider requests were made in this phase.

The [key-list reference](https://docs.pinata.cloud/api-reference/endpoint/v3-list-api-keys)
requires `org:write`; file operations use `org:files:write`. The listing 403
therefore does not establish that the key lacks file-write access, and the
authentication 200 does not establish Private IPFS entitlement. Scope and plan
evidence must be obtained separately. No Admin grant or broader key-management
scope was requested, created or applied to bypass the listing failure.

## Installed implementation and configuration

Actually inspected package versions:

- Next.js **15.5.25**.
- Axios **1.20.0**.
- form-data **4.0.6**.
- `@supabase/supabase-js` **2.113.0**.
- `@supabase/ssr` **0.12.5**.

There is no declared Pinata SDK dependency; the adapter makes direct Axios
requests. No package installation or upgrade was needed.

Environment files were loaded with the existing development precedence, and
only variable names/presence and safe booleans were printed:

- Present: `PINATA_JWT`, `AES_SECRET_KEY`.
- Absent: `PINATA_GATEWAY`, `PINATA_NETWORK`, `STORAGE_PROVIDER`,
  `PINATA_GATEWAY_TOKEN`, `PINATA_API_URL`, `PINATA_UPLOADS_URL`.
- Local Supabase selection still matches `127.0.0.1:44321`.
- Both emergency-enable flags remain false.

With these settings the development factory defaults to synthetic storage. A
forced Pinata adapter defaults to private in development but has no explicitly
configured dedicated gateway. Production requires an explicit network and a
private gateway setting. These code defaults are not proof of account support.
No credential value, JWT payload, encryption material or signed link is included
in this report or copied into source.

## Exact active call paths and legacy call-site inventory

The application upload path is:

```text
app/(dashboard)/patient/records/upload/page.tsx
  -> components/records/RecordUploadForm.tsx
  -> POST /api/records
     app/api/records/route.ts
       -> services/encryption/aes.ts::encryptBuffer
          AES-256-CBC; IV recorded in encryption_key_ref
       -> services/ipfs/pinata.ts::uploadToIPFS
          POST https://api.pinata.cloud/pinning/pinFileToIPFS
          legacy public IPFS; returns CID/public gateway URL
       -> medical_records insert
```

The route does not call `getStorageAdapter` or `encryptMedicalDocument`. It
encrypts before uploading, and the legacy service sanitizes its outbound filename
and metadata. The verified problem is public-network/CBC format incompatibility,
not an observed plaintext upload. No upload route was exercised in this phase.

Ordinary download:

```text
GET /api/records/[id]/download
  -> rpc_access_consent_record
     verified caller + owner/active consent + durable access audit
  -> synthetic fixture retrieval for synthetic CID
     otherwise getStorageAdapter({ forcePinata: true }).retrieveEnvelope(cid)
  -> services/encryption/envelope.ts::decryptMedicalDocument
     AES-256-GCM with per-record HKDF and authenticated metadata
  -> decrypted document returned with no-store headers
```

The protected emergency download route at
`app/api/emergency/[id]/records/[recordId]/download/route.ts` also uses the forced
Pinata/GCM path after its feature/session/authorization checks. Emergency access
remains disabled. Both download routes must participate in any later contract
change; neither should gain a CBC/public fallback implicitly.

Other legacy references found by repository search:

- `scripts/verify_live_supabase.ts` imports `encryptBuffer`/`decryptBuffer`, performs
  a CBC round trip and a separate record-insert verification. It is a manually
  invoked verification script, not a second active web upload route. It was not
  run; its encryption expectations must be reviewed during future reconciliation.
- `services/ipfs/pinata.ts` exports `retrieveFromIPFS`, `getCIDUrl` and
  `unpinFromIPFS`, but no active application imports of those legacy functions
  were found. The unpin helper targets the legacy public CID endpoint.
- `encryptString`/`decryptString` remain exported legacy AES helpers; no active
  application call sites were found. They were not removed or rewritten.
- Existing offline tests reference the newer GCM/storage services. They do not
  bridge the active legacy upload route automatically.

The existing schema and actual local column list have `ipfs_cid`, `ipfs_url` and
`encryption_key_ref`, but no dedicated provider file-ID or stored encrypted-body
digest field. These identifiers must not be silently squeezed into unrelated
columns without an agreed metadata contract. No migration is authorized here.

## Official V3 endpoint/schema reconciliation

The following describes documented schemas, not observed upload responses from
this account. No live write was used to discover a response shape.

**Upload:** [Upload a File](https://docs.pinata.cloud/api-reference/endpoint/upload-a-file)
uses `POST https://uploads.pinata.cloud/v3/files`, Bearer authentication and
multipart `file`/`network`; the private contract must explicitly send
`network=private`. Optional name/keyvalues should stay generic. The response wraps
provider identifiers under `data.id` and `data.cid`, with `data.size` and other
metadata. Current request construction matches that form, but response parsing
also tolerates legacy/unwrapped shapes and treats file ID as optional. A private
lifecycle must require its cleanup identifier rather than silently accepting
only a CID. Provider size is encrypted-object size, not original document size.

**Private access link:** [Create Download Link](https://docs.pinata.cloud/api-reference/endpoint/get-signed-url)
uses `POST https://api.pinata.cloud/v3/files/private/download_link` with Bearer
authentication and JSON `url`, `date`, `expires`, `method`. The URL identifies
`https://<dedicated-gateway>.mypinata.cloud/files/<cid>`, date is epoch seconds,
expiry is seconds, method is `GET`, and the response `data` is a signed URL string.
The current adapter uses this endpoint/body and keeps the returned link in server
memory before fetching it. Its default expiry is 30 seconds.

**Documentation discrepancy:** the Private IPFS overview contains an example
using `/v3/files/download_link`, omitting `/private`. The dedicated endpoint
reference and the official [V3 OpenAPI specification](https://raw.githubusercontent.com/PinataCloud/docs/main/pinata-api-v3.yaml)
both specify `/files/private/download_link`; this is the proposed contract and
matches current code. The shorter path is not assumed to be a working alias.
No live compatibility for either path was inferred from documentation alone.

**Fetch ciphertext:** the returned URL is fetched server-side only. Existing
code validates scheme, approved host, expected `/files/<cid>` path and signature
query, applies bounds/timeouts, rejects redirects and validates envelope shape.
Current retrieval parses JSON before returning an envelope. It does not compare
the downloaded raw bytes against a persisted trusted encrypted-object digest.
GCM authentication is performed by the existing decryption service afterward.

**Delete:** [Delete File by ID](https://docs.pinata.cloud/api-reference/endpoint/delete-file-by-id)
uses `DELETE https://api.pinata.cloud/v3/files/private/<fileId>` for the selected
private network. It uses the provider file ID, not CID or ABEHA record ID. The
existing storage interface has upload/retrieve only; no private delete method is
implemented. Legacy public unpin is not a replacement.

**Metadata/cleanup verification:** [Get File by ID](https://docs.pinata.cloud/api-reference/endpoint/get-file-by-id)
uses `GET https://api.pinata.cloud/v3/files/private/<fileId>` and returns a metadata
object under `data`. It is not a ciphertext download endpoint. Its required
resource scope is `org:files:read`; documented file-write permission includes
read access. File upload, link creation and deletion require `org:files:write`.
Actual operation permissions remain unverified for this key.

## Recommended canonical contract — conditional, not implemented

If the existing workspace is confirmed entitled to Private IPFS:

1. Authenticate and validate existing record-owner/clinician permissions and
   metadata before any provider side effect. Allocate the ABEHA record UUID
   before encryption, so upload and download use the same AAD identity.
2. Use existing `encryptMedicalDocument` with record-specific HKDF/AES-256-GCM.
   Keep trusted original filename, MIME and original size in application metadata
   for AAD reconstruction. Upload only `toOpaqueEnvelope` output. No patient,
   clinician or application record identifiers in provider filename/keyvalues.
3. Use one storage provider contract for upload and both download routes.
   Pinata-private selection must fail closed if its dedicated gateway/network
   configuration is absent. Keep development synthetic storage explicitly
   labelled and prohibit any public fallback from the selected private path.
4. Validate the documented V3 upload receipt and retain a server-side receipt
   containing separate provider, network, file ID, CID and encrypted-object
   size/digest. Do not accept a legacy `IpfsHash` response as a complete private
   upload receipt. Do not let missing file ID defeat later cleanup.
5. Preserve existing database authorization/auditing. After authorization, generate
   a short-lived link, validate it, retrieve bounded raw ciphertext-envelope
   bytes server-side and verify their digest against trusted stored metadata
   before decrypting. A CID is not interchangeable with a SHA-256 hash of arbitrary
   payload bytes; no such equality should be assumed.
6. Invoke existing GCM decryption with trusted expected metadata, authenticate
   the tag/AAD and only then release plaintext to the authorized caller. A signed
   link or ciphertext envelope must not replace the existing document response.
   Keep links, bearer credentials and key material out of response bodies/logs.
7. Provide a provider-specific private deletion operation using the receipt's file
   ID and a verifiable response/absence check. Plan compensation for a provider
   upload followed by a failed local metadata insert, without deleting unrelated
   objects. No live cleanup operation is authorized in 5.7B.

Identifier meanings must remain distinct:

- **ABEHA record ID:** local UUID for record identity, authorization and AAD.
- **Provider file ID:** provider-issued opaque management/deletion reference.
- **CID:** content-addressed file locator used by the private gateway path.
- **Signed URL:** temporary bearer access capability, generated per retrieval;
  never a durable database URL or client-visible metadata field.
- **Encrypted-object digest/size:** trusted byte-integrity metadata, separate
  from the original plaintext size and GCM AAD fields.

Durable receipt/digest storage needs an explicit, schema-compatible decision.
The actual table does not currently offer the required dedicated fields. No
migration, column addition, or repurposing of `encryption_key_ref`/`ipfs_url` was
performed. Existing CBC records must also be inventoried and handled explicitly;
they must not be relabelled as GCM or silently rewritten.

If Private IPFS is unavailable, retaining public IPFS would make the encrypted
envelope publicly retrievable by CID and would not provide private-network
retrieval control. Removing a pin cannot establish global erasure of public
copies. That changes the privacy contract and requires a deliberate alternative
decision first. No public-IPFS alternative, paid plan or different storage
service was selected here.

## Offline verification and implementation gaps

Executed from `D:\ABEHA` in this phase:

```powershell
npm test -- --runInBand tests/unit/encryption-envelope.test.ts tests/unit/storage-pinata.test.ts tests/unit/storage-synthetic.test.ts tests/integration/record-download-api.test.ts tests/unit/emergency-authorization.test.ts tests/integration/ai-demo-api.test.ts
```

**195 passed, 0 failed, 6 suites; exit 0.** Provider HTTP and relevant auth/database
boundaries are mocked; encryption uses the existing real cryptography service.
This is a focused run, not a full-suite pass or proof of account entitlement.

Existing coverage includes encrypt/decrypt/AAD integrity, opaque multipart
privacy, private-network selection, V3 request/link parsing, signed-URL guards,
upstream/auth/configuration failures, unauthorized downloads and AI access
boundaries. It does not establish a reconciled application upload/download
lifecycle or a private deletion contract.

No new regression tests or runtime changes were added because the explicit
Private-IPFS implementation condition remains unmet. Once that condition is
resolved, the offline patch needs route-to-adapter encryption-before-upload
tests, mandatory receipt/identifier tests, raw ciphertext digest checks,
server-only link handling, cleanup/compensation tests and a complete mocked
upload-to-authorized-download round trip. Do not call these planned tests done.

Full application/Python suites, type-check, lint and build were not rerun in
5.7B; there is no application code change. Historical full results remain
454 application tests across 23 suites and 55 Python tests, with passing prior
gates. They are not new verification results for this phase.

## Local preservation evidence

Read-only inspection matches the preceding reports:

```text
Relay: abeha-supabase-api-proxy, running
ID: 58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b
StartedAt: 2026-10-28T18:05:24.320109305Z
Configured/active binding: 127.0.0.1:44321 -> 8000/tcp only
Forwarding: TCP4-LISTEN:8000,fork,reuseaddr TCP4:kong:8000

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

Migration history remains **001–005**. Record/access-log/outbox/transaction counts
are **3 / 0 / 0 / 0**, matching the prior baseline. Auth health returned **200**.
Only read-only SQL was used to inspect the table's actual columns and history.
No stack stop/start, restart/replacement, relay removal, volume deletion, network
recreation, pruning, migration or database write occurred. The relay must remain
until deliberately removed before a later CLI-managed gateway/stack replacement.

## Files changed and remaining actions

Created only this report:
`docs/PHASE_5_7B_STORAGE_ADAPTER_RECONCILIATION.md`.
All pre-existing dirty/untracked work, application code, account settings and
local environment files were preserved. No dependencies or regression files
were changed in this phase.

Required before selecting/implementing the preferred private contract:

1. Account owner confirms the current workspace's Private IPFS entitlement from
   its plan/feature evidence; do not assume an upgrade is needed or buy one.
2. Inspect the existing key's V3 Files write permission in the dashboard without
   revealing the token or broadening its privileges to bypass the earlier 403.
3. Identify/configure an existing dedicated private gateway server-side and
   decide the durable receipt/digest metadata contract without an unauthorized
   schema change.
4. If these conditions cannot be met, explicitly choose an alternative and its
   privacy implications before implementing it.

No live Pinata upload, access-link creation, deletion, API-key change, remote
Supabase change, emergency enablement, blockchain operation, commit or push
occurred. The incompatibility is documented but remains unresolved pending the
required account evidence. Work stops at this boundary; no live phase was begun.
