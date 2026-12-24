-- ============================================================
-- ABEHA — Atomic Emergency Access RPCs & Audit Workflow
-- Migration 004 (Draft - Prepared Offline - Not Applied Yet)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================
--
-- Dependencies:
--   - 001_initial_schema.sql (core tables, enums, patients, access_logs)
--   - 002_blockchain_audit_outbox.sql (blockchain_audit_outbox table & lease locks)
--   - 003_medical_records_security_remediation.sql (zero-trust RLS policies & emergency session columns)

-- ============================================================
-- 1. ADDITIVE COLUMNS FOR EMERGENCY ACCOUNTABILITY
-- ============================================================

ALTER TABLE emergency_requests
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS approval_reason TEXT,
  ADD COLUMN IF NOT EXISTS closure_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_emergency_requests_patient_status
  ON emergency_requests (patient_id, status);

CREATE INDEX IF NOT EXISTS idx_access_logs_record_patient
  ON access_logs (record_id, patient_id, access_type);

-- ============================================================
-- 2. ATOMIC RPC: REQUEST EMERGENCY BREAK-GLASS ACCESS
-- Clinician submits justified trauma/emergency access request.
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_request_emergency_access(
  p_patient_id           UUID,
  p_hospital_id          UUID,
  p_reason               TEXT,
  p_allowed_record_types record_type[] DEFAULT NULL,
  p_duration_hours       INT DEFAULT 4,
  p_event_id             TEXT DEFAULT NULL,
  p_actor_user_id        UUID DEFAULT NULL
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
  v_user_role     user_role;
  v_patient       RECORD;
  v_hospital      RECORD;
  v_emergency_id  UUID;
  v_now           TIMESTAMPTZ := NOW();
  v_hours         INT;
  v_record_types  record_type[];
  v_event_id      TEXT;
  v_payload       JSONB;
BEGIN
  -- 1. Identity & impersonation check
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;
    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated clinical session or service role required';
  END IF;

  -- 2. Professional role verification (only doctors, emergency personnel, or admin)
  SELECT role INTO v_user_role
  FROM users_profile
  WHERE user_id = v_actor_user_id;

  IF v_user_role IS NULL OR v_user_role NOT IN ('doctor', 'emergency_personnel', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: Role % is not authorized to initiate emergency break-glass requests', v_user_role;
  END IF;

  -- 3. Justification validation
  IF p_reason IS NULL OR length(trim(p_reason)) < 20 THEN
    RAISE EXCEPTION 'Invalid justification: Clinical reason must be at least 20 characters explaining trauma indication';
  END IF;

  -- 4. Verify patient and hospital existence
  SELECT * INTO v_patient FROM patients WHERE id = p_patient_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patient record % not found or inactive', p_patient_id;
  END IF;

  SELECT * INTO v_hospital FROM hospitals WHERE id = p_hospital_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hospital facility % not found or inactive', p_hospital_id;
  END IF;

  -- 5. Verifiable facility alignment check
  IF EXISTS (
    SELECT 1 FROM doctors d
    WHERE d.user_id = v_actor_user_id AND d.hospital_id IS NOT NULL AND d.hospital_id != p_hospital_id
  ) THEN
    RAISE EXCEPTION 'Forbidden: Requester facility does not match target emergency hospital';
  END IF;

  v_hours := GREATEST(1, LEAST(24, COALESCE(p_duration_hours, 4)));
  v_record_types := COALESCE(p_allowed_record_types, enum_range(NULL::record_type));

  -- 6. Insert pending emergency request
  INSERT INTO emergency_requests (
    requester_id,
    patient_id,
    hospital_id,
    reason,
    status,
    access_type,
    allowed_record_types,
    created_at,
    updated_at
  ) VALUES (
    v_actor_user_id,
    p_patient_id,
    p_hospital_id,
    trim(p_reason),
    'pending',
    'emergency',
    v_record_types,
    v_now,
    v_now
  ) RETURNING id INTO v_emergency_id;

  -- 7. Audit Event ID and Outbox Payload Generation
  v_event_id := COALESCE(p_event_id, 'pending:emergency:req:' || v_emergency_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:emergency:req:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:emergency:req:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'emergencyRequestId', v_emergency_id,
    'patientId', p_patient_id,
    'actorId', v_actor_user_id,
    'hospitalId', p_hospital_id,
    'reason', trim(p_reason)
  );

  -- 8. Atomic Outbox insertion
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'EmergencyAccessRequested',
    v_emergency_id,
    p_patient_id,
    v_payload,
    'pending'
  );

  RETURN jsonb_build_object(
    'success', true,
    'emergencyRequestId', v_emergency_id,
    'status', 'pending',
    'eventId', v_event_id
  );
END;
$$;

-- ============================================================
-- 3. ATOMIC RPC: AUTHORIZE & ACTIVATE EMERGENCY ACCESS
-- Multi-party authorization: Approver cannot be the requester.
-- Sets bounded expiry, notifies patient, stages EmergencyAccessGranted.
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_authorize_emergency_access(
  p_emergency_request_id UUID,
  p_approval_reason      TEXT,
  p_duration_hours       INT DEFAULT NULL,
  p_event_id             TEXT DEFAULT NULL,
  p_actor_user_id        UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid      UUID := auth.uid();
  v_caller_role     TEXT := COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), current_user);
  v_actor_user_id   UUID;
  v_approver_role   user_role;
  v_req             RECORD;
  v_patient         RECORD;
  v_hospital        RECORD;
  v_now             TIMESTAMPTZ := NOW();
  v_hours           INT;
  v_expires_at      TIMESTAMPTZ;
  v_event_id        TEXT;
  v_payload         JSONB;
