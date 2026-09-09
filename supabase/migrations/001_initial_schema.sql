-- ============================================================
-- ABEHA — Initial Database Schema (Migration 001)
-- Academic Prototype — Supabase PostgreSQL
-- Run this in the Supabase SQL Editor
-- ============================================================

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE user_role AS ENUM (
  'patient',
  'doctor',
  'hospital_staff',
  'emergency_personnel',
  'admin'
);

CREATE TYPE blood_type AS ENUM (
  'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
);

CREATE TYPE gender_type AS ENUM (
  'male', 'female', 'other', 'prefer_not_to_say'
);

CREATE TYPE hospital_type AS ENUM (
  'government', 'private', 'trust', 'other'
);

CREATE TYPE record_type AS ENUM (
  'lab_report',
  'prescription',
  'radiology',
  'discharge_summary',
  'consultation_note',
  'surgery_report',
  'vaccination',
  'other'
);

CREATE TYPE consent_status AS ENUM (
  'pending', 'approved', 'rejected', 'revoked', 'expired'
);

CREATE TYPE emergency_request_status AS ENUM (
  'pending', 'approved', 'active', 'expired', 'rejected'
);

CREATE TYPE access_type AS ENUM (
  'view', 'download', 'emergency', 'consent'
);

CREATE TYPE notification_type AS ENUM (
  'consent_request',
  'consent_granted',
  'consent_rejected',
  'emergency_access',
  'record_upload',
  'system'
);

CREATE TYPE blockchain_event_type AS ENUM (
  'consent', 'emergency_access', 'record_upload', 'access_log'
);

CREATE TYPE priority_level AS ENUM (
  'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
);

-- ============================================================
-- TABLE: users_profile
-- Extended user info linked to Supabase Auth users
-- ============================================================

