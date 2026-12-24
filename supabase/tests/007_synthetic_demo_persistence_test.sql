-- ============================================================
-- ABEHA — Migration 007 tests (synthetic demonstration persistence)
-- Runs inside one transaction and ROLLS BACK: no rows persist.
-- Phase 7L: uses the test-only encounter SYN-ED-905 and transaction-scoped counts, so persisted demo usage of
-- SYN-ED-005 / SYN-ALICE (from walkthroughs) no longer breaks the suite.
-- Uses the seeded synthetic accounts (looked up by their @abeha.local emails) and the real
-- `authenticated` role with JWT claims, so RLS and grants are exercised as the app would.
-- Output: one row per test with PASS/FAIL; any FAIL means the migration is not acceptable.
-- ============================================================
BEGIN;

CREATE TEMP TABLE t7_results (n INT, name TEXT, status TEXT, details TEXT);
GRANT ALL ON t7_results TO PUBLIC;
CREATE TEMP TABLE t7_ids AS
  SELECT (SELECT id FROM auth.users WHERE email = 'dave.doctor@abeha.local') AS doctor,
         (SELECT id FROM auth.users WHERE email = 'bob.doctor@abeha.local') AS doctor2,
         (SELECT id FROM auth.users WHERE email = 'alice.patient@abeha.local') AS patient,
         (SELECT id FROM auth.users WHERE email = 'admin@abeha.local') AS admin,
         (SELECT count(*) FROM access_logs) AS access_logs_before,
         (SELECT count(*) FROM blockchain_audit_outbox) AS outbox_before,
         (SELECT count(*) FROM blockchain_transactions) AS tx_before;
GRANT SELECT ON t7_ids TO PUBLIC;

