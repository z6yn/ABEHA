-- ============================================================
-- ABEHA — Blockchain Audit Outbox, Worker Leases & Atomic Consent RPC
-- Migration 002 (Draft - Not Applied Yet)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================

-- ============================================================
-- 1. EXTENSIONS & PREREQUISITES
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 2. TABLE: blockchain_worker_leases
-- Database-backed singleton worker lease table with fencing tokens.
-- Replaces connection-pool-unsafe session advisory locks.
-- ============================================================

CREATE TABLE IF NOT EXISTS blockchain_worker_leases (
  lock_name    TEXT PRIMARY KEY,
  worker_id    TEXT NOT NULL,
  fence_token  BIGINT NOT NULL DEFAULT 1,
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and lock down permissions
ALTER TABLE blockchain_worker_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON blockchain_worker_leases FROM PUBLIC, anon, authenticated;
GRANT ALL ON blockchain_worker_leases TO service_role;

DROP POLICY IF EXISTS "Service role only on blockchain_worker_leases" ON blockchain_worker_leases;
CREATE POLICY "Service role only on blockchain_worker_leases"
  ON blockchain_worker_leases
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Insert initial lock row
INSERT INTO blockchain_worker_leases (lock_name, worker_id, fence_token, expires_at)
VALUES ('outbox_worker', 'init', 0, NOW())
ON CONFLICT (lock_name) DO NOTHING;

-- ============================================================
-- 2. TABLE: blockchain_audit_outbox
-- Stores transactional outbox audit jobs with nonce & pre-broadcast raw tx.
-- ============================================================

CREATE TABLE IF NOT EXISTS blockchain_audit_outbox (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id       TEXT NOT NULL UNIQUE, -- bytes32 hex: enforces logical event uniqueness
  event_type     TEXT NOT NULL,        -- 'ConsentGranted' | 'ConsentRejected' | 'ConsentRevoked'
  related_id     UUID NOT NULL,        -- References consent_requests.id or consents.id
  patient_id     UUID NOT NULL REFERENCES patients(id),
  payload        JSONB NOT NULL,       -- Privacy-preserving opaque bytes32 hashes only
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'processing', 'submitted', 'confirmed', 'failed', 'paused_reconcile')),
  nonce          BIGINT,               -- Transaction nonce reserved before broadcast
  signed_raw_tx  TEXT,                 -- Signed serialized raw tx persisted before broadcast
  tx_hash        TEXT,                 -- Deterministic tx hash from signed_raw_tx
  fence_token    BIGINT,               -- Fencing token of the worker that processed this job
  block_number   BIGINT,
  locked_at      TIMESTAMPTZ,          -- Worker claim lease timestamp
  locked_by      TEXT,                 -- Worker instance identifier
  attempts       INT NOT NULL DEFAULT 0,
  max_attempts   INT NOT NULL DEFAULT 5,
  last_error     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Active queue index
CREATE INDEX IF NOT EXISTS idx_outbox_queue ON blockchain_audit_outbox (status, locked_at)
  WHERE status IN ('pending', 'processing', 'submitted', 'paused_reconcile');

CREATE INDEX IF NOT EXISTS idx_outbox_related_id ON blockchain_audit_outbox (related_id);
-- Note: event_id column is declared UNIQUE (line 47), which automatically creates a unique btree index in PostgreSQL.
-- A separate idx_outbox_event_id is intentionally omitted to avoid duplicate index storage and write amplification.

-- Enable RLS and lock down permissions
ALTER TABLE blockchain_audit_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON blockchain_audit_outbox FROM PUBLIC, anon, authenticated;

-- Column-level security: Authenticated users can only select non-sensitive audit status columns.
-- payload, signed_raw_tx, nonce, fence_token, and worker internal lease fields are strictly excluded.
GRANT SELECT (
  id,
  event_id,
  event_type,
  related_id,
  patient_id,
  status,
  tx_hash,
  block_number,
  created_at,
  updated_at
) ON blockchain_audit_outbox TO authenticated;

GRANT ALL ON blockchain_audit_outbox TO service_role;

DROP POLICY IF EXISTS "Service role full access on blockchain_audit_outbox" ON blockchain_audit_outbox;
CREATE POLICY "Service role full access on blockchain_audit_outbox"
  ON blockchain_audit_outbox
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Patients view own audit outbox" ON blockchain_audit_outbox;
CREATE POLICY "Patients view own audit outbox"
  ON blockchain_audit_outbox
  FOR SELECT
  TO authenticated
  USING (
    patient_id IN (
      SELECT id FROM patients WHERE user_id = auth.uid()
    )
  );

-- ============================================================
-- 3. LEASE & FENCING FUNCTIONS (service_role only)
-- ============================================================

