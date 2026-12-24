# ABEHA — Current Implementation Status

**Updated:** 2026-12-24 · **Branch:** `dev/besu-phase2-verification`
**Completed:** through Phase 7L (final integration and security validation)
**In review:** Phase 7M.2, migration 010 (drafted and dry-run; not approved, not applied)

ABEHA is an academic prototype that uses synthetic data only. It is not clinically validated or certified, and it has no
real ABDM, ABHA, SMS or government integration.

## Verification (run on 2026-12-24)

| Check | Result |
|---|---|
| `npm test` (local Supabase running) | 809 / 809, 39 suites |
| `npm run type-check` | 0 errors |
| `npm run lint` | 0 errors, 3 warnings |
| `npm run build` | Pass |
| `npx hardhat test` | 21 / 21 |
| `ai-service` pytest | 243 / 243 |
| SQL suites on a disposable copy with 010 applied | 007: 18 · 008: 37 · 009: 57 · 010 lifecycle: 43 · integration harness: 50 · migration 010: 336. No failures. |
| Multi-connection OTP and authorization races (same copy) | Exactly one success in every race |

The live Besu network, Pinata and the browser walkthrough were not re-tested on this date. Latest evidence:
`BLOCKCHAIN_PHASE2_REVERIFICATION_2026-10-28.md` and `docs/PHASE_7L_FINAL_INTEGRATION_REPORT.md`.

`supabase-auth-flow` and `outbox-postgres-persistence` need local Supabase on `127.0.0.1:44321`. Without it, 14 tests fail.

## Status by area

| Area | Status |
|---|---|
| Auth, roles, consent, records | Implemented: Supabase Auth, middleware and page role checks, RLS and atomic RPCs |
| Encryption and storage | Implemented: AES-256-GCM envelopes on IPFS through Pinata; raw files never go on-chain |
| Audit | Implemented: PostgreSQL is authoritative; an outbox relays opaque hashes to a local four-validator Besu QBFT network |
| AI decision support | Implemented with synthetic fixtures: identity ranking, risk, queue, history highlights. MedGemma is disabled. |
| Emergency access | Implemented and tested, but **disabled** (`ENABLE_EMERGENCY_ACCESS=false`). OTP delivery is simulated; no SMS is sent. |

## Database

- Local: migrations `001`–`009` applied.
- `010_emergency_dual_pathway_foundation.sql`: draft. It enables nothing and no application code uses it. It needs owner
  approval of the exact SQL (G-3) and separate approval to apply it (G-4).
- `supabase db reset`, `db push` and `migration up` pick up every file in `supabase/migrations/`, including an unapproved
  draft. Do not run them while 010 is awaiting approval; a reset also erases local data.

## Open items

1. Decide on G-3 and G-4 for migration 010 (`docs/PHASE_7M_2_MIGRATION_BLUEPRINT.md`).
2. Later 7M phases: request, consent and read paths built on 010, gated by G-TX, G-PG17, G-SC and G-AR.
3. Requirements before any real use: section 12 of the Phase 7L report.