CREATE OR REPLACE FUNCTION pg_temp.as_user(p_id UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
CREATE OR REPLACE FUNCTION pg_temp.expect_error(p_n INT, p_name TEXT, p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO t7_results VALUES (p_n, p_name, 'FAIL', 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO t7_results VALUES (p_n, p_name, CASE WHEN SQLERRM ~* p_pattern THEN 'PASS' ELSE 'FAIL' END, SQLERRM);
END;
$$;

-- 1-2: doctor records a review, then an override based on the returned version
SELECT pg_temp.as_user((SELECT doctor FROM t7_ids));
SET LOCAL ROLE authenticated;
DO $$
DECLARE r JSONB;
BEGIN
  r := rpc_record_synthetic_queue_decision('SYN-ED-905', 'reviewed', 0, NULL, NULL, NULL, 29.93, 'moderate');
  INSERT INTO t7_results VALUES (1, 'doctor review creates version 1', CASE WHEN (r->>'version')::int = 1 AND (r->>'reviewed')::bool THEN 'PASS' ELSE 'FAIL' END, r::text);
  r := rpc_record_synthetic_queue_decision('SYN-ED-905', 'priority_override', 1, 'immediate', 'Hypotension on clinician reassessment', NULL, 29.93, 'moderate');
  INSERT INTO t7_results VALUES (2, 'override stores priority and reason (version 2)',
    CASE WHEN r->>'clinician_priority' = 'immediate' AND (r->>'version')::int = 2 THEN 'PASS' ELSE 'FAIL' END, r::text);
END $$;
-- 3: stale version (concurrent update) is rejected, not overwritten
SELECT pg_temp.expect_error(3, 'stale version rejected as conflict',
  $q$SELECT rpc_record_synthetic_queue_decision('SYN-ED-905', 'priority_override', 1, 'standard', 'Second clinician based on old view', NULL, NULL, NULL)$q$, '^Conflict:');
-- 4-5: validation
SELECT pg_temp.expect_error(4, 'override without reason rejected',
  $q$SELECT rpc_record_synthetic_queue_decision('SYN-ED-905', 'priority_override', 2, 'urgent', NULL, NULL, NULL, NULL)$q$, '^Invalid:');
SELECT pg_temp.expect_error(5, 'non-synthetic reference rejected',
  $q$SELECT rpc_record_synthetic_queue_decision('PATIENT-123', 'reviewed', 0, NULL, NULL, NULL, NULL, NULL)$q$, '^Invalid:');
-- 6: reassessment note keeps the trail; previous priority recorded on the next override
DO $$
DECLARE r JSONB;
BEGIN
  r := rpc_record_synthetic_queue_decision('SYN-ED-905', 'reassessment_note', 2, NULL, NULL, 'Repeat vitals in 15 minutes', NULL, NULL);
  r := rpc_record_synthetic_queue_decision('SYN-ED-905', 'priority_override', 3, 'urgent', 'Improved after fluids on review', NULL, NULL, NULL);
  INSERT INTO t7_results VALUES (6, 'override trail keeps previous and new priority',
    CASE WHEN (SELECT count(*) FROM synthetic_queue_decision_events WHERE encounter_ref = 'SYN-ED-905' AND event_type = 'priority_override'
               AND previous_priority = 'immediate' AND new_priority = 'urgent') = 1
          AND (SELECT count(*) FROM synthetic_queue_decision_events WHERE encounter_ref = 'SYN-ED-905') = 4 THEN 'PASS' ELSE 'FAIL' END, NULL);
END $$;
-- 7: events are append-only
SELECT pg_temp.expect_error(7, 'decision events cannot be updated',
  $q$UPDATE synthetic_queue_decision_events SET note = 'tampered' WHERE encounter_ref = 'SYN-ED-905'$q$, 'append-only|permission denied');
-- 8: clients cannot write tables directly
SELECT pg_temp.expect_error(8, 'direct insert by authenticated client denied',
  $q$INSERT INTO synthetic_queue_encounters (encounter_ref) VALUES ('SYN-ED-099')$q$, 'permission denied');
-- 9: doctor cannot read demo events (admin only)
DO $$ BEGIN
  INSERT INTO t7_results VALUES (9, 'doctor sees 0 demo events (admin-only RLS)',
    CASE WHEN (SELECT count(*) FROM synthetic_demo_events) = 0 THEN 'PASS' ELSE 'FAIL' END, NULL);
END $$;
-- 10: OTP demonstration event allowed for doctor, invalid type rejected
DO $$ BEGIN
  PERFORM rpc_record_synthetic_demo_event('contact_verification_succeeded', 'SYN-ALICE', 'Code verified (simulated delivery)');
  INSERT INTO t7_results VALUES (10, 'doctor records an OTP demonstration event', 'PASS', NULL);
END $$;
SELECT pg_temp.expect_error(11, 'unsupported demo event type rejected',
  $q$SELECT rpc_record_synthetic_demo_event('MedicalRecordAccessed', 'SYN-ALICE', 'x')$q$, '^Invalid:');
RESET ROLE;

-- 12-13: patient is forbidden and sees nothing
SELECT pg_temp.as_user((SELECT patient FROM t7_ids));
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error(12, 'patient cannot record queue decisions',
  $q$SELECT rpc_record_synthetic_queue_decision('SYN-ED-001', 'reviewed', 0, NULL, NULL, NULL, NULL, NULL)$q$, '^Forbidden:');
DO $$ BEGIN
  INSERT INTO t7_results VALUES (13, 'patient reads 0 queue rows (RLS)',
    CASE WHEN (SELECT count(*) FROM synthetic_queue_encounters) = 0 THEN 'PASS' ELSE 'FAIL' END, NULL);
END $$;
RESET ROLE;

-- 14: unauthenticated call rejected
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error(14, 'call without a user id rejected',
  $q$SELECT rpc_record_synthetic_queue_decision('SYN-ED-001', 'reviewed', 0, NULL, NULL, NULL, NULL, NULL)$q$, '^Unauthorized:');
RESET ROLE;

-- 15: admin reads demo events; a second doctor sees the persisted decision
SELECT pg_temp.as_user((SELECT admin FROM t7_ids));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO t7_results VALUES (15, 'admin reads synthetic demo events',
    CASE WHEN (SELECT count(*) FROM synthetic_demo_events WHERE subject_ref IN ('SYN-ED-905', 'SYN-ALICE') AND created_at >= now()) = 5 THEN 'PASS' ELSE 'FAIL' END, NULL);
END $$;
RESET ROLE;
SELECT pg_temp.as_user((SELECT doctor2 FROM t7_ids));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO t7_results VALUES (16, 'another doctor sees the persisted decision',
    CASE WHEN (SELECT clinician_priority FROM synthetic_queue_encounters WHERE encounter_ref = 'SYN-ED-905') = 'urgent' THEN 'PASS' ELSE 'FAIL' END, NULL);
END $$;
RESET ROLE;

-- 17: nothing written to real audit, outbox or blockchain tables
INSERT INTO t7_results SELECT 17, 'no rows added to access_logs / outbox / blockchain_transactions',
  CASE WHEN (SELECT count(*) FROM access_logs) = access_logs_before AND (SELECT count(*) FROM blockchain_audit_outbox) = outbox_before
        AND (SELECT count(*) FROM blockchain_transactions) = tx_before THEN 'PASS' ELSE 'FAIL' END, NULL FROM t7_ids;

-- 18: the append-only trigger also blocks privileged roles (second layer behind the grants)
SELECT pg_temp.expect_error(18, 'append-only trigger blocks privileged UPDATE/DELETE',
  $q$DELETE FROM synthetic_demo_events$q$, 'append-only');

SELECT n, status, name, left(coalesce(details, ''), 120) AS details FROM t7_results ORDER BY n;
SELECT count(*) FILTER (WHERE status = 'PASS') AS passed, count(*) FILTER (WHERE status = 'FAIL') AS failed FROM t7_results;
ROLLBACK;