-- Function: Atomic Worker Lease Acquisition with Monotonic Fencing Token
CREATE OR REPLACE FUNCTION rpc_acquire_worker_lease(
  p_worker_id         TEXT,
  p_duration_seconds  INT DEFAULT 60
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lease RECORD;
  v_now   TIMESTAMPTZ := NOW();
  v_new_exp TIMESTAMPTZ;
  v_new_fence BIGINT;
BEGIN
  v_new_exp := v_now + (p_duration_seconds * INTERVAL '1 second');

  -- Lock lease row
  SELECT * INTO v_lease
  FROM blockchain_worker_leases
  WHERE lock_name = 'outbox_worker'
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO blockchain_worker_leases (lock_name, worker_id, fence_token, expires_at)
    VALUES ('outbox_worker', p_worker_id, 1, v_new_exp)
    RETURNING * INTO v_lease;

    RETURN jsonb_build_object(
      'acquired', true,
      'workerId', p_worker_id,
      'fenceToken', 1,
      'expiresAt', v_new_exp
    );
  END IF;

  -- If held by another active worker and not expired, cannot acquire
  IF v_lease.expires_at > v_now AND v_lease.worker_id != p_worker_id THEN
    RETURN jsonb_build_object(
      'acquired', false,
      'workerId', v_lease.worker_id,
      'fenceToken', v_lease.fence_token,
      'expiresAt', v_lease.expires_at,
      'error', 'Lease currently held by another worker'
    );
  END IF;

  -- Acquire lease and increment monotonic fence token
  v_new_fence := v_lease.fence_token + 1;
  UPDATE blockchain_worker_leases
  SET worker_id = p_worker_id,
      fence_token = v_new_fence,
      expires_at = v_new_exp,
      updated_at = v_now
  WHERE lock_name = 'outbox_worker';

  RETURN jsonb_build_object(
    'acquired', true,
    'workerId', p_worker_id,
    'fenceToken', v_new_fence,
    'expiresAt', v_new_exp
  );
END;
$$;

-- Function: Atomic Worker Lease Release with Fencing Verification
CREATE OR REPLACE FUNCTION rpc_release_worker_lease(
  p_worker_id    TEXT,
  p_fence_token  BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated INT;
BEGIN
  UPDATE blockchain_worker_leases
  SET expires_at = NOW(),
      updated_at = NOW()
  WHERE lock_name = 'outbox_worker'
    AND worker_id = p_worker_id
    AND fence_token = p_fence_token;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- Revoke lease execution from all except service_role
REVOKE EXECUTE ON FUNCTION rpc_acquire_worker_lease FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_acquire_worker_lease TO service_role;

REVOKE EXECUTE ON FUNCTION rpc_release_worker_lease FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_release_worker_lease TO service_role;

-- ============================================================
-- 4. ATOMIC CONSENT RPC FUNCTIONS
-- Strictly derives patient ownership from auth.uid()
-- ============================================================

-- Function 1: Atomic Consent Approval
CREATE OR REPLACE FUNCTION rpc_approve_consent(
  p_request_id      UUID,
  p_event_id        TEXT DEFAULT NULL,
  p_payload         JSONB DEFAULT NULL,
  p_expires_at      TIMESTAMPTZ DEFAULT NULL,
  p_actor_user_id   UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid    UUID := auth.uid();
  v_caller_role   TEXT := COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), current_user);
  v_actor_user_id UUID;
  v_admin_role    TEXT;
  v_req           RECORD;
  v_patient       RECORD;
  v_consent_id    UUID;
  v_now           TIMESTAMPTZ := NOW();
  v_final_exp     TIMESTAMPTZ;
  v_event_id      TEXT;
  v_payload       JSONB;
BEGIN
  -- 1. Fetch request with row-level lock
  SELECT * INTO v_req
  FROM consent_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consent request % not found', p_request_id;
  END IF;

  -- 2. Fetch patient record
  SELECT * INTO v_patient
  FROM patients
  WHERE id = v_req.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patient record not found for consent request %', p_request_id;
  END IF;

  -- 3. Strict Authorization & Actor Resolution (no impersonation permitted)
  IF v_caller_uid IS NOT NULL THEN
    -- Authenticated session: caller CANNOT impersonate another user
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;

    -- Strict patient ownership: caller MUST be the patient owning this consent request
    IF v_actor_user_id != v_patient.user_id THEN
      RAISE EXCEPTION 'Forbidden: Caller does not own this consent request';
    END IF;
  ELSIF v_caller_role = 'service_role' THEN
    -- Service role invocation (admin operation): require verified admin identity
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;

    SELECT role INTO v_admin_role
    FROM users_profile
    WHERE user_id = p_actor_user_id;

    IF v_admin_role IS NULL OR v_admin_role != 'admin' THEN
      RAISE EXCEPTION 'Forbidden: Specified actor % is not an authorized administrator', p_actor_user_id;
    END IF;

    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated patient session or service role required';
  END IF;

  -- 4. Check status is pending
  IF v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Consent request is already % and cannot be approved', v_req.status;
  END IF;

  -- 5. Check if request expired
  IF v_req.expires_at IS NOT NULL AND v_req.expires_at < v_now THEN
    UPDATE consent_requests
    SET status = 'expired', responded_at = v_now, updated_at = v_now
    WHERE id = p_request_id;
    RAISE EXCEPTION 'Consent request has expired and cannot be approved';
  END IF;

  v_final_exp := COALESCE(p_expires_at, v_req.expires_at);

  -- 6. Update consent_requests status to approved
  UPDATE consent_requests
  SET status = 'approved',
      responded_at = v_now,
      expires_at = v_final_exp,
      updated_at = v_now
  WHERE id = p_request_id;

  -- 7. Insert active consent record
  INSERT INTO consents (
    request_id,
    patient_id,
    requester_id,
    record_id,
    granted_at,
    expires_at,
    is_active
  ) VALUES (
    p_request_id,
    v_req.patient_id,
    v_req.requester_id,
    v_req.record_id,
    v_now,
    v_final_exp,
    TRUE
  ) RETURNING id INTO v_consent_id;

  -- 8. Event ID and Authoritative Payload Generation
  -- Canonical deterministic event ID is verified or assigned based on requestId
  v_event_id := COALESCE(p_event_id, 'pending:grant:' || p_request_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:grant:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:grant:<uuid>';
  END IF;

  -- Authoritative PostgreSQL audit metadata: strictly server-generated from verified row data
  v_payload := jsonb_build_object(
    'requestId', v_req.id,
    'patientId', v_req.patient_id,
    'actorId', v_actor_user_id,
    'recordId', v_req.record_id,
    'requesterId', v_req.requester_id,
    'accessType', CASE WHEN v_req.reason ILIKE '%[Access: DOWNLOAD]%' THEN 'download' ELSE 'view' END,
    'expiresAt', EXTRACT(EPOCH FROM v_final_exp)::BIGINT,
    'reason', v_req.reason
  );

  -- 9. Insert outbox audit job with deterministic event_id
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'ConsentGranted',
    p_request_id,
    v_req.patient_id,
    v_payload,
    'pending'
  );

  -- 10. Insert access log entry with authoritative verified actor
  INSERT INTO access_logs (
    patient_id,
    record_id,
    accessor_id,
    access_type,
    created_at
  ) VALUES (
    v_req.patient_id,
    v_req.record_id,
    v_actor_user_id,
    'consent',
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'requestId', p_request_id,
    'consentId', v_consent_id,
    'eventId', v_event_id,
    'status', 'approved'
  );
END;
$$;

-- Function 2: Atomic Consent Rejection
CREATE OR REPLACE FUNCTION rpc_reject_consent(
  p_request_id      UUID,
  p_event_id        TEXT DEFAULT NULL,
  p_payload         JSONB DEFAULT NULL,
  p_reason          TEXT DEFAULT NULL,
  p_actor_user_id   UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid    UUID := auth.uid();
  v_caller_role   TEXT := COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), current_user);
  v_actor_user_id UUID;
  v_admin_role    TEXT;
  v_req           RECORD;
  v_patient       RECORD;
  v_now           TIMESTAMPTZ := NOW();
  v_event_id      TEXT;
  v_payload       JSONB;