BEGIN
  -- 1. Identify caller
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;
    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated session or service role required';
  END IF;

  -- 2. Row-level lock on emergency request
  SELECT * INTO v_req
  FROM emergency_requests
  WHERE id = p_emergency_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Emergency request % not found', p_emergency_request_id;
  END IF;

  IF v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Emergency request is already % and cannot be authorized', v_req.status;
  END IF;

  -- 3. Multi-person authorization policy: Requester CANNOT approve their own emergency access
  IF v_actor_user_id = v_req.requester_id THEN
    RAISE EXCEPTION 'Forbidden: Two-person authorization required. Requester cannot approve own emergency request';
  END IF;

  -- 4. Approver role and facility affiliation check
  SELECT role INTO v_approver_role
  FROM users_profile
  WHERE user_id = v_actor_user_id;

  IF v_approver_role IS NULL OR v_approver_role NOT IN ('doctor', 'hospital_staff', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: Role % is not authorized to approve emergency access', v_approver_role;
  END IF;

  -- 4A. Facility affiliation check: Approver must be independently verified at target facility
  IF v_approver_role = 'doctor' THEN
    IF NOT EXISTS (
      SELECT 1 FROM doctors d
      WHERE d.user_id = v_actor_user_id AND d.hospital_id = v_req.hospital_id
    ) THEN
      RAISE EXCEPTION 'Forbidden: Approving clinician is not affiliated with emergency facility %', v_req.hospital_id;
    END IF;
  ELSIF v_approver_role = 'hospital_staff' THEN
    IF NOT EXISTS (
      SELECT 1 FROM hospital_staff hs
      WHERE hs.user_id = v_actor_user_id AND hs.hospital_id = v_req.hospital_id
    ) THEN
      RAISE EXCEPTION 'Forbidden: Approving staff is not affiliated with emergency facility %', v_req.hospital_id;
    END IF;
  ELSIF v_approver_role = 'admin' THEN
    -- If admin has a specific facility record in doctors or hospital_staff, it must match
    IF EXISTS (
      SELECT 1 FROM hospital_staff hs
      WHERE hs.user_id = v_actor_user_id AND hs.hospital_id != v_req.hospital_id
    ) OR EXISTS (
      SELECT 1 FROM doctors d
      WHERE d.user_id = v_actor_user_id AND d.hospital_id IS NOT NULL AND d.hospital_id != v_req.hospital_id
    ) THEN
      RAISE EXCEPTION 'Forbidden: Approving administrator facility does not match emergency request facility';
    END IF;
  END IF;

  -- 5. Approval justification check
  IF p_approval_reason IS NULL OR length(trim(p_approval_reason)) < 10 THEN
    RAISE EXCEPTION 'Invalid approval reason: Minimum 10 characters supervisory rationale required';
  END IF;

  v_hours := GREATEST(1, LEAST(24, COALESCE(p_duration_hours, 4)));
  v_expires_at := v_now + (v_hours * INTERVAL '1 hour');

  -- 6. Update emergency request to active
  UPDATE emergency_requests
  SET status = 'active',
      approved_by = v_actor_user_id,
      approved_at = v_now,
      approval_reason = trim(p_approval_reason),
      expires_at = v_expires_at,
      updated_at = v_now
  WHERE id = p_emergency_request_id;

  -- 7. Patient Notification (Lookup patient auth user ID)
  -- Distinguishes queued in-app notification from external delivery; avoids clinical/trauma disclosure.
  SELECT user_id INTO v_patient FROM patients WHERE id = v_req.patient_id;
  SELECT name INTO v_hospital FROM hospitals WHERE id = v_req.hospital_id;

  IF v_patient.user_id IS NOT NULL THEN
    INSERT INTO notifications (
      user_id,
      title,
      body,
      type,
      related_id,
      created_at
    ) VALUES (
      v_patient.user_id,
      'In-App Notice: Emergency Break-Glass Access Activated',
      'An emergency break-glass session was authorized at ' || COALESCE(v_hospital.name, 'an emergency facility') || '. Access is time-bounded. Audit reference: ' || p_emergency_request_id::TEXT,
      'emergency_access',
      p_emergency_request_id,
      v_now
    );
  END IF;

  -- 8. Audit event ID and Outbox Payload Generation
  v_event_id := COALESCE(p_event_id, 'pending:emergency:grant:' || p_emergency_request_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:emergency:grant:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:emergency:grant:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'emergencyRequestId', p_emergency_request_id,
    'patientId', v_req.patient_id,
    'actorId', v_actor_user_id,
    'reason', trim(p_approval_reason),
    'expiresAt', EXTRACT(EPOCH FROM v_expires_at)::BIGINT
  );

  -- 9. Atomic Outbox insertion
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'EmergencyAccessGranted',
    p_emergency_request_id,
    v_req.patient_id,
    v_payload,
    'pending'
  );

  RETURN jsonb_build_object(
    'success', true,
    'emergencyRequestId', p_emergency_request_id,
    'status', 'active',
    'expiresAt', v_expires_at,
    'eventId', v_event_id
  );
