-- ============================================================
-- ABEHA — Medical Records Security & Emergency Authorization Remediation
-- Migration 003 (Draft - Prepared Offline - Not Applied Yet)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================

-- RATIONALE & SECURITY FINDING:
-- In 001_initial_schema.sql (L523-L529), the policy "medical_records_select"
-- granted unconditional SELECT access to any user with role 'doctor', 'hospital_staff',
-- or 'emergency_personnel', or 'admin', completely bypassing patient consent and emergency override verification.
--
-- This additive migration replaces that permissive policy with a zero-trust model:
-- A medical record can ONLY be viewed if:
--   1. The caller is the patient who owns the record (verified via auth.uid()).
--   2. The caller holds an active, unexpired consent grant for that specific record.
--   3. The caller holds an active, unexpired emergency override session matching the patient,
--      scope of allowed_record_types, and facility affiliation.
--
-- Blanket administrator clinical record access is strictly revoked.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. ADDITIVE COLUMNS FOR EMERGENCY SESSION LIFECYCLE
-- ============================================================

ALTER TABLE emergency_requests
  ADD COLUMN IF NOT EXISTS access_type access_type NOT NULL DEFAULT 'emergency',
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS allowed_record_types record_type[];

-- ============================================================
-- 2. HIGH-PERFORMANCE ACTIVE SESSION INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_emergency_requests_active_auth
  ON emergency_requests (patient_id, requester_id, status, expires_at)
  WHERE status IN ('approved', 'active');

CREATE INDEX IF NOT EXISTS idx_consents_active_auth
  ON consents (patient_id, record_id, requester_id, is_active, expires_at)
  WHERE is_active = true;

-- ============================================================
-- 3. SEARCH-PATH HARDENING FOR CORE SECURITY DEFINER HELPERS
-- ============================================================

CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role AS $$
  SELECT role FROM users_profile WHERE user_id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM users_profile
    WHERE user_id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp;

GRANT EXECUTE ON FUNCTION get_user_role TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION is_admin TO anon, authenticated, service_role;


-- ============================================================
-- 4. RLS RECURSION-SAFE HELPER FUNCTIONS (SECURITY DEFINER)
-- Bypasses sub-query RLS recursion while strictly deriving caller context from auth.uid()
-- ============================================================

-- Helper 1: Verify patient ownership
CREATE OR REPLACE FUNCTION is_patient_record_owner(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM patients p
    WHERE p.id = p_patient_id
      AND p.user_id = auth.uid()
  );
$$;

-- Helper 2: Verify active specific record consent
-- Strictly matches consents.requester_id (which stores auth.users id) against authenticated caller
CREATE OR REPLACE FUNCTION has_active_consent_access(p_patient_id UUID, p_record_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM consents c
    WHERE c.patient_id = p_patient_id
      AND c.record_id = p_record_id
      AND c.requester_id = auth.uid()
      AND c.is_active = true
      AND (c.expires_at IS NULL OR c.expires_at > NOW())
  );
$$;

-- Helper 3: Verify active emergency break-glass session for specific record
-- Enforces:
-- 1. Valid approved/active status
-- 2. Caller identity matches requester_id
-- 3. Target patient matches patient_id
-- 4. Not closed and not expired
-- 5. Record type matches allowed_record_types scope
-- 6. Verifiable facility alignment in doctors/hospital_staff tables
CREATE OR REPLACE FUNCTION has_active_emergency_access(
  p_patient_id UUID,
  p_record_type record_type
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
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

-- Allow RLS evaluation for anon and authenticated (evaluates to false when auth.uid() is null)
GRANT EXECUTE ON FUNCTION is_patient_record_owner TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION has_active_consent_access TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION has_active_emergency_access TO anon, authenticated, service_role;


-- ============================================================
-- 5. ZERO-TRUST RLS SELECT POLICY ON medical_records
-- Removes blanket is_admin() and role bypasses.
-- Records are strictly accessible ONLY via:
--   - Patient ownership
--   - Record-specific active consent
--   - Active, bounded emergency override session
-- ============================================================

-- Explicitly drop known legacy, template and permissive SELECT policies on medical_records
DROP POLICY IF EXISTS "medical_records_select" ON medical_records;
DROP POLICY IF EXISTS "medical_records_select_permissive" ON medical_records;
DROP POLICY IF EXISTS "Enable read access for all users" ON medical_records;
DROP POLICY IF EXISTS "medical_records_read" ON medical_records;

-- Deterministic scoped sweep: drop any lingering SELECT or blanket ALL policies on public.medical_records
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'medical_records'
      AND cmd IN ('SELECT', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.medical_records', pol.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "medical_records_select" ON public.medical_records
  FOR SELECT USING (
    is_patient_record_owner(patient_id)
    OR has_active_consent_access(patient_id, id)
    OR has_active_emergency_access(patient_id, record_type)
  );