BEGIN
  -- 1. Fetch request with row-level lock
  SELECT * INTO v_req
  FROM consent_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consent request % not found', p_request_id;
  END IF;

  -- 2. Fetch patient record
  SELECT * INTO v_patient
  FROM patients
  WHERE id = v_req.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patient record not found for consent request %', p_request_id;
  END IF;

  -- 3. Strict Authorization & Actor Resolution (no impersonation permitted)
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;

    IF v_actor_user_id != v_patient.user_id THEN
      RAISE EXCEPTION 'Forbidden: Caller does not own this consent request';
    END IF;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;

    SELECT role INTO v_admin_role
    FROM users_profile
    WHERE user_id = p_actor_user_id;

    IF v_admin_role IS NULL OR v_admin_role != 'admin' THEN
      RAISE EXCEPTION 'Forbidden: Specified actor % is not an authorized administrator', p_actor_user_id;
    END IF;

    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated patient session or service role required';
  END IF;

  -- 4. Check status is pending
  IF v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Consent request is already % and cannot be rejected', v_req.status;
  END IF;

  -- 5. Update request to rejected
  UPDATE consent_requests
  SET status = 'rejected',
      responded_at = v_now,
      reason = COALESCE(p_reason, reason),
      updated_at = v_now
  WHERE id = p_request_id;

  -- 6. Event ID and Authoritative Payload Generation
  v_event_id := COALESCE(p_event_id, 'pending:reject:' || p_request_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:reject:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:reject:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'requestId', v_req.id,
    'patientId', v_req.patient_id,
    'actorId', v_actor_user_id,
    'recordId', v_req.record_id,
    'requesterId', v_req.requester_id,
    'reason', COALESCE(p_reason, v_req.reason)
  );

  -- 7. Insert outbox audit job
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'ConsentRejected',
    p_request_id,
    v_req.patient_id,
    v_payload,
    'pending'
  );

  -- 8. Insert access log entry
  INSERT INTO access_logs (
    patient_id,
    record_id,
    accessor_id,
    access_type,
    created_at
  ) VALUES (
    v_req.patient_id,
    v_req.record_id,
    v_actor_user_id,
    'consent',
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'requestId', p_request_id,
    'eventId', v_event_id,
    'status', 'rejected'
  );
