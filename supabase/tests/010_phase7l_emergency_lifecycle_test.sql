-- ============================================================
-- ABEHA Phase 7L — complete emergency authorization lifecycle (both pathways), end to end.
-- One transaction, ROLLED BACK. Synthetic temporary actors only (created inside the transaction); no persistent
-- account, role, permission, challenge or grant remains. The feature flag is passed as TRUE only inside this isolated
-- test transaction; the application switch (ENABLE_EMERGENCY_ACCESS) stays false.
-- Not a migration: test file only (named 010_* for ordering next to the 007–009 suites).
-- ============================================================
BEGIN;
CREATE TEMP TABLE t (n INT, name TEXT, status TEXT, details TEXT);
GRANT ALL ON t TO PUBLIC;
CREATE OR REPLACE FUNCTION pg_temp.ok(p_n INT, p_name TEXT, p_pass BOOLEAN, p_details TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO t VALUES (p_n, p_name, CASE WHEN p_pass THEN 'PASS' ELSE 'FAIL' END, p_details);
$$;
CREATE OR REPLACE FUNCTION pg_temp.err(p_n INT, p_name TEXT, p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO t VALUES (p_n, p_name, 'FAIL', 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO t VALUES (p_n, p_name, CASE WHEN SQLERRM ~* p_pattern THEN 'PASS' ELSE 'FAIL' END, SQLERRM);
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.h(p TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
CREATE OR REPLACE FUNCTION pg_temp.as_server() RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;

CREATE TEMP TABLE ids AS SELECT
  '33333333-3333-4333-a333-000000000001'::uuid AS alice, '91-1111-2222-3333'::text AS alice_abha,
  '11111111-1111-4111-a111-000000000001'::uuid AS hosp_a, '11111111-1111-4111-a111-000000000002'::uuid AS hosp_b,
  '44444444-4444-4444-a444-000000000001'::uuid AS lab, '44444444-4444-4444-a444-000000000002'::uuid AS radiology,
  (SELECT id FROM auth.users WHERE email = 'admin@abeha.local') AS admin,
  (SELECT id FROM auth.users WHERE email = 'carol.supervisor@abeha.local') AS staff_a,
  'e7100000-0000-4000-a000-000000000001'::uuid AS er_bg, 'e7100000-0000-4000-a000-000000000002'::uuid AS er_cv,
  'e7100000-0000-4000-a000-000000000003'::uuid AS staff_b,
  (SELECT count(*) FROM blockchain_transactions) AS tx0, (SELECT count(*) FROM consents) AS consents0,
  (SELECT count(*) FROM access_logs) AS logs0, (SELECT count(*) FROM blockchain_audit_outbox) AS outbox0,
  (SELECT count(*) FROM emergency_actor_permissions) AS perms0, (SELECT count(*) FROM users_profile WHERE role = 'emergency_personnel') AS ep0;
GRANT SELECT ON ids TO PUBLIC;
INSERT INTO auth.users (id, email) SELECT er_bg, 'erbg.p7l@test.invalid' FROM ids UNION ALL SELECT er_cv, 'ercv.p7l@test.invalid' FROM ids
  UNION ALL SELECT staff_b, 'staffb.p7l@test.invalid' FROM ids;
INSERT INTO users_profile (user_id, email, role, full_name)
  SELECT er_bg, 'erbg.p7l@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER 7L break-glass' FROM ids UNION ALL
  SELECT er_cv, 'ercv.p7l@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER 7L contact' FROM ids UNION ALL
  SELECT staff_b, 'staffb.p7l@test.invalid', 'hospital_staff'::user_role, 'Synthetic Staff 7L Hospital B' FROM ids;
INSERT INTO hospital_staff (user_id, hospital_id) SELECT staff_b, hosp_b FROM ids;
CREATE TEMP TABLE st (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON st TO PUBLIC;

-- ===== L1. Admin permission grant (admin identified by auth.uid()) =====
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM rpc_admin_grant_emergency_permission((SELECT er_bg FROM ids), (SELECT hosp_a FROM ids), false, true, 'Synthetic 7L trauma lead, break-glass only');
  PERFORM rpc_admin_grant_emergency_permission((SELECT er_cv FROM ids), (SELECT hosp_a FROM ids), true, false, 'Synthetic 7L paramedic, contact pathway only');
  PERFORM pg_temp.ok(1, 'L1 admin grants hospital-specific, pathway-specific permissions; history recorded',
    (SELECT count(*) FROM emergency_permission_events WHERE target_user_id IN ((SELECT er_bg FROM ids), (SELECT er_cv FROM ids)) AND action = 'grant') = 2
    AND (SELECT count(*) FROM rpc_admin_list_emergency_personnel() WHERE active
         AND user_id IN ((SELECT er_bg FROM ids), (SELECT er_cv FROM ids))) = 2, NULL);
END $$;
RESET ROLE;

-- ===== L2. Emergency personnel authentication (session identity → role + own permission only) =====
SELECT pg_temp.as_user((SELECT er_bg FROM ids)); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(2, 'L2 authenticated ER sees own role and only its own permission row (RLS)',
    auth.uid() = (SELECT er_bg FROM ids)
    AND (SELECT role FROM users_profile WHERE user_id = auth.uid()) = 'emergency_personnel'
    AND (SELECT count(*) FROM emergency_actor_permissions) = 1
    AND (SELECT allow_break_glass FROM emergency_actor_permissions WHERE user_id = auth.uid()), NULL);
END $$;
SELECT pg_temp.err(3, 'L2 ER browser session cannot call server-only v3 / OTP RPCs directly',
  $q$SELECT rpc_emergency_v3_authorize((SELECT er_bg FROM ids), gen_random_uuid(), true, NULL, NULL)$q$, 'permission denied');
SELECT pg_temp.err(4, 'L2 ER cannot manage permissions (not admin)',
  $q$SELECT rpc_admin_grant_emergency_permission((SELECT er_cv FROM ids), (SELECT hosp_a FROM ids), true, true, 'ER escalating a colleague')$q$, '^Forbidden');
RESET ROLE;

-- ===== L3. Exact patient identification (server lookup by exact simulated ABHA) =====
DO $$ BEGIN
  PERFORM pg_temp.ok(5, 'L3 exact simulated-ABHA lookup resolves exactly one synthetic patient',
    (SELECT count(*) FROM patients WHERE abha_id = (SELECT alice_abha FROM ids)) = 1
    AND (SELECT id FROM patients WHERE abha_id = (SELECT alice_abha FROM ids)) = (SELECT alice FROM ids), NULL);
  PERFORM pg_temp.ok(6, 'L3 near-miss identifier resolves nothing (no fuzzy identity)',
    (SELECT count(*) FROM patients WHERE abha_id = '91-1111-2222-3334') = 0, NULL);
END $$;

-- ===== L4–L7. Requests, contact OTP and independent authorization (server entry point) =====
SELECT pg_temp.as_server();
DO $$
DECLARE i ids%ROWTYPE; r JSONB; j TEXT := 'Unconscious road traffic arrival; allergy and history needed now';
  s TEXT := pg_temp.h('session-ercv-7l'); code TEXT := pg_temp.h('7l:code');
BEGIN
  SELECT * INTO i FROM ids;
  -- L4 request and reason
  r := rpc_emergency_v3_create_request(i.er_bg, i.alice, i.hosp_a, 'major_trauma', 'short', '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(7, 'L4 insufficient justification denied and persisted', r->>'reason' = 'missing_or_insufficient_justification', r::text);
  r := rpc_emergency_v3_create_request(i.er_bg, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok(8, 'L4 break-glass-only actor cannot use the contact pathway', r->>'reason' = 'actor_not_permitted_for_pathway', r::text);
  r := rpc_emergency_v3_create_request(i.er_bg, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('bg', (r->>'request_id')::uuid);
  PERFORM pg_temp.ok(9, 'L4 break-glass request pending with reason, justification, scope and consent bypass recorded',
    r->>'status' = 'pending' AND (SELECT consent_bypass_acknowledged AND reason_code = 'major_trauma' AND allowed_record_types = '{lab_report}'
      FROM emergency_requests WHERE id = (r->>'request_id')::uuid), r::text);
  r := rpc_emergency_v3_create_request(i.er_cv, i.alice, i.hosp_a, 'unable_to_communicate', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv', (r->>'request_id')::uuid);
  PERFORM pg_temp.ok(10, 'L4 contact request pending, not yet contact-verified', r->>'status' = 'pending'
    AND (SELECT contact_verified_at FROM emergency_requests WHERE id = (r->>'request_id')::uuid) IS NULL, r::text);

  -- L5 contact OTP verification bound to the contact request
  r := rpc_otp_create_challenge(i.er_cv, 'c7100000-0000-4000-a000-000000000001', s, i.alice, (SELECT v FROM st WHERE k = 'cv'), code);
  PERFORM pg_temp.ok(11, 'L5 challenge opened for the caller''s own pending contact request', r->>'status' = 'created', r::text);
  r := rpc_otp_create_challenge(i.er_cv, 'c7100000-0000-4000-a000-000000000002', s, i.alice, (SELECT v FROM st WHERE k = 'bg'), code);
  PERFORM pg_temp.ok(12, 'L5 challenge cannot be bound to someone else''s break-glass request', r->>'status' = 'denied', r::text);
  r := rpc_otp_verify(i.er_cv, 'c7100000-0000-4000-a000-000000000001', s, i.alice, pg_temp.h('wrong'), pg_temp.h('7l-r0'));
  PERFORM pg_temp.ok(13, 'L5 wrong code counted', r->>'status' = 'invalid_code' AND (r->>'attempts_remaining')::int = 4, r::text);
  r := rpc_otp_verify(i.er_cv, 'c7100000-0000-4000-a000-000000000001', s, i.alice, code, pg_temp.h('7l-receipt'));
  PERFORM pg_temp.ok(14, 'L5 correct code verified, receipt bound to the request', r->>'status' = 'verified'
    AND (r->>'emergency_request_id')::uuid = (SELECT v FROM st WHERE k = 'cv'), r::text);
  PERFORM pg_temp.ok(15, 'L5 verification alone changed nothing on the request (not authorization)',
    (SELECT status::text = 'pending' AND contact_verified_at IS NULL AND approved_at IS NULL FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'cv')), NULL);

  -- L6 independent authorization
  r := rpc_emergency_v3_authorize(i.er_cv, (SELECT v FROM st WHERE k = 'cv'), TRUE, pg_temp.h('7l-receipt'), pg_temp.h('other-session'));
  PERFORM pg_temp.ok(16, 'L6 receipt presented from another session → contact_not_verified (request rejected)', r->>'reason' = 'contact_not_verified'
    AND (SELECT consumed_at FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('7l-receipt')) IS NULL, r::text);
END $$;
-- New contact request (the previous one was rejected and is final), fresh OTP, correct session.
DO $$
DECLARE i ids%ROWTYPE; r JSONB; s TEXT := pg_temp.h('session-ercv-7l'); code TEXT := pg_temp.h('7l:code2');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_create_request(i.er_cv, i.alice, i.hosp_a, 'unable_to_communicate', 'Unconscious road traffic arrival; allergy and history needed now',
    '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv2', (r->>'request_id')::uuid);
  PERFORM rpc_otp_create_challenge(i.er_cv, 'c7100000-0000-4000-a000-000000000003', s, i.alice, (SELECT v FROM st WHERE k = 'cv2'), code);
  PERFORM rpc_otp_verify(i.er_cv, 'c7100000-0000-4000-a000-000000000003', s, i.alice, code, pg_temp.h('7l-receipt2'));
  r := rpc_emergency_v3_authorize(i.er_cv, (SELECT v FROM st WHERE k = 'cv2'), FALSE, pg_temp.h('7l-receipt2'), s);
  PERFORM pg_temp.ok(17, 'L6 application switch off (real config) → denied, receipt untouched', r->>'reason' = 'emergency_access_disabled'
    AND (SELECT consumed_at FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('7l-receipt2')) IS NULL, r::text);
END $$;
DO $$
DECLARE i ids%ROWTYPE; r JSONB; s TEXT := pg_temp.h('session-ercv-7l'); code TEXT := pg_temp.h('7l:code3');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_create_request(i.er_cv, i.alice, i.hosp_a, 'unable_to_communicate', 'Unconscious road traffic arrival; allergy and history needed now',
    '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO st VALUES ('cv3', (r->>'request_id')::uuid);
  PERFORM rpc_otp_create_challenge(i.er_cv, 'c7100000-0000-4000-a000-000000000004', s, i.alice, (SELECT v FROM st WHERE k = 'cv3'), code);
  PERFORM rpc_otp_verify(i.er_cv, 'c7100000-0000-4000-a000-000000000004', s, i.alice, code, pg_temp.h('7l-receipt3'));
  -- isolated test configuration: feature flag TRUE inside this rolled-back transaction only
  r := rpc_emergency_v3_authorize(i.er_cv, (SELECT v FROM st WHERE k = 'cv3'), TRUE, pg_temp.h('7l-receipt3'), s);
  PERFORM pg_temp.ok(18, 'L6 contact pathway granted: receipt consumed atomically, contact_verified_at set', r->>'status' = 'granted'
    AND (SELECT consumed_purpose FROM emergency_otp_receipts WHERE receipt_hash = pg_temp.h('7l-receipt3')) = 'authorize_contact_pathway'
    AND (SELECT contact_verified_at IS NOT NULL FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'cv3')), r::text);
  r := rpc_emergency_v3_authorize(i.er_bg, (SELECT v FROM st WHERE k = 'bg'), TRUE, pg_temp.h('7l-receipt3'), NULL);
  PERFORM pg_temp.ok(19, 'L6 break-glass granted without any OTP (receipt ignored), review required', r->>'status' = 'granted'
    AND (SELECT post_event_review_required FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'bg')), r::text);
  -- L7 scoped access grant
  PERFORM pg_temp.ok(20, 'L7 grants are read-only scoped to lab_report, expire in ≤ 60 minutes',
    (SELECT bool_and(allowed_record_types = '{lab_report}' AND expires_at > now() AND expires_at <= now() + interval '60 minutes')
     FROM emergency_requests WHERE id IN ((SELECT v FROM st WHERE k = 'bg'), (SELECT v FROM st WHERE k = 'cv3'))), NULL);
  r := rpc_emergency_v3_authorize(i.er_bg, (SELECT v FROM st WHERE k = 'bg'), TRUE, NULL, NULL);
  PERFORM pg_temp.ok(21, 'L7 a grant cannot be authorized twice', r->>'status' = 'denied', r::text);
END $$;

-- ===== L8. Record access =====
DO $$
DECLARE i ids%ROWTYPE; r JSONB; bg UUID := (SELECT v FROM st WHERE k = 'bg');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_list_records(i.er_bg, bg, TRUE);
  PERFORM pg_temp.ok(22, 'L8 in-scope list: lab reports only, no descriptors', r->>'status' = 'granted'
    AND jsonb_array_length(r->'records') >= 1
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'records') e WHERE e->>'record_type' <> 'lab_report' OR e ? 'ipfs_cid' OR e ? 'encryption_key_ref'), NULL);
  r := rpc_emergency_v3_access_record(i.er_bg, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(23, 'L8 in-scope record granted; descriptor only for the server; access log + outbox job staged',
    r->>'status' = 'granted' AND r->'descriptor' ? 'ipfs_cid' AND NOT (r->'record' ? 'ipfs_cid')
    AND (SELECT count(*) FROM access_logs) = (SELECT logs0 FROM ids) + 1
    AND (SELECT count(*) FROM blockchain_audit_outbox) = (SELECT outbox0 FROM ids) + 1
    AND (SELECT count(*) FROM blockchain_audit_outbox WHERE status::text = 'pending') >= 1, left(r->>'status', 20));
  r := rpc_emergency_v3_access_record(i.er_bg, bg, i.radiology, TRUE);
  PERFORM pg_temp.ok(24, 'L8 out-of-scope record denied with no descriptor', r->>'reason' = 'record_out_of_scope' AND NOT r ? 'descriptor', r::text);
  r := rpc_emergency_v3_access_record(i.er_cv, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(25, 'L8 another ER cannot use this grant', r->>'reason' = 'actor_is_not_grant_holder', r::text);
  PERFORM rpc_emergency_v3_record_delivery(i.er_bg, bg, TRUE, 'delivered');
END $$;

-- ===== L9. Expiry =====
DO $$
DECLARE i ids%ROWTYPE; r JSONB; cv3 UUID := (SELECT v FROM st WHERE k = 'cv3');
BEGIN
  SELECT * INTO i FROM ids;
  UPDATE emergency_requests SET expires_at = now() - interval '1 second' WHERE id = cv3;
  r := rpc_emergency_v3_access_record(i.er_cv, cv3, i.lab, TRUE);
  PERFORM pg_temp.ok(26, 'L9 expired grant denied', r->>'reason' = 'grant_not_active_or_expired', r::text);
  r := rpc_emergency_v3_expire_sweep(50);
  PERFORM pg_temp.ok(27, 'L9 sweep marks the lapsed grant expired and audits grant_expired', (r->>'expired')::int >= 1
    AND (SELECT status::text FROM emergency_requests WHERE id = cv3) = 'expired'
    AND EXISTS (SELECT 1 FROM emergency_access_audit WHERE emergency_request_id = cv3 AND event_type = 'grant_expired'), r::text);
END $$;

-- ===== L10. Revocation (incl. permission revocation stopping an active grant) =====
DO $$
DECLARE i ids%ROWTYPE; r JSONB; bg UUID := (SELECT v FROM st WHERE k = 'bg');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v2_revoke(i.er_cv, bg, 'Unrelated ER trying to revoke');
  PERFORM pg_temp.ok(28, 'L10 non-holder non-admin cannot revoke', r->>'reason' = 'not_holder_or_admin', r::text);
END $$;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT rpc_admin_revoke_emergency_permission((SELECT er_bg FROM ids), 'Synthetic 7L permission withdrawn mid-grant');
RESET ROLE;
SELECT pg_temp.as_server();
DO $$
DECLARE i ids%ROWTYPE; r JSONB; bg UUID := (SELECT v FROM st WHERE k = 'bg');
BEGIN
  SELECT * INTO i FROM ids;
  r := rpc_emergency_v3_access_record(i.er_bg, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(29, 'L10 permission revocation stops an active grant immediately', r->>'reason' = 'actor_permission_no_longer_valid', r::text);
  r := rpc_emergency_v2_revoke(i.er_bg, bg, 'Patient regained consciousness and consented');
  PERFORM pg_temp.ok(30, 'L10 holder revokes the grant with a reason', r->>'status' = 'revoked', r::text);
  r := rpc_emergency_v3_access_record(i.er_bg, bg, i.lab, TRUE);
  PERFORM pg_temp.ok(31, 'L10 revoked grant denied', r->>'reason' IN ('grant_revoked', 'actor_permission_no_longer_valid'), r::text);
END $$;

-- ===== L11. Post-emergency review =====
SELECT pg_temp.as_user((SELECT staff_b FROM ids)); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(32, 'L11 Hospital B staff do not see Hospital A events',
    NOT EXISTS (SELECT 1 FROM jsonb_array_elements(rpc_emergency_review_list()) e WHERE e->>'id' = (SELECT v FROM st WHERE k = 'bg')::text), NULL);
END $$;
SELECT pg_temp.err(33, 'L11 Hospital B staff cannot review a Hospital A event',
  $q$SELECT rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'reviewed', 'Cross-hospital review attempt here', NULL)$q$, '^Forbidden');
RESET ROLE;
SELECT pg_temp.as_user((SELECT er_bg FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err(34, 'L11 requester cannot review own event',
  $q$SELECT rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'reviewed', 'Self review attempt by requester', NULL)$q$, '^Forbidden');
RESET ROLE;
SELECT pg_temp.as_user((SELECT staff_a FROM ids)); SET LOCAL ROLE authenticated;
DO $$
DECLARE l JSONB;
BEGIN
  PERFORM rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'follow_up_required', 'Break-glass used; confirm contact was unreachable',
    'Ask trauma lead for contact attempt log');
  PERFORM rpc_emergency_review_add((SELECT v FROM st WHERE k = 'bg'), 'reviewed', 'Contact log confirmed; emergency use justified', NULL);
  l := (SELECT e FROM jsonb_array_elements(rpc_emergency_review_list()) e WHERE e->>'id' = (SELECT v FROM st WHERE k = 'bg')::text);
  PERFORM pg_temp.ok(35, 'L11 same-hospital staff review recorded; marks reviewed; full context shown',
    jsonb_array_length(l->'reviews') = 2 AND l->>'post_event_reviewed_at' IS NOT NULL AND jsonb_array_length(l->'records_accessed') = 1
    AND l->>'pathway' = 'break_glass' AND (l->>'consent_bypass_acknowledged')::boolean AND (l->>'may_review')::boolean, left(l::text, 100));
END $$;
RESET ROLE;
SELECT pg_temp.err(36, 'L11 review history is append-only', $q$DELETE FROM emergency_reviews$q$, 'Append-only');

-- ===== L12. Audit verification =====
DO $$
DECLARE ev TEXT[];
BEGIN
  ev := (SELECT array_agg(event_type ORDER BY created_at, id) FROM emergency_access_audit WHERE emergency_request_id = (SELECT v FROM st WHERE k = 'bg'));
  PERFORM pg_temp.ok(37, 'L12 break-glass audit trail contains every lifecycle event',
    ev @> ARRAY['break_glass_invoked', 'grant_records_listed', 'record_accessed', 'record_delivered', 'grant_revoked', 'review_recorded']::text[], array_to_string(ev, ','));
  ev := (SELECT array_agg(DISTINCT event_type) FROM emergency_access_audit WHERE emergency_request_id = (SELECT v FROM st WHERE k = 'cv3'));
  PERFORM pg_temp.ok(38, 'L12 contact-pathway audit trail has challenge, verification, grant and expiry (no break-glass event)',
    ev @> ARRAY['contact_otp_challenge_created', 'contact_otp_verified', 'authorization_granted', 'grant_expired']::text[]
    AND NOT ev @> ARRAY['break_glass_invoked']::text[], array_to_string(ev, ','));
  PERFORM pg_temp.ok(39, 'L12 denials are persisted (justification, pathway, session mismatch, switch off)',
    (SELECT count(*) FROM emergency_access_audit WHERE actor_id IN ((SELECT er_bg FROM ids), (SELECT er_cv FROM ids)) AND outcome = 'denied') >= 6, NULL);
END $$;
SELECT pg_temp.err(40, 'L12 audit rows cannot be modified', $q$UPDATE emergency_access_audit SET outcome = 'success'$q$, 'append-only');
SELECT pg_temp.err(41, 'L12 audit rows cannot be deleted', $q$DELETE FROM emergency_access_audit$q$, 'append-only');
INSERT INTO t SELECT 42, 'L12 consents and on-chain transactions unchanged (outbox only staged)',
  CASE WHEN (SELECT count(*) FROM consents) = consents0 AND (SELECT count(*) FROM blockchain_transactions) = tx0 THEN 'PASS' ELSE 'FAIL' END, NULL FROM ids;
INSERT INTO t SELECT 43, '004 RPCs still not executable by browser sessions',
  CASE WHEN NOT has_function_privilege('authenticated', 'rpc_access_emergency_record(uuid,uuid,text,uuid)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'rpc_authorize_emergency_access(uuid,text,integer,text,uuid)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END, NULL;

SELECT n, status, name, left(coalesce(details, ''), 100) AS details FROM t ORDER BY n;
SELECT count(*) FILTER (WHERE status = 'PASS') AS passed, count(*) FILTER (WHERE status = 'FAIL') AS failed FROM t;
ROLLBACK;
-- Post-rollback proof that nothing persisted
SELECT 'after rollback' AS check, (SELECT count(*) FROM emergency_actor_permissions) AS perms,
  (SELECT count(*) FROM users_profile WHERE role = 'emergency_personnel') AS ep_accounts,
  (SELECT count(*) FROM emergency_reviews) AS reviews, (SELECT count(*) FROM access_logs) AS access_logs,
  (SELECT count(*) FROM blockchain_audit_outbox) AS outbox;
