-- ============================================================
-- ABEHA — Migration 008 tests (break-glass v1 authorization). Single transaction, ROLLED BACK.
-- Temporary synthetic test actors are created INSIDE the transaction (same pattern as
-- database_integration_test.sql) and disappear on rollback; no persistent account or role is changed.
-- Server-side calls are simulated with the service_role JWT claim, as the Next.js routes do.
-- ============================================================
BEGIN;

CREATE TEMP TABLE t8 (n INT, name TEXT, status TEXT, details TEXT);
GRANT ALL ON t8 TO PUBLIC;
CREATE OR REPLACE FUNCTION pg_temp.ok(p_n INT, p_name TEXT, p_pass BOOLEAN, p_details TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO t8 VALUES (p_n, p_name, CASE WHEN p_pass THEN 'PASS' ELSE 'FAIL' END, p_details);
$$;
CREATE OR REPLACE FUNCTION pg_temp.expect_error(p_n INT, p_name TEXT, p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO t8 VALUES (p_n, p_name, 'FAIL', 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO t8 VALUES (p_n, p_name, CASE WHEN SQLERRM ~* p_pattern THEN 'PASS' ELSE 'FAIL' END, SQLERRM);
END;
$$;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

CREATE TEMP TABLE ids AS SELECT
  '33333333-3333-4333-a333-000000000001'::uuid AS alice,
  (SELECT id FROM patients WHERE full_name LIKE 'Riya Evidence%') AS riya,
  '11111111-1111-4111-a111-000000000001'::uuid AS hospital_a,
  '44444444-4444-4444-a444-000000000001'::uuid AS lab_record,
  '44444444-4444-4444-a444-000000000002'::uuid AS radiology_record,
  (SELECT id FROM auth.users WHERE email = 'dave.doctor@abeha.local') AS doctor,
  (SELECT id FROM auth.users WHERE email = 'admin@abeha.local') AS admin,
  'e7000000-0000-4000-a000-000000000001'::uuid AS er1,        -- authorized emergency actor (temporary)
  'e7000000-0000-4000-a000-000000000002'::uuid AS er2,        -- second authorized actor (temporary)
  'e7000000-0000-4000-a000-000000000003'::uuid AS er_noperm,  -- emergency role, no permission (temporary)
  'e7000000-0000-4000-a000-000000000004'::uuid AS er_disabled,-- emergency role, disabled permission (temporary)
  (SELECT count(*) FROM access_logs) AS logs0, (SELECT count(*) FROM blockchain_audit_outbox) AS outbox0,
  (SELECT count(*) FROM blockchain_transactions) AS tx0;
GRANT SELECT ON ids TO PUBLIC;

INSERT INTO auth.users (id, email) SELECT er1, 'er1.phase7j@test.invalid' FROM ids UNION ALL SELECT er2, 'er2.phase7j@test.invalid' FROM ids
  UNION ALL SELECT er_noperm, 'er3.phase7j@test.invalid' FROM ids UNION ALL SELECT er_disabled, 'er4.phase7j@test.invalid' FROM ids;
INSERT INTO users_profile (user_id, email, role, full_name)
  SELECT er1, 'er1.phase7j@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER Test 1' FROM ids UNION ALL
  SELECT er2, 'er2.phase7j@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER Test 2' FROM ids UNION ALL
  SELECT er_noperm, 'er3.phase7j@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER Test 3' FROM ids UNION ALL
  SELECT er_disabled, 'er4.phase7j@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER Test 4' FROM ids;
INSERT INTO emergency_actor_permissions (user_id, hospital_id, active, granted_by)
  SELECT er1, hospital_a, TRUE, admin FROM ids UNION ALL SELECT er2, hospital_a, TRUE, admin FROM ids
  UNION ALL SELECT er_disabled, hospital_a, FALSE, admin FROM ids;

CREATE OR REPLACE FUNCTION pg_temp.req(p_actor UUID, p_patient UUID, p_code TEXT, p_just TEXT, p_scope record_type[], p_path TEXT,
  p_basis TEXT, p_contact BOOLEAN DEFAULT FALSE) RETURNS JSONB LANGUAGE sql AS $$
  SELECT rpc_emergency_v2_create_request(p_actor, p_patient, p_code, p_just, p_scope, p_path, p_basis, p_contact);
$$;
CREATE TEMP TABLE st (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON st TO PUBLIC;

DO $$
DECLARE i ids%ROWTYPE; r JSONB; j TEXT := 'Unconscious road traffic arrival; allergy and history needed now';
BEGIN
  SELECT * INTO i FROM ids;
  -- Actor authentication / role
  r := pg_temp.req(i.doctor, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(1, 'ordinary doctor without emergency permission denied', r->>'reason' = 'actor_not_authorized_emergency_personnel', r::text);
  r := pg_temp.req(i.admin, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(2, 'admin cannot impersonate emergency personnel', r->>'status' = 'denied', r::text);
  r := pg_temp.req(i.er_noperm, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(3, 'emergency role without explicit permission denied', r->>'reason' = 'actor_not_authorized_emergency_personnel', r::text);
  r := pg_temp.req(i.er_disabled, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(4, 'disabled actor permission denied', r->>'status' = 'denied', r::text);
  -- Request validation
  r := pg_temp.req(i.er1, i.alice, NULL, j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(5, 'missing emergency reason code denied', r->>'reason' = 'missing_or_invalid_reason_code', r::text);
  r := pg_temp.req(i.er1, i.alice, 'major_trauma', 'urgent', '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(6, 'missing/short justification denied', r->>'reason' = 'missing_or_insufficient_justification', r::text);
  r := pg_temp.req(i.er1, i.alice, 'major_trauma', j, '{lab_report,radiology,prescription,discharge_summary}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(7, 'over-broad scope (more than 3 types) denied', r->>'reason' = 'invalid_scope', r::text);
  r := pg_temp.req(i.er1, i.alice, 'major_trauma', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match', FALSE);
  PERFORM pg_temp.ok(8, 'contact pathway without verified contact denied', r->>'reason' = 'contact_not_verified', r::text);
  r := pg_temp.req(i.er1, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', NULL);
  PERFORM pg_temp.ok(9, 'unconfirmed identity denied', r->>'reason' = 'identity_not_confirmed', r::text);
  r := pg_temp.req(i.er1, '99999999-9999-4999-a999-999999999999', 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(10, 'tampered / unknown patient id denied', r->>'reason' = 'patient_not_identified', r::text);
  PERFORM pg_temp.ok(11, 'all 10 denials persisted as request_denied audit rows',
    (SELECT count(*) FROM emergency_access_audit WHERE event_type = 'request_denied' AND outcome = 'denied' AND created_at >= now()) = 10, NULL);
  -- Valid request is only pending
  r := pg_temp.req(i.er1, i.alice, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('a', (r->>'request_id')::uuid);
  PERFORM pg_temp.ok(12, 'valid request is pending, not approved', r->>'status' = 'pending'
    AND (SELECT status::text FROM emergency_requests WHERE id = (r->>'request_id')::uuid) = 'pending'
    AND (SELECT identity_confirmed_by FROM emergency_requests WHERE id = (r->>'request_id')::uuid) = i.er1, r::text);
  -- Authorization
  r := rpc_emergency_v2_authorize(i.er1, (SELECT v FROM st WHERE k = 'a'), FALSE);
  PERFORM pg_temp.ok(13, 'feature flag off: authorization denied and request rejected', r->>'reason' = 'emergency_access_disabled'
    AND (SELECT status::text FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'a')) = 'rejected', r::text);
  r := pg_temp.req(i.er1, i.alice, 'unconscious_or_unresponsive', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('b', (r->>'request_id')::uuid);
  r := rpc_emergency_v2_authorize(i.er2, (SELECT v FROM st WHERE k = 'b'), TRUE);
  PERFORM pg_temp.ok(14, 'another actor cannot authorize someone else''s request', r->>'reason' = 'actor_is_not_requester', r::text);
  r := pg_temp.req(i.er1, i.alice, 'unconscious_or_unresponsive', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('c', (r->>'request_id')::uuid);
  r := rpc_emergency_v2_authorize(i.er1, (SELECT v FROM st WHERE k = 'c'), TRUE);
  PERFORM pg_temp.ok(15, 'valid break-glass grant: active, <=60 min, review required, break_glass_invoked audited',
    r->>'status' = 'granted' AND (SELECT expires_at <= now() + interval '60 minutes' AND post_event_review_required FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'c'))
    AND EXISTS (SELECT 1 FROM emergency_access_audit WHERE emergency_request_id = (SELECT v FROM st WHERE k = 'c') AND event_type = 'break_glass_invoked'), r::text);
  r := rpc_emergency_v2_authorize(i.er1, (SELECT v FROM st WHERE k = 'c'), TRUE);
  PERFORM pg_temp.ok(16, 'replayed authorization denied (not pending)', r->>'reason' = 'request_not_pending', r::text);
  -- Record access
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'c'), i.lab_record, TRUE);
  PERFORM pg_temp.ok(17, 'in-scope record access granted; record metadata excludes cid/key', r->>'status' = 'granted'
    AND NOT (r->'record' ? 'ipfs_cid') AND NOT (r->'record' ? 'encryption_key_ref'), left(r::text, 200));
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'c'), i.radiology_record, TRUE);
  PERFORM pg_temp.ok(18, 'out-of-scope record denied', r->>'reason' = 'record_out_of_scope', r::text);
  r := rpc_emergency_v2_access_record(i.er2, (SELECT v FROM st WHERE k = 'c'), i.lab_record, TRUE);
  PERFORM pg_temp.ok(19, 'grant cannot be used by another actor', r->>'reason' = 'actor_is_not_grant_holder', r::text);
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'c'), i.lab_record, FALSE);
  PERFORM pg_temp.ok(20, 'feature flag off blocks record access even with a grant', r->>'reason' = 'emergency_access_disabled', r::text);
  UPDATE emergency_actor_permissions SET active = FALSE WHERE user_id = i.er1;
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'c'), i.lab_record, TRUE);
  PERFORM pg_temp.ok(21, 'permission withdrawn mid-grant blocks access', r->>'reason' = 'actor_permission_no_longer_valid', r::text);
  UPDATE emergency_actor_permissions SET active = TRUE WHERE user_id = i.er1;
  IF i.riya IS NOT NULL THEN
    r := pg_temp.req(i.er1, i.riya, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
    INSERT INTO st VALUES ('d', (r->>'request_id')::uuid);
    PERFORM rpc_emergency_v2_authorize(i.er1, (SELECT v FROM st WHERE k = 'd'), TRUE);
    r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'd'), i.lab_record, TRUE);
    PERFORM pg_temp.ok(22, 'record of a different patient denied', r->>'reason' = 'record_not_for_this_patient', r::text);
  ELSE
    PERFORM pg_temp.ok(22, 'record of a different patient denied (second patient missing)', FALSE, 'no second patient');
  END IF;
  -- Revocation
  r := rpc_emergency_v2_revoke(i.doctor, (SELECT v FROM st WHERE k = 'c'), 'Not my patient, revoking');
  PERFORM pg_temp.ok(23, 'unrelated doctor cannot revoke', r->>'reason' = 'not_holder_or_admin', r::text);
  r := rpc_emergency_v2_revoke(i.er1, (SELECT v FROM st WHERE k = 'c'), 'Patient regained consciousness and consented');
  PERFORM pg_temp.ok(24, 'holder revokes: closed_at, closed_by and reason recorded', r->>'status' = 'revoked'
    AND (SELECT closed_by = i.er1 AND closed_at IS NOT NULL AND closure_reason LIKE 'Patient regained%' FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'c')), r::text);
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'c'), i.lab_record, TRUE);
  PERFORM pg_temp.ok(25, 'access after revocation denied', r->>'reason' = 'grant_revoked', r::text);
  -- Expiry
  r := pg_temp.req(i.er1, i.alice, 'altered_mental_status', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('e', (r->>'request_id')::uuid);
  PERFORM rpc_emergency_v2_authorize(i.er1, (SELECT v FROM st WHERE k = 'e'), TRUE);
  UPDATE emergency_requests SET expires_at = now() - interval '1 second' WHERE id = (SELECT v FROM st WHERE k = 'e');
  r := rpc_emergency_v2_access_record(i.er1, (SELECT v FROM st WHERE k = 'e'), i.lab_record, TRUE);
  PERFORM pg_temp.ok(26, 'access after expiry denied (no silent extension)', r->>'reason' = 'grant_not_active_or_expired', r::text);
  r := rpc_emergency_v2_expire_sweep(50);
  PERFORM pg_temp.ok(27, 'expiry sweep marks grant expired and audits grant_expired', (r->>'expired')::int >= 1
    AND (SELECT status::text FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'e')) = 'expired'
    AND EXISTS (SELECT 1 FROM emergency_access_audit WHERE emergency_request_id = (SELECT v FROM st WHERE k = 'e') AND event_type = 'grant_expired'), r::text);
  -- OTP audit events
  PERFORM rpc_emergency_v2_record_otp_event(i.doctor, i.alice, 'contact_otp_verified');
  PERFORM pg_temp.ok(28, 'contact OTP event audited as non-authorization', EXISTS (SELECT 1 FROM emergency_access_audit
    WHERE event_type = 'contact_otp_verified' AND detail LIKE '%not consent or authorization%'), NULL);
END $$;

SELECT pg_temp.expect_error(29, 'unsupported OTP audit event rejected',
  $q$SELECT rpc_emergency_v2_record_otp_event((SELECT doctor FROM ids), (SELECT alice FROM ids), 'authorization_granted')$q$, '^Invalid:');
SELECT pg_temp.expect_error(30, 'audit rows are append-only (even for privileged roles)',
  $q$UPDATE emergency_access_audit SET detail = 'tampered'$q$, 'append-only');
INSERT INTO t8 SELECT 31, 'record access wrote access_logs + a PENDING outbox job; no blockchain transaction',
  CASE WHEN (SELECT count(*) FROM access_logs) = logs0 + 1 AND (SELECT count(*) FROM blockchain_audit_outbox) > outbox0
        AND (SELECT count(*) FROM blockchain_transactions) = tx0
        AND NOT EXISTS (SELECT 1 FROM blockchain_audit_outbox WHERE status = 'confirmed' AND created_at >= now() - interval '1 minute')
  THEN 'PASS' ELSE 'FAIL' END, NULL FROM ids;
INSERT INTO t8 SELECT 32, 'audit detail never contains a 6-digit code or key material',
  CASE WHEN NOT EXISTS (SELECT 1 FROM emergency_access_audit WHERE detail ~ '\m[0-9]{6}\M' OR detail ~* 'key|secret|cid') THEN 'PASS' ELSE 'FAIL' END, NULL;

-- Browser-session (authenticated) restrictions and RLS
SELECT set_config('request.jwt.claims', json_build_object('sub', (SELECT doctor FROM ids), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error(33, 'authenticated client cannot call v2 RPCs directly',
  $q$SELECT rpc_emergency_v2_create_request('00000000-0000-0000-0000-000000000000', NULL, NULL, NULL, NULL, NULL, NULL, FALSE)$q$, 'permission denied');
SELECT pg_temp.expect_error(34, 'authenticated client can no longer call the 004 request RPC directly',
  $q$SELECT rpc_request_emergency_access('33333333-3333-4333-a333-000000000001', '11111111-1111-4111-a111-000000000001', 'x', NULL, 1, NULL, NULL)$q$, 'permission denied');
SELECT pg_temp.expect_error(35, 'authenticated client cannot write emergency audit directly',
  $q$INSERT INTO emergency_access_audit (event_type, outcome, detail) VALUES ('authorization_granted', 'success', 'forged')$q$, 'permission denied');
DO $$ BEGIN
  PERFORM pg_temp.ok(36, 'doctor sees only own audit rows (RLS)', NOT EXISTS (SELECT 1 FROM emergency_access_audit
    WHERE actor_id IS DISTINCT FROM (SELECT doctor FROM ids)), NULL);
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', (SELECT admin FROM ids), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(37, 'admin reads all emergency audit rows (RLS)', (SELECT count(*) FROM emergency_access_audit) >= 20, NULL);
END $$;
RESET ROLE;

SELECT n, status, name, left(coalesce(details, ''), 110) AS details FROM t8 ORDER BY n;
SELECT count(*) FILTER (WHERE status = 'PASS') AS passed, count(*) FILTER (WHERE status = 'FAIL') AS failed FROM t8;
ROLLBACK;
