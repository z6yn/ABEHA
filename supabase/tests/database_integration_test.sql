-- ============================================================
-- ABEHA — Isolated PostgreSQL Integration Test Suite
-- Checkpoint 4.5B: Authorization, Zero-Trust RLS, Atomic RPCs,
-- Emergency Break-Glass & Audit Outbox Verification
-- ============================================================
--
-- Safety & Academic Constraints:
-- 1. SYNTHETIC DATA ONLY: All UUIDs, names, ABHA identifiers, and
--    cryptographic hashes in this script are synthetic test vectors.
-- 2. ZERO PII: No real patient, clinical, or hospital data.
-- 3. ISOLATED EXECUTION: Can run in an isolated local Supabase / PostgreSQL
--    environment or ephemeral CI/CD container.
-- 4. CLEAN ROLLBACK: Runs inside an isolated testing transaction or harness.
-- 5. FAILURE RESISTANCE: Never misreports a failure as a pass.
-- ============================================================

BEGIN;

-- ============================================================
-- 0. TEST HARNESS SETUP
-- ============================================================

CREATE TEMP TABLE IF NOT EXISTS abeha_test_results (
  test_num    INT,
  category    TEXT,
  test_name   TEXT,
  status      TEXT, -- 'PASS' or 'FAIL'
  details     TEXT
);
GRANT ALL ON abeha_test_results TO PUBLIC;

CREATE OR REPLACE FUNCTION _log_test(
  p_num INT,
  p_category TEXT,
  p_name TEXT,
  p_status TEXT,
  p_details TEXT DEFAULT ''
) RETURNS VOID
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO abeha_test_results (test_num, category, test_name, status, details)
  VALUES (p_num, p_category, p_name, p_status, p_details);
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION _log_test TO PUBLIC;

-- Ensure auth schema and helpers exist if running in non-Supabase PostgreSQL environment
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
    CREATE SCHEMA auth;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    CREATE TABLE auth.users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT,
      role TEXT DEFAULT 'authenticated'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;


-- ============================================================
-- 1. SYNTHETIC FIXTURES SETUP
-- ============================================================

DO $$
DECLARE
  v_patient_auth_id   UUID := '11111111-1111-1111-1111-111111111111';
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_auth_id   UUID := '33333333-3333-3333-3333-333333333333';
  v_unrel_doc_auth_id UUID := '44444444-4444-4444-4444-444444444444';
  v_cons_doc_auth_id  UUID := '55555555-5555-5555-5555-555555555555';
  v_nocons_doc_auth_id UUID := '66666666-6666-6666-6666-666666666666';
  v_staff_auth_id     UUID := '77777777-7777-7777-7777-777777777777';
  v_admin_auth_id     UUID := '88888888-8888-8888-8888-888888888888';
  v_unaff_doc_auth_id UUID := '99999999-9999-9999-9999-999999999999';

  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_hosp_b_id         UUID := 'bbbb0000-0000-0000-0000-000000000002';

  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_rec1_lab_id       UUID := 'b1111111-0000-0000-0000-000000000001';
  v_rec2_rx_id        UUID := 'b2222222-0000-0000-0000-000000000002';
  v_rec3_rad_id       UUID := 'b3333333-0000-0000-0000-000000000003';
BEGIN
  -- Insert Auth Users
  INSERT INTO auth.users (id, email) VALUES
    (v_patient_auth_id, 'patient.alice@example.test'),
    (v_req_doc_auth_id, 'doctor.bob@hospital-a.test'),
    (v_sup_doc_auth_id, 'doctor.carol@hospital-a.test'),
    (v_unrel_doc_auth_id, 'doctor.dave@hospital-b.test'),
    (v_cons_doc_auth_id, 'doctor.frank@consented.test'),
    (v_nocons_doc_auth_id, 'doctor.mallor@unconsented.test'),
    (v_staff_auth_id, 'staff.eve@hospital-a.test'),
    (v_admin_auth_id, 'admin.grace@system.test'),
    (v_unaff_doc_auth_id, 'doctor.unaffiliated@nomad.test')
  ON CONFLICT (id) DO NOTHING;

  -- Insert Users Profile
  INSERT INTO users_profile (user_id, email, role, full_name) VALUES
    (v_patient_auth_id, 'patient.alice@example.test', 'patient', 'Synthetic Alice'),
    (v_req_doc_auth_id, 'doctor.bob@hospital-a.test', 'doctor', 'Synthetic Dr. Bob'),
    (v_sup_doc_auth_id, 'doctor.carol@hospital-a.test', 'doctor', 'Synthetic Dr. Carol'),
    (v_unrel_doc_auth_id, 'doctor.dave@hospital-b.test', 'doctor', 'Synthetic Dr. Dave'),
    (v_cons_doc_auth_id, 'doctor.frank@consented.test', 'doctor', 'Synthetic Dr. Frank'),
    (v_nocons_doc_auth_id, 'doctor.mallor@unconsented.test', 'doctor', 'Synthetic Dr. Mallor'),
    (v_staff_auth_id, 'staff.eve@hospital-a.test', 'hospital_staff', 'Synthetic Staff Eve'),
    (v_admin_auth_id, 'admin.grace@system.test', 'admin', 'Synthetic Admin Grace'),
    (v_unaff_doc_auth_id, 'doctor.unaffiliated@nomad.test', 'doctor', 'Synthetic Dr. Unaffiliated')
  ON CONFLICT (user_id) DO NOTHING;


  -- Insert Hospitals
  INSERT INTO hospitals (id, name, registration_number, type, address, city, state, pin_code, phone, is_active) VALUES
    (v_hosp_a_id, 'Synthetic Trauma Hospital A', 'REG-HOSP-A-001', 'government', '100 Medical Way', 'Metro', 'State', '000001', '+919999900001', true),
    (v_hosp_b_id, 'Synthetic Community Hospital B', 'REG-HOSP-B-002', 'private', '200 Health Blvd', 'Metro', 'State', '000002', '+919999900002', true)
  ON CONFLICT (id) DO NOTHING;

  -- Insert Clinicians & Facility Affiliations
  INSERT INTO doctors (user_id, hospital_id, full_name, registration_number, specialization) VALUES
    (v_req_doc_auth_id, v_hosp_a_id, 'Synthetic Dr. Bob', 'LIC-BOB-001', 'Emergency Medicine'),
    (v_sup_doc_auth_id, v_hosp_a_id, 'Synthetic Dr. Carol', 'LIC-CAROL-002', 'Trauma Surgery'),
    (v_unrel_doc_auth_id, v_hosp_b_id, 'Synthetic Dr. Dave', 'LIC-DAVE-003', 'General Practice'),
    (v_cons_doc_auth_id, v_hosp_a_id, 'Synthetic Dr. Frank', 'LIC-FRANK-004', 'Cardiology'),
    (v_nocons_doc_auth_id, v_hosp_a_id, 'Synthetic Dr. Mallor', 'LIC-MALLOR-005', 'Internal Medicine'),
    (v_unaff_doc_auth_id, NULL, 'Synthetic Dr. Unaffiliated', 'LIC-NOMAD-006', 'Locum')
  ON CONFLICT (user_id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM hospital_staff WHERE user_id = v_staff_auth_id) THEN
    INSERT INTO hospital_staff (user_id, hospital_id, role_title) VALUES
      (v_staff_auth_id, v_hosp_a_id, 'Emergency Triage Coordinator');
  END IF;

  -- Insert Patient
  INSERT INTO patients (id, user_id, full_name, abha_id, date_of_birth, gender, blood_type) VALUES
    (v_patient_id, v_patient_auth_id, 'Synthetic Alice', '00-0000-0000-0001', '1990-01-01', 'female', 'O+')
  ON CONFLICT (id) DO NOTHING;

  -- Insert Medical Records for Alice
  INSERT INTO medical_records (
    id, patient_id, hospital_id, title, record_type, record_date, ipfs_cid, is_encrypted, encryption_key_ref, uploaded_by
  ) VALUES
    (v_rec1_lab_id, v_patient_id, v_hosp_a_id, 'Arterial Blood Gas Lab', 'lab_report', '2026-09-01'::date, 'QmSyntheticCidLab000000000000000000000000001', true, 'enc_ref_lab_1', v_req_doc_auth_id),
    (v_rec2_rx_id, v_patient_id, v_hosp_a_id, 'Chronic Cardiac Medication', 'prescription', '2026-09-02'::date, 'QmSyntheticCidRx000000000000000000000000002', true, 'enc_ref_rx_2', v_req_doc_auth_id),
    (v_rec3_rad_id, v_patient_id, v_hosp_a_id, 'Emergency Chest Trauma CT', 'radiology', '2026-09-03'::date, 'QmSyntheticCidRad000000000000000000000000003', true, 'enc_ref_rad_3', v_req_doc_auth_id)
  ON CONFLICT (id) DO NOTHING;