END;
$$;

-- Function 3: Atomic Consent Revocation
CREATE OR REPLACE FUNCTION rpc_revoke_consent(
  p_consent_id      UUID,
  p_event_id        TEXT DEFAULT NULL,
  p_payload         JSONB DEFAULT NULL,
  p_reason          TEXT DEFAULT NULL,
  p_actor_user_id   UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid    UUID := auth.uid();
  v_caller_role   TEXT := COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), current_user);
  v_actor_user_id UUID;
  v_admin_role    TEXT;
  v_consent       RECORD;
  v_patient       RECORD;
  v_now           TIMESTAMPTZ := NOW();
  v_event_id      TEXT;
  v_payload       JSONB;
BEGIN
  -- 1. Fetch active consent with row-level lock
  SELECT * INTO v_consent
  FROM consents
  WHERE id = p_consent_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consent % not found', p_consent_id;
  END IF;

  -- 2. Fetch patient record
  SELECT * INTO v_patient
  FROM patients
  WHERE id = v_consent.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patient record not found for consent %', p_consent_id;
  END IF;

  -- 3. Strict Authorization & Actor Resolution (no impersonation permitted)
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;

    IF v_actor_user_id != v_patient.user_id THEN
      RAISE EXCEPTION 'Forbidden: Caller does not own this consent';
    END IF;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;

    SELECT role INTO v_admin_role
    FROM users_profile
    WHERE user_id = p_actor_user_id;

    IF v_admin_role IS NULL OR v_admin_role != 'admin' THEN
      RAISE EXCEPTION 'Forbidden: Specified actor % is not an authorized administrator', p_actor_user_id;
    END IF;

    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated patient session or service role required';
  END IF;

  -- 4. Check consent is currently active
  IF NOT v_consent.is_active THEN
    RAISE EXCEPTION 'Consent % is already inactive or revoked', p_consent_id;
  END IF;

  -- 5. Check if consent is already expired
  IF v_consent.expires_at IS NOT NULL AND v_consent.expires_at < v_now THEN
    UPDATE consents SET is_active = FALSE WHERE id = p_consent_id;
    RAISE EXCEPTION 'Consent % is already expired and cannot be revoked', p_consent_id;
  END IF;

  -- 6. Mark consent inactive
  UPDATE consents
  SET is_active = FALSE
  WHERE id = p_consent_id;

  -- 7. Mark corresponding request as revoked
  UPDATE consent_requests
  SET status = 'revoked',
      updated_at = v_now
  WHERE id = v_consent.request_id;

  -- 8. Event ID and Authoritative Payload Generation
  v_event_id := COALESCE(p_event_id, 'pending:revoke:' || p_consent_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:revoke:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:revoke:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'consentId', v_consent.id,
    'requestId', v_consent.request_id,
    'patientId', v_consent.patient_id,
    'actorId', v_actor_user_id,
    'recordId', v_consent.record_id,
    'requesterId', v_consent.requester_id,
    'reason', COALESCE(p_reason, 'Patient revoked consent')
  );

  -- 9. Insert outbox audit job
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'ConsentRevoked',
    p_consent_id,
    v_consent.patient_id,
    v_payload,
    'pending'
  );

  -- 10. Insert access log entry
  INSERT INTO access_logs (
    patient_id,
    record_id,
    accessor_id,
    access_type,
    created_at
  ) VALUES (
    v_consent.patient_id,
    v_consent.record_id,
    v_actor_user_id,
    'consent',
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'consentId', p_consent_id,
    'requestId', v_consent.request_id,
    'eventId', v_event_id,
    'status', 'revoked'
  );
END;
$$;

-- Restrict execution to authenticated users and service_role (explicitly block anonymous callers)
REVOKE EXECUTE ON FUNCTION rpc_approve_consent FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_approve_consent TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_reject_consent FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_reject_consent TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_revoke_consent FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_revoke_consent TO authenticated, service_role;
