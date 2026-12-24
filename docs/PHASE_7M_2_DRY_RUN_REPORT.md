# Phase 7M.2 — Migration 010 dry run and local apply (2026-12-24)

**Result: pass.** Run on a disposable copy, following blueprint §9.4. The owner then approved G-3 and G-4, and
010 was applied to the local application database the same day (see "Local apply").

| File | SHA-256 (working copy) |
|---|---|
| `supabase/migrations/010_emergency_dual_pathway_foundation.sql` | `8ad05c3adea110e324b1306cf158e07fcb646ca48746a6d77941d95ce20047b3` |
| `supabase/tests/mig010_dual_pathway_foundation_test.sql` | `99a96581ec9b9031ab2d7fa53c74b9b0b8ce5223840a54e9cb9e7924e4892097` |

## Results

- 010 applied cleanly in one transaction, with its history row. The migration file was not changed.
- A second apply is refused by the migration's own guard.
- SQL suites with 010 applied: 007 18/18, 008 37/37, 009 57/57, 010 lifecycle 43/43, integration harness 50/50, migration 010 336/336.
- Legacy oracle: 2,880 combinations compared, 0 mismatches.
- Concurrency harness: exactly one success in every race.
- Back-out rehearsal: the new tables were confirmed empty and dropped inside a rolled-back transaction; legacy rows were kept.
  Reversing the new columns, constraints and functions was not rehearsed.

Evidence: `docs/evidence/test-results/phase7m2-dryrun-*.txt`.

## Local apply

- File hashes matched the dry run, a full backup was taken, and 010 and its history row were applied in one transaction.
  History is now `001…010`.
- All six SQL suites passed again on the application database (541 checks, rolled back) and left no trace.
- Every original column value in the 26 existing public tables matched the backup. The new tables are empty.
- 4 `emergency_contacts` policies unchanged; the 004 RPCs are still not executable by `authenticated`.
- Jest 809 / 809 afterwards. Evidence: `docs/evidence/test-results/phase7m2-applied-*.txt`.

## Test corrections

1. **Migration 010 suite, legacy oracle:** used an invalid array of arrays. It now iterates over rows.
2. **Migration 010 suite, direct `service_role` insert:** PL/pgSQL checks EXECUTE once per transaction for a cached expression,
   and earlier owner inserts had already run the trigger. The test now runs `DISCARD PLANS` first. With `service_role` as
   the first caller in a transaction, the insert is refused without that step.
3. **Suites 009 (#3, #12) and 010 lifecycle (L1):** compared against fixed totals and failed, before 010 was applied, because a
   demo emergency account and grant were saved on 2026-11-18. They are now scoped to the suites' own accounts.

## Safety

The copy had a unique name and marker, and was dropped only after its name, oid and marker matched. Table contents,
policies, constraints and functions in the application database were identical before and after the dry run. No Docker volume,
hosted Supabase, Pinata or Besu operation was performed, and `ENABLE_EMERGENCY_ACCESS` stays `false`.
Not covered: the RPC-level and server tests that the suite header lists as out of scope, TT-1 and TT-5.
