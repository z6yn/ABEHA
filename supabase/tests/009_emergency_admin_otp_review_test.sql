-- ============================================================
-- ABEHA — Migration 009 tests (admin permissions, persistent OTP, v3 record access, post-event review).
-- One transaction, ROLLED BACK. Temporary synthetic test actors are created inside the transaction (pattern of
-- database_integration_test.sql); no persistent account, role or permission remains.
-- ============================================================
BEGIN;
CREATE TEMP TABLE t9 (n INT, name TEXT, status TEXT, details TEXT);
GRANT ALL ON t9 TO PUBLIC;
CREATE OR REPLACE FUNCTION pg_temp.ok(p_n INT, p_name TEXT, p_pass BOOLEAN, p_details TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO t9 VALUES (p_n, p_name, CASE WHEN p_pass THEN 'PASS' ELSE 'FAIL' END, p_details);
$$;
CREATE OR REPLACE FUNCTION pg_temp.err(p_n INT, p_name TEXT, p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO t9 VALUES (p_n, p_name, 'FAIL', 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO t9 VALUES (p_n, p_name, CASE WHEN SQLERRM ~* p_pattern THEN 'PASS' ELSE 'FAIL' END, SQLERRM);
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.h(p TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
CREATE OR REPLACE FUNCTION pg_temp.as_server() RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;

CREATE TEMP TABLE ids AS SELECT
  '33333333-3333-4333-a333-000000000001'::uuid AS alice, (SELECT id FROM patients WHERE full_name LIKE 'Riya Evidence%') AS riya,
  '11111111-1111-4111-a111-000000000001'::uuid AS hosp_a, '11111111-1111-4111-a111-000000000002'::uuid AS hosp_b,
  '44444444-4444-4444-a444-000000000001'::uuid AS lab, '44444444-4444-4444-a444-000000000002'::uuid AS radiology,
  (SELECT id FROM auth.users WHERE email = 'admin@abeha.local') AS admin,
  (SELECT id FROM auth.users WHERE email = 'dave.doctor@abeha.local') AS doctor,
  (SELECT id FROM auth.users WHERE email = 'carol.supervisor@abeha.local') AS staff_a,
  'e9000000-0000-4000-a000-000000000001'::uuid AS er1, 'e9000000-0000-4000-a000-000000000002'::uuid AS er2,
  'e9000000-0000-4000-a000-000000000003'::uuid AS admin_b,
  (SELECT count(*) FROM blockchain_transactions) AS tx0, (SELECT count(*) FROM consents) AS consents0;
GRANT SELECT ON ids TO PUBLIC;
INSERT INTO auth.users (id, email) SELECT er1, 'er1.p7k@test.invalid' FROM ids UNION ALL SELECT er2, 'er2.p7k@test.invalid' FROM ids
  UNION ALL SELECT admin_b, 'adminb.p7k@test.invalid' FROM ids;
INSERT INTO users_profile (user_id, email, role, full_name)
  SELECT er1, 'er1.p7k@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER 7K-1' FROM ids UNION ALL
  SELECT er2, 'er2.p7k@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER 7K-2' FROM ids UNION ALL
  SELECT admin_b, 'adminb.p7k@test.invalid', 'admin'::user_role, 'Synthetic Admin B (Hospital B staff)' FROM ids;
INSERT INTO hospital_staff (user_id, hospital_id) SELECT admin_b, hosp_b FROM ids;  -- facility-affiliated admin
CREATE TEMP TABLE st (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON st TO PUBLIC;

-- ---------- Admin permission management (browser role, identity from auth.uid()) ----------
SELECT pg_temp.as_user((SELECT doctor FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(1, 'non-admin cannot list emergency personnel', $q$SELECT * FROM rpc_admin_list_emergency_personnel()$q$, '^Forbidden');
SELECT pg_temp.err(2, 'non-admin cannot grant', $q$SELECT rpc_admin_grant_emergency_permission((SELECT er1 FROM ids), (SELECT hosp_a FROM ids), true, true, 'Grant by a doctor attempt')$q$, '^Forbidden');
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(3, 'admin lists ONLY existing emergency_personnel accounts', (SELECT count(*) FROM rpc_admin_list_emergency_personnel()) = (SELECT count(*) FROM users_profile WHERE role = 'emergency_personnel')
    AND (SELECT count(*) FROM rpc_admin_list_emergency_personnel() WHERE user_id IN ((SELECT er1 FROM ids), (SELECT er2 FROM ids))) = 2
    AND NOT EXISTS (SELECT 1 FROM rpc_admin_list_emergency_personnel() WHERE user_id = (SELECT doctor FROM ids)), NULL);
END $$;
SELECT pg_temp.err(4, 'non-emergency account cannot be granted', $q$SELECT rpc_admin_grant_emergency_permission((SELECT doctor FROM ids), (SELECT hosp_a FROM ids), true, false, 'Promote doctor attempt')$q$, '^Invalid: only existing emergency_personnel');
SELECT pg_temp.err(5, 'self-grant rejected', $q$SELECT rpc_admin_grant_emergency_permission((SELECT admin FROM ids), (SELECT hosp_a FROM ids), true, true, 'Self grant attempt here')$q$, 'themselves');
SELECT pg_temp.err(6, 'grant reason required', $q$SELECT rpc_admin_grant_emergency_permission((SELECT er1 FROM ids), (SELECT hosp_a FROM ids), true, true, 'short')$q$, 'reason');
SELECT pg_temp.err(7, 'grant needs at least one pathway', $q$SELECT rpc_admin_grant_emergency_permission((SELECT er1 FROM ids), (SELECT hosp_a FROM ids), false, false, 'No pathway selected here')$q$, 'pathway');
DO $$ BEGIN
  PERFORM rpc_admin_grant_emergency_permission((SELECT er1 FROM ids), (SELECT hosp_a FROM ids), true, true, 'Trauma team lead, Hospital A');
  PERFORM rpc_admin_grant_emergency_permission((SELECT er2 FROM ids), (SELECT hosp_a FROM ids), true, false, 'Contact pathway only, Hospital A');
  PERFORM pg_temp.ok(8, 'admin grants hospital-specific permissions with explicit pathways',
    (SELECT allow_break_glass FROM emergency_actor_permissions WHERE user_id = (SELECT er1 FROM ids))
    AND NOT (SELECT allow_break_glass FROM emergency_actor_permissions WHERE user_id = (SELECT er2 FROM ids)), NULL);
END $$;
SELECT pg_temp.err(9, 'cross-hospital change of an active permission rejected', $q$SELECT rpc_admin_grant_emergency_permission((SELECT er1 FROM ids), (SELECT hosp_b FROM ids), true, true, 'Move to Hospital B attempt')$q$, 'another hospital');
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin_b FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(10, 'facility-affiliated admin cannot revoke another hospital''s permission', $q$SELECT rpc_admin_revoke_emergency_permission((SELECT er1 FROM ids), 'Hospital B admin revoking A')$q$, 'not authorized for this hospital');
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(11, 'revoke reason required', $q$SELECT rpc_admin_revoke_emergency_permission((SELECT er2 FROM ids), 'no')$q$, 'reason');
DO $$ BEGIN
  PERFORM pg_temp.ok(12, 'permission history persisted (2 grants) and readable by admin', (SELECT count(*) FROM emergency_permission_events WHERE action = 'grant'
    AND target_user_id IN ((SELECT er1 FROM ids), (SELECT er2 FROM ids))) = 2, NULL);
END $$;
SELECT pg_temp.err(13, 'browser session cannot write permissions directly', $q$UPDATE emergency_actor_permissions SET allow_break_glass = true$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.err(14, 'permission history is append-only (even privileged)', $q$DELETE FROM emergency_permission_events$q$, 'Append-only');

-- ---------- Emergency personnel requests (server entry point) ----------
SELECT pg_temp.as_server();
DO $$
DECLARE i ids%ROWTYPE; r JSONB; j TEXT := 'Unconscious road traffic arrival; allergy and history needed now';
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_create_request(i.doctor, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(15, 'actor without permission denied', r->>'reason' = 'actor_not_permitted_for_pathway', r::text);
  r := rpc_emergency_v3_create_request(i.er2, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(16, 'break-glass NOT inferred from role: contact-only actor denied break-glass', r->>'reason' = 'actor_not_permitted_for_pathway', r::text);
  r := rpc_emergency_v3_create_request(i.er1, i.alice, i.hosp_b, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(17, 'wrong hospital denied', r->>'reason' = 'hospital_not_covered_by_permission', r::text);
  r := rpc_emergency_v3_create_request(i.er1, '99999999-9999-4999-a999-999999999999', i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(18, 'patient id tampering denied', r->>'reason' = 'patient_not_identified', r::text);
  r := rpc_emergency_v3_create_request(i.er1, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('bg', (r->>'request_id')::uuid);
  PERFORM pg_temp.ok(19, 'correct hospital permission accepted (pending, v2 policy)', r->>'status' = 'pending'
    AND (SELECT policy_version FROM emergency_requests WHERE id = (r->>'request_id')::uuid) = 'break-glass-v2', r::text);
  r := rpc_emergency_v3_create_request(i.er2, i.alice, i.hosp_a, 'unable_to_communicate', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv', (r->>'request_id')::uuid);
  PERFORM pg_temp.ok(20, 'contact-pathway request created without OTP verification yet', r->>'status' = 'pending'
    AND (SELECT contact_verified_at FROM emergency_requests WHERE id = (r->>'request_id')::uuid) IS NULL, r::text);
END $$;

-- ---------- Persistent OTP ----------
DO $$
DECLARE i ids%ROWTYPE; r JSONB; cv UUID := (SELECT v FROM st WHERE k = 'cv'); s TEXT := pg_temp.h('session-er2'); good TEXT := pg_temp.h('ch1:code');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_otp_create_challenge(i.er2, 'c0000000-0000-4000-a000-000000000001', s, i.alice, cv, good);
  PERFORM pg_temp.ok(21, 'challenge bound to request stores only a digest', r->>'status' = 'created'
    AND (SELECT code_hmac FROM emergency_otp_challenges WHERE id = 'c0000000-0000-4000-a000-000000000001') ~ '^[0-9a-f]{64}$', r::text);
  r := rpc_otp_verify(i.er1, 'c0000000-0000-4000-a000-000000000001', s, i.alice, good, pg_temp.h('rcpt-x'));
  PERFORM pg_temp.ok(22, 'wrong actor (session theft) → not_found, attempt not consumed', r->>'status' = 'not_found'
    AND (SELECT attempts FROM emergency_otp_challenges WHERE id = 'c0000000-0000-4000-a000-000000000001') = 0, r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000001', pg_temp.h('other-session'), i.alice, good, pg_temp.h('rcpt-x'));
  PERFORM pg_temp.ok(23, 'wrong session → not_found', r->>'status' = 'not_found', r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000001', s, i.riya, good, pg_temp.h('rcpt-x'));
  PERFORM pg_temp.ok(24, 'wrong patient → not_found', r->>'status' = 'not_found', r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000001', s, i.alice, pg_temp.h('wrong'), pg_temp.h('rcpt-x'));
  PERFORM pg_temp.ok(25, 'wrong code → invalid_code, 4 remaining, persisted', r->>'status' = 'invalid_code' AND (r->>'attempts_remaining')::int = 4
    AND (SELECT attempts FROM emergency_otp_challenges WHERE id = 'c0000000-0000-4000-a000-000000000001') = 1, r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000001', s, i.alice, good, pg_temp.h('rcpt-good'));
  PERFORM pg_temp.ok(26, 'correct code → verified; receipt stored as digest, 2-minute life', r->>'status' = 'verified'
    AND (SELECT expires_at <= now() + interval '121 seconds' FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('rcpt-good')), r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000001', s, i.alice, good, pg_temp.h('rcpt-again'));
  PERFORM pg_temp.ok(27, 'second/concurrent verification of a verified challenge rejected', r->>'status' = 'not_found', r::text);
  -- five-attempt lock (persisted across calls = across restarts)
  PERFORM rpc_otp_create_challenge(i.er2, 'c0000000-0000-4000-a000-000000000002', s, i.alice, NULL, good);
  FOR n IN 1..4 LOOP PERFORM rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000002', s, i.alice, pg_temp.h('bad'), pg_temp.h('r' || n)); END LOOP;
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000002', s, i.alice, pg_temp.h('bad'), pg_temp.h('r5'));
  PERFORM pg_temp.ok(28, 'fifth wrong code locks the challenge', r->>'status' = 'locked', r::text);
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000002', s, i.alice, good, pg_temp.h('r6'));
  PERFORM pg_temp.ok(29, 'locked challenge rejects even the right code', r->>'status' = 'not_found', r::text);
  -- expiry
  PERFORM rpc_otp_create_challenge(i.er2, 'c0000000-0000-4000-a000-000000000003', s, i.alice, NULL, good);
  UPDATE emergency_otp_challenges SET expires_at = now() - interval '1 second' WHERE id = 'c0000000-0000-4000-a000-000000000003';
  r := rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000003', s, i.alice, good, pg_temp.h('r7'));
  PERFORM pg_temp.ok(30, 'expired challenge rejected', r->>'status' = 'expired', r::text);
  -- receipt consumption
  PERFORM pg_temp.ok(31, 'receipt not consumable by another actor', NOT rpc_otp_consume_receipt(i.er1, pg_temp.h('rcpt-good'), s, i.alice, cv, 'authorize_contact_pathway'), NULL);
  PERFORM pg_temp.ok(32, 'receipt not consumable for another request', NOT rpc_otp_consume_receipt(i.er2, pg_temp.h('rcpt-good'), s, i.alice, NULL, 'synthetic_simulation'), NULL);
  PERFORM pg_temp.ok(33, 'no plaintext code or receipt anywhere in OTP tables',
    NOT EXISTS (SELECT 1 FROM emergency_otp_challenges WHERE code_hmac !~ '^[0-9a-f]{64}$')
    AND NOT EXISTS (SELECT 1 FROM emergency_otp_receipts WHERE receipt_hash !~ '^[0-9a-f]{64}$'), NULL);
END $$;

-- ---------- Authorization ----------
DO $$
DECLARE i ids%ROWTYPE; r JSONB; s TEXT := pg_temp.h('session-er2');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_authorize(i.er2, (SELECT v FROM st WHERE k = 'cv'), TRUE, NULL, s);
  PERFORM pg_temp.ok(34, 'contact pathway without receipt denied (OTP alone never authorizes; request rejected)', r->>'reason' = 'contact_not_verified', r::text);
  r := rpc_emergency_v3_create_request(i.er2, i.alice, i.hosp_a, 'unable_to_communicate', 'Unconscious road traffic arrival; allergy and history needed now', '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv2', (r->>'request_id')::uuid);
  PERFORM rpc_otp_create_challenge(i.er2, 'c0000000-0000-4000-a000-000000000004', s, i.alice, (SELECT v FROM st WHERE k = 'cv2'), pg_temp.h('ch4:code'));
  PERFORM rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000004', s, i.alice, pg_temp.h('ch4:code'), pg_temp.h('rcpt-cv2'));
  r := rpc_emergency_v3_authorize(i.er2, (SELECT v FROM st WHERE k = 'cv2'), FALSE, pg_temp.h('rcpt-cv2'), s);
  PERFORM pg_temp.ok(35, 'feature switch off: denied and the receipt is NOT consumed', r->>'reason' = 'emergency_access_disabled'
    AND (SELECT consumed_at FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('rcpt-cv2')) IS NULL, r::text);
  r := rpc_emergency_v3_create_request(i.er2, i.alice, i.hosp_a, 'unable_to_communicate', 'Unconscious road traffic arrival; allergy and history needed now', '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv3', (r->>'request_id')::uuid);
  PERFORM rpc_otp_create_challenge(i.er2, 'c0000000-0000-4000-a000-000000000005', s, i.alice, (SELECT v FROM st WHERE k = 'cv3'), pg_temp.h('ch5:code'));
  PERFORM rpc_otp_verify(i.er2, 'c0000000-0000-4000-a000-000000000005', s, i.alice, pg_temp.h('ch5:code'), pg_temp.h('rcpt-cv3'));
  r := rpc_emergency_v3_authorize(i.er2, (SELECT v FROM st WHERE k = 'cv3'), TRUE, pg_temp.h('rcpt-cv3'), s);
  PERFORM pg_temp.ok(36, 'contact pathway with request-bound receipt granted; receipt consumed once', r->>'status' = 'granted'
    AND (SELECT consumed_purpose FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('rcpt-cv3')) = 'authorize_contact_pathway', r::text);
  PERFORM pg_temp.ok(37, 'receipt replay rejected', NOT rpc_otp_consume_receipt(i.er2, pg_temp.h('rcpt-cv3'), s, i.alice, (SELECT v FROM st WHERE k = 'cv3'), 'authorize_contact_pathway'), NULL);
  r := rpc_emergency_v3_authorize(i.er1, (SELECT v FROM st WHERE k = 'bg'), TRUE, NULL, NULL);
  PERFORM pg_temp.ok(38, 'break-glass granted with consent-bypass recorded and review required', r->>'status' = 'granted'
    AND EXISTS (SELECT 1 FROM emergency_access_audit WHERE emergency_request_id = (SELECT v FROM st WHERE k = 'bg') AND event_type = 'break_glass_invoked'), r::text);
END $$;

-- ---------- Record access / delivery ----------
DO $$
DECLARE i ids%ROWTYPE; r JSONB; bg UUID := (SELECT v FROM st WHERE k = 'bg');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_access_record(i.er1, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(39, 'valid active grant: descriptor returned to the trusted server', r->>'status' = 'granted'
    AND r->'descriptor' ? 'ipfs_cid' AND NOT (r->'record' ? 'ipfs_cid'), left(r->>'status', 20));
  r := rpc_emergency_v3_access_record(i.er1, bg, i.radiology, TRUE);
  PERFORM pg_temp.ok(40, 'wrong record scope denied, no descriptor', r->>'reason' = 'record_out_of_scope' AND NOT r ? 'descriptor', r::text);
  r := rpc_emergency_v3_access_record(i.er1, bg, '44444444-4444-4444-a444-0000000000ff', TRUE);
  PERFORM pg_temp.ok(41, 'unknown/wrong-patient record denied, no descriptor', r->>'reason' = 'record_not_for_this_patient' AND NOT r ? 'descriptor', r::text);
  r := rpc_emergency_v3_access_record(i.er2, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(42, 'another actor cannot use the grant', r->>'reason' = 'actor_is_not_grant_holder', r::text);
  r := rpc_emergency_v3_access_record(i.er1, bg, i.lab, FALSE);
  PERFORM pg_temp.ok(43, 'switch off blocks access even with a grant', r->>'reason' = 'emergency_access_disabled', r::text);
  r := rpc_emergency_v3_list_records(i.er1, bg, TRUE);
  PERFORM pg_temp.ok(44, 'in-scope list returns only lab reports, no descriptors', r->>'status' = 'granted'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'records') e WHERE e->>'record_type' <> 'lab_report' OR e ? 'ipfs_cid'), NULL);
  PERFORM rpc_emergency_v3_record_delivery(i.er1, bg, FALSE, 'integrity_failure');
  PERFORM pg_temp.ok(45, 'delivery outcome audited', EXISTS (SELECT 1 FROM emergency_access_audit WHERE emergency_request_id = bg AND event_type = 'record_delivery_failed'), NULL);
  UPDATE emergency_requests SET expires_at = now() - interval '1 second' WHERE id = (SELECT v FROM st WHERE k = 'cv3');
  r := rpc_emergency_v3_access_record(i.er2, (SELECT v FROM st WHERE k = 'cv3'), i.lab, TRUE);
  PERFORM pg_temp.ok(46, 'expired grant denied', r->>'reason' = 'grant_not_active_or_expired', r::text);
  PERFORM rpc_emergency_v2_revoke(i.er1, bg, 'Patient regained consciousness and consented');
  r := rpc_emergency_v3_access_record(i.er1, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(47, 'revoked grant denied', r->>'reason' = 'grant_revoked', r::text);
  r := rpc_emergency_v3_expire_sweep(50);
  PERFORM pg_temp.ok(48, 'sweep expires lapsed v2 grants', (r->>'expired')::int >= 1, r::text);
END $$;
SELECT pg_temp.err(49, 'superseded v2 create is no longer executable by the server role',
  $q$SET LOCAL ROLE service_role; SELECT rpc_emergency_v2_create_request((SELECT er1 FROM ids), (SELECT alice FROM ids), 'major_trauma', 'x', '{lab_report}', 'break_glass', 'exact_simulated_abha_match', false)$q$, 'permission denied');
RESET ROLE;

-- ---------- Post-event review ----------
SELECT pg_temp.as_user((SELECT er1 FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(50, 'requester cannot list/review own event (not a reviewer role)', $q$SELECT rpc_emergency_review_list()$q$, '^Forbidden');
RESET ROLE;
SELECT pg_temp.as_user((SELECT staff_a FROM ids)); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'flagged_for_investigation', 'Break-glass used although contact may have been reachable', NULL);
  PERFORM pg_temp.ok(51, 'hospital staff of the request hospital can review', jsonb_array_length(rpc_emergency_review_list()) >= 1, NULL);
END $$;
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(52, 'follow-up status requires follow-up details', $q$SELECT rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'follow_up_required', 'Needs a follow-up check', NULL)$q$, 'follow-up');
DO $$
DECLARE l JSONB;
BEGIN
  PERFORM rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'reviewed', 'Reviewed with the trauma lead; justified emergency use', NULL);
  l := (SELECT e FROM jsonb_array_elements(rpc_emergency_review_list()) e WHERE e->>'id' = (SELECT v FROM st WHERE k = 'bg')::text);
  PERFORM pg_temp.ok(53, 'review list shows actor, hospital, records accessed, timeline and append-only reviews',
    jsonb_array_length(l->'reviews') = 2 AND jsonb_array_length(l->'records_accessed') >= 1 AND jsonb_array_length(l->'timeline') >= 4
    AND l->>'hospital' LIKE 'Apollo%' AND l->>'post_event_reviewed_at' IS NOT NULL, left(l::text, 120));
END $$;
RESET ROLE;
SELECT pg_temp.err(54, 'reviews are append-only', $q$UPDATE emergency_reviews SET finding = 'rewritten finding text'$q$, 'Append-only');
SELECT pg_temp.err(55, 'past emergency audit events stay immutable', $q$UPDATE emergency_access_audit SET detail = 'rewritten'$q$, 'append-only');
INSERT INTO t9 SELECT 56, 'consents and blockchain transactions unchanged',
  CASE WHEN (SELECT count(*) FROM consents) = consents0 AND (SELECT count(*) FROM blockchain_transactions) = tx0 THEN 'PASS' ELSE 'FAIL' END, NULL FROM ids;
INSERT INTO t9 SELECT 57, 'no authenticated grant re-introduced on 004 emergency RPCs',
  CASE WHEN NOT has_function_privilege('authenticated', 'rpc_access_emergency_record(uuid,uuid,text,uuid)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'rpc_request_emergency_access(uuid,uuid,text,record_type[],integer,text,uuid)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'rpc_admin_grant_emergency_permission(uuid,uuid,boolean,boolean,text)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'rpc_otp_verify(uuid,uuid,text,uuid,text,text)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END, NULL;

SELECT n, status, name, left(coalesce(details, ''), 100) AS details FROM t9 ORDER BY n;
SELECT count(*) FILTER (WHERE status = 'PASS') AS passed, count(*) FILTER (WHERE status = 'FAIL') AS failed FROM t9;
ROLLBACK;
