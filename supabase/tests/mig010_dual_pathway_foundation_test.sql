-- ============================================================
-- ABEHA — Migration 010 tests (dual-pathway foundation; blueprint §7.1 – §7.1h, §7.1a).
-- DRAFT. Not executed. Drafting authorized by OD-30-3 (Update 32); the §9.4 dry run, G-3 and G-4 are separate.
-- One transaction, ROLLED BACK. Synthetic temporary actors only (pattern of 009 / database_integration_test.sql).
-- Intended to run as the DB owner after 010 is applied on a disposable copy:
--   psql -U postgres -v ON_ERROR_STOP=1 -q -f supabase/tests/mig010_dual_pathway_foundation_test.sql
-- RPC-level, multi-connection and server tests listed in the blueprint (ATT-R*, NARR-*, DENY-*, XP-7, TX-*, LO-*,
-- PV-5/11/12, CRV-7, LC-1…10/14, H-1…50, L-LIVE) are NOT in this file; see the drafting report.
-- ============================================================
BEGIN;
CREATE TEMP TABLE t10 (n INT, name TEXT, status TEXT, details TEXT);
GRANT ALL ON t10 TO PUBLIC;
CREATE TEMP SEQUENCE t10_seq;
GRANT ALL ON SEQUENCE t10_seq TO PUBLIC;