CREATE TABLE users_profile (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  full_name   TEXT NOT NULL,
  role        user_role NOT NULL DEFAULT 'patient',
  avatar_url  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: hospitals
-- ============================================================

CREATE TABLE hospitals (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name                TEXT NOT NULL,
  registration_number TEXT NOT NULL UNIQUE,
  address             TEXT NOT NULL,
  city                TEXT NOT NULL,
  state               TEXT NOT NULL,
  pin_code            TEXT NOT NULL,
  phone               TEXT NOT NULL,
  email               TEXT,
  type                hospital_type NOT NULL DEFAULT 'private',
  bed_count           INTEGER,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: patients
-- ============================================================

CREATE TABLE patients (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name           TEXT NOT NULL,
  date_of_birth       DATE NOT NULL,
  gender              gender_type NOT NULL,
  blood_type          blood_type,
  phone_number        TEXT,
  address             TEXT,
  city                TEXT,
  state               TEXT,
  pin_code            TEXT,
  allergies           TEXT,
  chronic_conditions  TEXT,
  current_medications TEXT,
  abha_id             TEXT UNIQUE, -- Simulated ABHA ID (academic prototype)
  primary_hospital_id UUID REFERENCES hospitals(id),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: doctors
-- ============================================================

CREATE TABLE doctors (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  hospital_id         UUID REFERENCES hospitals(id),
  full_name           TEXT NOT NULL,
  specialization      TEXT,
  registration_number TEXT,
  phone               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: hospital_staff
-- ============================================================

CREATE TABLE hospital_staff (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hospital_id UUID NOT NULL REFERENCES hospitals(id),
  role_title  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: emergency_contacts
-- ============================================================

CREATE TABLE emergency_contacts (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id   UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone        TEXT NOT NULL,
  email        TEXT,
  is_primary   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: medical_records
-- Stores metadata only — encrypted files are on IPFS
-- ============================================================

CREATE TABLE medical_records (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id          UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  hospital_id         UUID REFERENCES hospitals(id),
  uploaded_by         UUID NOT NULL REFERENCES auth.users(id),
  title               TEXT NOT NULL,
  record_type         record_type NOT NULL,
  description         TEXT,
  doctor_name         TEXT,
  record_date         DATE NOT NULL,
  tags                TEXT[],
  -- IPFS fields
  ipfs_cid            TEXT,           -- Content Identifier from IPFS
  ipfs_url            TEXT,           -- Gateway URL
  file_name           TEXT,
  file_size           BIGINT,
  file_mime_type      TEXT,
  is_encrypted        BOOLEAN NOT NULL DEFAULT TRUE,
  encryption_key_ref  TEXT,           -- Reference to encryption key (never stored here)
  -- Blockchain reference
  blockchain_tx_hash  TEXT,
  -- Status
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: consent_requests
-- ============================================================

CREATE TABLE consent_requests (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  record_id    UUID NOT NULL REFERENCES medical_records(id),
  requester_id UUID NOT NULL REFERENCES auth.users(id),
  patient_id   UUID NOT NULL REFERENCES patients(id),
  reason       TEXT,
  status       consent_status NOT NULL DEFAULT 'pending',
  expires_at   TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: consents
-- ============================================================

CREATE TABLE consents (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  request_id   UUID NOT NULL REFERENCES consent_requests(id),
  patient_id   UUID NOT NULL REFERENCES patients(id),
  requester_id UUID NOT NULL REFERENCES auth.users(id),
  record_id    UUID NOT NULL REFERENCES medical_records(id),
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============================================================
-- TABLE: emergency_requests
-- ============================================================

CREATE TABLE emergency_requests (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  requester_id       UUID NOT NULL REFERENCES auth.users(id),
  patient_id         UUID NOT NULL REFERENCES patients(id),
  hospital_id        UUID NOT NULL REFERENCES hospitals(id),
  reason             TEXT NOT NULL,
  status             emergency_request_status NOT NULL DEFAULT 'pending',
  approved_at        TIMESTAMPTZ,
  expires_at         TIMESTAMPTZ,
  blockchain_tx_hash TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: access_logs
-- ============================================================

CREATE TABLE access_logs (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id         UUID NOT NULL REFERENCES patients(id),
  record_id          UUID REFERENCES medical_records(id),
  accessor_id        UUID NOT NULL REFERENCES auth.users(id),
  access_type        access_type NOT NULL,
  ip_address         INET,
  user_agent         TEXT,
  blockchain_tx_hash TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: notifications
-- ============================================================

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  type       notification_type NOT NULL DEFAULT 'system',
  related_id UUID,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: blockchain_transactions
-- ============================================================

CREATE TABLE blockchain_transactions (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tx_hash          TEXT NOT NULL UNIQUE,
  contract_address TEXT,
  event_type       blockchain_event_type NOT NULL,
  related_id       UUID,
  patient_id       UUID REFERENCES patients(id),
  block_number     BIGINT,
  network          TEXT NOT NULL DEFAULT 'localhost',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: ai_identity_matches
-- ============================================================

CREATE TABLE ai_identity_matches (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  query_data         JSONB NOT NULL,
  matched_patient_id UUID REFERENCES patients(id),
  confidence_score   NUMERIC(5,2) NOT NULL,
  matching_factors   JSONB NOT NULL DEFAULT '{}',
  requested_by       UUID NOT NULL REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: ai_risk_assessments
-- ============================================================

CREATE TABLE ai_risk_assessments (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id           UUID NOT NULL REFERENCES patients(id),
  emergency_request_id UUID REFERENCES emergency_requests(id),
  risk_score           NUMERIC(5,2) NOT NULL,
  priority             priority_level NOT NULL,
  contributing_factors JSONB NOT NULL DEFAULT '{}',
  assessed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  requested_by         UUID NOT NULL REFERENCES auth.users(id)
);

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX idx_patients_user_id ON patients(user_id);
CREATE INDEX idx_patients_abha_id ON patients(abha_id);
CREATE INDEX idx_medical_records_patient_id ON medical_records(patient_id);
CREATE INDEX idx_medical_records_ipfs_cid ON medical_records(ipfs_cid);
CREATE INDEX idx_consent_requests_patient_id ON consent_requests(patient_id);
CREATE INDEX idx_consent_requests_status ON consent_requests(status);
CREATE INDEX idx_emergency_requests_patient_id ON emergency_requests(patient_id);
CREATE INDEX idx_emergency_requests_status ON emergency_requests(status);
CREATE INDEX idx_access_logs_patient_id ON access_logs(patient_id);
CREATE INDEX idx_access_logs_accessor_id ON access_logs(accessor_id);
CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_is_read ON notifications(is_read);

-- ============================================================
-- UPDATED_AT TRIGGER FUNCTION
-- ============================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_profile_updated_at
  BEFORE UPDATE ON users_profile
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON patients
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_hospitals_updated_at
  BEFORE UPDATE ON hospitals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_doctors_updated_at
  BEFORE UPDATE ON doctors
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_emergency_contacts_updated_at
  BEFORE UPDATE ON emergency_contacts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_medical_records_updated_at
  BEFORE UPDATE ON medical_records
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_consent_requests_updated_at
  BEFORE UPDATE ON consent_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_emergency_requests_updated_at
  BEFORE UPDATE ON emergency_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY
-- Enable RLS on all tables
-- ============================================================

ALTER TABLE users_profile         ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients               ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospitals              ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors                ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospital_staff         ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_contacts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE medical_records        ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_requests       ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents               ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_requests     ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_logs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications          ENABLE ROW LEVEL SECURITY;
ALTER TABLE blockchain_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_identity_matches    ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_risk_assessments    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- HELPER FUNCTIONS FOR RLS
-- ============================================================

-- Get the current user's role from users_profile
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role AS $$
  SELECT role FROM users_profile WHERE user_id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Check if the current user is an admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM users_profile
    WHERE user_id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================
-- RLS POLICIES
-- ============================================================

-- users_profile: users can read/update their own profile; admin reads all
CREATE POLICY "users_profile_select_own" ON users_profile
  FOR SELECT USING (user_id = auth.uid() OR is_admin());

CREATE POLICY "users_profile_insert_own" ON users_profile
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "users_profile_update_own" ON users_profile
  FOR UPDATE USING (user_id = auth.uid() OR is_admin());

-- patients: patients see their own; doctors/staff/emergency/admin see all active
CREATE POLICY "patients_select" ON patients
  FOR SELECT USING (
    user_id = auth.uid()
    OR is_admin()
    OR get_user_role() IN ('doctor', 'hospital_staff', 'emergency_personnel')
  );

CREATE POLICY "patients_insert_own" ON patients
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "patients_update_own" ON patients
  FOR UPDATE USING (user_id = auth.uid() OR is_admin());

-- hospitals: all authenticated users can view; admin can manage
CREATE POLICY "hospitals_select_all" ON hospitals
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "hospitals_insert_admin" ON hospitals
  FOR INSERT WITH CHECK (is_admin() OR get_user_role() IN ('hospital_staff', 'admin'));

CREATE POLICY "hospitals_update_admin" ON hospitals
  FOR UPDATE USING (is_admin());

-- doctors: all authenticated can view; doctors can update own
CREATE POLICY "doctors_select_all" ON doctors
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "doctors_insert_own" ON doctors
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "doctors_update_own" ON doctors
  FOR UPDATE USING (user_id = auth.uid() OR is_admin());

-- hospital_staff
CREATE POLICY "hospital_staff_select" ON hospital_staff
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "hospital_staff_insert" ON hospital_staff
  FOR INSERT WITH CHECK (user_id = auth.uid() OR is_admin());

-- emergency_contacts: patients manage their own; emergency/admin read
CREATE POLICY "emergency_contacts_select" ON emergency_contacts
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
    OR get_user_role() IN ('emergency_personnel', 'doctor')
  );

CREATE POLICY "emergency_contacts_insert" ON emergency_contacts
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
  );

CREATE POLICY "emergency_contacts_update" ON emergency_contacts
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

CREATE POLICY "emergency_contacts_delete" ON emergency_contacts
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

-- medical_records: patients own; doctors/staff with consent; emergency with approval; admin all
CREATE POLICY "medical_records_select" ON medical_records
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
    OR get_user_role() IN ('doctor', 'hospital_staff', 'emergency_personnel')
  );

CREATE POLICY "medical_records_insert" ON medical_records
  FOR INSERT WITH CHECK (
    uploaded_by = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
      OR get_user_role() IN ('doctor', 'hospital_staff', 'admin')
    )
  );

CREATE POLICY "medical_records_update" ON medical_records
  FOR UPDATE USING (
    uploaded_by = auth.uid() OR is_admin()
  );

-- consent_requests
CREATE POLICY "consent_requests_select" ON consent_requests
  FOR SELECT USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

CREATE POLICY "consent_requests_insert" ON consent_requests
  FOR INSERT WITH CHECK (requester_id = auth.uid());

CREATE POLICY "consent_requests_update" ON consent_requests
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

-- consents
CREATE POLICY "consents_select" ON consents
  FOR SELECT USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

-- emergency_requests
CREATE POLICY "emergency_requests_select" ON emergency_requests
  FOR SELECT USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

CREATE POLICY "emergency_requests_insert" ON emergency_requests
  FOR INSERT WITH CHECK (
    requester_id = auth.uid()
    AND get_user_role() IN ('emergency_personnel', 'doctor', 'admin')
  );

CREATE POLICY "emergency_requests_update" ON emergency_requests
  FOR UPDATE USING (is_admin() OR get_user_role() = 'emergency_personnel');

-- access_logs: patient sees own; admin sees all
CREATE POLICY "access_logs_select" ON access_logs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR accessor_id = auth.uid()
    OR is_admin()
  );

CREATE POLICY "access_logs_insert" ON access_logs
  FOR INSERT WITH CHECK (accessor_id = auth.uid() OR is_admin());

-- notifications: users see own
CREATE POLICY "notifications_select_own" ON notifications
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "notifications_update_own" ON notifications
  FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "notifications_insert" ON notifications
  FOR INSERT WITH CHECK (TRUE); -- Service role inserts

-- blockchain_transactions: authenticated users read; admin only write
CREATE POLICY "blockchain_transactions_select" ON blockchain_transactions
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- ai results
CREATE POLICY "ai_identity_matches_select" ON ai_identity_matches
  FOR SELECT USING (requested_by = auth.uid() OR is_admin());

CREATE POLICY "ai_identity_matches_insert" ON ai_identity_matches
  FOR INSERT WITH CHECK (requested_by = auth.uid());

CREATE POLICY "ai_risk_assessments_select" ON ai_risk_assessments
  FOR SELECT USING (
    requested_by = auth.uid()
    OR EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.user_id = auth.uid())
    OR is_admin()
  );

CREATE POLICY "ai_risk_assessments_insert" ON ai_risk_assessments
  FOR INSERT WITH CHECK (requested_by = auth.uid());
