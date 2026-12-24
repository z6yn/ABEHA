# Phase 5.7D — Live-test preflight (Pinata public IPFS)

31 October 2026. Branch `dev/besu-phase2-verification`, HEAD `8e45870`. Read-only preflight.
No Pinata request of any kind was sent. No API key change. No commit or push.

## Result

**Not ready yet — one configuration step remains.** Code, permissions and local infrastructure
are ready. The effective development environment lacks `STORAGE_PROVIDER=pinata` and
`PINATA_NETWORK=public`. Without them, uploads go to synthetic storage. If only the provider is
set, the adapter defaults to `network=private`, which this account is not confirmed to support.

## 1. API key permissions vs adapter operations

Dashboard permissions (user-confirmed screenshots): V3 Files: Write. Groups, Gateways,
Analytics: None. All legacy permissions disabled.

| Operation | Adapter call | Required scope (official docs) | Covered |
|---|---|---|---|
| Upload | `POST https://uploads.pinata.cloud/v3/files` (`services/storage/pinata.ts:361`) | `org:files:write` | Yes |
| Delete | `DELETE https://api.pinata.cloud/v3/files/{network}/{id}` (`:422`) | `org:files:write` | Yes |
| Public retrieval | `GET https://<gateway>/ipfs/{cid}` (`:538`) | none (gateway read, no JWT sent) | Yes |
| Private link | `POST /v3/files/private/download_link` (`:475`) | not used on public path | n/a |

Upload scope is from the Upload a File reference; delete, get and list scopes are from the
official V3 OpenAPI spec (`org:files:write`, `org:files:read`). Gateway scopes
(`org:gateways:read|write`) only cover the `/v3/gateways…` management endpoints. ABEHA calls
none of them. The legacy `pinFileToIPFS` / `pinning/unpin` helpers in `services/ipfs/pinata.ts`
would fail with legacy permissions disabled. No active app path imports them.

Not proven: that Pinata's "V3 Files: Write" UI label maps to `org:files:write`. This is the
documented mapping, but only a live call proves it.

## 2. Public gateway retrieval

- `PINATA_GATEWAY` is unset, so the adapter uses the default `gateway.pinata.cloud`. That host is
  on the allowlist (`isApprovedPinataGatewayHost`).
- The gateway GET carries only `Accept` (plus `x-pinata-gateway-token` if configured). The JWT
  is never sent to the gateway, so Gateway API permissions are not involved.
- Pinata docs describe public retrieval as `https://<gateway>/ipfs/{cid}` with no key needed.
  They do not document `gateway.pinata.cloud` limits. The shared gateway may rate-limit or
  restrict content. This is unverified until the live test. A dedicated `*.mypinata.cloud`
  gateway (existing, not created) is the fallback. It only needs `PINATA_GATEWAY` set.

## 3. Environment (names and safe facts only; no values printed)

Next.js dev precedence: `.env.development.local` wins over `.env.local`. Both files are
gitignored and untracked.

| Variable | Effective source | Fact |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.development.local` | `http://127.0.0.1:44321` (local). `.env.local` points to a remote `*.supabase.co` project, which is overridden in dev |
| `DATABASE_URL` | `.env.development.local` | host `127.0.0.1:54322` (`.env.local` is remote, overridden) |
| `PINATA_JWT` | `.env.local` only | present, JWT shape (3 parts), no whitespace, not a placeholder |
| `AES_SECRET_KEY` | both | valid 64-hex; identical in both files |
| `ENABLE_EMERGENCY_ACCESS`, `NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS` | `.env.development.local` | `false` |
| `STORAGE_PROVIDER` | — | **absent**, so synthetic storage is used |
| `PINATA_NETWORK` | — | **absent**, so the adapter default is `private` |
| `PINATA_GATEWAY`, `PINATA_GATEWAY_TOKEN` | — | absent, so the default is `gateway.pinata.cloud` |
| `NEXT_PUBLIC_*` secret-like names | — | none |

Other names present in `.env.local` but unused by the storage path: `API_Secret`,
`IPFS_API_Key`, `IPFS_API_URL` (legacy-style Pinata key names). They are not read by
`services/storage/*`. They were left untouched.

Caution: the live test must run with dev precedence intact (`next dev`). A production-mode or
script run that loads only `.env.local` would target the **remote** Supabase project.

## 4. Local infrastructure (read-only)

| Component | ID / state | Matches 5.7B baseline |
|---|---|---|
| Relay `abeha-supabase-api-proxy` | `58e1f9809fef…d58d7b`, Up, `127.0.0.1:44321->8000/tcp`, restart policy `no` | ID yes (restarted earlier with user approval) |
| DB `supabase_db_ABEHA` | `42860ab77d51…1115`, healthy, volume `supabase_db_ABEHA` | yes |
| Kong gateway | `0abe05fce204…c582`, healthy | yes |
| Network `supabase_network_ABEHA` | `91bc3baf4912…2ada` | yes |
| Auth, REST, pg_meta | Up / healthy | — |
| `GET /auth/v1/health`, `GET /rest/v1/` via 44321 | 200, 200 | — |
| Migrations | `001,002,003,004,005` | yes |
| records / access_logs / outbox / transactions | `3 / 0 / 0 / 0` | yes |
| Existing records | 3 synthetic (mock CIDs, CBC-style placeholder refs), 0 `gcm:v1` | — |

The `medical_records_insert` RLS policy checks `uploaded_by = auth.uid()` and patient ownership
or a clinical role. It does not constrain `id`. A server-allocated record UUID is therefore
accepted at the policy level. This resolves the 5.7C "RLS acceptance of supplied id" item at
the policy level only. No insert was performed.

Container StartedAt timestamps changed (Docker restart today). IDs, volume and network are
unchanged.

## 5. Readiness for one synthetic live test

| Gate | Status |
|---|---|
| Key scope covers upload + delete | Ready (user-confirmed; documented mapping) |
| Gateway permission not needed | Ready |
| Code path (5.7C, 481/481 offline tests) | Ready |
| Local Supabase + relay | Ready |
| Emergency access disabled | Ready |
| `STORAGE_PROVIDER=pinata`, `PINATA_NETWORK=public` | **Blocked: owner must add these to an env file** (assistant does not edit `.env.local`) |
| Explicit go-ahead for one upload → download → delete | **Pending user authorization** |

Proposed single live test, once both blockers are cleared:

1. Run `next dev` (dev env precedence).
2. Sign in as a seeded synthetic patient.
3. Upload one synthetic text file (no real data).
4. Confirm the DB row has `gcm:v1;…;net=public;fid=…`, `ipfs_url` NULL, and a CID.
5. Download through `/api/records/{id}/download` and compare the bytes.
6. Delete by file ID through the adapter.
7. Re-check that the record and outbox counts changed only by the test row.
8. Decide whether to keep or soft-delete the test DB row.

Note: the ciphertext of the test file stays publicly fetchable by CID until unpinned. Copies
may persist after deletion. It is synthetic data only.

## Confirmations

No Pinata upload, gateway fetch, list or deletion. No API key or scope change. `.env.local` and
`.env.development.local` read for names and safe booleans only, not modified. No DB writes, no
migrations, no `supabase stop/start`, no Docker changes in this phase. No blockchain actions. No
commit or push.