CREATE OR REPLACE FUNCTION pg_temp.ok(p_name TEXT, p_pass BOOLEAN, p_details TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO t10 VALUES (nextval('t10_seq'), p_name, CASE WHEN p_pass THEN 'PASS' ELSE 'FAIL' END, p_details);
$$;
CREATE OR REPLACE FUNCTION pg_temp.err(p_name TEXT, p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO t10 VALUES (nextval('t10_seq'), p_name, 'FAIL', 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO t10 VALUES (nextval('t10_seq'), p_name, CASE WHEN SQLERRM ~* p_pattern THEN 'PASS' ELSE 'FAIL' END, SQLSTATE || ' ' || SQLERRM);
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
CREATE OR REPLACE FUNCTION pg_temp.as_server() RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
-- Runs the statements in p_pre, then evaluates p_expr, inside a sub-block that is ALWAYS rolled back.
-- Returns 'PROBE:<value>' on success, or the error text.
CREATE OR REPLACE FUNCTION pg_temp.probe(p_pre TEXT[], p_expr TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE s TEXT; v TEXT;
BEGIN
  BEGIN
    FOREACH s IN ARRAY coalesce(p_pre, '{}') LOOP EXECUTE s; END LOOP;
    EXECUTE 'SELECT (' || p_expr || ')::text' INTO v;
    RAISE EXCEPTION 'PROBE:%', coalesce(v, 'NULL');
  EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
  END;
END;
$$;
-- Fires pending deferred attestation checks now (they must pass), then returns to DEFERRED. Needed before any
-- ALTER TABLE on emergency_requests ("pending trigger events") and to test completeness without a COMMIT.
CREATE OR REPLACE FUNCTION pg_temp.flush() RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE;
  SET CONSTRAINTS trg_dp1_attestation_complete DEFERRED;
END;
$$;

CREATE TEMP TABLE ids AS SELECT
  '33333333-3333-4333-a333-000000000001'::uuid AS alice,
  '11111111-1111-4111-a111-000000000001'::uuid AS hosp_a, '11111111-1111-4111-a111-000000000002'::uuid AS hosp_b,
  (SELECT id FROM auth.users WHERE email = 'admin@abeha.local') AS admin,
  (SELECT id FROM auth.users WHERE email = 'dave.doctor@abeha.local') AS doctor,
  (SELECT id FROM auth.users WHERE email = 'carol.supervisor@abeha.local') AS staff_a,
  'e1000000-0000-4000-a000-000000000001'::uuid AS x,    -- clinician X: doctor, Hospital A, no owner / consent relation
  'e1000000-0000-4000-a000-000000000002'::uuid AS x2,   -- second identity clinician
  'e1000000-0000-4000-a000-000000000003'::uuid AS o,    -- other clinician
  'e1000000-0000-4000-a000-000000000004'::uuid AS er,   -- emergency_personnel for the legacy v3 RPC
  'e1000000-0000-4000-a000-000000000005'::uuid AS pu,   -- synthetic patient user
  'e1000000-0000-4000-a000-000000000006'::uuid AS p2;   -- synthetic patient P2 (oracle matrix)
GRANT SELECT ON ids TO PUBLIC;
CREATE TEMP TABLE st (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON st TO PUBLIC;

INSERT INTO auth.users (id, email)
  SELECT x, 'x.m010@test.invalid' FROM ids UNION ALL SELECT x2, 'x2.m010@test.invalid' FROM ids UNION ALL
  SELECT o, 'o.m010@test.invalid' FROM ids UNION ALL SELECT er, 'er.m010@test.invalid' FROM ids UNION ALL
  SELECT pu, 'pu.m010@test.invalid' FROM ids;
INSERT INTO users_profile (user_id, email, role, full_name)
  SELECT x, 'x.m010@test.invalid', 'doctor'::user_role, 'Synthetic Clinician X' FROM ids UNION ALL
  SELECT x2, 'x2.m010@test.invalid', 'doctor'::user_role, 'Synthetic Clinician X2' FROM ids UNION ALL
  SELECT o, 'o.m010@test.invalid', 'doctor'::user_role, 'Synthetic Clinician O' FROM ids UNION ALL
  SELECT er, 'er.m010@test.invalid', 'emergency_personnel'::user_role, 'Synthetic ER M010' FROM ids UNION ALL
  SELECT pu, 'pu.m010@test.invalid', 'patient'::user_role, 'Synthetic Patient P2' FROM ids;
INSERT INTO doctors (user_id, hospital_id, full_name)
  SELECT x, hosp_a, 'Synthetic Clinician X' FROM ids UNION ALL
  SELECT x2, hosp_a, 'Synthetic Clinician X2' FROM ids UNION ALL
  SELECT o, hosp_a, 'Synthetic Clinician O' FROM ids;
INSERT INTO patients (id, user_id, full_name, date_of_birth, gender)
  SELECT p2, pu, 'Synthetic Patient P2', DATE '1990-01-01', 'other'::gender_type FROM ids;
INSERT INTO emergency_actor_permissions (user_id, hospital_id, active, granted_by, granted_at,
    allow_contact_verification, allow_break_glass, allow_standard, status)
  SELECT x, hosp_a, true, admin, now() - interval '1 day', true, true, true, 'active' FROM ids UNION ALL
  SELECT o, hosp_a, true, admin, now() - interval '1 day', true, true, true, 'active' FROM ids UNION ALL
  SELECT er, hosp_a, true, admin, now() - interval '1 day', true, true, false, 'active' FROM ids;

-- Request builder: a VALID dual-pathway-v1 standard_otp row unless overridden. Optional attestation. Flushes.
CREATE OR REPLACE FUNCTION pg_temp.req(p JSONB, p_att JSONB DEFAULT NULL, p_flush BOOLEAN DEFAULT true) RETURNS UUID
LANGUAGE plpgsql AS $$
DECLARE i ids%ROWTYPE; v JSONB; v_id UUID;
BEGIN
  SELECT * INTO i FROM ids;
  v := jsonb_build_object(
    'id', gen_random_uuid(), 'requester_id', i.x, 'patient_id', i.alice, 'hospital_id', i.hosp_a,
    'reason', 'reason_code:major_trauma', 'reason_code', 'major_trauma', 'status', 'pending',
    'created_at', now(), 'updated_at', now(), 'access_type', 'emergency', 'consent_bypass_acknowledged', false,
    'post_event_review_required', false, 'emergency_summary_scope', true, 'renewal_count', 0,
    'policy_version', 'dual-pathway-v1', 'pathway', 'standard_otp', 'capacity_status', 'lacks_capacity',
    'requested_duration_minutes', 60, 'preference_snapshot_version', 0, 'allowed_record_types', '["lab_report"]'::jsonb,
    'identity_basis', 'exact_simulated_abha_match', 'identity_confirmed_by', i.x, 'identity_confirmed_at', now(),
    'expires_at', now() + interval '1 hour') || p;
  INSERT INTO emergency_requests SELECT (jsonb_populate_record(NULL::emergency_requests, v)).* RETURNING id INTO v_id;
  IF p_att IS NOT NULL THEN
    INSERT INTO emergency_request_attestations (request_id, immediate_need, delay_impracticable_reason,
        clinical_justification, identity_resolution_ref, recorded_by)
    SELECT v_id, p_att->>'immediate_need', p_att->>'delay_impracticable_reason', p_att->>'clinical_justification',
           p_att->>'identity_resolution_ref', coalesce((p_att->>'recorded_by')::uuid, (v->>'requester_id')::uuid);
  END IF;
  IF p_flush THEN PERFORM pg_temp.flush(); END IF;
  RETURN v_id;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.att() RETURNS JSONB LANGUAGE sql AS $$ SELECT jsonb_build_object(
  'immediate_need', 'Airway compromise now',
  'delay_impracticable_reason', 'Patient unconscious, no contact reachable',
  'clinical_justification', 'Synthetic: unresponsive trauma patient needs allergy history immediately') $$;
CREATE OR REPLACE FUNCTION pg_temp.std(p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE sql AS $$ SELECT pg_temp.req(p) $$;
CREATE OR REPLACE FUNCTION pg_temp.bg(p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE sql AS $$
  SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}'::jsonb || p,
                     pg_temp.att()) $$;
-- Legacy-shaped row (NULL policy) by clinician O, pending, free-text reason; never grants X anything.
CREATE OR REPLACE FUNCTION pg_temp.leg(p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE sql AS $$
  SELECT pg_temp.req(jsonb_build_object('requester_id', (SELECT o FROM ids), 'policy_version', NULL, 'pathway', NULL,
    'reason', 'Synthetic legacy free-text reason for the test', 'reason_code', NULL, 'capacity_status', NULL,
    'requested_duration_minutes', NULL, 'preference_snapshot_version', NULL, 'identity_basis', NULL,
    'identity_confirmed_by', NULL, 'identity_confirmed_at', NULL, 'emergency_summary_scope', false) || p) $$;
CREATE OR REPLACE FUNCTION pg_temp.active_bg() RETURNS JSONB LANGUAGE sql AS $$ SELECT jsonb_build_object(
  'status', 'active', 'authorized_by_kind', 'clinician_authorization', 'authorized_by_ref', gen_random_uuid(),
  'first_granted_at', now(), 'hard_end_at', now() + interval '240 minutes', 'expires_at', now() + interval '30 minutes') $$;
CREATE OR REPLACE FUNCTION pg_temp.active_std() RETURNS JSONB LANGUAGE sql AS $$ SELECT jsonb_build_object(
  'status', 'active', 'authorized_by_kind', 'patient', 'authorized_by_ref', gen_random_uuid(),
  'first_granted_at', now(), 'expires_at', now() + interval '60 minutes') $$;
-- Decision / authorization / renewal builders (bound to the request's digest and snapshot unless overridden).
CREATE OR REPLACE FUNCTION pg_temp.dec(p_req UUID, p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE r emergency_requests%ROWTYPE; v_id UUID;
BEGIN
  SELECT * INTO r FROM emergency_requests WHERE id = p_req;
  INSERT INTO emergency_request_decisions SELECT (jsonb_populate_record(NULL::emergency_request_decisions,
    jsonb_build_object('id', gen_random_uuid(), 'request_id', p_req, 'decided_by_kind', 'patient',
      'decided_by_ref', (SELECT pu FROM ids), 'decision', 'approved', 'scope_digest', r.scope_digest,
      'preference_snapshot_version', r.preference_snapshot_version, 'policy_version', r.policy_version,
      'verification_ref', 'synthetic-otp-receipt', 'at', now()) || p)).* RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.bga(p_req UUID, p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE r emergency_requests%ROWTYPE; v_id UUID;
BEGIN
  SELECT * INTO r FROM emergency_requests WHERE id = p_req;
  INSERT INTO emergency_breakglass_authorizations SELECT (jsonb_populate_record(NULL::emergency_breakglass_authorizations,
    jsonb_build_object('id', gen_random_uuid(), 'request_id', p_req, 'clinician_id', r.requester_id,
      'hospital_id', r.hospital_id,
      'permission_snapshot', (SELECT jsonb_build_object('hospital_id', hospital_id, 'allow_break_glass', allow_break_glass,
                               'status', status, 'valid_from', valid_from, 'valid_until', valid_until, 'granted_by', granted_by)
                              FROM emergency_actor_permissions WHERE user_id = r.requester_id),
      'authorization_basis', 'credentialed_clinician_critical_break_glass', 'scope_digest', r.scope_digest,
      'preference_snapshot_version', r.preference_snapshot_version, 'attestation_present', true,
      'authorized_at', now()) || p)).* RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.ren(p_req UUID, p JSONB DEFAULT '{}') RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE r emergency_requests%ROWTYPE; v_id UUID;
BEGIN
  SELECT * INTO r FROM emergency_requests WHERE id = p_req;
  INSERT INTO emergency_grant_renewals SELECT (jsonb_populate_record(NULL::emergency_grant_renewals,
    jsonb_build_object('id', gen_random_uuid(), 'request_id', p_req, 'renewal_no', 1,
      'justification', 'Synthetic: ongoing resuscitation needs continued access', 'requested_minutes', 30,
      'granted_minutes', 30, 'prev_expires_at', r.expires_at, 'new_expires_at', r.expires_at + interval '30 minutes',
      'actor_id', r.requester_id, 'scope_digest', r.scope_digest,
      'preference_snapshot_version', r.preference_snapshot_version, 'at', now()) || p)).* RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
-- Immutability method (§7.1d): capture to_jsonb(row), attempt UPDATE, expect 23514 naming the field, row identical.
-- Each attempt runs as the DB owner and as service_role.
CREATE OR REPLACE FUNCTION pg_temp.im_try(p_id UUID, p_set TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE b JSONB; a JSONB; res TEXT;
BEGIN
  SELECT to_jsonb(e) INTO b FROM emergency_requests e WHERE e.id = p_id;
  BEGIN
    EXECUTE format('UPDATE emergency_requests SET %s WHERE id = %L', p_set, p_id);
    res := 'no error';
  EXCEPTION WHEN OTHERS THEN
    res := SQLSTATE || ' ' || SQLERRM;
  END;
  SELECT to_jsonb(e) INTO a FROM emergency_requests e WHERE e.id = p_id;
  IF b IS NULL OR a IS DISTINCT FROM b THEN res := res || ' [ROW CHANGED OR MISSING]'; END IF;
  RETURN res;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.im(p_name TEXT, p_id UUID, p_set TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE r1 TEXT; r2 TEXT;
BEGIN
  r1 := pg_temp.im_try(p_id, p_set);
  PERFORM pg_temp.as_server();
  SET LOCAL ROLE service_role;
  r2 := pg_temp.im_try(p_id, p_set);
  RESET ROLE;
  INSERT INTO t10 VALUES (nextval('t10_seq'), p_name,
    CASE WHEN r1 ~* ('^23514 .*' || p_pattern) AND r2 ~* ('^23514 .*' || p_pattern)
              AND r1 !~ 'ROW CHANGED' AND r2 !~ 'ROW CHANGED' THEN 'PASS' ELSE 'FAIL' END,
    left('owner: ' || r1 || ' | service_role: ' || r2, 300));
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.valid(p UUID) RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT emergency_scope_is_valid(p) $$;
CREATE OR REPLACE FUNCTION pg_temp.legacy_has_active_emergency_access(p_patient_id UUID, p_record_type record_type)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM emergency_requests er
    WHERE er.patient_id = p_patient_id
      AND er.requester_id = auth.uid()
      AND er.status IN ('approved', 'active')
      AND er.closed_at IS NULL
      AND er.expires_at > NOW()
      AND (
        er.allowed_record_types IS NULL
        OR cardinality(er.allowed_record_types) = 0
        OR p_record_type = ANY(er.allowed_record_types)
      )
      AND (
        -- Where hospital relationship is verifiable in doctors table, ensure alignment
        NOT EXISTS (
          SELECT 1 FROM doctors d
          WHERE d.user_id = auth.uid()
            AND d.hospital_id IS NOT NULL
            AND er.hospital_id IS NOT NULL
            AND d.hospital_id != er.hospital_id
        )
      )
      AND (
        -- Where hospital relationship is verifiable in hospital_staff table, ensure alignment
        NOT EXISTS (
          SELECT 1 FROM hospital_staff hs
          WHERE hs.user_id = auth.uid()
            AND hs.hospital_id IS NOT NULL
            AND er.hospital_id IS NOT NULL
            AND hs.hospital_id != er.hospital_id
        )
      )
  );
$$;
CREATE OR REPLACE FUNCTION pg_temp.prefs(p_patient UUID, p_version INT) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO patient_emergency_preference_versions (patient_id, version, excluded_summary_items, created_by_ref)
    VALUES (p_patient, p_version, '{allergy}', 'synthetic-test');
  INSERT INTO patient_emergency_preferences (patient_id, current_version) VALUES (p_patient, p_version)
    ON CONFLICT (patient_id) DO UPDATE SET current_version = EXCLUDED.current_version;
$$;

-- ============================================================
-- S. Preconditions (no backfill; fixture shape)
-- ============================================================
SELECT pg_temp.ok('S-1 new tables empty and no dual-pathway-v1 rows (no backfill)',
  NOT EXISTS (SELECT 1 FROM patient_emergency_summary_items) AND NOT EXISTS (SELECT 1 FROM patient_representatives)
  AND NOT EXISTS (SELECT 1 FROM emergency_request_decisions) AND NOT EXISTS (SELECT 1 FROM emergency_breakglass_authorizations)
  AND NOT EXISTS (SELECT 1 FROM emergency_request_attestations) AND NOT EXISTS (SELECT 1 FROM hospital_capabilities)
  AND NOT EXISTS (SELECT 1 FROM patient_emergency_preference_versions)
  AND NOT EXISTS (SELECT 1 FROM emergency_requests WHERE policy_version = 'dual-pathway-v1'));
SELECT pg_temp.ok('S-2 fixture: Patient P (alice) has lab_report, radiology and discharge_summary records',
  (SELECT count(DISTINCT record_type) FROM medical_records WHERE patient_id = (SELECT alice FROM ids)
     AND record_type IN ('lab_report', 'radiology', 'discharge_summary')) = 3);
SELECT pg_temp.ok('B22 every emergency_requests constraint validated against existing rows',
  NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'emergency_requests'::regclass AND NOT convalidated));
SELECT pg_temp.ok('S-3 legacy policy inventory still {NULL, break-glass-v1, break-glass-v2}',
  NOT EXISTS (SELECT 1 FROM emergency_requests WHERE policy_version IS NOT NULL
                AND policy_version NOT IN ('break-glass-v1', 'break-glass-v2')));

-- ============================================================
-- F1 preconditions (§7.1a) — before any grant exists for X
-- ============================================================
SELECT pg_temp.as_user((SELECT x FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.ok('F1-P1 X has no owner relation to P', NOT is_patient_record_owner((SELECT alice FROM ids)));
SELECT pg_temp.ok('F1-P2 control: no emergency grant -> X sees 0 of P''s records',
  (SELECT count(*) FROM medical_records WHERE patient_id = (SELECT alice FROM ids)) = 0);
RESET ROLE;
SELECT pg_temp.ok('F1-P1 X appears in no consent row',
  NOT EXISTS (SELECT 1 FROM consents c WHERE to_jsonb(c)::text LIKE '%' || (SELECT x FROM ids)::text || '%'));

-- ============================================================
-- K1 – K11: NULL truth table and summary combinations (§7.1)
-- ============================================================
-- T2 isolation helper (used only inside rolled-back probes): drops every ck_* CHECK on emergency_requests except the
-- one named, so the named constraint is the only new CHECK that can reject the row. The 001–009 CHECKs stay in place.
CREATE OR REPLACE FUNCTION pg_temp.drop_checks_except(p_keep TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE c TEXT;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'emergency_requests'::regclass AND contype = 'c' AND conname LIKE 'ck\_%' AND conname <> p_keep LOOP
    EXECUTE format('ALTER TABLE emergency_requests DROP CONSTRAINT %I', c);
  END LOOP;
END;
$$;
SELECT pg_temp.flush();
SELECT pg_temp.ok('K1 v1 with NULL pathway rejected by ck_dp1_pathway alone (other new CHECKs dropped in the probe)',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.drop_checks_except('ck_dp1_pathway')$p$,
    $p$SELECT pg_temp.std('{"pathway":null}')$p$], 'true') ~ 'check constraint "ck_dp1_pathway"');
SELECT pg_temp.ok('K4 v1 with legacy pathway break_glass rejected by ck_dp1_pathway alone',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.drop_checks_except('ck_dp1_pathway')$p$,
    $p$SELECT pg_temp.std('{"pathway":"break_glass"}')$p$], 'true') ~ 'check constraint "ck_dp1_pathway"');
SELECT pg_temp.ok('K1/K4 control: with only ck_dp1_pathway kept, valid v1 standard_otp and critical_break_glass rows are accepted',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.drop_checks_except('ck_dp1_pathway')$p$,
    $p$SELECT pg_temp.std('{}')$p$, $p$SELECT pg_temp.bg('{}')$p$], 'true') = 'PROBE:true');
SELECT pg_temp.err('K1 v1 with NULL pathway rejected with the full constraint set', $q$SELECT pg_temp.std('{"pathway":null}')$q$, 'check constraint "ck_dp1_');
SELECT pg_temp.err('K2/K12 standard_otp with NULL policy rejected', $q$SELECT pg_temp.leg('{"pathway":"standard_otp"}')$q$, 'ck_new_pathway_policy');
SELECT pg_temp.err('K3/K13 critical_break_glass with break-glass-v2 rejected',
  $q$SELECT pg_temp.leg('{"pathway":"critical_break_glass","policy_version":"break-glass-v2"}')$q$, 'ck_new_pathway_policy');
SELECT pg_temp.err('K3/K13 critical_break_glass with future-x rejected',
  $q$SELECT pg_temp.leg('{"pathway":"critical_break_glass","policy_version":"future-x"}')$q$, 'ck_new_pathway_policy');
SELECT pg_temp.err('K4 legacy pathway break_glass with v1 rejected with the full constraint set', $q$SELECT pg_temp.std('{"pathway":"break_glass"}')$q$, 'check constraint "ck_dp1_');
INSERT INTO st VALUES ('a1', pg_temp.std('{"allowed_record_types":["lab_report"]}'));
SELECT pg_temp.ok('K5 valid v1 standard_otp accepted', (SELECT policy_version FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'a1')) = 'dual-pathway-v1');
INSERT INTO st VALUES ('b1', pg_temp.bg('{}'));
SELECT pg_temp.ok('K6 / ATT-2 valid v1 critical_break_glass with complete attestation accepted',
  EXISTS (SELECT 1 FROM emergency_request_attestations WHERE request_id = (SELECT v FROM st WHERE k = 'b1')));
INSERT INTO st VALUES ('l_null', pg_temp.leg('{}'));
INSERT INTO st VALUES ('l_v1', pg_temp.leg(jsonb_build_object('policy_version', 'break-glass-v1', 'pathway', 'break_glass',
  'reason_code', 'major_trauma', 'identity_basis', 'exact_simulated_abha_match', 'identity_confirmed_by', (SELECT o FROM ids),
  'identity_confirmed_at', now())));
INSERT INTO st VALUES ('l_v2c', pg_temp.leg(jsonb_build_object('policy_version', 'break-glass-v2', 'pathway', 'contact_verification',
  'reason_code', 'unable_to_communicate', 'identity_basis', 'exact_simulated_abha_match', 'identity_confirmed_by', (SELECT o FROM ids),
  'identity_confirmed_at', now())));
INSERT INTO st VALUES ('l_v2', pg_temp.leg(jsonb_build_object('policy_version', 'break-glass-v2', 'pathway', 'break_glass',
  'reason_code', 'major_trauma', 'identity_basis', 'exact_simulated_abha_match', 'identity_confirmed_by', (SELECT o FROM ids),
  'identity_confirmed_at', now())));
SELECT pg_temp.ok('K7 / M-leg legacy-shaped inserts (NULL, v1, v2 contact, v2 break-glass) accepted',
  (SELECT count(*) FROM emergency_requests WHERE id IN (SELECT v FROM st WHERE k LIKE 'l\_%')) = 4);
DO $$
DECLARE i ids%ROWTYPE; r JSONB; j TEXT := 'Synthetic: unconscious road traffic arrival, history needed now';
BEGIN
  SELECT * INTO i FROM ids;
  PERFORM pg_temp.as_server();
  r := rpc_emergency_v3_create_request(i.er, i.alice, i.hosp_a, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok('B22 / M-leg 009 v3 RPC insert (break-glass-v2, break_glass) still succeeds',
    r->>'status' = 'pending' AND (SELECT policy_version FROM emergency_requests WHERE id = (r->>'request_id')::uuid) = 'break-glass-v2', r::text);
  r := rpc_emergency_v3_create_request(i.er, i.alice, i.hosp_a, 'unable_to_communicate', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  PERFORM pg_temp.ok('B22 / M-leg 009 v3 RPC insert (contact_verification) still succeeds', r->>'status' = 'pending', r::text);
  PERFORM pg_temp.flush();
END $$;

SELECT pg_temp.err('K8 break-glass summary false, categories NULL rejected',
  $q$SELECT pg_temp.bg('{"emergency_summary_scope":false,"allowed_record_types":null}')$q$, 'ck_dp1_(breakglass_summary|categories|scope_complete)');
SELECT pg_temp.err('K8 break-glass summary false, 0 categories rejected',
  $q$SELECT pg_temp.bg('{"emergency_summary_scope":false,"allowed_record_types":[]}')$q$, 'ck_dp1_breakglass_summary');
SELECT pg_temp.err('K8 break-glass summary false, 1 category rejected',
  $q$SELECT pg_temp.bg('{"emergency_summary_scope":false,"allowed_record_types":["lab_report"]}')$q$, 'ck_dp1_breakglass_summary');
SELECT pg_temp.err('K8 break-glass summary false, 3 categories rejected',
  $q$SELECT pg_temp.bg('{"emergency_summary_scope":false,"allowed_record_types":["lab_report","radiology","discharge_summary"]}')$q$, 'ck_dp1_breakglass_summary');
SELECT pg_temp.ok('K9 break-glass summary true with 0 and with 3 categories accepted',
  pg_temp.bg('{"allowed_record_types":[]}') IS NOT NULL
  AND pg_temp.bg('{"allowed_record_types":["lab_report","radiology","discharge_summary"]}') IS NOT NULL);
SELECT pg_temp.err('K10 break-glass summary true, categories NULL rejected',
  $q$SELECT pg_temp.bg('{"allowed_record_types":null}')$q$, 'ck_dp1_(categories|scope_complete)');
SELECT pg_temp.err('K10 break-glass summary true, 4 categories rejected',
  $q$SELECT pg_temp.bg('{"allowed_record_types":["lab_report","radiology","discharge_summary","prescription"]}')$q$, 'ck_dp1_categories');
SELECT pg_temp.err('K11 standard summary false and 0 categories rejected',
  $q$SELECT pg_temp.std('{"emergency_summary_scope":false,"allowed_record_types":[]}')$q$, 'ck_dp1_standard_nonempty');
SELECT pg_temp.err('K11 emergency_summary_scope NULL impossible (NOT NULL; IS TRUE guards stay NULL-safe)',
  $q$SELECT pg_temp.std('{"emergency_summary_scope":null}')$q$, 'null value');
SELECT pg_temp.ok('K11 standard summary false with 1 category accepted',
  pg_temp.std('{"emergency_summary_scope":false,"allowed_record_types":["lab_report"]}') IS NOT NULL);

-- ============================================================
-- Duration, renewals, hard end, attestation flag, deadline, capacity, authorized_by (M-dur, M-cap, B14, B5, A16, XP-6)
-- ============================================================
SELECT pg_temp.err('M-dur standard 0 rejected', $q$SELECT pg_temp.std('{"requested_duration_minutes":0}')$q$, 'ck_dp1_duration');
SELECT pg_temp.ok('M-dur standard 1 and 120 accepted',
  pg_temp.std('{"requested_duration_minutes":1}') IS NOT NULL AND pg_temp.std('{"requested_duration_minutes":120}') IS NOT NULL);
SELECT pg_temp.err('M-dur standard 121 rejected', $q$SELECT pg_temp.std('{"requested_duration_minutes":121}')$q$, 'ck_dp1_duration');
SELECT pg_temp.err('M-dur break-glass 14 rejected', $q$SELECT pg_temp.bg('{"requested_duration_minutes":14}')$q$, 'ck_dp1_duration');
SELECT pg_temp.ok('M-dur break-glass 15 and 60 accepted',
  pg_temp.bg('{"requested_duration_minutes":15}') IS NOT NULL AND pg_temp.bg('{"requested_duration_minutes":60}') IS NOT NULL);
SELECT pg_temp.err('M-dur break-glass 61 rejected', $q$SELECT pg_temp.bg('{"requested_duration_minutes":61}')$q$, 'ck_dp1_duration');
SELECT pg_temp.ok('B14 break-glass renewal_count 3 accepted', pg_temp.bg('{"renewal_count":3}') IS NOT NULL);
SELECT pg_temp.err('B14 break-glass renewal_count 4 rejected', $q$SELECT pg_temp.bg('{"renewal_count":4}')$q$, 'ck_dp1_renewals');
SELECT pg_temp.err('B14 standard renewal_count 1 rejected', $q$SELECT pg_temp.std('{"renewal_count":1}')$q$, 'ck_dp1_renewals');
SELECT pg_temp.err('B14 hard_end_at <> first_granted_at + 240 min rejected',
  $q$SELECT pg_temp.bg(jsonb_build_object('first_granted_at', now(), 'hard_end_at', now() + interval '239 minutes'))$q$, 'ck_dp1_hard_end');
SELECT pg_temp.ok('B14 hard_end_at = first_granted_at + 240 min accepted',
  pg_temp.bg(jsonb_build_object('first_granted_at', now(), 'hard_end_at', now() + interval '240 minutes')) IS NOT NULL);
SELECT pg_temp.err('B5 break-glass with incapacity_attested false rejected',
  $q$SELECT pg_temp.bg('{"incapacity_attested":false}')$q$, 'ck_dp1_breakglass_attest');
SELECT pg_temp.err('B5 break-glass with incapacity_attested NULL rejected',
  $q$SELECT pg_temp.bg('{"incapacity_attested":null}')$q$, 'ck_dp1_breakglass_attest');
SELECT pg_temp.err('A16 deadline <> first contact + 10 min rejected',
  $q$SELECT pg_temp.std(jsonb_build_object('first_contacted_at', now(), 'response_deadline_at', now() + interval '9 minutes'))$q$, 'ck_dp1_deadline');
SELECT pg_temp.ok('A16 deadline = first contact + 10 min accepted',
  pg_temp.std(jsonb_build_object('first_contacted_at', now(), 'response_deadline_at', now() + interval '10 minutes')) IS NOT NULL);
SELECT pg_temp.err('M-cap standard capacity NULL rejected', $q$SELECT pg_temp.std('{"capacity_status":null}')$q$, 'ck_dp1_capacity');
SELECT pg_temp.ok('M-cap standard has_capacity / uncertain accepted',
  pg_temp.std('{"capacity_status":"has_capacity"}') IS NOT NULL AND pg_temp.std('{"capacity_status":"uncertain"}') IS NOT NULL);
SELECT pg_temp.err('M-cap break-glass has_capacity rejected', $q$SELECT pg_temp.bg('{"capacity_status":"has_capacity"}')$q$, 'ck_dp1_capacity');
SELECT pg_temp.ok('M-auth active standard with kind patient / representative accepted',
  pg_temp.std(pg_temp.active_std()) IS NOT NULL
  AND pg_temp.std(pg_temp.active_std() || '{"authorized_by_kind":"representative"}') IS NOT NULL);
SELECT pg_temp.err('XP-6 standard_otp with clinician_authorization rejected',
  $q$SELECT pg_temp.std(pg_temp.active_std() || '{"authorized_by_kind":"clinician_authorization"}')$q$, 'ck_dp1_authorized_by');
SELECT pg_temp.err('XP-6 critical_break_glass with kind patient rejected',
  $q$SELECT pg_temp.bg(pg_temp.active_bg() || '{"authorized_by_kind":"patient"}')$q$, 'ck_dp1_authorized_by');
SELECT pg_temp.err('M-auth active v1 row without authorization source rejected',
  $q$SELECT pg_temp.std('{"status":"active"}')$q$, 'ck_dp1_authorized_by');

-- ============================================================
-- Identity (B23, M-id, ID-1 … ID-8)
-- ============================================================
SELECT pg_temp.err('ID-1 v1 identity_basis NULL rejected', $q$SELECT pg_temp.std('{"identity_basis":null}')$q$, 'ck_dp1_identity');
SELECT pg_temp.ok('ID-2 v1 exact_simulated_abha_match with confirmer and time accepted', pg_temp.std('{}') IS NOT NULL);
SELECT pg_temp.err('ID-3 exact match with a second clinician rejected',
  $q$SELECT pg_temp.std(jsonb_build_object('identity_second_clinician', (SELECT x2 FROM ids)))$q$, 'ck_dp1_identity');
INSERT INTO st VALUES ('m1', pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician',
  'identity_second_clinician', (SELECT x2 FROM ids)), '{"identity_resolution_ref":"Synthetic bedside wristband ref 01"}'));
SELECT pg_temp.ok('ID-4 / ATT-3 manual_two_clinician complete with reference accepted (forced check)',
  (SELECT identity_basis FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'm1')) = 'manual_two_clinician');
SELECT pg_temp.err('ID-5 manual with the same clinician twice rejected',
  $q$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', (SELECT x FROM ids)), '{"identity_resolution_ref":"Synthetic ref 02"}')$q$,
  'ck_dp1_identity|ck_manual_identity_complete');
SELECT pg_temp.err('ID-5 manual missing second clinician rejected',
  $q$SELECT pg_temp.req('{"identity_basis":"manual_two_clinician"}', '{"identity_resolution_ref":"Synthetic ref 03"}')$q$,
  'ck_dp1_identity|ck_manual_identity_complete');
SELECT pg_temp.err('ID-5 manual missing primary rejected',
  $q$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', (SELECT x2 FROM ids), 'identity_confirmed_by', NULL), '{"identity_resolution_ref":"Synthetic ref 04"}')$q$,
  'ck_dp1_identity|ck_manual_identity_complete');
SELECT pg_temp.err('ID-5 manual missing time rejected',
  $q$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', (SELECT x2 FROM ids), 'identity_confirmed_at', NULL), '{"identity_resolution_ref":"Synthetic ref 05"}')$q$,
  'ck_dp1_identity|ck_manual_identity_complete');
SELECT pg_temp.err('ID-6 manual_two_clinician on a legacy-policy row rejected',
  $q$SELECT pg_temp.leg(jsonb_build_object('policy_version', 'break-glass-v2', 'pathway', 'break_glass', 'identity_basis', 'manual_two_clinician', 'identity_confirmed_by', (SELECT o FROM ids), 'identity_second_clinician', (SELECT x2 FROM ids), 'identity_confirmed_at', now()))$q$,
  'ck_manual_identity_complete');
SELECT pg_temp.err('ID-7 / ATT-3 manual without identity_resolution_ref -> error at forced check',
  $q$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', (SELECT x2 FROM ids)))$q$,
  'identity_resolution_ref');
SELECT pg_temp.ok('ID-8 legacy rows with NULL / exact identity and 008-style confirmation valid',
  (SELECT count(*) FROM emergency_requests WHERE id IN (SELECT v FROM st WHERE k IN ('l_null', 'l_v1', 'l_v2'))) = 3);
-- T1: PostgreSQL reports the first failing CHECK in constraint-name order, so for a v1 row ck_dp1_identity is reported
-- before emergency_requests_identity_basis_check. Both are identity constraints; nothing else is accepted.
SELECT pg_temp.err('M-id unknown identity_basis rejected (v1 row)', $q$SELECT pg_temp.std('{"identity_basis":"face_match"}')$q$,
  'check constraint "(ck_dp1_identity|emergency_requests_identity_basis_check)"');
SELECT pg_temp.err('M-id unknown identity_basis rejected by the replaced column CHECK itself (legacy row)',
  $q$SELECT pg_temp.leg('{"identity_basis":"face_match"}')$q$, 'check constraint "emergency_requests_identity_basis_check"');

-- ============================================================
-- Reason code placeholder (RC-1 … RC-9, ATT-7, ATT-8)
-- ============================================================
SELECT pg_temp.err('RC-1 v1 reason_code NULL rejected', $q$SELECT pg_temp.std('{"reason_code":null,"reason":"reason_code:"}')$q$, 'ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-2 unknown reason_code rejected', $q$SELECT pg_temp.std('{"reason_code":"other","reason":"reason_code:other"}')$q$, 'reason_code_check|ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-3 reason NULL rejected', $q$SELECT pg_temp.std('{"reason":null}')$q$, 'null value|ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-4 placeholder / code mismatch rejected',
  $q$SELECT pg_temp.std('{"reason_code":"unable_to_communicate","reason":"reason_code:major_trauma"}')$q$, 'ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-5 / ATT-7 free text in reason rejected',
  $q$SELECT pg_temp.std('{"reason":"Unconscious after a road traffic accident"}')$q$, 'ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-6 placeholder with different case rejected',
  $q$SELECT pg_temp.std('{"reason":"Reason_code:major_trauma"}')$q$, 'ck_dp1_reason_placeholder');
SELECT pg_temp.err('RC-6 placeholder with extra space rejected',
  $q$SELECT pg_temp.std('{"reason":"reason_code: major_trauma"}')$q$, 'ck_dp1_reason_placeholder');
DO $$
DECLARE c TEXT; n INT := 0;
BEGIN
  FOREACH c IN ARRAY ARRAY['unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma',
                           'altered_mental_status', 'unable_to_communicate'] LOOP
    PERFORM pg_temp.std(jsonb_build_object('reason_code', c, 'reason', 'reason_code:' || c));
    n := n + 1;
  END LOOP;
  PERFORM pg_temp.ok('RC-7 / ATT-7 each of the 5 codes with its placeholder accepted', n = 5);
END $$;
SELECT pg_temp.ok('RC-8 / ATT-8 legacy rows keep free text (NULL code and valid code)',
  pg_temp.leg('{}') IS NOT NULL AND pg_temp.leg('{"policy_version":"break-glass-v2","reason_code":"major_trauma"}') IS NOT NULL
  AND pg_temp.leg('{"policy_version":"break-glass-v1","reason_code":null}') IS NOT NULL);
SELECT pg_temp.ok('RC-9 placeholder code list equals emergency_requests_reason_code_check list',
  (SELECT array_agg(m ORDER BY m) FROM (SELECT DISTINCT (regexp_matches(pg_get_constraintdef(oid), '''([a-z_]+)''', 'g'))[1] AS m
     FROM pg_constraint WHERE conname = 'ck_dp1_reason_placeholder' AND conrelid = 'emergency_requests'::regclass) s)
  = (SELECT array_agg(m ORDER BY m) FROM (SELECT DISTINCT (regexp_matches(pg_get_constraintdef(oid), '''([a-z_]+)''', 'g'))[1] AS m
     FROM pg_constraint WHERE conname = 'emergency_requests_reason_code_check' AND conrelid = 'emergency_requests'::regclass) s));

-- ============================================================
-- Attestations (ATT-1, ATT-4 … ATT-12, deferral)
-- ============================================================
SELECT pg_temp.err('ATT-1 v1 break-glass without attestation -> error at forced check',
  $q$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}')$q$,
  'no complete attestation');
SELECT pg_temp.ok('ATT-1 the check is deferred: insert succeeds, forcing the check fails',
  pg_temp.probe(ARRAY[
    $p$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}', NULL, false)$p$],
    'true') = 'PROBE:true'
  AND pg_temp.probe(ARRAY[
    $p$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}', NULL, false)$p$,
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') ~ 'no complete attestation');
SELECT pg_temp.err('ATT-1 break-glass attestation missing clinical_justification -> error',
  $q$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}', pg_temp.att() - 'clinical_justification')$q$,
  'no complete attestation');
SELECT pg_temp.err('ATT-4 attestation for a legacy NULL-policy request rejected',
  $q$INSERT INTO emergency_request_attestations (request_id, immediate_need, recorded_by) VALUES ((SELECT v FROM st WHERE k = 'l_null'), 'Airway compromise now', (SELECT o FROM ids))$q$,
  'only for a dual-pathway-v1');
SELECT pg_temp.err('ATT-4 attestation for a legacy break-glass-v2 request rejected',
  $q$INSERT INTO emergency_request_attestations (request_id, immediate_need, recorded_by) VALUES ((SELECT v FROM st WHERE k = 'l_v2'), 'Airway compromise now', (SELECT o FROM ids))$q$,
  'only for a dual-pathway-v1');
SELECT pg_temp.err('ATT-5 attestation UPDATE rejected (owner)',
  $q$UPDATE emergency_request_attestations SET immediate_need = 'Rewritten need text' WHERE request_id = (SELECT v FROM st WHERE k = 'b1')$q$, 'Append-only');
SELECT pg_temp.err('ATT-5 attestation DELETE rejected (owner)',
  $q$DELETE FROM emergency_request_attestations WHERE request_id = (SELECT v FROM st WHERE k = 'b1')$q$, 'Append-only');
SELECT pg_temp.as_server(); SET LOCAL ROLE service_role;
SELECT pg_temp.err('ATT-5 attestation UPDATE rejected (service_role)',
  $q$UPDATE emergency_request_attestations SET immediate_need = 'Rewritten need text' WHERE request_id = (SELECT v FROM st WHERE k = 'b1')$q$, 'Append-only');
SELECT pg_temp.err('ATT-5 attestation DELETE rejected (service_role)',
  $q$DELETE FROM emergency_request_attestations WHERE request_id = (SELECT v FROM st WHERE k = 'b1')$q$, 'Append-only');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.err('ATT-6 anon SELECT on attestations denied', $q$SELECT count(*) FROM emergency_request_attestations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT x FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('ATT-6 authenticated (requester) SELECT on attestations denied', $q$SELECT count(*) FROM emergency_request_attestations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('ATT-6 admin SELECT on attestations denied', $q$SELECT count(*) FROM emergency_request_attestations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT doctor FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('ATT-6 same-hospital doctor SELECT on attestations denied', $q$SELECT count(*) FROM emergency_request_attestations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT staff_a FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('ATT-6 same-hospital staff SELECT on attestations denied', $q$SELECT count(*) FROM emergency_request_attestations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.ok('ATT-6 emergency_requests has no narrative or identity-evidence column',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'emergency_requests'
    AND column_name IN ('immediate_need', 'delay_impracticable_reason', 'clinical_justification', 'identity_resolution_ref',
                        'identity_resolution_method', 'identity_resolved_by', 'identity_resolved_at')));
CREATE OR REPLACE FUNCTION pg_temp.att_new(p JSONB) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v UUID := pg_temp.std('{}');
BEGIN
  INSERT INTO emergency_request_attestations (request_id, immediate_need, delay_impracticable_reason, clinical_justification,
      identity_resolution_ref, recorded_by)
    VALUES (v, p->>'immediate_need', p->>'delay_impracticable_reason', p->>'clinical_justification', p->>'identity_resolution_ref',
            CASE WHEN p ? 'recorded_by' THEN (p->>'recorded_by')::uuid ELSE (SELECT x FROM ids) END);
  RETURN v;
END;
$$;
DO $$
DECLARE c TEXT; lo INT; hi INT; okc INT := 0; bad INT := 0;
BEGIN
  FOR c, lo, hi IN SELECT * FROM (VALUES ('immediate_need', 10, 500), ('delay_impracticable_reason', 10, 500),
                                         ('clinical_justification', 30, 1000), ('identity_resolution_ref', 5, 300)) v(c, lo, hi) LOOP
    PERFORM pg_temp.att_new(jsonb_build_object(c, repeat('a', lo))); okc := okc + 1;
    PERFORM pg_temp.att_new(jsonb_build_object(c, repeat('a', hi))); okc := okc + 1;
    BEGIN PERFORM pg_temp.att_new(jsonb_build_object(c, repeat('a', lo - 1))); EXCEPTION WHEN check_violation THEN bad := bad + 1; END;
    BEGIN PERFORM pg_temp.att_new(jsonb_build_object(c, repeat('a', hi + 1))); EXCEPTION WHEN check_violation THEN bad := bad + 1; END;
  END LOOP;
  PERFORM pg_temp.ok('ATT-9 attestation length bounds (at limits accepted, below / above rejected)', okc = 8 AND bad = 8,
    format('accepted=%s rejected=%s', okc, bad));
END $$;
SELECT pg_temp.ok('ATT-10 anon / authenticated have no privilege on attestations',
  NOT has_table_privilege('anon', 'emergency_request_attestations', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  AND NOT has_table_privilege('authenticated', 'emergency_request_attestations', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'));
SELECT pg_temp.ok('ATT-10 anon / authenticated cannot execute any new trigger function',
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['emergency_requests_immutable_fields()', 'emergency_dp1_scope_digest_set()',
      'emergency_attestation_insert_check()', 'emergency_dp1_attestation_check()', 'emergency_decision_digest_bind()',
      'emergency_breakglass_authorization_bind()', 'emergency_grant_renewal_bind()']) f
    WHERE has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')));
SELECT pg_temp.ok('ATT-11 recorded_by = requester accepted', pg_temp.att_new('{"immediate_need":"Airway compromise now"}') IS NOT NULL);
SELECT pg_temp.err('ATT-12 recorded_by = second clinician rejected',
  $q$SELECT pg_temp.att_new(jsonb_build_object('immediate_need', 'Airway compromise now', 'recorded_by', (SELECT x2 FROM ids)))$q$, 'recorded_by');
SELECT pg_temp.err('ATT-12 recorded_by = other clinician rejected',
  $q$SELECT pg_temp.att_new(jsonb_build_object('immediate_need', 'Airway compromise now', 'recorded_by', (SELECT o FROM ids)))$q$, 'recorded_by');
SELECT pg_temp.err('ATT-12 recorded_by = admin rejected',
  $q$SELECT pg_temp.att_new(jsonb_build_object('immediate_need', 'Airway compromise now', 'recorded_by', (SELECT admin FROM ids)))$q$, 'recorded_by');
SELECT pg_temp.err('ATT-12 recorded_by NULL rejected',
  $q$SELECT pg_temp.att_new('{"immediate_need":"Airway compromise now","recorded_by":null}')$q$, 'recorded_by|null value');

-- ============================================================
-- Pathway / policy binding and immutability (K14 … K19, IM-1 … IM-14)
-- ============================================================
SELECT pg_temp.im('IM-1 / K14 v1 policy_version -> NULL', (SELECT v FROM st WHERE k = 'a1'), 'policy_version = NULL', 'policy_version is immutable');
SELECT pg_temp.im('IM-2 v1 policy_version -> break-glass-v1', (SELECT v FROM st WHERE k = 'a1'), $s$policy_version = 'break-glass-v1'$s$, 'policy_version is immutable');
SELECT pg_temp.im('IM-3 / K14 v1 policy_version -> break-glass-v2', (SELECT v FROM st WHERE k = 'a1'), $s$policy_version = 'break-glass-v2'$s$, 'policy_version is immutable');
SELECT pg_temp.im('IM-4 v1 standard_otp -> critical_break_glass', (SELECT v FROM st WHERE k = 'a1'),
  $s$pathway = 'critical_break_glass', incapacity_attested = true, requested_duration_minutes = 30$s$, 'pathway is immutable');
SELECT pg_temp.im('IM-5 v1 critical_break_glass -> standard_otp', (SELECT v FROM st WHERE k = 'b1'), $s$pathway = 'standard_otp'$s$, 'pathway is immutable');
SELECT pg_temp.im('IM-6 / K16 v1 -> legacy shape (pathway and policy NULL)', (SELECT v FROM st WHERE k = 'a1'),
  'pathway = NULL, policy_version = NULL', 'policy_version is immutable');
SELECT pg_temp.im('IM-7 / K17 legacy NULL row -> v1 critical_break_glass', (SELECT v FROM st WHERE k = 'l_null'),
  $s$policy_version = 'dual-pathway-v1', pathway = 'critical_break_glass', reason_code = 'major_trauma', reason = 'reason_code:major_trauma',
     emergency_summary_scope = true, allowed_record_types = '{lab_report}', capacity_status = 'lacks_capacity', incapacity_attested = true,
     requested_duration_minutes = 30, preference_snapshot_version = 0$s$, 'policy_version is immutable');
SELECT pg_temp.im('IM-8 legacy break-glass-v2 -> dual-pathway-v1', (SELECT v FROM st WHERE k = 'l_v2'), $s$policy_version = 'dual-pathway-v1'$s$, 'policy_version is immutable');
SELECT pg_temp.im('IM-9 legacy contact_verification -> break_glass', (SELECT v FROM st WHERE k = 'l_v2c'), $s$pathway = 'break_glass'$s$, 'pathway is immutable');
SELECT pg_temp.im('IM-10 legacy break-glass-v1 -> break-glass-v2', (SELECT v FROM st WHERE k = 'l_v1'), $s$policy_version = 'break-glass-v2'$s$, 'policy_version is immutable');
SELECT pg_temp.im('IM-10 legacy NULL -> break-glass-v1', (SELECT v FROM st WHERE k = 'l_null'), $s$policy_version = 'break-glass-v1'$s$, 'policy_version is immutable');
SELECT pg_temp.im('K15 legacy row pathway -> standard_otp', (SELECT v FROM st WHERE k = 'l_v2'), $s$pathway = 'standard_otp'$s$, 'pathway is immutable');
SELECT pg_temp.im('IM-11 v1 reason_code changed with matching placeholder', (SELECT v FROM st WHERE k = 'a1'),
  $s$reason_code = 'unable_to_communicate', reason = 'reason_code:unable_to_communicate'$s$, 'reason_code is immutable');
SELECT pg_temp.im('IM-12 v1 reason placeholder changed', (SELECT v FROM st WHERE k = 'a1'),
  $s$reason = 'reason_code:unable_to_communicate'$s$, 'reason is immutable');
SELECT pg_temp.im('IM-12 v1 reason -> free text', (SELECT v FROM st WHERE k = 'a1'), $s$reason = 'Some free narrative text here'$s$, 'reason is immutable');
SELECT pg_temp.im('IM-13 v1 reason_code -> NULL', (SELECT v FROM st WHERE k = 'a1'), 'reason_code = NULL', 'reason_code is immutable');
SELECT pg_temp.im('IM-C v1 incapacity_attested changed', (SELECT v FROM st WHERE k = 'b1'), 'incapacity_attested = NULL', 'incapacity_attested is immutable');
DO $$
DECLARE a UUID := (SELECT v FROM st WHERE k = 'a1'); l UUID := (SELECT v FROM st WHERE k = 'l_null'); b JSONB; ok BOOLEAN;
BEGIN
  SELECT to_jsonb(e) - 'updated_at' INTO b FROM emergency_requests e WHERE id = a;
  UPDATE emergency_requests SET policy_version = policy_version, pathway = pathway, reason_code = reason_code, reason = reason WHERE id IN (a, l);
  INSERT INTO emergency_requests SELECT * FROM emergency_requests WHERE id = a
    ON CONFLICT (id) DO UPDATE SET policy_version = EXCLUDED.policy_version, pathway = EXCLUDED.pathway,
      reason_code = EXCLUDED.reason_code, reason = EXCLUDED.reason, allowed_record_types = EXCLUDED.allowed_record_types,
      scope_digest = EXCLUDED.scope_digest;
  PERFORM pg_temp.flush();
  ok := (SELECT to_jsonb(e) - 'updated_at' FROM emergency_requests e WHERE id = a) = b;
  PERFORM pg_temp.ok('IM-14 same-value UPDATEs and ON CONFLICT DO UPDATE with identical values succeed', ok);
EXCEPTION WHEN OTHERS THEN
  PERFORM pg_temp.ok('IM-14 same-value UPDATEs and ON CONFLICT DO UPDATE with identical values succeed', false, SQLERRM);
END $$;
DO $$
DECLARE r UUID := pg_temp.std('{}');
BEGIN
  UPDATE emergency_requests SET status = 'rejected', decision_reason = 'synthetic_denial', closed_at = now(),
    closure_reason = 'synthetic', expires_at = now() + interval '5 minutes' WHERE id = r;
  PERFORM pg_temp.ok('K18 v1 status / expiry / closure-only UPDATE accepted', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('K18 v1 status / expiry / closure-only UPDATE accepted', false, SQLERRM);
END $$;
DO $$
BEGIN
  UPDATE emergency_requests SET status = 'active', approved_at = now(), expires_at = now() + interval '10 minutes'
    WHERE id = (SELECT v FROM st WHERE k = 'l_v1');
  UPDATE emergency_requests SET status = 'expired', closed_at = now(), closure_reason = 'synthetic close'
    WHERE id = (SELECT v FROM st WHERE k = 'l_v1');
  PERFORM pg_temp.ok('K19 legacy status / closure UPDATEs (004/008/009 style) accepted', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('K19 legacy status / closure UPDATEs (004/008/009 style) accepted', false, SQLERRM);
END $$;

-- ============================================================
-- Scope digest at insert (SC-INS-1 … 5)
-- ============================================================
SELECT pg_temp.ok('SC-INS-1 v1 digest computed at insert and equals emergency_scope_digest(row inputs)',
  (SELECT scope_digest = emergency_scope_digest(policy_version, pathway, patient_id, requester_id, hospital_id, emergency_summary_scope,
     allowed_record_types, requested_duration_minutes, preference_snapshot_version) AND scope_digest ~ '^[0-9a-f]{64}$'
   FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'a1')));
SELECT pg_temp.err('SC-INS-2 supplied wrong digest rejected',
  $q$SELECT pg_temp.std(jsonb_build_object('scope_digest', repeat('a', 64)))$q$, 'does not match');
SELECT pg_temp.err('SC-INS-2 supplied non-hex digest rejected', $q$SELECT pg_temp.std('{"scope_digest":"XYZ"}')$q$, 'does not match|ck_scope_digest_hex');
SELECT pg_temp.err('SC-INS-3 missing requested_duration_minutes rejected',
  $q$SELECT pg_temp.std('{"requested_duration_minutes":null}')$q$, 'ck_dp1_(scope_complete|duration)');
SELECT pg_temp.err('SC-INS-3 missing preference_snapshot_version rejected',
  $q$SELECT pg_temp.std('{"preference_snapshot_version":null}')$q$, 'ck_dp1_scope_complete');
SELECT pg_temp.err('SC-INS-4 duplicate categories rejected',
  $q$SELECT pg_temp.std('{"allowed_record_types":["lab_report","lab_report"]}')$q$, 'ck_dp1_categories_distinct');
DO $$
DECLARE i ids%ROWTYPE; base TEXT; v TEXT[]; ok BOOLEAN;
BEGIN
  SELECT * INTO i FROM ids;
  base := emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', 60, 0);
  ok := base = emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{radiology,lab_report}', 60, 0);
  v := ARRAY[
    emergency_scope_digest('future-x', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'critical_break_glass', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.p2, i.x, i.hosp_a, true, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.o, i.hosp_a, true, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_b, true, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, false, '{lab_report,radiology}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report}', 60, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', 61, 0),
    emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', 60, 1)];
  ok := ok AND base <> ALL (v) AND (SELECT count(DISTINCT d) FROM unnest(v) d) = 9
        AND emergency_scope_digest('dual-pathway-v1', 'standard_otp', i.alice, i.x, i.hosp_a, true, '{lab_report,radiology}', NULL, 0) IS NULL;
  PERFORM pg_temp.ok('SC-INS-5 digest deterministic under category order; each of the 9 inputs changes it; STRICT', ok);
END $$;

-- Pathway A fixture: a2 (two categories, approved decision), a3 (summary false, declined decision)
INSERT INTO st VALUES ('a2', pg_temp.std('{"allowed_record_types":["lab_report","radiology"]}'));
INSERT INTO st VALUES ('a3', pg_temp.std('{"emergency_summary_scope":false,"allowed_record_types":["lab_report"]}'));
INSERT INTO st VALUES ('d2', pg_temp.dec((SELECT v FROM st WHERE k = 'a2')));
SELECT pg_temp.ok('DEC-1 approved decision with matching digest accepted', (SELECT v FROM st WHERE k = 'd2') IS NOT NULL);
INSERT INTO st VALUES ('d3', pg_temp.dec((SELECT v FROM st WHERE k = 'a3'), '{"decision":"declined"}'));
SELECT pg_temp.ok('DEC-7 declined decision stores the digest of what was declined',
  (SELECT d.scope_digest = r.scope_digest FROM emergency_request_decisions d JOIN emergency_requests r ON r.id = d.request_id
   WHERE d.id = (SELECT v FROM st WHERE k = 'd3')));
SELECT pg_temp.err('DEC-2 decision with mismatched digest rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a3'), jsonb_build_object('scope_digest', repeat('c', 64)))$q$, 'scope_digest_mismatch');
SELECT pg_temp.err('DEC-3 decision with NULL digest rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a3'), '{"scope_digest":null}')$q$, 'null value|scope_digest');
SELECT pg_temp.err('DEC-4 second approved decision rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a2'))$q$, 'ux_emergency_request_decisions_one_approval');
SELECT pg_temp.err('DEC-5 decision UPDATE rejected',
  $q$UPDATE emergency_request_decisions SET scope_digest = repeat('d', 64) WHERE id = (SELECT v FROM st WHERE k = 'd2')$q$, 'Append-only');
SELECT pg_temp.err('DEC-5 decision DELETE rejected',
  $q$DELETE FROM emergency_request_decisions WHERE id = (SELECT v FROM st WHERE k = 'd2')$q$, 'Append-only');
SELECT pg_temp.err('DEC-6 / XP-2 decision on a critical_break_glass request rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'b1'))$q$, 'standard_otp request');
SELECT pg_temp.err('DEC-6 decided_by_kind clinician_break_glass rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a3'), '{"decided_by_kind":"clinician_break_glass"}')$q$, 'decided_by_kind');
SELECT pg_temp.err('DEC-8 decision with a different preference snapshot rejected',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a3'), '{"preference_snapshot_version":1}')$q$, 'preference snapshot mismatch');
-- PL/pgSQL checks EXECUTE once per transaction for a cached expression. Owner inserts above already ran this trigger,
-- so drop cached plans; otherwise the helper's permission check would be skipped here (never the case in a fresh session).
DISCARD PLANS;
SELECT pg_temp.as_server(); SET LOCAL ROLE service_role;
SELECT pg_temp.err('§2.6d-2g direct service_role decision insert fails (helper not executable)',
  $q$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'a3'))$q$, 'permission denied');
SELECT pg_temp.err('§2.6d-2g service_role cannot execute the validator',
  $q$SELECT emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$q$, 'permission denied');
RESET ROLE;

-- Pathway B fixture: b1 gets its clinician authorization
INSERT INTO st VALUES ('g1', pg_temp.bga((SELECT v FROM st WHERE k = 'b1')));
SELECT pg_temp.ok('BGA-1 valid clinician authorization accepted', (SELECT v FROM st WHERE k = 'g1') IS NOT NULL);
INSERT INTO st VALUES ('b4', pg_temp.bg('{}'));

-- ============================================================
-- Validator (VAL-1 … VAL-7) and pathway separation (XP-1 … XP-5)
-- ============================================================
SELECT pg_temp.ok('VAL-1 / PV-8 intact Pathway A request with approved decision is valid (snapshot 0, no preferences)',
  pg_temp.valid((SELECT v FROM st WHERE k = 'a2')));
SELECT pg_temp.ok('VAL-1 intact Pathway B request with clinician authorization is valid', pg_temp.valid((SELECT v FROM st WHERE k = 'b1')));
SELECT pg_temp.ok('VAL-2 Pathway A without an approved decision is invalid', NOT pg_temp.valid((SELECT v FROM st WHERE k = 'a3')));
SELECT pg_temp.ok('VAL-2 Pathway B without a clinician authorization is invalid', NOT pg_temp.valid((SELECT v FROM st WHERE k = 'b4')));
SELECT pg_temp.flush();
SELECT pg_temp.ok('VAL-3 tampered request row (scope change, digest not updated) is invalid',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_requests DISABLE TRIGGER trg_emergency_requests_immutable_fields',
    $p$UPDATE emergency_requests SET allowed_record_types = '{lab_report}' WHERE id = (SELECT v FROM st WHERE k = 'a2')$p$,
    'ALTER TABLE emergency_requests ENABLE TRIGGER trg_emergency_requests_immutable_fields'],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$e$) = 'PROBE:false');
SELECT pg_temp.ok('VAL-4 tampered request row with a recomputed digest is invalid (decision mismatch)',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_requests DISABLE TRIGGER trg_emergency_requests_immutable_fields',
    $p$UPDATE emergency_requests SET allowed_record_types = '{lab_report}', scope_digest = emergency_scope_digest(policy_version, pathway,
       patient_id, requester_id, hospital_id, emergency_summary_scope, '{lab_report}', requested_duration_minutes, preference_snapshot_version)
       WHERE id = (SELECT v FROM st WHERE k = 'a2')$p$,
    'ALTER TABLE emergency_requests ENABLE TRIGGER trg_emergency_requests_immutable_fields'],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$e$) = 'PROBE:false');
SELECT pg_temp.ok('VAL-5 tampered decision digest is invalid',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_request_decisions DISABLE TRIGGER trg_emergency_request_decisions_append_only',
    $p$UPDATE emergency_request_decisions SET scope_digest = repeat('e', 64) WHERE id = (SELECT v FROM st WHERE k = 'd2')$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$e$) = 'PROBE:false');
SELECT pg_temp.ok('VAL-6 legacy rows (NULL, v1, v2) are never valid',
  NOT pg_temp.valid((SELECT v FROM st WHERE k = 'l_null')) AND NOT pg_temp.valid((SELECT v FROM st WHERE k = 'l_v1'))
  AND NOT pg_temp.valid((SELECT v FROM st WHERE k = 'l_v2')));
SELECT pg_temp.ok('VAL-7 anon / authenticated cannot execute validator, digest, distinct or preference-version functions',
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['emergency_scope_is_valid(uuid)',
      'emergency_scope_digest(text,text,uuid,uuid,uuid,boolean,record_type[],integer,integer)',
      'emergency_record_types_distinct(record_type[])', 'emergency_current_preference_version(uuid)']) f
    WHERE has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')));
SELECT pg_temp.ok('§2.6d-2g service_role executes digest and distinct only; logic functions SECURITY INVOKER',
  has_function_privilege('service_role', 'emergency_scope_digest(text,text,uuid,uuid,uuid,boolean,record_type[],integer,integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'emergency_record_types_distinct(record_type[])', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'emergency_scope_is_valid(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'emergency_current_preference_version(uuid)', 'EXECUTE')
  AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('emergency_scope_is_valid', 'emergency_scope_digest',
      'emergency_record_types_distinct', 'emergency_current_preference_version') AND (prosecdef OR proconfig IS NULL))
  AND (SELECT provolatile FROM pg_proc WHERE oid = 'emergency_scope_digest(text,text,uuid,uuid,uuid,boolean,record_type[],integer,integer)'::regprocedure) = 'i'
  AND (SELECT proisstrict FROM pg_proc WHERE oid = 'emergency_scope_digest(text,text,uuid,uuid,uuid,boolean,record_type[],integer,integer)'::regprocedure)
  AND (SELECT provolatile FROM pg_proc WHERE oid = 'emergency_scope_is_valid(uuid)'::regprocedure) = 'v');
SELECT pg_temp.err('XP-1 clinician authorization for a standard_otp request rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'a3'))$q$, 'critical_break_glass request');
-- T3: XP-3 / XP-4 each use a FRESH request with no other record. The control with the correct record kind on an
-- identical fresh request is TRUE, so FALSE can only come from the record kind.
SELECT pg_temp.ok('XP-3 control: fresh Pathway A request with a real approved consent decision is valid',
  pg_temp.probe(ARRAY[$p$INSERT INTO st VALUES ('xp3c', pg_temp.std('{}'))$p$,
    $p$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'xp3c'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'xp3c'))$e$) = 'PROBE:true');
SELECT pg_temp.ok('XP-3 fresh Pathway A request whose only record is a planted matching clinician authorization is invalid',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_breakglass_authorizations DISABLE TRIGGER trg_breakglass_authorization_bind',
    $p$INSERT INTO st VALUES ('xp3', pg_temp.std('{}'))$p$,
    $p$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'xp3'))$p$],
    $e$(SELECT count(*) FROM emergency_request_decisions WHERE request_id = (SELECT v FROM st WHERE k = 'xp3')) = 0
       AND (SELECT count(*) FROM emergency_breakglass_authorizations b JOIN emergency_requests r ON r.id = b.request_id
            WHERE b.request_id = (SELECT v FROM st WHERE k = 'xp3') AND b.scope_digest = r.scope_digest
              AND b.clinician_id = r.requester_id) = 1
       AND NOT emergency_scope_is_valid((SELECT v FROM st WHERE k = 'xp3'))$e$) = 'PROBE:true');