END;
$$;

-- ============================================================
-- 4. ATOMIC RPC: CLOSE OR EXPIRE EMERGENCY SESSION
-- Terminates active session immediately, preventing race conditions.
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_close_emergency_session(
  p_emergency_request_id UUID,
  p_closure_reason       TEXT DEFAULT NULL,
  p_event_id             TEXT DEFAULT NULL,
  p_actor_user_id        UUID DEFAULT NULL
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
  v_actor_role    user_role;
  v_req           RECORD;
  v_now           TIMESTAMPTZ := NOW();
  v_event_id      TEXT;
  v_payload       JSONB;
  v_reason        TEXT;
BEGIN
  -- 1. Identify caller
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;
    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated session or service role required';
  END IF;

  -- 2. Row-level lock on session
  SELECT * INTO v_req
  FROM emergency_requests
  WHERE id = p_emergency_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Emergency session % not found', p_emergency_request_id;
  END IF;

  -- 3. Check session is not already closed
  IF v_req.closed_at IS NOT NULL OR v_req.status = 'expired' THEN
    RAISE EXCEPTION 'Emergency session % has already been closed or expired', p_emergency_request_id;
  END IF;

  -- 4. Authorization check: Must be session holder, session approver, or admin
  SELECT role INTO v_actor_role FROM users_profile WHERE user_id = v_actor_user_id;

  IF v_actor_user_id != v_req.requester_id
     AND v_actor_user_id != COALESCE(v_req.approved_by, '00000000-0000-0000-0000-000000000000'::UUID)
     AND v_actor_role != 'admin' THEN
    RAISE EXCEPTION 'Forbidden: Only the session holder, approver, or administrator can close this emergency session';
  END IF;

  v_reason := COALESCE(p_closure_reason, 'Emergency session terminated by clinician');

  -- 5. Atomic closure
  UPDATE emergency_requests
  SET status = 'expired',
      closed_at = v_now,
      closed_by = v_actor_user_id,
      closure_reason = v_reason,
      updated_at = v_now
  WHERE id = p_emergency_request_id;

  -- 6. Audit event ID and Outbox Payload Generation
  v_event_id := COALESCE(p_event_id, 'pending:emergency:expire:' || p_emergency_request_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:emergency:expire:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:emergency:expire:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'emergencyRequestId', p_emergency_request_id,
    'patientId', v_req.patient_id,
    'actorId', v_actor_user_id
  );

  -- 7. Atomic Outbox insertion
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'EmergencyAccessExpired',
    p_emergency_request_id,
    v_req.patient_id,
    v_payload,
    'pending'
  );

  RETURN jsonb_build_object(
    'success', true,
    'emergencyRequestId', p_emergency_request_id,
    'status', 'expired',
    'closedAt', v_now,
    'eventId', v_event_id
  );
