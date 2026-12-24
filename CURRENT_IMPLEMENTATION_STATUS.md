# ABEHA — Current Implementation Status

**Updated:** 2026-12-24 · **Branch:** `dev/besu-phase2-verification`
**Completed:** through Phase 7L (final integration and security validation), plus the Phase 7M.2 database foundation (migration 010)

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
| SQL suites on the local database with 010 applied (rolled back) | 007: 18 · 008: 37 · 009: 57 · 010 lifecycle: 43 · integration harness: 50 · migration 010: 336. No failures. |
| Multi-connection OTP and authorization races (disposable copy with 010) | Exactly one success in every race |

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

- Local: migrations `001`–`010` applied. Hosted Supabase was not changed.
- `010_emergency_dual_pathway_foundation.sql` was approved (G-3, G-4) and applied on 2026-12-24. It adds tables, constraints and
  validators only: it enables nothing, and no application code uses it yet. See `docs/PHASE_7M_2_DRY_RUN_REPORT.md`.
- 010 is now fixed history. Correct it with a new migration (`011_…`), never by editing it.
- Do not run `supabase db reset` on the local database: it erases local data.

## Open items

1. Later 7M phases: request, consent and read paths built on 010, gated by G-TX, G-PG17, G-SC and G-AR.
2. Requirements before any real use: section 12 of the Phase 7L report.