SELECT pg_temp.ok('XP-4 control: fresh Pathway B request with a real clinician authorization is valid',
  pg_temp.probe(ARRAY[$p$INSERT INTO st VALUES ('xp4c', pg_temp.bg('{}'))$p$,
    $p$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'xp4c'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'xp4c'))$e$) = 'PROBE:true');
SELECT pg_temp.ok('XP-4 fresh Pathway B request whose only record is a planted matching approved decision is invalid',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_request_decisions DISABLE TRIGGER trg_decision_digest_bind',
    $p$INSERT INTO st VALUES ('xp4', pg_temp.bg('{}'))$p$,
    $p$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'xp4'))$p$],
    $e$(SELECT count(*) FROM emergency_breakglass_authorizations WHERE request_id = (SELECT v FROM st WHERE k = 'xp4')) = 0
       AND (SELECT count(*) FROM emergency_request_decisions d JOIN emergency_requests r ON r.id = d.request_id
            WHERE d.request_id = (SELECT v FROM st WHERE k = 'xp4') AND d.decision = 'approved'
              AND d.scope_digest = r.scope_digest) = 1
       AND NOT emergency_scope_is_valid((SELECT v FROM st WHERE k = 'xp4'))$e$) = 'PROBE:true');
SELECT pg_temp.ok('XP-5 request with records of both kinds is invalid (Pathway B with planted decision)',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_request_decisions DISABLE TRIGGER trg_decision_digest_bind',
    $p$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'b1'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'b1'))$e$) = 'PROBE:false');