END;
$$;

-- ============================================================
-- 5. ATOMIC RPC: RECORD ACCESS UNDER EMERGENCY SESSION
-- Atomic lock checks active session, verifies record scope,
-- logs access_logs entry and stages MedicalRecordAccessed outbox.
-- Prevents race conditions with concurrent closure.
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_access_emergency_record(
  p_emergency_request_id UUID,
  p_record_id            UUID,
  p_event_id             TEXT DEFAULT NULL,
  p_actor_user_id        UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid      UUID := auth.uid();
  v_caller_role     TEXT := COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), current_user);
  v_actor_user_id   UUID;
  v_req             RECORD;
  v_mr              RECORD;
  v_access_log_id   UUID;
  v_now             TIMESTAMPTZ := NOW();
  v_event_id        TEXT;
  v_payload         JSONB;
BEGIN
  -- 1. Identify caller
  IF v_caller_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id != v_caller_uid THEN
      RAISE EXCEPTION 'Forbidden: Actor user ID must match authenticated caller';
    END IF;
    v_actor_user_id := v_caller_uid;
  ELSIF v_caller_role = 'service_role' THEN
    IF p_actor_user_id IS NULL THEN
      RAISE EXCEPTION 'Missing p_actor_user_id for service role invocation';
    END IF;
    v_actor_user_id := p_actor_user_id;
  ELSE
    RAISE EXCEPTION 'Unauthorized: Valid authenticated clinical session or service role required';
  END IF;

  -- 2. Pessimistic lock on emergency session (protects against concurrent expiration/revocation race)
  SELECT * INTO v_req
  FROM emergency_requests
  WHERE id = p_emergency_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Emergency session % not found', p_emergency_request_id;
  END IF;

  -- 3. Verify session is currently active and unexpired
  IF v_req.closed_at IS NOT NULL OR v_req.status NOT IN ('approved', 'active') OR v_req.expires_at <= v_now THEN
    -- Auto-mark expired if timestamp has lapsed
    IF v_req.expires_at <= v_now AND v_req.status != 'expired' THEN
      UPDATE emergency_requests SET status = 'expired', updated_at = v_now WHERE id = p_emergency_request_id;
    END IF;
    RAISE EXCEPTION 'Forbidden: Emergency session % is no longer active or has expired', p_emergency_request_id;
  END IF;

  -- 4. Verify caller identity binding (prevent session theft)
  IF v_req.requester_id != v_actor_user_id THEN
    RAISE EXCEPTION 'Forbidden: Caller is not the authorized holder of emergency session %', p_emergency_request_id;
  END IF;

  -- 4B. Verify requester clinician still belongs to session facility
  IF EXISTS (
    SELECT 1 FROM doctors d
    WHERE d.user_id = v_actor_user_id AND d.hospital_id IS NOT NULL AND d.hospital_id != v_req.hospital_id
  ) THEN
    RAISE EXCEPTION 'Forbidden: Requester clinician facility does not match emergency session facility';
  END IF;

  -- 5. Lock and verify target medical record
  SELECT * INTO v_mr
  FROM medical_records
  WHERE id = p_record_id AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Medical record % not found or inactive', p_record_id;
  END IF;

  -- 6. Verify record belongs to emergency session target patient
  IF v_mr.patient_id != v_req.patient_id THEN
    RAISE EXCEPTION 'Forbidden: Medical record % does not belong to emergency patient %', p_record_id, v_req.patient_id;
  END IF;

  -- 7. Verify record type scope
  IF v_req.allowed_record_types IS NOT NULL AND cardinality(v_req.allowed_record_types) > 0 THEN
    IF NOT (v_mr.record_type = ANY(v_req.allowed_record_types)) THEN
      RAISE EXCEPTION 'Forbidden: Record type % is not permitted under emergency session scope', v_mr.record_type;
    END IF;
  END IF;

  -- 8. Insert individual access log entry (authoritative access record)
  INSERT INTO access_logs (
    patient_id,
    record_id,
    accessor_id,
    access_type,
    created_at
  ) VALUES (
    v_mr.patient_id,
    v_mr.id,
    v_actor_user_id,
    'emergency',
    v_now
  ) RETURNING id INTO v_access_log_id;

  -- 9. Audit event ID tied deterministically to access_log_id
  v_event_id := COALESCE(p_event_id, 'pending:record:access:' || v_access_log_id::TEXT);
  IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:record:access:' THEN
    RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:record:access:<uuid>';
  END IF;

  v_payload := jsonb_build_object(
    'accessLogId', v_access_log_id,
    'recordId', v_mr.id,
    'patientId', v_mr.patient_id,
    'actorId', v_actor_user_id,
    'ipfsCid', v_mr.ipfs_cid,
    'accessType', 'emergency'
  );

  -- 10. Atomic Outbox insertion
  INSERT INTO blockchain_audit_outbox (
    event_id,
    event_type,
    related_id,
    patient_id,
    payload,
    status
  ) VALUES (
    v_event_id,
    'MedicalRecordAccessed',
    v_access_log_id,
    v_mr.patient_id,
    v_payload,
    'pending'
  );

  -- Return safe record metadata (strictly exclude encryption_key_ref and ipfs_cid)
  RETURN jsonb_build_object(
    'success', true,
    'accessLogId', v_access_log_id,
    'eventId', v_event_id,
    'record', jsonb_build_object(
      'id', v_mr.id,
      'patient_id', v_mr.patient_id,
      'hospital_id', v_mr.hospital_id,
      'title', v_mr.title,
      'record_type', v_mr.record_type,
      'description', v_mr.description,
      'doctor_name', v_mr.doctor_name,
      'record_date', v_mr.record_date,
      'tags', v_mr.tags,
      'file_name', v_mr.file_name,
      'file_size', v_mr.file_size,
      'file_mime_type', v_mr.file_mime_type,
      'is_encrypted', v_mr.is_encrypted,
      'created_at', v_mr.created_at
    )
  );