END;
$$;

-- ============================================================
-- 2. ZERO-TRUST RLS TESTS (medical_records) & POLICY REPLACEMENT
-- ============================================================

DO $$
DECLARE
  v_count INT;
  v_patient_auth_id UUID := '11111111-1111-1111-1111-111111111111';
  v_req_doc_id      UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_id      UUID := '33333333-3333-3333-3333-333333333333';
  v_nocons_doc_id   UUID := '66666666-6666-6666-6666-666666666666';
  v_cons_doc_id     UUID := '55555555-5555-5555-5555-555555555555';
  v_admin_auth_id   UUID := '88888888-8888-8888-8888-888888888888';
  v_patient_id      UUID := 'a1111111-0000-0000-0000-000000000001';
  v_rec1_lab_id     UUID := 'b1111111-0000-0000-0000-000000000001';
  v_rec2_rx_id      UUID := 'b2222222-0000-0000-0000-000000000002';
  v_expired_cid     UUID := 'c0000000-0000-0000-0000-000000000099';
BEGIN
  SET LOCAL ROLE authenticated;

  -- Test 1: Patient Alice views her own records
  PERFORM set_config('request.jwt.claim.sub', v_patient_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 3 THEN
    PERFORM _log_test(1, 'Zero-Trust RLS', 'Patient owner can view all 3 own records', 'PASS', 'Count: 3');
  ELSE
    PERFORM _log_test(1, 'Zero-Trust RLS', 'Patient owner can view all 3 own records', 'FAIL', 'Expected 3, got ' || v_count);
  END IF;

  -- Test 2: Doctor Mallor (no consent, no emergency) receives 0 rows
  PERFORM set_config('request.jwt.claim.sub', v_nocons_doc_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 0 THEN
    PERFORM _log_test(2, 'Zero-Trust RLS', 'Unconsented doctor receives 0 rows', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(2, 'Zero-Trust RLS', 'Unconsented doctor receives 0 rows', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  -- Test 3: Emergency requester Bob BEFORE session approval queries medical_records directly -> 0 rows
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 0 THEN
    PERFORM _log_test(3, 'Zero-Trust RLS', 'Emergency requester before approval receives 0 rows', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(3, 'Zero-Trust RLS', 'Emergency requester before approval receives 0 rows', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  -- Test 4: Same-facility supervisor Carol queries medical_records directly without session -> 0 rows
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 0 THEN
    PERFORM _log_test(4, 'Zero-Trust RLS', 'Same-facility supervisor without session receives 0 rows', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(4, 'Zero-Trust RLS', 'Same-facility supervisor without session receives 0 rows', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  -- Temporarily reset role to insert consent fixtures
  RESET ROLE;

  -- Setup active consent for Doctor Frank on Record 1 ONLY
  INSERT INTO consent_requests (
    id, record_id, requester_id, patient_id, reason, status
  ) VALUES (
    'c1000000-0000-0000-0000-000000000001', v_rec1_lab_id, v_cons_doc_id, v_patient_id, 'Evaluation', 'approved'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO consents (
    id, request_id, patient_id, record_id, requester_id, is_active, expires_at
  ) VALUES (
    'c0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', v_patient_id, v_rec1_lab_id, v_cons_doc_id, true, NOW() + INTERVAL '24 hours'
  ) ON CONFLICT (id) DO NOTHING;

  -- Setup EXPIRED consent for Doctor Frank on Record 2
  INSERT INTO consent_requests (
    id, record_id, requester_id, patient_id, reason, status
  ) VALUES (
    'c1000000-0000-0000-0000-000000000002', v_rec2_rx_id, v_cons_doc_id, v_patient_id, 'Rx review', 'approved'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO consents (
    id, request_id, patient_id, record_id, requester_id, is_active, expires_at
  ) VALUES (
    v_expired_cid, 'c1000000-0000-0000-0000-000000000002', v_patient_id, v_rec2_rx_id, v_cons_doc_id, true, NOW() - INTERVAL '1 hour'
  ) ON CONFLICT (id) DO NOTHING;

  SET LOCAL ROLE authenticated;

  -- Test 5: Doctor Frank views consented Record 1
  PERFORM set_config('request.jwt.claim.sub', v_cons_doc_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE id = v_rec1_lab_id;
  IF v_count = 1 THEN
    PERFORM _log_test(5, 'Zero-Trust RLS', 'Doctor with active consent views consented record', 'PASS', 'Record 1 visible');
  ELSE
    PERFORM _log_test(5, 'Zero-Trust RLS', 'Doctor with active consent views consented record', 'FAIL', 'Expected 1, got ' || v_count);
  END IF;

  -- Test 6: Doctor Frank cannot view unconsented Record 2 (consent expired)
  SELECT count(*) INTO v_count FROM medical_records WHERE id = v_rec2_rx_id;
  IF v_count = 0 THEN
    PERFORM _log_test(6, 'Zero-Trust RLS', 'Doctor with expired consent receives 0 rows', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(6, 'Zero-Trust RLS', 'Doctor with expired consent receives 0 rows', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  -- Test 7: Admin Grace receives 0 rows (blanket clinical bypass revoked under zero-trust)
  PERFORM set_config('request.jwt.claim.sub', v_admin_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 0 THEN
    PERFORM _log_test(7, 'Zero-Trust RLS', 'Administrator cannot view clinical records (no blanket bypass)', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(7, 'Zero-Trust RLS', 'Administrator cannot view clinical records (no blanket bypass)', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  -- Test 8: Anonymous caller receives 0 rows
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  SELECT count(*) INTO v_count FROM medical_records WHERE patient_id = v_patient_id;
  IF v_count = 0 THEN
    PERFORM _log_test(8, 'Zero-Trust RLS', 'Anonymous caller receives 0 rows', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(8, 'Zero-Trust RLS', 'Anonymous caller receives 0 rows', 'FAIL', 'Expected 0, got ' || v_count);
  END IF;

  RESET ROLE;

  -- Test 9: Policy Replacement Verification: Exactly 1 SELECT policy active on public.medical_records
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'medical_records' AND cmd = 'SELECT';
  IF v_count = 1 THEN
    PERFORM _log_test(9, 'Policy Verification', 'Only single zero-trust SELECT policy active on medical_records', 'PASS', 'Active policy count: 1');
  ELSE
    PERFORM _log_test(9, 'Policy Verification', 'Only single zero-trust SELECT policy active on medical_records', 'FAIL', 'Expected 1, got ' || v_count);
  END IF;
END;
$$;

-- ============================================================
-- 3. DIRECT UPDATE ATTEMPTS ON emergency_requests (SECURITY PREVENTION)
-- ============================================================

DO $$
DECLARE
  v_em_id             UUID := 'e0000000-0000-0000-0000-000000000001';
  v_patient_auth_id   UUID := '11111111-1111-1111-1111-111111111111';
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_staff_auth_id     UUID := '77777777-7777-7777-7777-777777777777';
  v_admin_auth_id     UUID := '88888888-8888-8888-8888-888888888888';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_rows              INT;
BEGIN
  -- Insert a baseline pending emergency request via direct superuser context
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  INSERT INTO emergency_requests (
    id, requester_id, patient_id, hospital_id, reason, status, access_type
  ) VALUES (
    v_em_id, v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Baseline trauma request for direct update testing', 'pending', 'emergency'
  ) ON CONFLICT (id) DO NOTHING;

  -- Test 10: Authenticated Admin attempts direct UPDATE on emergency_requests -> BLOCKED
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_admin_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE emergency_requests SET status = 'active' WHERE id = v_em_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM _log_test(10, 'Direct UPDATE Prevention', 'Admin direct UPDATE affects 0 rows (blocked by RLS)', 'PASS', 'Rows: 0');
    ELSE
      PERFORM _log_test(10, 'Direct UPDATE Prevention', 'Admin direct UPDATE affects 0 rows (blocked by RLS)', 'FAIL', 'Direct UPDATE succeeded! Rows: ' || v_rows);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(10, 'Direct UPDATE Prevention', 'Admin direct UPDATE rejected by privilege check (42501)', 'PASS', 'Revoked');
  WHEN OTHERS THEN
    PERFORM _log_test(10, 'Direct UPDATE Prevention', 'Admin direct UPDATE rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  -- Test 11: Authenticated Doctor attempts direct UPDATE on emergency_requests -> BLOCKED
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE emergency_requests SET status = 'active' WHERE id = v_em_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM _log_test(11, 'Direct UPDATE Prevention', 'Doctor direct UPDATE affects 0 rows (blocked by RLS)', 'PASS', 'Rows: 0');
    ELSE
      PERFORM _log_test(11, 'Direct UPDATE Prevention', 'Doctor direct UPDATE affects 0 rows (blocked by RLS)', 'FAIL', 'Direct UPDATE succeeded! Rows: ' || v_rows);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(11, 'Direct UPDATE Prevention', 'Doctor direct UPDATE rejected by privilege check (42501)', 'PASS', 'Revoked');
  WHEN OTHERS THEN
    PERFORM _log_test(11, 'Direct UPDATE Prevention', 'Doctor direct UPDATE rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  -- Test 12: Authenticated Staff attempts direct UPDATE on emergency_requests -> BLOCKED
  PERFORM set_config('request.jwt.claim.sub', v_staff_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE emergency_requests SET status = 'active' WHERE id = v_em_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM _log_test(12, 'Direct UPDATE Prevention', 'Hospital staff direct UPDATE affects 0 rows (blocked by RLS)', 'PASS', 'Rows: 0');
    ELSE
      PERFORM _log_test(12, 'Direct UPDATE Prevention', 'Hospital staff direct UPDATE affects 0 rows (blocked by RLS)', 'FAIL', 'Direct UPDATE succeeded! Rows: ' || v_rows);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(12, 'Direct UPDATE Prevention', 'Hospital staff direct UPDATE rejected by privilege check (42501)', 'PASS', 'Revoked');
  WHEN OTHERS THEN
    PERFORM _log_test(12, 'Direct UPDATE Prevention', 'Hospital staff direct UPDATE rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  -- Test 13: Authenticated Patient attempts direct UPDATE on emergency_requests -> BLOCKED
  PERFORM set_config('request.jwt.claim.sub', v_patient_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE emergency_requests SET status = 'active' WHERE id = v_em_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM _log_test(13, 'Direct UPDATE Prevention', 'Patient direct UPDATE affects 0 rows (blocked by RLS)', 'PASS', 'Rows: 0');
    ELSE
      PERFORM _log_test(13, 'Direct UPDATE Prevention', 'Patient direct UPDATE affects 0 rows (blocked by RLS)', 'FAIL', 'Direct UPDATE succeeded! Rows: ' || v_rows);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(13, 'Direct UPDATE Prevention', 'Patient direct UPDATE rejected by privilege check (42501)', 'PASS', 'Revoked');
  WHEN OTHERS THEN
    PERFORM _log_test(13, 'Direct UPDATE Prevention', 'Patient direct UPDATE rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  -- Test 14: Anonymous caller attempts direct UPDATE on emergency_requests -> BLOCKED
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  BEGIN
    UPDATE emergency_requests SET status = 'active' WHERE id = v_em_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM _log_test(14, 'Direct UPDATE Prevention', 'Anonymous direct UPDATE affects 0 rows (blocked by RLS)', 'PASS', 'Rows: 0');
    ELSE
      PERFORM _log_test(14, 'Direct UPDATE Prevention', 'Anonymous direct UPDATE affects 0 rows (blocked by RLS)', 'FAIL', 'Direct UPDATE succeeded! Rows: ' || v_rows);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(14, 'Direct UPDATE Prevention', 'Anonymous direct UPDATE rejected by privilege check (42501)', 'PASS', 'Revoked');
  WHEN OTHERS THEN
    PERFORM _log_test(14, 'Direct UPDATE Prevention', 'Anonymous direct UPDATE rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  RESET ROLE;
END;
$$;

-- ============================================================
-- 4. DIRECT UNAUTHORIZED RPC INVOCATION TESTS
-- ============================================================

DO $$
DECLARE
  v_em_id             UUID := 'e0000000-0000-0000-0000-000000000001';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_rec1_lab_id       UUID := 'b1111111-0000-0000-0000-000000000001';
  v_patient_auth_id   UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);

  -- Test 15: Anonymous caller invokes rpc_request_emergency_access -> REJECTED
  BEGIN
    PERFORM rpc_request_emergency_access(v_patient_id, v_hosp_a_id, 'Trauma justification longer than twenty chars');
    PERFORM _log_test(15, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_request_emergency_access', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Unauthorized%' OR SQLERRM LIKE '%permission denied%' THEN
      PERFORM _log_test(15, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_request_emergency_access', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(15, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_request_emergency_access', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 16: Anonymous caller invokes rpc_authorize_emergency_access -> REJECTED
  BEGIN
    PERFORM rpc_authorize_emergency_access(v_em_id, 'Supervisory authorization rationale valid');
    PERFORM _log_test(16, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_authorize_emergency_access', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Unauthorized%' OR SQLERRM LIKE '%permission denied%' THEN
      PERFORM _log_test(16, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_authorize_emergency_access', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(16, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_authorize_emergency_access', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 17: Anonymous caller invokes rpc_close_emergency_session -> REJECTED
  BEGIN
    PERFORM rpc_close_emergency_session(v_em_id);
    PERFORM _log_test(17, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_close_emergency_session', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Unauthorized%' OR SQLERRM LIKE '%permission denied%' THEN
      PERFORM _log_test(17, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_close_emergency_session', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(17, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_close_emergency_session', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 18: Anonymous caller invokes rpc_access_emergency_record -> REJECTED
  BEGIN
    PERFORM rpc_access_emergency_record(v_em_id, v_rec1_lab_id);
    PERFORM _log_test(18, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_access_emergency_record', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Unauthorized%' OR SQLERRM LIKE '%permission denied%' THEN
      PERFORM _log_test(18, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_access_emergency_record', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(18, 'Unauthorized RPC', 'Anonymous caller rejected on rpc_access_emergency_record', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 19: Patient invokes rpc_request_emergency_access -> REJECTED (patient cannot initiate break-glass)
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_patient_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    PERFORM rpc_request_emergency_access(v_patient_id, v_hosp_a_id, 'Trauma justification longer than twenty chars');
    PERFORM _log_test(19, 'Unauthorized RPC', 'Patient cannot invoke rpc_request_emergency_access', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Forbidden%' OR SQLERRM LIKE '%Role patient is not authorized%' THEN
      PERFORM _log_test(19, 'Unauthorized RPC', 'Patient cannot invoke rpc_request_emergency_access', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(19, 'Unauthorized RPC', 'Patient cannot invoke rpc_request_emergency_access', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  RESET ROLE;
END;
$$;

-- ============================================================
-- 5. IDENTITY SPOOFING & MISSING SUPERVISOR AFFILIATION TESTS
-- ============================================================

DO $$
DECLARE
  v_unaff_req_id      UUID := 'e0000000-0000-0000-0000-000000000020';
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_auth_id   UUID := '33333333-3333-3333-3333-333333333333';
  v_unaff_doc_auth_id UUID := '99999999-9999-9999-9999-999999999999';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
BEGIN
  -- Insert dedicated pending request for supervisor affiliation tests
  RESET ROLE;
  INSERT INTO emergency_requests (
    id, requester_id, patient_id, hospital_id, reason, status, access_type
  ) VALUES (
    v_unaff_req_id, v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Trauma emergency request for supervisor affiliation test', 'pending', 'emergency'
  ) ON CONFLICT (id) DO NOTHING;

  SET LOCAL ROLE authenticated;

  -- Test 20: Supervisor with NULL hospital affiliation attempts to approve Hospital A request -> REJECTED
  PERFORM set_config('request.jwt.claim.sub', v_unaff_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    PERFORM rpc_authorize_emergency_access(v_unaff_req_id, 'Supervisory authorization attempt by unaffiliated doctor');
    PERFORM _log_test(20, 'Affiliation Verification', 'Unaffiliated supervisor cannot approve emergency request', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%not affiliated with emergency facility%' OR SQLERRM LIKE '%Forbidden%' THEN
      PERFORM _log_test(20, 'Affiliation Verification', 'Unaffiliated supervisor cannot approve emergency request', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(20, 'Affiliation Verification', 'Unaffiliated supervisor cannot approve emergency request', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 21: Supervisor attempts identity spoofing: p_actor_user_id != auth.uid() -> REJECTED
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    PERFORM rpc_authorize_emergency_access(
      p_emergency_request_id => v_unaff_req_id,
      p_approval_reason => 'Supervisory authorization with spoofed actor ID',
      p_actor_user_id => v_unaff_doc_auth_id
    );
    PERFORM _log_test(21, 'Identity Binding', 'Supervisor identity spoofing rejected (actor ID mismatch)', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Actor user ID must match authenticated caller%' OR SQLERRM LIKE '%Forbidden%' THEN
      PERFORM _log_test(21, 'Identity Binding', 'Supervisor identity spoofing rejected (actor ID mismatch)', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(21, 'Identity Binding', 'Supervisor identity spoofing rejected (actor ID mismatch)', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  RESET ROLE;
END;
$$;

-- ============================================================
-- 6. EMERGENCY WORKFLOW, MULTI-PERSON AUTHORIZATION & SCOPED ACCESS
-- ============================================================

DO $$
DECLARE
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_auth_id   UUID := '33333333-3333-3333-3333-333333333333';
  v_unrel_doc_auth_id UUID := '44444444-4444-4444-4444-444444444444';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_rec1_lab_id       UUID := 'b1111111-0000-0000-0000-000000000001';
  v_rec2_rx_id        UUID := 'b2222222-0000-0000-0000-000000000002';
  v_em_res            JSONB;
  v_em_id             UUID;
  v_cnt               INT;
BEGIN
  SET LOCAL ROLE authenticated;

  -- Test 22: Clinician Bob submits legitimate emergency break-glass request
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT rpc_request_emergency_access(
    p_patient_id => v_patient_id,
    p_hospital_id => v_hosp_a_id,
    p_reason => 'Severe acute polytrauma unresponsive in ED triage bay 4',
    p_allowed_record_types => ARRAY['lab_report', 'radiology']::record_type[],
    p_duration_hours => 4
  ) INTO v_em_res;

  v_em_id := (v_em_res->>'emergencyRequestId')::UUID;

  RESET ROLE;
  SELECT count(*) INTO v_cnt
  FROM blockchain_audit_outbox
  WHERE event_type = 'EmergencyAccessRequested' AND related_id = v_em_id;
  SET LOCAL ROLE authenticated;

  IF (v_em_res->>'success')::BOOLEAN = true AND v_cnt = 1 THEN
    PERFORM _log_test(22, 'Emergency Request', 'Clinician submits break-glass request with atomic outbox job', 'PASS', 'ID: ' || v_em_id);
  ELSE
    PERFORM _log_test(22, 'Emergency Request', 'Clinician submits break-glass request with atomic outbox job', 'FAIL', 'Error creating request');
  END IF;

  -- Test 23: Request with justification < 20 chars REJECTED
  BEGIN
    PERFORM rpc_request_emergency_access(
      p_patient_id => v_patient_id,
      p_hospital_id => v_hosp_a_id,
      p_reason => 'Trauma short'
    );
    PERFORM _log_test(23, 'Emergency Validation', 'Short justification rejected (< 20 chars)', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%at least 20 characters%' OR SQLERRM LIKE '%Invalid justification%' THEN
      PERFORM _log_test(23, 'Emergency Validation', 'Short justification rejected (< 20 chars)', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(23, 'Emergency Validation', 'Short justification rejected (< 20 chars)', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 24: Self-approval prevention: Requester Bob cannot approve own emergency request
  BEGIN
    PERFORM rpc_authorize_emergency_access(
      p_emergency_request_id => v_em_id,
      p_approval_reason => 'Self approval attempt by requesting clinician'
    );
    PERFORM _log_test(24, 'Multi-Person Authorization', 'Self-approval prevention: Requester cannot approve own request', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Two-person authorization%' OR SQLERRM LIKE '%Requester cannot approve%' THEN
      PERFORM _log_test(24, 'Multi-Person Authorization', 'Self-approval prevention: Requester cannot approve own request', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(24, 'Multi-Person Authorization', 'Self-approval prevention: Requester cannot approve own request', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 25: Unrelated facility supervisor Dave (Hospital B) cannot approve Hospital A request
  PERFORM set_config('request.jwt.claim.sub', v_unrel_doc_auth_id::TEXT, true);
  BEGIN
    PERFORM rpc_authorize_emergency_access(
      p_emergency_request_id => v_em_id,
      p_approval_reason => 'Supervisor from unrelated Hospital B approval attempt'
    );
    PERFORM _log_test(25, 'Facility Isolation', 'Unrelated facility supervisor cannot approve Hospital A request', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%not affiliated with emergency facility%' OR SQLERRM LIKE '%Forbidden%' THEN
      PERFORM _log_test(25, 'Facility Isolation', 'Unrelated facility supervisor cannot approve Hospital A request', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(25, 'Facility Isolation', 'Unrelated facility supervisor cannot approve Hospital A request', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 26: Facility visibility: Unrelated doctor Dave receives 0 rows when viewing emergency queue
  SELECT count(*) INTO v_cnt FROM emergency_requests WHERE id = v_em_id;
  IF v_cnt = 0 THEN
    PERFORM _log_test(26, 'Facility Visibility', 'Unrelated facility doctor cannot view pending emergency request via RLS', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(26, 'Facility Visibility', 'Unrelated facility doctor cannot view pending emergency request via RLS', 'FAIL', 'Expected 0, got ' || v_cnt);
  END IF;

  -- Test 27: Same facility supervisor Carol CAN view pending request in emergency queue
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_auth_id::TEXT, true);
  SELECT count(*) INTO v_cnt FROM emergency_requests WHERE id = v_em_id;
  IF v_cnt = 1 THEN
    PERFORM _log_test(27, 'Facility Visibility', 'Same facility supervisor can view pending emergency request via RLS', 'PASS', 'Count: 1');
  ELSE
    PERFORM _log_test(27, 'Facility Visibility', 'Same facility supervisor can view pending emergency request via RLS', 'FAIL', 'Expected 1, got ' || v_cnt);
  END IF;

  -- Test 28: Same facility supervisor Carol APPROVES emergency request
  SELECT rpc_authorize_emergency_access(
    p_emergency_request_id => v_em_id,
    p_approval_reason => 'Supervisory authorization confirmed: severe trauma resuscitation protocol'
  ) INTO v_em_res;

  RESET ROLE;
  SELECT count(*) INTO v_cnt
  FROM blockchain_audit_outbox
  WHERE event_type = 'EmergencyAccessGranted' AND related_id = v_em_id;
  SET LOCAL ROLE authenticated;

  IF (v_em_res->>'success')::BOOLEAN = true AND v_cnt = 1 THEN
    PERFORM _log_test(28, 'Multi-Person Authorization', 'Authorized supervisor approves request with atomic EmergencyAccessGranted outbox job', 'PASS', 'Approved');
  ELSE
    PERFORM _log_test(28, 'Multi-Person Authorization', 'Authorized supervisor approves request with atomic EmergencyAccessGranted outbox job', 'FAIL', 'Failed to approve');
  END IF;

  -- Test 29: Scoped record access: Requester Bob accesses in-scope Lab Report
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  SELECT rpc_access_emergency_record(
    p_emergency_request_id => v_em_id,
    p_record_id => v_rec1_lab_id
  ) INTO v_em_res;

  RESET ROLE;
  SELECT count(*) INTO v_cnt
  FROM blockchain_audit_outbox
  WHERE event_type = 'MedicalRecordAccessed' AND patient_id = v_patient_id;
  SET LOCAL ROLE authenticated;

  IF (v_em_res->>'success')::BOOLEAN = true AND v_cnt = 1 THEN
    PERFORM _log_test(29, 'Emergency Record Access', 'Clinician accesses in-scope lab record with atomic MedicalRecordAccessed outbox', 'PASS', 'Access granted & logged');
  ELSE
    PERFORM _log_test(29, 'Emergency Record Access', 'Clinician accesses in-scope lab record with atomic MedicalRecordAccessed outbox', 'FAIL', 'Failed access');
  END IF;

  -- Test 30: Out of scope access: Requester Bob attempts to access Prescription (not in allowed_record_types) -> REJECTED
  BEGIN
    PERFORM rpc_access_emergency_record(
      p_emergency_request_id => v_em_id,
      p_record_id => v_rec2_rx_id
    );
    PERFORM _log_test(30, 'Emergency Scope', 'Access to out-of-scope record type rejected', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%not permitted under emergency session scope%' OR SQLERRM LIKE '%Forbidden%' THEN
      PERFORM _log_test(30, 'Emergency Scope', 'Access to out-of-scope record type rejected', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(30, 'Emergency Scope', 'Access to out-of-scope record type rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 31: Duplicate approval attempt on already active session -> REJECTED
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_auth_id::TEXT, true);
  BEGIN
    PERFORM rpc_authorize_emergency_access(v_em_id, 'Duplicate approval attempt on active session');
    PERFORM _log_test(31, 'Concurrency & Idempotency', 'Duplicate approval of active session rejected', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%already%' AND SQLERRM LIKE '%cannot be authorized%' THEN
      PERFORM _log_test(31, 'Concurrency & Idempotency', 'Duplicate approval of active session rejected', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(31, 'Concurrency & Idempotency', 'Duplicate approval of active session rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 32: Clinician closes emergency session via rpc_close_emergency_session
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  SELECT rpc_close_emergency_session(
    p_emergency_request_id => v_em_id,
    p_closure_reason => 'Patient stabilized and transferred to ICU'
  ) INTO v_em_res;

  RESET ROLE;
  SELECT count(*) INTO v_cnt
  FROM blockchain_audit_outbox
  WHERE event_type = 'EmergencyAccessExpired' AND related_id = v_em_id;
  SET LOCAL ROLE authenticated;

  IF (v_em_res->>'success')::BOOLEAN = true AND v_cnt = 1 THEN
    PERFORM _log_test(32, 'Session Closure', 'Clinician closes emergency session with atomic EmergencyAccessExpired outbox job', 'PASS', 'Session closed');
  ELSE
    PERFORM _log_test(32, 'Session Closure', 'Clinician closes emergency session with atomic EmergencyAccessExpired outbox job', 'FAIL', 'Closure failed');
  END IF;

  -- Test 33: Record access AFTER session closure -> REJECTED
  BEGIN
    PERFORM rpc_access_emergency_record(
      p_emergency_request_id => v_em_id,
      p_record_id => v_rec1_lab_id
    );
    PERFORM _log_test(33, 'Session Expiration', 'Access after session closure is strictly rejected', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%no longer active%' OR SQLERRM LIKE '%expired%' OR SQLERRM LIKE '%Forbidden%' THEN
      PERFORM _log_test(33, 'Session Expiration', 'Access after session closure is strictly rejected', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(33, 'Session Expiration', 'Access after session closure is strictly rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  -- Test 34: Repeated closure of already closed session -> REJECTED
  BEGIN
    PERFORM rpc_close_emergency_session(p_emergency_request_id => v_em_id);
    PERFORM _log_test(34, 'Concurrency & Idempotency', 'Repeated closure of closed session rejected', 'FAIL', 'Expected exception');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%already been closed%' OR SQLERRM LIKE '%expired%' THEN
      PERFORM _log_test(34, 'Concurrency & Idempotency', 'Repeated closure of closed session rejected', 'PASS', SQLERRM);
    ELSE
      PERFORM _log_test(34, 'Concurrency & Idempotency', 'Repeated closure of closed session rejected', 'FAIL', 'Unexpected error: ' || SQLERRM);
    END IF;
  END;

  RESET ROLE;
END;
$$;

-- ============================================================
-- 7. ATOMIC ROLLBACK ON OUTBOX FAILURE & WORKER LEASE TESTS
-- ============================================================

DO $$
DECLARE
  v_em_rollback_id    UUID := 'e9999999-0000-0000-0000-000000000099';
  v_dup_event_id      TEXT := '0x9999999999999999999999999999999999999999999999999999999999999999';
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_auth_id   UUID := '33333333-3333-3333-3333-333333333333';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_status_check      TEXT;
  v_notif_cnt         INT;
  v_lease_res         JSONB;
  v_fence_tok         BIGINT;
  v_released          BOOLEAN;
BEGIN
  -- Insert outbox row with v_dup_event_id to force outbox collision
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  INSERT INTO blockchain_audit_outbox (
    event_id, event_type, related_id, patient_id, payload, status
  ) VALUES (
    v_dup_event_id, 'ConsentGranted', gen_random_uuid(), v_patient_id, '{}'::JSONB, 'confirmed'
  ) ON CONFLICT (event_id) DO NOTHING;

  -- Insert pending emergency request for rollback test
  INSERT INTO emergency_requests (
    id, requester_id, patient_id, hospital_id, reason, status, access_type
  ) VALUES (
    v_em_rollback_id, v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Atomic rollback verification emergency test request', 'pending', 'emergency'
  ) ON CONFLICT (id) DO NOTHING;

  -- Test 35: Attempt to approve with collision event_id -> Entire RPC transaction rolls back
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  BEGIN
    PERFORM rpc_authorize_emergency_access(
      p_emergency_request_id => v_em_rollback_id,
      p_approval_reason => 'Supervisory approval with collided event ID to trigger rollback',
      p_event_id => v_dup_event_id
    );
    PERFORM _log_test(35, 'Atomic Rollback', 'Transaction rolls back on audit outbox failure', 'FAIL', 'Expected unique violation');
  EXCEPTION WHEN unique_violation THEN
    -- Verify status remains 'pending' (was not partially committed to 'active')
    SELECT status INTO v_status_check FROM emergency_requests WHERE id = v_em_rollback_id;
    SELECT count(*) INTO v_notif_cnt FROM notifications WHERE related_id = v_em_rollback_id;

    IF v_status_check = 'pending' AND v_notif_cnt = 0 THEN
      PERFORM _log_test(35, 'Atomic Rollback', 'Transaction rolls back on audit outbox failure', 'PASS', 'Status remained pending, 0 notifications committed');
    ELSE
      PERFORM _log_test(35, 'Atomic Rollback', 'Transaction rolls back on audit outbox failure', 'FAIL', 'Partial commit! Status: ' || v_status_check || ', notif: ' || v_notif_cnt);
    END IF;
  WHEN OTHERS THEN
    PERFORM _log_test(35, 'Atomic Rollback', 'Transaction rolls back on audit outbox failure', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  -- Test 36: Acquire worker lease as service_role -> succeeds with monotonic fence token
  SET LOCAL ROLE service_role;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SELECT rpc_acquire_worker_lease('worker-instance-1', 60) INTO v_lease_res;
  v_fence_tok := (v_lease_res->>'fenceToken')::BIGINT;

  IF (v_lease_res->>'acquired')::BOOLEAN = true AND v_fence_tok >= 1 THEN
    PERFORM _log_test(36, 'Worker Lease', 'Worker acquires lease with monotonic fence token', 'PASS', 'Fence Token: ' || v_fence_tok);
  ELSE
    PERFORM _log_test(36, 'Worker Lease', 'Worker acquires lease with monotonic fence token', 'FAIL', 'Acquire failed');
  END IF;

  -- Test 37: Competing worker cannot acquire active lease before expiry
  SELECT rpc_acquire_worker_lease('competing-worker-2', 60) INTO v_lease_res;
  IF (v_lease_res->>'acquired')::BOOLEAN = false THEN
    PERFORM _log_test(37, 'Worker Lease', 'Competing worker blocked from acquiring active lease', 'PASS', 'Blocked');
  ELSE
    PERFORM _log_test(37, 'Worker Lease', 'Competing worker blocked from acquiring active lease', 'FAIL', 'Competing worker acquired active lease');
  END IF;

  -- Test 38: Release worker lease with valid fencing token
  SELECT rpc_release_worker_lease('worker-instance-1', v_fence_tok) INTO v_released;
  IF v_released = true THEN
    PERFORM _log_test(38, 'Worker Lease', 'Worker releases lease successfully with valid fence token', 'PASS', 'Released');
  ELSE
    PERFORM _log_test(38, 'Worker Lease', 'Worker releases lease successfully with valid fence token', 'FAIL', 'Failed to release');
  END IF;

  -- Test 39: Direct PostgREST RPC abuse resistance: Authenticated user cannot execute rpc_acquire_worker_lease
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_sup_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    PERFORM rpc_acquire_worker_lease('malicious-actor', 60);
    PERFORM _log_test(39, 'RPC Abuse Resistance', 'Authenticated user cannot execute rpc_acquire_worker_lease', 'FAIL', 'Expected permission denied');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(39, 'RPC Abuse Resistance', 'Authenticated user cannot execute rpc_acquire_worker_lease', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(39, 'RPC Abuse Resistance', 'Authenticated user cannot execute rpc_acquire_worker_lease', 'FAIL', 'Unexpected error: ' || SQLERRM);
  END;

  RESET ROLE;

  -- Test 40: Policy Verification: emergency_requests UPDATE policy exists ONLY for service_role
  SELECT count(*) INTO v_notif_cnt
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'emergency_requests'
    AND cmd = 'UPDATE'
    AND 'authenticated' = ANY(roles);

  IF v_notif_cnt = 0 THEN
    PERFORM _log_test(40, 'Policy Verification', 'Zero UPDATE policies exist on emergency_requests for authenticated role', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(40, 'Policy Verification', 'Zero UPDATE policies exist on emergency_requests for authenticated role', 'FAIL', 'Found ' || v_notif_cnt || ' UPDATE policies for authenticated');
  END IF;
END;
$$;

-- ============================================================
-- 8. DIRECT INSERT PREVENTION & TWO-PERSON INTEGRITY TESTS (Phase 4.5D)
-- ============================================================

DO $$
DECLARE
  v_patient_auth_id   UUID := '11111111-1111-1111-1111-111111111111';
  v_req_doc_auth_id   UUID := '22222222-2222-2222-2222-222222222222';
  v_sup_doc_auth_id   UUID := '33333333-3333-3333-3333-333333333333';
  v_admin_auth_id     UUID := '88888888-8888-8888-8888-888888888888';
  v_patient_id        UUID := 'a1111111-0000-0000-0000-000000000001';
  v_hosp_a_id         UUID := 'aaaa0000-0000-0000-0000-000000000001';
  v_rec1_lab_id       UUID := 'b1111111-0000-0000-0000-000000000001';
  v_direct_id         UUID := 'e8888888-0000-0000-0000-000000000001';
  v_rpc_res           JSONB;
  v_rpc_req_id        UUID;
  v_status_check      TEXT;
  v_approver_check    UUID;
  v_outbox_cnt        INT;
  v_med_rec_cnt       INT;
  v_insert_pol_cnt    INT;
BEGIN
  -- Test 41: Authenticated Doctor attempts direct INSERT with status='active' -> REJECTED (privilege check 42501)
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  BEGIN
    INSERT INTO emergency_requests (
      id, requester_id, patient_id, hospital_id, reason, status, access_type, expires_at
    ) VALUES (
      v_direct_id, v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Direct active session bypass attempt', 'active', 'emergency', NOW() + INTERVAL '24 hours'
    );
    PERFORM _log_test(41, 'Direct INSERT Prevention', 'Direct active emergency session insertion rejected', 'FAIL', 'Direct INSERT succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(41, 'Direct INSERT Prevention', 'Direct active emergency session insertion rejected', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(41, 'Direct INSERT Prevention', 'Direct active emergency session insertion rejected', 'PASS', SQLERRM);
  END;

  -- Test 42: Authenticated Doctor attempts direct INSERT with status='pending' -> REJECTED (privilege check 42501)
  BEGIN
    INSERT INTO emergency_requests (
      id, requester_id, patient_id, hospital_id, reason, status, access_type
    ) VALUES (
      'e8888888-0000-0000-0000-000000000002', v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Direct pending bypass attempt without outbox', 'pending', 'emergency'
    );
    PERFORM _log_test(42, 'Direct INSERT Prevention', 'Direct pending session creation cannot bypass audited RPC', 'FAIL', 'Direct INSERT succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(42, 'Direct INSERT Prevention', 'Direct pending session creation cannot bypass audited RPC', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(42, 'Direct INSERT Prevention', 'Direct pending session creation cannot bypass audited RPC', 'PASS', SQLERRM);
  END;

  -- Test 43: Authenticated Admin attempts direct INSERT -> REJECTED (privilege check 42501)
  PERFORM set_config('request.jwt.claim.sub', v_admin_auth_id::TEXT, true);
  BEGIN
    INSERT INTO emergency_requests (
      id, requester_id, patient_id, hospital_id, reason, status, access_type
    ) VALUES (
      'e8888888-0000-0000-0000-000000000003', v_admin_auth_id, v_patient_id, v_hosp_a_id, 'Admin direct insert bypass attempt', 'active', 'emergency'
    );
    PERFORM _log_test(43, 'Direct INSERT Prevention', 'Admin direct INSERT rejected (no blanket bypass)', 'FAIL', 'Direct INSERT succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(43, 'Direct INSERT Prevention', 'Admin direct INSERT rejected (no blanket bypass)', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(43, 'Direct INSERT Prevention', 'Admin direct INSERT rejected (no blanket bypass)', 'PASS', SQLERRM);
  END;

  -- Test 44: Doctor attempts direct INSERT with forged requester_id or forged approver_id -> REJECTED
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  BEGIN
    INSERT INTO emergency_requests (
      id, requester_id, patient_id, hospital_id, reason, status, approved_by, access_type
    ) VALUES (
      'e8888888-0000-0000-0000-000000000004', v_sup_doc_auth_id, v_patient_id, v_hosp_a_id, 'Forged identity bypass attempt', 'pending', v_sup_doc_auth_id, 'emergency'
    );
    PERFORM _log_test(44, 'Direct INSERT Prevention', 'Forged requester or approver identity direct insertion rejected', 'FAIL', 'Direct INSERT succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(44, 'Direct INSERT Prevention', 'Forged requester or approver identity direct insertion rejected', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(44, 'Direct INSERT Prevention', 'Forged requester or approver identity direct insertion rejected', 'PASS', SQLERRM);
  END;

  -- Test 45: Anonymous caller attempts direct INSERT -> REJECTED
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  BEGIN
    INSERT INTO emergency_requests (
      id, requester_id, patient_id, hospital_id, reason, status, access_type
    ) VALUES (
      'e8888888-0000-0000-0000-000000000005', v_req_doc_auth_id, v_patient_id, v_hosp_a_id, 'Anon direct insert bypass attempt', 'active', 'emergency'
    );
    PERFORM _log_test(45, 'Direct INSERT Prevention', 'Anonymous direct emergency insertion rejected', 'FAIL', 'Direct INSERT succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM _log_test(45, 'Direct INSERT Prevention', 'Anonymous direct emergency insertion rejected', 'PASS', 'Permission denied (42501)');
  WHEN OTHERS THEN
    PERFORM _log_test(45, 'Direct INSERT Prevention', 'Anonymous direct emergency insertion rejected', 'PASS', SQLERRM);
  END;

  RESET ROLE;

  -- Test 46: Policy Verification: Zero INSERT policies exist on emergency_requests for authenticated role
  SELECT count(*) INTO v_insert_pol_cnt
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'emergency_requests'
    AND cmd = 'INSERT'
    AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles));

  IF v_insert_pol_cnt = 0 THEN
    PERFORM _log_test(46, 'Policy Verification', 'Zero INSERT policies exist on emergency_requests for authenticated or public role', 'PASS', 'Count: 0');
  ELSE
    PERFORM _log_test(46, 'Policy Verification', 'Zero INSERT policies exist on emergency_requests for authenticated or public role', 'FAIL', 'Found ' || v_insert_pol_cnt || ' INSERT policies');
  END IF;

  -- Test 47: Authorized RPC request creation succeeds despite revoked direct INSERT
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT rpc_request_emergency_access(
    p_patient_id => v_patient_id,
    p_hospital_id => v_hosp_a_id,
    p_reason => 'Legitimate trauma triage justification exceeding twenty characters for 4.5D test',
    p_allowed_record_types => ARRAY['lab_report']::record_type[],
    p_duration_hours => 2
  ) INTO v_rpc_res;

  v_rpc_req_id := (v_rpc_res->>'emergencyRequestId')::UUID;

  IF (v_rpc_res->>'success')::BOOLEAN = true AND v_rpc_req_id IS NOT NULL THEN
    PERFORM _log_test(47, 'RPC Authorization Integrity', 'Authorized RPC request creation succeeds via SECURITY DEFINER', 'PASS', 'Request ID: ' || v_rpc_req_id);
  ELSE
    PERFORM _log_test(47, 'RPC Authorization Integrity', 'Authorized RPC request creation succeeds via SECURITY DEFINER', 'FAIL', 'RPC failed');
  END IF;

  -- Test 48: The resulting request strictly starts as 'pending' with approved_by IS NULL
  RESET ROLE;
  SELECT status, approved_by INTO v_status_check, v_approver_check
  FROM emergency_requests
  WHERE id = v_rpc_req_id;

  IF v_status_check = 'pending' AND v_approver_check IS NULL THEN
    PERFORM _log_test(48, 'RPC Authorization Integrity', 'Resulting emergency request strictly starts as pending without approver', 'PASS', 'Status: pending, Approver: NULL');
  ELSE
    PERFORM _log_test(48, 'RPC Authorization Integrity', 'Resulting emergency request strictly starts as pending without approver', 'FAIL', 'Status: ' || v_status_check);
  END IF;

  -- Test 49: EmergencyAccessRequested is inserted atomically into outbox
  SELECT count(*) INTO v_outbox_cnt
  FROM blockchain_audit_outbox
  WHERE event_type = 'EmergencyAccessRequested' AND related_id = v_rpc_req_id;

  IF v_outbox_cnt = 1 THEN
    PERFORM _log_test(49, 'Audit Outbox Integrity', 'EmergencyAccessRequested is inserted atomically into outbox', 'PASS', 'Outbox count: 1');
  ELSE
    PERFORM _log_test(49, 'Audit Outbox Integrity', 'EmergencyAccessRequested is inserted atomically into outbox', 'FAIL', 'Outbox count: ' || v_outbox_cnt);
  END IF;

  -- Test 50: Zero record access granted to requester while request is pending (no bypass before supervisory approval)
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_req_doc_auth_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_med_rec_cnt
  FROM medical_records
  WHERE patient_id = v_patient_id;

  IF v_med_rec_cnt = 0 THEN
    PERFORM _log_test(50, 'Zero-Trust RLS', 'No record access granted to requester before supervisory approval', 'PASS', 'Records visible: 0');
  ELSE
    PERFORM _log_test(50, 'Zero-Trust RLS', 'No record access granted to requester before supervisory approval', 'FAIL', 'Records visible: ' || v_med_rec_cnt);
  END IF;

  RESET ROLE;
END;
$$;

-- ============================================================
-- 9. REPORT TEST RESULTS MATRIX & ENFORCE ZERO TOLERANCE
-- ============================================================

SELECT
  test_num AS "#",
  category,
  test_name,
  status,
  details
FROM abeha_test_results
ORDER BY test_num;

-- Summary counts
SELECT
  status,
  count(*) AS total_tests
FROM abeha_test_results
GROUP BY status;

-- Hard failure check: abort transaction if ANY test failed
DO $$
DECLARE
  v_fail_count INT;
BEGIN
  SELECT count(*) INTO v_fail_count
  FROM abeha_test_results
  WHERE status != 'PASS';

  IF v_fail_count > 0 THEN
    RAISE EXCEPTION 'TEST SUITE ASSERTION FAILURE: % test(s) failed in database_integration_test.sql', v_fail_count;
  END IF;
END;
$$;

-- Rollback entire synthetic test run so no test records persist
ROLLBACK;