SELECT pg_temp.ok('XP-5 request with records of both kinds is invalid (Pathway A with planted authorization)',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_breakglass_authorizations DISABLE TRIGGER trg_breakglass_authorization_bind',
    $p$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'a2'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$e$) = 'PROBE:false');

-- ============================================================
-- Scope freeze (SC-1 … SC-16) and identity freeze (IDF-1 … IDF-8)
-- ============================================================
SELECT pg_temp.im('SC-1 patient_id changed', (SELECT v FROM st WHERE k = 'a2'), format('patient_id = %L', (SELECT p2 FROM ids)), 'patient_id is immutable');
SELECT pg_temp.im('SC-2 requester_id changed', (SELECT v FROM st WHERE k = 'a2'), format('requester_id = %L', (SELECT o FROM ids)), 'requester_id is immutable');
SELECT pg_temp.im('SC-3 hospital_id -> Hospital B', (SELECT v FROM st WHERE k = 'a2'), format('hospital_id = %L', (SELECT hosp_b FROM ids)), 'hospital_id is immutable');
SELECT pg_temp.im('SC-4 category added', (SELECT v FROM st WHERE k = 'a2'), $s$allowed_record_types = '{lab_report,radiology,discharge_summary}'$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-5 category removed', (SELECT v FROM st WHERE k = 'a2'), $s$allowed_record_types = '{lab_report}'$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-5 same set reordered', (SELECT v FROM st WHERE k = 'a2'), $s$allowed_record_types = '{radiology,lab_report}'$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-6 summary true -> false', (SELECT v FROM st WHERE k = 'a2'), 'emergency_summary_scope = false', 'emergency_summary_scope is immutable');
SELECT pg_temp.im('SC-6 summary false -> true', (SELECT v FROM st WHERE k = 'a3'), 'emergency_summary_scope = true', 'emergency_summary_scope is immutable');
SELECT pg_temp.im('SC-7 requested_duration_minutes changed', (SELECT v FROM st WHERE k = 'a2'), 'requested_duration_minutes = 61', 'requested_duration_minutes is immutable');
SELECT pg_temp.im('SC-8 preference_snapshot_version changed', (SELECT v FROM st WHERE k = 'a2'), 'preference_snapshot_version = 1', 'preference_snapshot_version is immutable');
SELECT pg_temp.im('SC-9 scope_digest alone changed', (SELECT v FROM st WHERE k = 'a2'), $s$scope_digest = repeat('f', 64)$s$, 'scope_digest is immutable');
SELECT pg_temp.im('SC-10 scope_digest -> NULL', (SELECT v FROM st WHERE k = 'a2'), 'scope_digest = NULL', 'scope_digest is immutable');
SELECT pg_temp.im('SC-11 several scope fields together', (SELECT v FROM st WHERE k = 'a2'),
  $s$allowed_record_types = '{lab_report}', emergency_summary_scope = false, requested_duration_minutes = 30$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-12 scope change with correctly recomputed digest', (SELECT v FROM st WHERE k = 'a2'),
  $s$allowed_record_types = '{lab_report}', scope_digest = emergency_scope_digest(policy_version, pathway, patient_id, requester_id,
     hospital_id, emergency_summary_scope, '{lab_report}', requested_duration_minutes, preference_snapshot_version)$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-13 pathway change with recomputed digest', (SELECT v FROM st WHERE k = 'a2'),
  $s$pathway = 'critical_break_glass', scope_digest = emergency_scope_digest(policy_version, 'critical_break_glass', patient_id, requester_id,
     hospital_id, emergency_summary_scope, allowed_record_types, requested_duration_minutes, preference_snapshot_version)$s$, 'pathway is immutable');
SELECT pg_temp.im('SC-14 policy change with recomputed digest', (SELECT v FROM st WHERE k = 'a2'),
  $s$policy_version = 'future-x', scope_digest = emergency_scope_digest('future-x', pathway, patient_id, requester_id,
     hospital_id, emergency_summary_scope, allowed_record_types, requested_duration_minutes, preference_snapshot_version)$s$, 'policy_version is immutable');
DO $$
BEGIN
  UPDATE emergency_requests SET patient_id = patient_id, requester_id = requester_id, hospital_id = hospital_id,
    allowed_record_types = allowed_record_types, emergency_summary_scope = emergency_summary_scope,
    requested_duration_minutes = requested_duration_minutes, preference_snapshot_version = preference_snapshot_version,
    scope_digest = scope_digest WHERE id = (SELECT v FROM st WHERE k = 'a2');
  PERFORM pg_temp.ok('SC-15 same-value UPDATE of every scope field and the digest succeeds', pg_temp.valid((SELECT v FROM st WHERE k = 'a2')));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('SC-15 same-value UPDATE of every scope field and the digest succeeds', false, SQLERRM);
END $$;
SELECT pg_temp.im('SC-16 legacy row allowed_record_types changed', (SELECT v FROM st WHERE k = 'l_v2'), $s$allowed_record_types = '{radiology}'$s$, 'allowed_record_types is immutable');
SELECT pg_temp.im('SC-16 legacy row patient_id changed', (SELECT v FROM st WHERE k = 'l_null'), format('patient_id = %L', (SELECT p2 FROM ids)), 'patient_id is immutable');
SELECT pg_temp.im('IDF-1 v1 identity_basis changed', (SELECT v FROM st WHERE k = 'a2'),
  format('identity_basis = %L, identity_second_clinician = %L', 'manual_two_clinician', (SELECT x2 FROM ids)), 'identity_basis is immutable');
SELECT pg_temp.im('IDF-2 v1 identity_confirmed_by changed', (SELECT v FROM st WHERE k = 'a2'), format('identity_confirmed_by = %L', (SELECT o FROM ids)), 'identity_confirmed_by is immutable');
SELECT pg_temp.im('IDF-3 v1 identity_confirmed_at changed', (SELECT v FROM st WHERE k = 'a2'), $s$identity_confirmed_at = now() - interval '1 hour'$s$, 'identity_confirmed_at is immutable');
SELECT pg_temp.im('IDF-4 v1 manual second clinician changed', (SELECT v FROM st WHERE k = 'm1'), format('identity_second_clinician = %L', (SELECT o FROM ids)), 'identity_second_clinician is immutable');
SELECT pg_temp.im('IDF-4 v1 manual second clinician cleared', (SELECT v FROM st WHERE k = 'm1'), 'identity_second_clinician = NULL', 'identity_second_clinician is immutable');
SELECT pg_temp.im('IDF-5 legacy v2 row with confirmed identity: identity field changed', (SELECT v FROM st WHERE k = 'l_v2'),
  format('identity_confirmed_by = %L', (SELECT x FROM ids)), 'identity_confirmed_by is immutable');
SELECT pg_temp.im('IDF-5 legacy v1 row with confirmed identity: identity_basis cleared', (SELECT v FROM st WHERE k = 'l_v1'),
  'identity_basis = NULL', 'identity_basis is immutable');
SELECT pg_temp.ok('IDF-6 legacy row never confirmed: identity-field UPDATE allowed',
  pg_temp.probe(ARRAY[format($p$UPDATE emergency_requests SET identity_basis = 'exact_simulated_abha_match', identity_confirmed_by = %L WHERE id = %L$p$,
    (SELECT o FROM ids), (SELECT v FROM st WHERE k = 'l_null'))],
    format('(SELECT identity_basis FROM emergency_requests WHERE id = %L)', (SELECT v FROM st WHERE k = 'l_null'))) = 'PROBE:exact_simulated_abha_match');
DO $$
DECLARE old_id UUID := pg_temp.std('{"allowed_record_types":["lab_report"]}'); new_id UUID;
BEGIN
  UPDATE emergency_requests SET status = 'expired', closed_at = now(), closure_reason = 'identity_reverification' WHERE id = old_id;
  new_id := pg_temp.std(jsonb_build_object('related_request_id', old_id));
  PERFORM pg_temp.ok('IDF-7 (DB part) revoke for identity_reverification, then a new related request with fresh identity',
    (SELECT related_request_id FROM emergency_requests WHERE id = new_id) = old_id
    AND NOT pg_temp.valid(new_id));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('IDF-7 (DB part) revoke then new related request', false, SQLERRM);
END $$;
SELECT pg_temp.im('IDF-8 identity change with a recomputed (unchanged) digest', (SELECT v FROM st WHERE k = 'a2'),
  format($s$identity_confirmed_by = %L, scope_digest = emergency_scope_digest(policy_version, pathway, patient_id, requester_id,
     hospital_id, emergency_summary_scope, allowed_record_types, requested_duration_minutes, preference_snapshot_version)$s$, (SELECT o FROM ids)),
  'identity_confirmed_by is immutable');

-- ============================================================
-- Clinician authorization record (BGA-2 … BGA-8)
-- ============================================================
SELECT pg_temp.err('BGA-2 clinician = second clinician rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), jsonb_build_object('clinician_id', (SELECT x2 FROM ids)))$q$, 'clinician must be the requester');
SELECT pg_temp.err('BGA-2 clinician = admin rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), jsonb_build_object('clinician_id', (SELECT admin FROM ids)))$q$, 'clinician must be the requester');
SELECT pg_temp.err('BGA-3 hospital mismatch rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), jsonb_build_object('hospital_id', (SELECT hosp_b FROM ids)))$q$, 'hospital mismatch');
CREATE OR REPLACE FUNCTION pg_temp.perm_probe(p_set TEXT, p_expr TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT pg_temp.probe(ARRAY[format('UPDATE emergency_actor_permissions SET %s WHERE user_id = %L', p_set, (SELECT x FROM ids))], p_expr) $$;
CREATE OR REPLACE FUNCTION pg_temp.bga_b4() RETURNS TEXT LANGUAGE sql AS $$
  SELECT format('pg_temp.bga(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'b4')) $$;
SELECT pg_temp.ok('BGA-3 permission inactive -> authorization rejected', pg_temp.perm_probe('active = false', pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA-3 permission suspended -> authorization rejected', pg_temp.perm_probe($s$status = 'suspended'$s$, pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA-3 permission revoked -> authorization rejected',
  pg_temp.perm_probe($s$status = 'revoked', active = false, revoked_at = now()$s$, pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA-3 permission expired -> authorization rejected', pg_temp.perm_probe($s$valid_until = now()$s$, pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA-3 / CRV-8 permission lacks allow_break_glass -> authorization rejected',
  pg_temp.perm_probe('allow_break_glass = false', pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA-3 permission at another hospital -> authorization rejected',
  pg_temp.perm_probe(format('hospital_id = %L', (SELECT hosp_b FROM ids)), pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('CRV-4 valid_from in the future -> authorization rejected',
  pg_temp.perm_probe($s$valid_from = now() + interval '1 hour'$s$, pg_temp.bga_b4()) ~ 'credential invalid');
SELECT pg_temp.ok('BGA positive control: same insert with the live permission succeeds', pg_temp.probe(NULL, pg_temp.bga_b4()) = 'PROBE:true');
SELECT pg_temp.err('BGA-4 digest mismatch rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), jsonb_build_object('scope_digest', repeat('0', 64)))$q$, 'scope_digest_mismatch');
SELECT pg_temp.err('BGA-4 digest NULL rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), '{"scope_digest":null}')$q$, 'null value|scope_digest');
SELECT pg_temp.err('BGA-5 snapshot mismatch rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), '{"preference_snapshot_version":2}')$q$, 'preference snapshot mismatch');
SELECT pg_temp.ok('BGA-5 preferences changed since request creation -> authorization rejected',
  pg_temp.probe(ARRAY[format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids))], pg_temp.bga_b4()) ~ 'preference_version_changed');
SELECT pg_temp.err('BGA-6 second authorization for the same request rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b1'))$q$, 'emergency_breakglass_authorizations_request_id_key|duplicate key');
SELECT pg_temp.err('BGA-7 authorization UPDATE rejected',
  $q$UPDATE emergency_breakglass_authorizations SET attestation_present = true WHERE id = (SELECT v FROM st WHERE k = 'g1')$q$, 'Append-only');
SELECT pg_temp.err('BGA-7 authorization DELETE rejected',
  $q$DELETE FROM emergency_breakglass_authorizations WHERE id = (SELECT v FROM st WHERE k = 'g1')$q$, 'Append-only');
SELECT pg_temp.err('BGA attestation_present false rejected',
  $q$SELECT pg_temp.bga((SELECT v FROM st WHERE k = 'b4'), '{"attestation_present":false}')$q$, 'attestation_present');
SET LOCAL ROLE anon;
SELECT pg_temp.err('BGA-8 anon SELECT denied', $q$SELECT count(*) FROM emergency_breakglass_authorizations$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('BGA-8 admin SELECT denied', $q$SELECT count(*) FROM emergency_breakglass_authorizations$q$, 'permission denied');
SELECT pg_temp.err('BGA-8 admin INSERT denied',
  $q$INSERT INTO emergency_breakglass_authorizations (request_id, clinician_id, hospital_id, permission_snapshot, authorization_basis, scope_digest, preference_snapshot_version, attestation_present) VALUES ((SELECT v FROM st WHERE k = 'b4'), (SELECT x FROM ids), (SELECT hosp_a FROM ids), '{}', 'credentialed_clinician_critical_break_glass', repeat('0', 64), 0, true)$q$,
  'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT x FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('BGA-8 authenticated clinician SELECT denied', $q$SELECT count(*) FROM emergency_breakglass_authorizations$q$, 'permission denied');
RESET ROLE;

-- ============================================================
-- Renewals (B14 DB part, PV-4, CRV-6)
-- ============================================================
SELECT pg_temp.ok('Renewal bound to digest and snapshot accepted (probe)',
  pg_temp.probe(NULL, format('pg_temp.ren(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'b1'))) = 'PROBE:true');
SELECT pg_temp.err('Renewal on a standard_otp request rejected', $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'a2'))$q$, 'critical_break_glass request');
SELECT pg_temp.err('Renewal by another actor rejected',
  $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'b1'), jsonb_build_object('actor_id', (SELECT o FROM ids)))$q$, 'actor must be the requester');
SELECT pg_temp.err('Renewal with mismatched digest rejected',
  $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'b1'), jsonb_build_object('scope_digest', repeat('1', 64)))$q$, 'scope_digest_mismatch');
SELECT pg_temp.err('Renewal without a clinician authorization rejected', $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'b4'))$q$, 'missing_clinician_authorization');
SELECT pg_temp.err('Renewal renewal_no 4 rejected', $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'b1'), '{"renewal_no":4}')$q$, 'renewal_no');
SELECT pg_temp.err('Renewal minutes 61 rejected', $q$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'b1'), '{"granted_minutes":61}')$q$, 'granted_minutes');
SELECT pg_temp.ok('PV-4 renewal after a preference change rejected',
  pg_temp.probe(ARRAY[format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids))],
    format('pg_temp.ren(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'b1'))) ~ 'preference_version_changed');
SELECT pg_temp.ok('CRV-6 renewal after credential revocation rejected',
  pg_temp.perm_probe($s$status = 'revoked', active = false, revoked_at = now()$s$,
    format('pg_temp.ren(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'b1'))) ~ 'credential invalid');
SELECT pg_temp.ok('CRV-8 renewal without allow_break_glass rejected',
  pg_temp.perm_probe('allow_break_glass = false', format('pg_temp.ren(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'b1'))) ~ 'credential invalid');

-- ============================================================
-- Preference-version invalidation (PV-1 … PV-10, PV-13 static)
-- ============================================================
INSERT INTO st VALUES ('a5', pg_temp.std('{}'));
SELECT pg_temp.ok('PV-1 consent decision after a preference change rejected; validator false',
  pg_temp.probe(ARRAY[format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids))],
    format('pg_temp.dec(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'a5'))) ~ 'preference_version_changed');
SELECT pg_temp.ok('PV-1 a new request with snapshot N+1 and a new approval is valid',
  pg_temp.probe(ARRAY[format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids)),
    $p$INSERT INTO st VALUES ('pv1', pg_temp.std('{"preference_snapshot_version":1}'))$p$,
    $p$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'pv1'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'pv1'))$e$) = 'PROBE:true');
SELECT pg_temp.ok('PV-2 approved at N, preferences -> N+1: validator false (not activatable)',
  pg_temp.probe(ARRAY[format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids))],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'a2'))$e$) = 'PROBE:false');
SELECT pg_temp.ok('PV-3 Pathway B grant at N, preferences -> N+1: validator false and request row unchanged',
  pg_temp.probe(ARRAY[
    $p$CREATE TEMP TABLE pv3 AS SELECT to_jsonb(e) AS j FROM emergency_requests e WHERE id = (SELECT v FROM st WHERE k = 'b1')$p$,
    format('SELECT pg_temp.prefs(%L, 1)', (SELECT alice FROM ids))],
    $e$NOT emergency_scope_is_valid((SELECT v FROM st WHERE k = 'b1'))
       AND (SELECT to_jsonb(e) FROM emergency_requests e WHERE id = (SELECT v FROM st WHERE k = 'b1')) = (SELECT j FROM pv3)$e$) = 'PROBE:true');
SELECT pg_temp.ok('PV-6 current row points at a missing version: unverifiable (NULL) and validator false',
  pg_temp.probe(ARRAY['ALTER TABLE patient_emergency_preferences DROP CONSTRAINT fk_patient_emergency_preferences_version',
    format('INSERT INTO patient_emergency_preferences (patient_id, current_version) VALUES (%L, 5)', (SELECT alice FROM ids))],
    format($e$emergency_current_preference_version(%L) IS NULL AND NOT emergency_scope_is_valid(%L)$e$,
      (SELECT alice FROM ids), (SELECT v FROM st WHERE k = 'a2'))) = 'PROBE:true');
SELECT pg_temp.ok('PV-7 version rows without a current row: unverifiable (NULL) and validator false',
  pg_temp.probe(ARRAY[format($p$INSERT INTO patient_emergency_preference_versions (patient_id, version) VALUES (%L, 1)$p$, (SELECT alice FROM ids))],
    format($e$emergency_current_preference_version(%L) IS NULL AND NOT emergency_scope_is_valid(%L)$e$,
      (SELECT alice FROM ids), (SELECT v FROM st WHERE k = 'a2'))) = 'PROBE:true');
SELECT pg_temp.ok('PV-8 verified none: no preference rows -> version 0',
  emergency_current_preference_version((SELECT alice FROM ids)) = 0);
SELECT pg_temp.ok('PV-9 no preference rows, request snapshot 1 (planted decision): validator false',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_request_decisions DISABLE TRIGGER trg_decision_digest_bind',
    $p$INSERT INTO st VALUES ('pv9', pg_temp.std('{"preference_snapshot_version":1}'))$p$,
    $p$SELECT pg_temp.dec((SELECT v FROM st WHERE k = 'pv9'))$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'pv9'))$e$) = 'PROBE:false');
SELECT pg_temp.im('PV-10 no silent update of the old request snapshot', (SELECT v FROM st WHERE k = 'a2'),
  'preference_snapshot_version = 1', 'preference_snapshot_version is immutable');
SELECT pg_temp.ok('PV-13 (static) lock order in source: patients FOR SHARE, then preferences FOR SHARE, then request, then permission',
  (SELECT position('FROM patients WHERE id = p_patient FOR SHARE' IN prosrc) > 0
      AND position('FROM patients WHERE id = p_patient FOR SHARE' IN prosrc) < position('FROM patient_emergency_preferences pr' IN prosrc)
   FROM pg_proc WHERE oid = 'emergency_current_preference_version(uuid)'::regprocedure)
  AND (SELECT position('-- lock order 1, 2' IN prosrc) > 0
      AND position('emergency_current_preference_version(v_patient)' IN prosrc) < position('-- lock order 1, 2' IN prosrc)
      AND position('-- lock order 1, 2' IN prosrc) < position('-- lock order 3' IN prosrc)
      AND position('-- lock order 3' IN prosrc) < position('-- lock order 4' IN prosrc)
   FROM pg_proc WHERE oid = 'emergency_scope_is_valid(uuid)'::regprocedure));

-- ============================================================
-- Review corrections C1 (bind-trigger lock mode) and C2 (deferred-trigger early return)
-- ============================================================
-- C1: row locks taken without contention are not visible in pg_locks within a single session, so the lock MODE can only
-- be checked statically here. These checks do NOT prove the absence of deadlocks: concurrent approval / activation
-- races (LO-1, LO-2, PV-12, TX-*) require the separate §9.4 multi-connection harness.
SELECT pg_temp.ok('C1 (static) all three bind triggers lock the request FOR UPDATE, after the preference locks and before the permission lock',
  (SELECT bool_and(
       position('NEW.request_id FOR UPDATE' IN prosrc) > 0
       AND position('NEW.request_id FOR SHARE' IN prosrc) = 0
       AND position('emergency_current_preference_version(v_patient)' IN prosrc) < position('NEW.request_id FOR UPDATE' IN prosrc)
       AND position('NEW.request_id FOR UPDATE' IN prosrc) < position('FROM emergency_actor_permissions ap' IN prosrc))
     AND count(*) = 3
   FROM pg_proc WHERE oid IN ('emergency_decision_digest_bind()'::regprocedure,
     'emergency_breakglass_authorization_bind()'::regprocedure, 'emergency_grant_renewal_bind()'::regprocedure)));
SELECT pg_temp.ok('C1 (static) the validator (a reader) still locks the request FOR SHARE',
  (SELECT position('p_request_id FOR SHARE' IN prosrc) > 0 AND position('p_request_id FOR UPDATE' IN prosrc) = 0
   FROM pg_proc WHERE oid = 'emergency_scope_is_valid(uuid)'::regprocedure));
SELECT pg_temp.ok('C1 single-transaction regression: decision insert, then activation UPDATE of the same request, then validator',
  pg_temp.probe(ARRAY[$p$INSERT INTO st VALUES ('c1a', pg_temp.std('{}'))$p$,
    $p$INSERT INTO st VALUES ('c1d', pg_temp.dec((SELECT v FROM st WHERE k = 'c1a')))$p$,
    $p$UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'patient', authorized_by_ref = (SELECT v FROM st WHERE k = 'c1d'),
       first_granted_at = now(), expires_at = now() + interval '60 minutes' WHERE id = (SELECT v FROM st WHERE k = 'c1a')$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'c1a'))
       AND (SELECT status FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'c1a')) = 'active'$e$) = 'PROBE:true');