END;
$$;

-- ============================================================
-- 6. ATOMIC RPC: SWEEP & EXPIRE LAPSED EMERGENCY SESSIONS
-- Closes lapsed sessions and queues EmergencyAccessExpired outbox event.
-- Guaranteed idempotent: executes exactly once per session.
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_expire_lapsed_emergency_sessions(
  p_limit INT DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now             TIMESTAMPTZ := NOW();
  v_rec             RECORD;
  v_count           INT := 0;
  v_event_id        TEXT;
  v_payload         JSONB;
BEGIN
  FOR v_rec IN
    SELECT id, patient_id, requester_id
    FROM emergency_requests
    WHERE (status IN ('approved', 'active'))
      AND expires_at <= v_now
      AND closed_at IS NULL
    ORDER BY expires_at ASC
    LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 50)))
    FOR UPDATE SKIP LOCKED
  LOOP
    -- 1. Mark session expired
    UPDATE emergency_requests
    SET status = 'expired',
        closed_at = v_now,
        closed_by = v_rec.requester_id,
        closure_reason = 'Automatic expiration: session time window elapsed',
        updated_at = v_now
    WHERE id = v_rec.id;

    -- 2. Deterministic audit event ID matching Solidity ABI
    v_event_id := 'pending:emergency:expire:' || v_rec.id::TEXT;

    v_payload := jsonb_build_object(
      'emergencyRequestId', v_rec.id,
      'patientId', v_rec.patient_id,
      'actorId', v_rec.requester_id
    );

    -- 3. Atomic Outbox insertion (idempotent, skips if already exists)
    INSERT INTO blockchain_audit_outbox (
      event_id,
      event_type,
      related_id,
      patient_id,
      payload,
      status
    ) VALUES (
      v_event_id,
      'EmergencyAccessExpired',
      v_rec.id,
      v_rec.patient_id,
      v_payload,
      'pending'
    )
    ON CONFLICT (event_id) DO NOTHING;

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'expiredCount', v_count,
    'evaluatedAt', v_now
  );
END;
$$;

-- ============================================================
-- 7. STRICT PERMISSIONS
-- Block anonymous access, permit authenticated users and service_role.
-- ============================================================