SELECT pg_temp.ok('C1 single-transaction regression: authorization insert, activation, renewal insert and renewal UPDATE',
  pg_temp.probe(ARRAY[$p$INSERT INTO st VALUES ('c1b', pg_temp.bg('{}'))$p$,
    $p$INSERT INTO st VALUES ('c1g', pg_temp.bga((SELECT v FROM st WHERE k = 'c1b')))$p$,
    $p$UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'clinician_authorization', authorized_by_ref = (SELECT v FROM st WHERE k = 'c1g'),
       first_granted_at = now(), hard_end_at = now() + interval '240 minutes', expires_at = now() + interval '30 minutes'
       WHERE id = (SELECT v FROM st WHERE k = 'c1b')$p$,
    $p$SELECT pg_temp.ren((SELECT v FROM st WHERE k = 'c1b'))$p$,
    $p$UPDATE emergency_requests SET renewal_count = 1, expires_at = expires_at + interval '30 minutes' WHERE id = (SELECT v FROM st WHERE k = 'c1b')$p$],
    $e$emergency_scope_is_valid((SELECT v FROM st WHERE k = 'c1b'))$e$) = 'PROBE:true');
-- C2: the deferred check is fired while the current role is authenticated, which has no privilege on
-- emergency_request_attestations. A non-applicable row must pass without touching that table.
SELECT pg_temp.ok('C2 (static) the early RETURN precedes the first attestation-table query',
  (SELECT position('RETURN NULL' IN prosrc) > 0
      AND position('RETURN NULL' IN prosrc) < position('emergency_request_attestations' IN prosrc)
   FROM pg_proc WHERE oid = 'emergency_dp1_attestation_check()'::regprocedure));
SELECT pg_temp.ok('C2 legacy row: deferred check fired as authenticated (no attestation privilege) passes',
  pg_temp.probe(ARRAY[
    $p$SELECT pg_temp.req(jsonb_build_object('requester_id', (SELECT o FROM ids), 'policy_version', NULL, 'pathway', NULL,
       'reason', 'Synthetic legacy row for the C2 check', 'reason_code', NULL, 'capacity_status', NULL,
       'requested_duration_minutes', NULL, 'preference_snapshot_version', NULL, 'identity_basis', NULL,
       'identity_confirmed_by', NULL, 'identity_confirmed_at', NULL, 'emergency_summary_scope', false), NULL, false)$p$,
    'SET LOCAL ROLE authenticated',
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') = 'PROBE:true');
SELECT pg_temp.ok('C2 non-applicable v1 row (standard_otp, exact identity): deferred check fired as authenticated passes',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.req('{}', NULL, false)$p$,
    'SET LOCAL ROLE authenticated',
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') = 'PROBE:true');
SELECT pg_temp.ok('C2 applicable v1 break-glass row without attestation still fails closed (owner)',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}', NULL, false)$p$,
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') ~ 'no complete attestation');
SELECT pg_temp.ok('C2 applicable v1 break-glass row with an incomplete attestation still fails closed (owner)',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}',
      pg_temp.att() - 'delay_impracticable_reason', false)$p$,
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') ~ 'no complete attestation');
SELECT pg_temp.ok('C2 applicable v1 manual-identity row without reference still fails closed (owner)',
  pg_temp.probe(ARRAY[format($p$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', %L), NULL, false)$p$,
      (SELECT x2 FROM ids)),
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') ~ 'identity_resolution_ref');
SELECT pg_temp.ok('C2 applicable v1 manual-identity row with reference passes (owner)',
  pg_temp.probe(ARRAY[format($p$SELECT pg_temp.req(jsonb_build_object('identity_basis', 'manual_two_clinician', 'identity_second_clinician', %L), '{"identity_resolution_ref":"Synthetic bedside ref C2"}', false)$p$,
      (SELECT x2 FROM ids)),
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') = 'PROBE:true');
SELECT pg_temp.ok('C2 applicable v1 break-glass row fired as authenticated fails closed (never passes without the check)',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.req('{"pathway":"critical_break_glass","requested_duration_minutes":30,"incapacity_attested":true}', NULL, false)$p$,
    'SET LOCAL ROLE authenticated',
    'SET CONSTRAINTS trg_dp1_attestation_complete IMMEDIATE'], 'true') ~ '(permission denied|no complete attestation)');

-- ============================================================
-- Current credential revalidation at validator level (CRV-1 … CRV-13)
-- ============================================================
CREATE OR REPLACE FUNCTION pg_temp.vb1() RETURNS TEXT LANGUAGE sql AS $$
  SELECT format('emergency_scope_is_valid(%L)', (SELECT v FROM st WHERE k = 'b1')) $$;
CREATE OR REPLACE FUNCTION pg_temp.va2() RETURNS TEXT LANGUAGE sql AS $$
  SELECT format('emergency_scope_is_valid(%L)', (SELECT v FROM st WHERE k = 'a2')) $$;
SELECT pg_temp.ok('CRV-1 / CRV-12 permission revoked after authorization: invalid; authorization record unchanged',
  pg_temp.perm_probe($s$status = 'revoked', active = false, revoked_at = now()$s$,
    pg_temp.vb1() || format(' = false AND (SELECT permission_snapshot->>%L FROM emergency_breakglass_authorizations WHERE id = %L) = %L',
      'status', (SELECT v FROM st WHERE k = 'g1'), 'active')) = 'PROBE:true');
SELECT pg_temp.ok('CRV-1 revoked via the 009 shape (active false, revoked_at, status still active): invalid',
  pg_temp.perm_probe('active = false, revoked_at = now()', pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-2 permission suspended: invalid', pg_temp.perm_probe($s$status = 'suspended'$s$, pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-3 valid_until passed: invalid', pg_temp.perm_probe('valid_until = now()', pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-4 valid_from in the future: invalid', pg_temp.perm_probe($s$valid_from = now() + interval '1 minute'$s$, pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-5 permission moved to another hospital: invalid',
  pg_temp.perm_probe(format('hospital_id = %L', (SELECT hosp_b FROM ids)), pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-8 allow_break_glass removed: Pathway B invalid', pg_temp.perm_probe('allow_break_glass = false', pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-9 allow_standard removed: Pathway A invalid', pg_temp.perm_probe('allow_standard = false', pg_temp.va2()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-9 allow_standard removed: consent decision insert rejected',
  pg_temp.perm_probe('allow_standard = false', format('pg_temp.dec(%L) IS NOT NULL', (SELECT v FROM st WHERE k = 'a5'))) ~ 'credential invalid');
SELECT pg_temp.ok('CRV-9 Pathway A requester revoked: invalid',
  pg_temp.perm_probe($s$status = 'revoked', active = false, revoked_at = now()$s$, pg_temp.va2()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-10 requester role changed away from doctor: invalid',
  pg_temp.probe(ARRAY[format($p$UPDATE users_profile SET role = 'hospital_staff' WHERE user_id = %L$p$, (SELECT x FROM ids))], pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-11 permission row missing: invalid (fail closed)',
  pg_temp.probe(ARRAY[format('DELETE FROM emergency_actor_permissions WHERE user_id = %L', (SELECT x FROM ids))], pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.err('CRV-11 permission status NULL impossible (NOT NULL)',
  $q$UPDATE emergency_actor_permissions SET status = NULL WHERE user_id = (SELECT x FROM ids)$q$, 'null value');
SELECT pg_temp.ok('CRV-13 credential re-granted after the authorization (granted_at later): invalid',
  pg_temp.perm_probe($s$granted_at = now() + interval '1 minute'$s$, pg_temp.vb1()) = 'PROBE:false');
SELECT pg_temp.ok('CRV-13 Pathway A: granted_at after request creation: invalid',
  pg_temp.perm_probe($s$granted_at = now() + interval '1 minute'$s$, pg_temp.va2()) = 'PROBE:false');
SELECT pg_temp.ok('CRV positive control: Pathway A and B valid with the live credential',
  pg_temp.valid((SELECT v FROM st WHERE k = 'a2')) AND pg_temp.valid((SELECT v FROM st WHERE k = 'b1')));

-- ============================================================
-- Lifecycle compatibility (LC-11 … LC-13, LC-15 … LC-17)
-- ============================================================
DO $$
DECLARE r emergency_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM emergency_requests WHERE id = (SELECT v FROM st WHERE k = 'l_null');
  INSERT INTO emergency_requests (id, patient_id, hospital_id, requester_id, approved_by, reason, status, access_type,
      allowed_record_types, expires_at, closed_at, closure_reason)
    VALUES (r.id, r.patient_id, r.hospital_id, r.requester_id, r.approved_by, r.reason, r.status, r.access_type,
      r.allowed_record_types, r.expires_at, r.closed_at, r.closure_reason)
    ON CONFLICT (id) DO UPDATE SET patient_id = EXCLUDED.patient_id, hospital_id = EXCLUDED.hospital_id,
      requester_id = EXCLUDED.requester_id, approved_by = EXCLUDED.approved_by, reason = EXCLUDED.reason,
      status = EXCLUDED.status, access_type = EXCLUDED.access_type, allowed_record_types = EXCLUDED.allowed_record_types,
      expires_at = EXCLUDED.expires_at, closed_at = EXCLUDED.closed_at, closure_reason = EXCLUDED.closure_reason;
  PERFORM pg_temp.ok('LC-11 / LC-15 seed upsert replica re-sending identical values succeeds', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('LC-11 / LC-15 seed upsert replica re-sending identical values succeeds', false, SQLERRM);
END $$;
DO $$
BEGIN
  UPDATE emergency_requests SET expires_at = now() - interval '1 minute'
    WHERE id IN (SELECT v FROM st WHERE k IN ('l_null', 'l_v2', 'l_v2c', 'a3'));
  UPDATE emergency_requests SET status = 'active' WHERE id = (SELECT v FROM st WHERE k = 'l_v2c');
  PERFORM pg_temp.ok('LC-12 direct test-style UPDATEs (expires_at, status) on NULL / v2 / v1 rows succeed', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('LC-12 direct test-style UPDATEs succeed', false, SQLERRM);
END $$;
DO $$
BEGIN
  UPDATE emergency_requests SET status = 'active', approved_by = (SELECT o FROM ids), approved_at = now(),
    approval_reason = 'synthetic', expires_at = now() + interval '30 minutes', contact_verified_at = now(),
    post_event_review_required = true, updated_at = now() WHERE id = (SELECT v FROM st WHERE k = 'l_v2');
  UPDATE emergency_requests SET post_event_reviewed_by = (SELECT admin FROM ids), post_event_reviewed_at = now()
    WHERE id = (SELECT v FROM st WHERE k = 'l_v2');
  PERFORM pg_temp.ok('LC-16 legacy authorize / review replicas on identity-confirmed rows succeed', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('LC-16 legacy authorize / review replicas succeed', false, SQLERRM);
END $$;
DO $$
DECLARE r1 UUID := pg_temp.std('{}'); r2 UUID := pg_temp.std('{}'); r3 UUID := pg_temp.bg('{}');
BEGIN
  UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'patient', authorized_by_ref = gen_random_uuid(),
    first_granted_at = now(), expires_at = now() + interval '60 minutes' WHERE id = r1;
  UPDATE emergency_requests SET status = 'expired', closed_at = now(), closed_by = (SELECT x FROM ids),
    closure_reason = 'expired', post_event_review_required = true WHERE id = r1;
  UPDATE emergency_requests SET status = 'rejected', decision_reason = 'declined' WHERE id = r2;
  UPDATE emergency_requests SET first_contacted_at = now(), response_deadline_at = now() + interval '10 minutes' WHERE id = r2;
  UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'clinician_authorization', authorized_by_ref = gen_random_uuid(),
    first_granted_at = now(), hard_end_at = now() + interval '240 minutes', expires_at = now() + interval '30 minutes' WHERE id = r3;
  UPDATE emergency_requests SET renewal_count = renewal_count + 1, expires_at = expires_at + interval '30 minutes' WHERE id = r3;
  PERFORM pg_temp.ok('LC-13 v1 operational updates (activate, expire, reject, routing, renewal count) succeed', true);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('LC-13 v1 operational updates succeed', false, SQLERRM);
END $$;
DO $$
DECLARE ra UUID := pg_temp.std('{}'); rb UUID := pg_temp.bg('{}'); da UUID; gb UUID; sa JSONB; sb JSONB; ok BOOLEAN;
BEGIN
  SELECT jsonb_build_object('d', scope_digest, 's', preference_snapshot_version, 'c', allowed_record_types, 'i', identity_confirmed_by)
    INTO sa FROM emergency_requests WHERE id = ra;
  SELECT jsonb_build_object('d', scope_digest, 's', preference_snapshot_version, 'c', allowed_record_types, 'i', identity_confirmed_by)
    INTO sb FROM emergency_requests WHERE id = rb;
  da := pg_temp.dec(ra);
  ok := emergency_scope_is_valid(ra);
  UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'patient', authorized_by_ref = da,
    first_granted_at = now(), expires_at = now() + interval '60 minutes' WHERE id = ra;
  ok := ok AND emergency_scope_is_valid(ra);
  UPDATE emergency_requests SET status = 'expired', closed_at = now(), closure_reason = 'expired' WHERE id = ra;
  gb := pg_temp.bga(rb);
  ok := ok AND emergency_scope_is_valid(rb);
  UPDATE emergency_requests SET status = 'active', authorized_by_kind = 'clinician_authorization', authorized_by_ref = gb,
    first_granted_at = now(), hard_end_at = now() + interval '240 minutes', expires_at = now() + interval '30 minutes' WHERE id = rb;
  PERFORM pg_temp.ren(rb);
  UPDATE emergency_requests SET renewal_count = 1, expires_at = expires_at + interval '30 minutes' WHERE id = rb;
  ok := ok AND emergency_scope_is_valid(rb);
  UPDATE emergency_requests SET status = 'expired', closed_at = now(), closure_reason = 'expired' WHERE id = rb;
  ok := ok
    AND (SELECT jsonb_build_object('d', scope_digest, 's', preference_snapshot_version, 'c', allowed_record_types, 'i', identity_confirmed_by)
         FROM emergency_requests WHERE id = ra) = sa
    AND (SELECT jsonb_build_object('d', scope_digest, 's', preference_snapshot_version, 'c', allowed_record_types, 'i', identity_confirmed_by)
         FROM emergency_requests WHERE id = rb) = sb;
  PERFORM pg_temp.ok('LC-17 v1 lifecycle with frozen scope (A: decision, valid, activate, expire; B: authorize, valid, activate, renew, expire)', ok);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('LC-17 v1 lifecycle with frozen scope', false, SQLERRM);
END $$;

-- ============================================================
-- Other new tables: constraints, uniqueness, provenance (M-*, A17, A23, B24c, B13(e), B27, B29, M-idem, M-rep2)
-- ============================================================
WITH w AS (INSERT INTO patient_representatives (patient_id, display_name, category, priority, status, statement_version)
  SELECT p2, 'Synthetic Representative One', 'family_member', 1, 'active', 'stmt-v1' FROM ids RETURNING id)
INSERT INTO st SELECT 'rep1', id FROM w;
SELECT pg_temp.err('M-rep2 second active representative with the same priority rejected',
  $q$INSERT INTO patient_representatives (patient_id, display_name, category, priority, status) SELECT p2, 'Synthetic Rep Two', 'trusted_person', 1, 'active' FROM ids$q$,
  'ux_patient_representatives_active_priority');
SELECT pg_temp.err('M-rep category outside list rejected',
  $q$INSERT INTO patient_representatives (patient_id, display_name, category, priority) SELECT p2, 'Synthetic Rep', 'neighbour', 2 FROM ids$q$, 'category');
SELECT pg_temp.err('M-rep lookup digest must be hex',
  $q$INSERT INTO patient_representatives (patient_id, display_name, category, priority, contact_lookup_digest) SELECT p2, 'Synthetic Rep', 'trusted_person', 2, 'plain-phone' FROM ids$q$,
  'contact_lookup_digest');
DO $$
DECLARE v UUID;
BEGIN
  INSERT INTO patient_representatives (patient_id, display_name, category, priority)
    SELECT p2, 'Synthetic Rep Three', 'trusted_person', 3 FROM ids RETURNING id INTO v;
  PERFORM pg_temp.ok('M-rep new nomination defaults to pending_contact_verification / verification_required',
    (SELECT status = 'pending_contact_verification' AND authority_status = 'verification_required'
     FROM patient_representatives WHERE id = v));
END $$;
WITH w AS (INSERT INTO hospital_capabilities (user_id, hospital_id, capability, approved_by_process_ref)
  SELECT x2, hosp_a, 'clinical_reviewer', 'synthetic-process-ref' FROM ids RETURNING id)
INSERT INTO st SELECT 'cap1', id FROM w;
SELECT pg_temp.err('M-fac / M-cap1 capability unique per (user, hospital, capability) while active',
  $q$INSERT INTO hospital_capabilities (user_id, hospital_id, capability, approved_by_process_ref) SELECT x2, hosp_a, 'clinical_reviewer', 'synthetic-process-ref-2' FROM ids$q$,
  'ux_hospital_capabilities_active');
SELECT pg_temp.err('M-cap1 approved_by_process_ref required',
  $q$INSERT INTO hospital_capabilities (user_id, hospital_id, capability) SELECT x2, hosp_b, 'clinical_reviewer' FROM ids$q$, 'null value');
SELECT pg_temp.err('M-cap2 capability event executor = approver rejected (two-person record)',
  $q$INSERT INTO hospital_capability_events (capability_id, action, executed_by_ref, approved_by_ref) VALUES ((SELECT v FROM st WHERE k = 'cap1'), 'grant', 'owner-a', 'owner-a')$q$,
  'ck_capability_event_two_person');
INSERT INTO hospital_capability_events (capability_id, action, executed_by_ref, approved_by_ref) VALUES ((SELECT v FROM st WHERE k = 'cap1'), 'grant', 'owner-a', 'reviewer-b');
INSERT INTO representative_events (representative_id, patient_id, event, policy_version, statement_version, actor_ref)
  SELECT (SELECT v FROM st WHERE k = 'rep1'), p2, 'nominated', 'dual-pathway-v1', 'stmt-v1', 'synthetic' FROM ids;
WITH w AS (INSERT INTO emergency_review_assignments (request_id, hospital_id)
  SELECT (SELECT v FROM st WHERE k = 'b1'), hosp_a FROM ids RETURNING id)
INSERT INTO st SELECT 'ra1', id FROM w;
SELECT pg_temp.err('B24c one review assignment per request',
  $q$INSERT INTO emergency_review_assignments (request_id, hospital_id) SELECT (SELECT v FROM st WHERE k = 'b1'), hosp_a FROM ids$q$, 'duplicate key');
SELECT pg_temp.err('M-rev assigned status requires a reviewer',
  $q$INSERT INTO emergency_review_assignments (request_id, hospital_id, status) SELECT (SELECT v FROM st WHERE k = 'b4'), hosp_a, 'assigned' FROM ids$q$,
  'ck_review_assignment_reviewer');
SELECT pg_temp.err('M-fac review assignment requires hospital_id',
  $q$INSERT INTO emergency_review_assignments (request_id) VALUES ((SELECT v FROM st WHERE k = 'b4'))$q$, 'null value');
INSERT INTO emergency_review_escalations (assignment_id, kind) VALUES ((SELECT v FROM st WHERE k = 'ra1'), 'unassigned_at_activation');
SELECT pg_temp.err('Escalation kind outside list rejected',
  $q$INSERT INTO emergency_review_escalations (assignment_id, kind) VALUES ((SELECT v FROM st WHERE k = 'ra1'), 'late')$q$, 'kind');
INSERT INTO emergency_representative_notices (request_id, representative_id, notice_key)
  VALUES ((SELECT v FROM st WHERE k = 'a2'), (SELECT v FROM st WHERE k = 'rep1'), 'synthetic-notice-key-1');
SELECT pg_temp.err('B13(e) notice_key unique',
  $q$INSERT INTO emergency_representative_notices (request_id, representative_id, notice_key) VALUES ((SELECT v FROM st WHERE k = 'a2'), (SELECT v FROM st WHERE k = 'rep1'), 'synthetic-notice-key-1')$q$,
  'duplicate key');
SELECT pg_temp.ok('B13(e) notices table has no contact or content column',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'emergency_representative_notices'
    AND column_name ~ '(contact|phone|email|body|content|message)'));
INSERT INTO emergency_investigation_flags (request_id, flagged_by, kind) SELECT (SELECT v FROM st WHERE k = 'b1'), admin, 'identity_doubt' FROM ids;
SELECT pg_temp.err('Investigation flag kind outside list rejected',
  $q$INSERT INTO emergency_investigation_flags (request_id, flagged_by, kind) SELECT (SELECT v FROM st WHERE k = 'b1'), admin, 'other' FROM ids$q$, 'kind');
SELECT pg_temp.ok('M-idem same idempotency key for different requesters accepted',
  pg_temp.std('{"idempotency_key":"synthetic-idem-1"}') IS NOT NULL
  AND pg_temp.std(jsonb_build_object('idempotency_key', 'synthetic-idem-1', 'requester_id', (SELECT o FROM ids), 'identity_confirmed_by', (SELECT o FROM ids))) IS NOT NULL);
SELECT pg_temp.err('M-idem duplicate idempotency key for the same requester rejected',
  $q$SELECT pg_temp.std('{"idempotency_key":"synthetic-idem-1"}')$q$, 'ux_emergency_requests_idem');
-- OTP (M-otp1, A17, A23)
INSERT INTO emergency_otp_challenges (id, actor_id, session_hash, patient_id, emergency_request_id, code_hmac, expires_at, purpose, representative_id)
  SELECT 'e1000000-0000-4000-a000-0000000000c1', x, repeat('a', 64), p2, (SELECT v FROM st WHERE k = 'a2'), repeat('b', 64),
         now() + interval '5 minutes', 'representative_request', (SELECT v FROM st WHERE k = 'rep1') FROM ids;
SELECT pg_temp.err('M-otp1 representative_request challenge without representative rejected',
  $q$INSERT INTO emergency_otp_challenges (id, actor_id, session_hash, patient_id, code_hmac, expires_at, purpose) SELECT gen_random_uuid(), x, repeat('a', 64), p2, repeat('b', 64), now() + interval '5 minutes', 'representative_request' FROM ids$q$,
  'ck_otp_representative');
SELECT pg_temp.err('M-otp1 unknown challenge purpose rejected',
  $q$INSERT INTO emergency_otp_challenges (id, actor_id, session_hash, patient_id, code_hmac, expires_at, purpose) SELECT gen_random_uuid(), x, repeat('a', 64), p2, repeat('b', 64), now() + interval '5 minutes', 'other' FROM ids$q$,
  'ck_otp_purpose');
SELECT pg_temp.err('M-otp1 resend_seq 3 rejected',
  $q$INSERT INTO emergency_otp_challenges (id, actor_id, session_hash, patient_id, code_hmac, expires_at, resend_seq) SELECT gen_random_uuid(), x, repeat('a', 64), p2, repeat('b', 64), now() + interval '5 minutes', 3 FROM ids$q$,
  'ck_otp_resend_seq');
INSERT INTO emergency_otp_receipts (receipt_hash, challenge_id, actor_id, session_hash, patient_id, emergency_request_id, expires_at, purpose, representative_id)
  SELECT repeat('1', 64), 'e1000000-0000-4000-a000-0000000000c1', x, repeat('a', 64), p2, (SELECT v FROM st WHERE k = 'a2'),
         now() + interval '5 minutes', 'representative_decision', (SELECT v FROM st WHERE k = 'rep1') FROM ids;
SELECT pg_temp.err('A17 / A23 one active representative decision session per request',
  $q$INSERT INTO emergency_otp_receipts (receipt_hash, challenge_id, actor_id, session_hash, patient_id, emergency_request_id, expires_at, purpose) SELECT repeat('2', 64), 'e1000000-0000-4000-a000-0000000000c1', x, repeat('a', 64), p2, (SELECT v FROM st WHERE k = 'a2'), now() + interval '5 minutes', 'representative_decision' FROM ids$q$,
  'ux_emergency_otp_receipts_rep_decision_active');
SELECT pg_temp.err('Receipt status outside list rejected',
  $q$UPDATE emergency_otp_receipts SET status = 'open' WHERE receipt_hash = repeat('1', 64)$q$, 'ck_receipt_status');
SELECT pg_temp.ok('Receipt consumed_purpose accepts representative_decision',
  pg_temp.probe(ARRAY[$p$UPDATE emergency_otp_receipts SET consumed_at = now(), consumed_purpose = 'representative_decision', status = 'consumed' WHERE receipt_hash = repeat('1', 64)$p$], 'true') = 'PROBE:true');
SELECT pg_temp.ok('Existing OTP rows keep the default purpose (no backfill needed)',
  NOT EXISTS (SELECT 1 FROM emergency_otp_challenges WHERE purpose IS NULL) AND NOT EXISTS (SELECT 1 FROM emergency_otp_receipts WHERE status IS NULL));
-- Permissions and permission events (M-perm)
SELECT pg_temp.err('M-perm status outside list rejected', $q$UPDATE emergency_actor_permissions SET status = 'paused' WHERE user_id = (SELECT x FROM ids)$q$, 'ck_perm_status');
SELECT pg_temp.err('M-perm valid_until <= valid_from rejected',
  $q$UPDATE emergency_actor_permissions SET valid_from = now(), valid_until = now() WHERE user_id = (SELECT x FROM ids)$q$, 'ck_perm_validity');
INSERT INTO emergency_permission_events (admin_id, target_user_id, hospital_id, action, allow_contact_verification, allow_break_glass, allow_standard, reason)
  SELECT admin, x, hosp_a, 'suspend', true, true, true, 'Synthetic suspension for test' FROM ids;
SELECT pg_temp.err('M-perm permission event action outside list rejected',
  $q$INSERT INTO emergency_permission_events (admin_id, target_user_id, hospital_id, action, allow_contact_verification, allow_break_glass, reason) SELECT admin, x, hosp_a, 'delete', true, true, 'Synthetic bad action here' FROM ids$q$,
  'action_check');
-- Reviews (M-rev)
INSERT INTO emergency_reviews (emergency_request_id, reviewer_id, status, finding, outcome)
  SELECT (SELECT v FROM st WHERE k = 'b1'), x2, 'reviewed', 'Synthetic review finding text', 'appropriate' FROM ids;
SELECT pg_temp.err('M-rev review outcome outside list rejected',
  $q$INSERT INTO emergency_reviews (emergency_request_id, reviewer_id, status, finding, outcome) SELECT (SELECT v FROM st WHERE k = 'b1'), x2, 'reviewed', 'Synthetic review finding text', 'fine' FROM ids$q$,
  'ck_review_outcome');
-- Preferences
SELECT pg_temp.err('B28 excluded summary item outside list rejected',
  $q$INSERT INTO patient_emergency_preference_versions (patient_id, version, excluded_summary_items) SELECT p2, 1, '{genome}' FROM ids$q$,
  'excluded_summary_items');
SELECT pg_temp.err('Preference current_version must reference an existing version row',
  $q$INSERT INTO patient_emergency_preferences (patient_id, current_version) SELECT p2, 9 FROM ids$q$, 'fk_patient_emergency_preferences_version');
SELECT pg_temp.prefs((SELECT p2 FROM ids), 1);
SELECT pg_temp.err('Duplicate (patient, version) rejected',
  $q$INSERT INTO patient_emergency_preference_versions (patient_id, version) SELECT p2, 1 FROM ids$q$, 'ux_patient_emergency_preference_versions');
-- Summary provenance (B27, B29)
SELECT pg_temp.err('B27 record_extracted without source_record_id rejected',
  $q$INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, source_date, recorded_by) SELECT p2, 'allergy', 'Synthetic: penicillin', 'record_extracted', DATE '2026-01-01', x FROM ids$q$,
  'ck_summary_item_source');
SELECT pg_temp.err('B27 clinician_verified without verifier rejected',
  $q$INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, source_date, recorded_by, verification_status) SELECT p2, 'allergy', 'Synthetic: penicillin', 'clinician_recorded', DATE '2026-01-01', x, 'clinician_verified' FROM ids$q$,
  'ck_summary_item_verified');
SELECT pg_temp.err('B27 missing source_date rejected',
  $q$INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, recorded_by) SELECT p2, 'allergy', 'Synthetic: penicillin', 'patient_reported', pu FROM ids$q$,
  'null value');
SELECT pg_temp.err('B27 item_kind outside list rejected',
  $q$INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, source_date, recorded_by) SELECT p2, 'diagnosis', 'Synthetic', 'patient_reported', DATE '2026-01-01', pu FROM ids$q$,
  'item_kind');
WITH w AS (INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, source_date, recorded_by)
  SELECT p2, 'allergy', 'Synthetic: penicillin', 'patient_reported', DATE '2026-01-01', pu FROM ids RETURNING id)
INSERT INTO st SELECT 'si1', id FROM w;
WITH w AS (INSERT INTO patient_emergency_summary_items (patient_id, item_kind, value_text, source_kind, source_date, recorded_by, version, supersedes_id)
  SELECT p2, 'allergy', 'Synthetic: penicillin (severe)', 'patient_reported', DATE '2026-02-01', pu, 2, (SELECT v FROM st WHERE k = 'si1') FROM ids RETURNING id)
INSERT INTO st SELECT 'si2', id FROM w;
SELECT pg_temp.ok('B29 supersession: current view shows the new version and hides the old one',
  EXISTS (SELECT 1 FROM patient_emergency_summary_current WHERE id = (SELECT v FROM st WHERE k = 'si2'))
  AND NOT EXISTS (SELECT 1 FROM patient_emergency_summary_current WHERE id = (SELECT v FROM st WHERE k = 'si1')));

-- ============================================================
-- Append-only (AO-*) on every new AO table and still on the existing audit tables
-- ============================================================
INSERT INTO emergency_access_audit (event_type, actor_id, patient_id, emergency_request_id, outcome, detail)
  SELECT 'record_authorized_prepared', x, alice, (SELECT v FROM st WHERE k = 'b1'), 'success', 'synthetic' FROM ids;
DO $$
DECLARE t TEXT; okc INT := 0; total INT := 0; m TEXT := '';
BEGIN
  FOREACH t IN ARRAY ARRAY['hospital_capability_events', 'representative_events', 'emergency_request_decisions',
    'emergency_breakglass_authorizations', 'patient_emergency_preference_versions', 'patient_emergency_summary_items',
    'emergency_review_escalations', 'emergency_investigation_flags', 'emergency_request_attestations',
    'emergency_access_audit', 'emergency_permission_events', 'emergency_reviews'] LOOP
    total := total + 2;
    BEGIN EXECUTE format('UPDATE %I SET %2$I = %2$I', t, CASE WHEN t = 'emergency_request_attestations' THEN 'request_id' ELSE 'id' END); m := m || t || ':update-not-rejected ';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM ~* 'append-only' THEN okc := okc + 1; ELSE m := m || t || ':' || SQLERRM || ' '; END IF; END;
    BEGIN EXECUTE format('DELETE FROM %I', t); m := m || t || ':delete-not-rejected ';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM ~* 'append-only' THEN okc := okc + 1; ELSE m := m || t || ':' || SQLERRM || ' '; END IF; END;
  END LOOP;
  PERFORM pg_temp.ok('AO-* UPDATE and DELETE rejected on every append-only table (rows present)', okc = total, left(m, 300));
END $$;
SELECT pg_temp.ok('AO-* every append-only table has a row (so the row-level guard actually fired)',
  (SELECT bool_and(c > 0) FROM (VALUES
    ((SELECT count(*) FROM hospital_capability_events)), ((SELECT count(*) FROM representative_events)),
    ((SELECT count(*) FROM emergency_request_decisions)), ((SELECT count(*) FROM emergency_breakglass_authorizations)),
    ((SELECT count(*) FROM patient_emergency_preference_versions)), ((SELECT count(*) FROM patient_emergency_summary_items)),
    ((SELECT count(*) FROM emergency_review_escalations)), ((SELECT count(*) FROM emergency_investigation_flags)),
    ((SELECT count(*) FROM emergency_request_attestations)), ((SELECT count(*) FROM emergency_access_audit)),
    ((SELECT count(*) FROM emergency_permission_events)), ((SELECT count(*) FROM emergency_reviews))) v(c)));

-- ============================================================
-- Audit superset (M-audit, AE-1 … AE-3, AE-6, TERM-1, TERM-3)
-- ============================================================
DO $$
DECLARE e TEXT; n INT := 0;
BEGIN
  FOREACH e IN ARRAY ARRAY['request_created', 'request_denied', 'contact_otp_challenge_created', 'contact_otp_verified',
    'contact_otp_rejected', 'authorization_granted', 'authorization_denied', 'break_glass_invoked', 'record_accessed',
    'record_access_denied', 'grant_revoked', 'grant_expired', 'grant_records_listed', 'record_delivered',
    'record_delivery_failed', 'review_recorded', 'notice_enqueue_failed', 'notice_enqueue_retried',
    'notice_enqueue_retry_failed', 'representative_timeout', 'late_decision_rejected', 'patient_consent_decided',
    'representative_consent_decided', 'clinician_breakglass_authorized', 'clinician_breakglass_renewed',
    'clinician_breakglass_denied', 'preference_version_changed', 'preference_version_unverifiable',
    'missing_consent_decision', 'missing_clinician_authorization', 'cross_pathway_record_present', 'scope_digest_mismatch',
    'review_pending_assignment', 'review_escalated', 'record_authorized_prepared', 'summary_authorized_prepared',
    'record_read_failed', 'record_read_client_cancelled', 'record_read_storage_timeout', 'record_read_connection_lost',
    'response_send_completed', 'response_send_failed'] LOOP
    INSERT INTO emergency_access_audit (event_type, actor_id, outcome, detail) VALUES (e, (SELECT x FROM ids), 'info', 'synthetic');
    n := n + 1;
  END LOOP;
  PERFORM pg_temp.ok('M-audit / AE-1 all 16 legacy and all 26 new event types accepted (42)', n = 42);
END $$;
SELECT pg_temp.ok('AE-2 event_type CHECK lists exactly 42 names',
  (SELECT count(DISTINCT m[1]) FROM pg_constraint c, LATERAL regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
   WHERE c.conname = 'emergency_access_audit_event_type_check' AND c.conrelid = 'emergency_access_audit'::regclass) = 42);
SELECT pg_temp.err('AE-3 unknown event type rejected',
  $q$INSERT INTO emergency_access_audit (event_type, actor_id, outcome, detail) VALUES ('record_viewed', (SELECT x FROM ids), 'info', 'synthetic')$q$,
  'event_type_check');
SELECT pg_temp.err('AE-6 outcome CHECK unchanged: authorized_prepared is not an outcome',
  $q$INSERT INTO emergency_access_audit (event_type, actor_id, outcome, detail) VALUES ('record_authorized_prepared', (SELECT x FROM ids), 'authorized_prepared', 'synthetic')$q$,
  'outcome');
SELECT pg_temp.ok('AE-6 outcome CHECK still admits exactly success, denied, info',
  (SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) FROM pg_constraint c, LATERAL regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
   WHERE c.conrelid = 'emergency_access_audit'::regclass AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ~ 'outcome'
     AND pg_get_constraintdef(c.oid) !~ 'pathway') = ARRAY['denied', 'info', 'success']);
SELECT pg_temp.err('M-audit pathway outside list rejected',
  $q$INSERT INTO emergency_access_audit (event_type, actor_id, outcome, detail, pathway) VALUES ('record_accessed', (SELECT x FROM ids), 'info', 'synthetic', 'other')$q$,
  'ck_audit_pathway');
SELECT pg_temp.ok('TERM-1 Pathway B event names present; no consent-named clinician event',
  (SELECT pg_get_constraintdef(oid) ~ 'clinician_breakglass_authorized' AND pg_get_constraintdef(oid) ~ 'clinician_breakglass_renewed'
      AND pg_get_constraintdef(oid) ~ 'clinician_breakglass_denied' AND pg_get_constraintdef(oid) ~ 'patient_consent_decided'
      AND pg_get_constraintdef(oid) ~ 'representative_consent_decided' AND pg_get_constraintdef(oid) !~ 'clinician[a-z_]*consent'
   FROM pg_constraint WHERE conname = 'emergency_access_audit_event_type_check'));
SELECT pg_temp.ok('TERM-3 no decision row exists for any critical_break_glass request',
  NOT EXISTS (SELECT 1 FROM emergency_request_decisions d JOIN emergency_requests r ON r.id = d.request_id WHERE r.pathway = 'critical_break_glass'));

-- ============================================================
-- Privileges, admin denial, patient isolation (M-priv, M-admin, M-pat)
-- ============================================================
SELECT pg_temp.ok('M-priv anon / authenticated have no privilege on any new table or view',
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['hospital_capabilities', 'hospital_capability_events', 'patient_representatives',
      'representative_events', 'emergency_request_attestations', 'emergency_request_decisions', 'emergency_breakglass_authorizations',
      'emergency_grant_renewals', 'emergency_review_assignments', 'emergency_review_escalations', 'emergency_representative_notices',
      'emergency_investigation_flags', 'patient_emergency_preference_versions', 'patient_emergency_preferences',
      'patient_emergency_summary_items', 'patient_emergency_summary_current']) t, unnest(ARRAY['anon', 'authenticated']) r,
      unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE has_table_privilege(r, t, p)));
SELECT pg_temp.ok('M-priv every new table has RLS enabled and no policy; service_role has ALL',
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['hospital_capabilities', 'hospital_capability_events', 'patient_representatives',
      'representative_events', 'emergency_request_attestations', 'emergency_request_decisions', 'emergency_breakglass_authorizations',
      'emergency_grant_renewals', 'emergency_review_assignments', 'emergency_review_escalations', 'emergency_representative_notices',
      'emergency_investigation_flags', 'patient_emergency_preference_versions', 'patient_emergency_preferences',
      'patient_emergency_summary_items']) t
    WHERE NOT (SELECT relrowsecurity FROM pg_class WHERE oid = t::regclass)
       OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t)
       OR NOT has_table_privilege('service_role', t, 'SELECT,INSERT,UPDATE,DELETE')));
SELECT pg_temp.ok('M-priv no PUBLIC grant on any new function',
  NOT EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(p.proacl) a
    WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0 AND p.proname IN ('emergency_scope_digest',
      'emergency_record_types_distinct', 'emergency_scope_is_valid', 'emergency_current_preference_version',
      'emergency_requests_immutable_fields', 'emergency_dp1_scope_digest_set', 'emergency_attestation_insert_check',
      'emergency_dp1_attestation_check', 'emergency_decision_digest_bind', 'emergency_breakglass_authorization_bind',
      'emergency_grant_renewal_bind'))
  AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('emergency_scope_digest', 'emergency_record_types_distinct',
      'emergency_scope_is_valid', 'emergency_current_preference_version') AND proacl IS NULL));
SELECT pg_temp.ok('M-priv 004 RPCs still not authenticated-executable',
  NOT has_function_privilege('authenticated', 'rpc_access_emergency_record(uuid,uuid,text,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'rpc_request_emergency_access(uuid,uuid,text,record_type[],integer,text,uuid)', 'EXECUTE'));
SELECT pg_temp.ok('M-priv no abeha_v1_* role holds a privilege on any new logic function (7M.6 grants not in 010)',
  NOT EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(p.proacl) a
    WHERE p.proname IN ('emergency_scope_digest', 'emergency_record_types_distinct', 'emergency_scope_is_valid',
                        'emergency_current_preference_version') AND a.grantee <> 0
      AND pg_get_userbyid(a.grantee) LIKE 'abeha\_v1\_%'));
SELECT pg_temp.as_user((SELECT admin FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('M-admin admin SELECT hospital_capabilities denied', $q$SELECT count(*) FROM hospital_capabilities$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin cannot create a capability',
  $q$INSERT INTO hospital_capabilities (user_id, hospital_id, capability, approved_by_process_ref) SELECT x, hosp_a, 'credentialing_officer', 'admin-attempt' FROM ids$q$,
  'permission denied');
SELECT pg_temp.err('M-admin admin SELECT patient_representatives denied', $q$SELECT count(*) FROM patient_representatives$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin SELECT summary items denied', $q$SELECT count(*) FROM patient_emergency_summary_items$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin SELECT summary current view denied', $q$SELECT count(*) FROM patient_emergency_summary_current$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin SELECT notices denied', $q$SELECT count(*) FROM emergency_representative_notices$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin SELECT review assignments denied', $q$SELECT count(*) FROM emergency_review_assignments$q$, 'permission denied');
SELECT pg_temp.err('M-admin admin SELECT decisions denied', $q$SELECT count(*) FROM emergency_request_decisions$q$, 'permission denied');
RESET ROLE;
SELECT pg_temp.as_user((SELECT pu FROM ids)); SET LOCAL ROLE authenticated;
SELECT pg_temp.err('M-pat patient SELECT own / other representatives denied in 010', $q$SELECT count(*) FROM patient_representatives$q$, 'permission denied');
SELECT pg_temp.err('M-pat patient SELECT preferences denied in 010', $q$SELECT count(*) FROM patient_emergency_preferences$q$, 'permission denied');
SELECT pg_temp.err('M-pat patient SELECT preference versions denied in 010', $q$SELECT count(*) FROM patient_emergency_preference_versions$q$, 'permission denied');
SELECT pg_temp.err('M-pat patient SELECT summary items denied in 010', $q$SELECT count(*) FROM patient_emergency_summary_items$q$, 'permission denied');
RESET ROLE;

-- ============================================================
-- F1 test set (§7.1a): F1-N1 … F1-N6, F1-S1, L-ORACLE, L-ORACLE-v1, F1-A1, F1-A2
-- ============================================================
SELECT pg_temp.flush();
CREATE OR REPLACE FUNCTION pg_temp.as_x() RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT ARRAY[format('SELECT pg_temp.as_user(%L)', (SELECT x FROM ids)), 'SET LOCAL ROLE authenticated'] $$;
CREATE OR REPLACE FUNCTION pg_temp.p_count(p_type TEXT DEFAULT NULL) RETURNS TEXT LANGUAGE sql AS $$
  SELECT format('(SELECT count(*) FROM medical_records WHERE patient_id = %L%s)', (SELECT alice FROM ids),
                CASE WHEN p_type IS NULL THEN '' ELSE format(' AND record_type = %L', p_type) END) $$;
SELECT pg_temp.ok('F1-N1 active v1 break-glass, scope NULL (CHECKs dropped in the rolled-back probe): 0 rows',
  pg_temp.probe(ARRAY['ALTER TABLE emergency_requests DROP CONSTRAINT ck_dp1_categories, DROP CONSTRAINT ck_dp1_scope_complete',
    $p$SELECT pg_temp.bg(pg_temp.active_bg() || '{"allowed_record_types":null}')$p$] || pg_temp.as_x(), pg_temp.p_count()) = 'PROBE:0');
SELECT pg_temp.ok('F1-N2 active v1 break-glass, scope {} (summary only): 0 rows',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.bg(pg_temp.active_bg() || '{"allowed_record_types":[]}')$p$] || pg_temp.as_x(), pg_temp.p_count()) = 'PROBE:0');
SELECT pg_temp.ok('F1-N3 active v1 break-glass, scope {lab_report}: 0 lab reports',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.bg(pg_temp.active_bg() || '{"allowed_record_types":["lab_report"]}')$p$] || pg_temp.as_x(),
    pg_temp.p_count('lab_report')) = 'PROBE:0');
SELECT pg_temp.ok('F1-N4 active v1 break-glass, all three types: 0 rows, no CID or key reference',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.bg(pg_temp.active_bg() || '{"allowed_record_types":["lab_report","radiology","discharge_summary"]}')$p$] || pg_temp.as_x(),
    format('(SELECT count(*) FROM (SELECT id, ipfs_cid, encryption_key_ref FROM medical_records WHERE patient_id = %L) s)', (SELECT alice FROM ids))) = 'PROBE:0');
SELECT pg_temp.ok('F1-N5 active v1 standard_otp (summary true, 3 categories): 0 rows',
  pg_temp.probe(ARRAY[$p$SELECT pg_temp.std(pg_temp.active_std() || '{"allowed_record_types":["lab_report","radiology","discharge_summary"]}')$p$] || pg_temp.as_x(),
    pg_temp.p_count()) = 'PROBE:0');
SELECT pg_temp.ok('F1-N6 active row with an unknown policy (future-policy-x, pathway NULL): 0 rows (fail closed)',
  pg_temp.probe(ARRAY[format($p$SELECT pg_temp.leg(jsonb_build_object('policy_version', 'future-policy-x', 'requester_id', %L, 'status', 'active', 'allowed_record_types', '["lab_report"]'::jsonb))$p$,
    (SELECT x FROM ids))] || pg_temp.as_x(), pg_temp.p_count()) = 'PROBE:0');
SELECT pg_temp.ok('F1-S1 sensitivity: same X/P with an active legacy break-glass-v2 grant {lab_report} sees lab reports',
  pg_temp.probe(ARRAY[format($p$SELECT pg_temp.leg(jsonb_build_object('policy_version', 'break-glass-v2', 'pathway', 'break_glass', 'reason_code', 'major_trauma', 'requester_id', %L, 'status', 'active', 'allowed_record_types', '["lab_report"]'::jsonb))$p$,
    (SELECT x FROM ids))] || pg_temp.as_x(), pg_temp.p_count('lab_report') || ' > 0 AND ' || pg_temp.p_count('radiology') || ' = 0') = 'PROBE:true');
DO $$
DECLARE i ids%ROWTYPE; pv TEXT; pw TEXT; sc record_type[]; stt emergency_request_status; cl BOOLEAN; ex BOOLEAN; hb BOOLEAN; rq UUID;
  rt record_type; v_id UUID; mism INT := 0; n INT := 0; truths INT := 0;
BEGIN
  SELECT * INTO i FROM ids;
  PERFORM pg_temp.as_user(i.x);
  FOR pv, pw IN SELECT * FROM (VALUES (NULL::text, NULL::text), ('break-glass-v1', 'break_glass'), ('break-glass-v2', 'contact_verification')) v LOOP
    FOR sc IN SELECT s.a FROM (VALUES (NULL::record_type[]), ('{}'::record_type[]), ('{lab_report}'::record_type[]),
                                      ('{lab_report,radiology,discharge_summary}'::record_type[])) s(a) LOOP
      FOREACH stt IN ARRAY ARRAY['approved', 'active', 'pending', 'expired', 'rejected']::emergency_request_status[] LOOP
        FOREACH cl IN ARRAY ARRAY[false, true] LOOP FOREACH ex IN ARRAY ARRAY[false, true] LOOP
        FOREACH hb IN ARRAY ARRAY[false, true] LOOP FOREACH rq IN ARRAY ARRAY[i.x, i.o] LOOP
          INSERT INTO emergency_requests (requester_id, patient_id, hospital_id, reason, status, access_type, allowed_record_types,
              policy_version, pathway, expires_at, closed_at)
            VALUES (rq, i.p2, CASE WHEN hb THEN i.hosp_b ELSE i.hosp_a END, 'Synthetic oracle legacy row', stt, 'emergency', sc,
              pv, pw, CASE WHEN ex THEN now() - interval '1 hour' ELSE now() + interval '1 hour' END, CASE WHEN cl THEN now() END)
            RETURNING id INTO v_id;
          FOREACH rt IN ARRAY ARRAY['lab_report', 'radiology', 'discharge_summary']::record_type[] LOOP
            n := n + 1;
            IF has_active_emergency_access(i.p2, rt) IS DISTINCT FROM pg_temp.legacy_has_active_emergency_access(i.p2, rt) THEN
              mism := mism + 1;
            END IF;
            IF pg_temp.legacy_has_active_emergency_access(i.p2, rt) THEN truths := truths + 1; END IF;
          END LOOP;
          DELETE FROM emergency_requests WHERE id = v_id;
        END LOOP; END LOOP; END LOOP; END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
  PERFORM pg_temp.ok('L-ORACLE live function identical to the verbatim 003 oracle for every legacy combination',
    mism = 0 AND n = 2880 AND truths > 0, format('evaluations=%s mismatches=%s oracle_true=%s', n, mism, truths));
END $$;
SELECT pg_temp.flush();
DO $$
DECLARE i ids%ROWTYPE; sc JSONB; stt TEXT; cl BOOLEAN; ex BOOLEAN; hb BOOLEAN; rq UUID; rt record_type;
  v_id UUID; live_true INT := 0; oracle_true INT := 0; n INT := 0; p JSONB;
BEGIN
  SELECT * INTO i FROM ids;
  FOREACH sc IN ARRAY ARRAY['[]'::jsonb, '["lab_report"]'::jsonb, '["lab_report","radiology","discharge_summary"]'::jsonb] LOOP
    FOREACH stt IN ARRAY ARRAY['approved', 'active', 'pending', 'expired', 'rejected'] LOOP
      FOREACH cl IN ARRAY ARRAY[false, true] LOOP FOREACH ex IN ARRAY ARRAY[false, true] LOOP
      FOREACH hb IN ARRAY ARRAY[false, true] LOOP FOREACH rq IN ARRAY ARRAY[i.x, i.o] LOOP
        p := jsonb_build_object('patient_id', i.p2, 'requester_id', rq, 'identity_confirmed_by', rq,
          'hospital_id', CASE WHEN hb THEN i.hosp_b ELSE i.hosp_a END, 'allowed_record_types', sc, 'status', stt,
          'expires_at', CASE WHEN ex THEN now() - interval '1 hour' ELSE now() + interval '1 hour' END,
          'closed_at', CASE WHEN cl THEN now() END);
        IF stt = 'active' THEN p := pg_temp.active_bg() || p; END IF;
        v_id := pg_temp.bg(p);
        PERFORM pg_temp.as_user(i.x);
        FOREACH rt IN ARRAY ARRAY['lab_report', 'radiology', 'discharge_summary']::record_type[] LOOP
          n := n + 1;
          IF has_active_emergency_access(i.p2, rt) THEN live_true := live_true + 1; END IF;
          IF pg_temp.legacy_has_active_emergency_access(i.p2, rt) THEN oracle_true := oracle_true + 1; END IF;
        END LOOP;
      END LOOP; END LOOP; END LOOP; END LOOP;
    END LOOP;
  END LOOP;
  PERFORM pg_temp.ok('L-ORACLE-v1 live function false for every dual-pathway-v1 combination (oracle may be true)',
    live_true = 0 AND n = 720 AND oracle_true > 0, format('evaluations=%s live_true=%s oracle_true=%s', n, live_true, oracle_true));
END $$;
SELECT pg_temp.ok('F1-A1 signature, language, security, volatility, search_path and owner as verified live',
  (SELECT pg_get_function_identity_arguments(p.oid) = 'p_patient_id uuid, p_record_type record_type'
      AND p.prorettype = 'boolean'::regtype AND l.lanname = 'sql' AND p.prosecdef AND p.provolatile = 's'
      AND p.proconfig = ARRAY['search_path=public, pg_temp'] AND pg_get_userbyid(p.proowner) = 'postgres'
   FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
   WHERE p.oid = 'has_active_emergency_access(uuid, record_type)'::regprocedure));
SELECT pg_temp.ok('F1-A1 proacl equals the verified live snapshot (Update 20); no PUBLIC entry',
  (SELECT proacl::text = '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres,anon=X/postgres}'
      AND NOT EXISTS (SELECT 1 FROM aclexplode(proacl) a WHERE a.grantee = 0)
   FROM pg_proc WHERE oid = 'has_active_emergency_access(uuid, record_type)'::regprocedure),
  (SELECT proacl::text FROM pg_proc WHERE oid = 'has_active_emergency_access(uuid, record_type)'::regprocedure));
SELECT pg_temp.ok('F1-A2 EXECUTE for anon, authenticated, service_role and postgres as verified live',
  has_function_privilege('anon', 'has_active_emergency_access(uuid, record_type)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'has_active_emergency_access(uuid, record_type)', 'EXECUTE')
  AND has_function_privilege('service_role', 'has_active_emergency_access(uuid, record_type)', 'EXECUTE')
  AND has_function_privilege('postgres', 'has_active_emergency_access(uuid, record_type)', 'EXECUTE'));
SELECT pg_temp.ok('F1 allowlist predicate present and placed before the scope test',
  (SELECT position('er.policy_version IS NULL' IN prosrc) > 0
      AND position($t$OR er.policy_version IN ('break-glass-v1', 'break-glass-v2')$t$ IN prosrc) > 0
      AND position('er.policy_version IS NULL' IN prosrc) < position('er.allowed_record_types IS NULL' IN prosrc)
      AND position('er.expires_at > NOW()' IN prosrc) < position('er.policy_version IS NULL' IN prosrc)
   FROM pg_proc WHERE oid = 'has_active_emergency_access(uuid, record_type)'::regprocedure));
SELECT pg_temp.ok('F1 medical_records_select policy still references has_active_emergency_access',
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'medical_records'
          AND policyname = 'medical_records_select' AND qual ~ 'has_active_emergency_access'));

SELECT n, status, name, left(coalesce(details, ''), 120) AS details FROM t10 ORDER BY n;
SELECT count(*) FILTER (WHERE status = 'PASS') AS passed, count(*) FILTER (WHERE status = 'FAIL') AS failed FROM t10;
ROLLBACK;