REVOKE EXECUTE ON FUNCTION rpc_request_emergency_access FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_request_emergency_access TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_authorize_emergency_access FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_authorize_emergency_access TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_close_emergency_session FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_close_emergency_session TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_access_emergency_record FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_access_emergency_record TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION rpc_expire_lapsed_emergency_sessions FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_expire_lapsed_emergency_sessions TO authenticated, service_role;

-- ============================================================
-- 8. EMERGENCY REQUESTS ZERO-TRUST RLS REMEDIATION
-- 1. Replaces permissive emergency_requests policies from 001.
-- 2. Scopes supervisory pending queue visibility strictly to clinicians/staff
--    affiliated with the SAME hospital (Task 9).
-- 3. Blocks direct table UPDATE tampering: all session state changes must occur
--    via the atomic, audited SECURITY DEFINER RPCs (Task 6).
-- ============================================================

-- Drop all prior SELECT policies on emergency_requests
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE tablename = 'emergency_requests' AND cmd = 'SELECT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON emergency_requests', pol.policyname);
  END LOOP;
END;
$$;

-- Zero-trust emergency_requests_select:
-- Accessible strictly to:
-- - Requester who submitted it
-- - Patient whose record is requested
-- - Administrator
-- - Clinical supervisors (doctors and hospital_staff) affiliated with the SAME hospital
CREATE POLICY "emergency_requests_select" ON emergency_requests
  FOR SELECT USING (
    requester_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM patients p
      WHERE p.id = emergency_requests.patient_id
        AND p.user_id = auth.uid()
    )
    OR is_admin()
    OR (
      EXISTS (
        SELECT 1 FROM doctors d
        WHERE d.user_id = auth.uid()
          AND d.hospital_id IS NOT NULL
          AND d.hospital_id = emergency_requests.hospital_id
      )
    )
    OR (
      EXISTS (
        SELECT 1 FROM hospital_staff hs
        WHERE hs.user_id = auth.uid()
          AND hs.hospital_id IS NOT NULL
          AND hs.hospital_id = emergency_requests.hospital_id
      )
    )
  );

-- Revoke direct table UPDATE from PUBLIC, anon, and authenticated callers (including administrators)
REVOKE UPDATE ON emergency_requests FROM PUBLIC, anon, authenticated;
GRANT UPDATE ON emergency_requests TO service_role;

-- Drop all prior UPDATE policies on emergency_requests explicitly and dynamically
DROP POLICY IF EXISTS "emergency_requests_update" ON emergency_requests;
DROP POLICY IF EXISTS "emergency_requests_update_permissive" ON emergency_requests;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE tablename = 'emergency_requests' AND cmd = 'UPDATE'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON emergency_requests', pol.policyname);
  END LOOP;
END;
$$;

-- Strictly forbid direct table updates by authenticated users (including administrators).
-- All emergency workflow state transitions (request, approve, close, expire) MUST execute
-- through verified, authorized, atomic SECURITY DEFINER RPCs.
-- Direct UPDATE is restricted strictly to backend service_role maintenance.
CREATE POLICY "emergency_requests_update_service_role_only" ON emergency_requests
  FOR UPDATE
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Revoke direct table INSERT from PUBLIC, anon, and authenticated callers (including administrators)
-- All emergency session requests MUST be initiated via rpc_request_emergency_access,
-- which enforces server-derived requester identity, valid clinical justification (>= 20 chars),
-- facility affiliation, strict initial 'pending' status, and atomic outbox job emission.
REVOKE INSERT ON emergency_requests FROM PUBLIC, anon, authenticated;
GRANT INSERT ON emergency_requests TO service_role;

-- Drop all prior INSERT policies on emergency_requests explicitly and dynamically
DROP POLICY IF EXISTS "emergency_requests_insert" ON emergency_requests;
DROP POLICY IF EXISTS "emergency_requests_insert_permissive" ON emergency_requests;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE tablename = 'emergency_requests' AND cmd = 'INSERT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON emergency_requests', pol.policyname);
  END LOOP;
END;
$$;

-- Strictly forbid direct table inserts by authenticated users (including administrators).
-- Direct INSERT is restricted strictly to backend service_role maintenance.
CREATE POLICY "emergency_requests_insert_service_role_only" ON emergency_requests
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Revoke direct table DELETE from PUBLIC, anon, and authenticated callers (audit integrity preservation)
REVOKE DELETE ON emergency_requests FROM PUBLIC, anon, authenticated;
GRANT DELETE ON emergency_requests TO service_role;



