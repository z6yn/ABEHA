-- ============================================================
-- ABEHA — Medical Record Download Authorization & Durable Audit RPC
-- Migration 005 (Phase 5 Checkpoint 5.3B)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================
--
-- RATIONALE:
-- Establishes an atomic server-side contract for medical record downloads.
-- Guarantees that:
-- 1. Identity is verified via auth.uid().
-- 2. Caller must be the record owner (patient) OR hold active, unexpired consent.
-- 3. A durable access_logs row is inserted before any plaintext disclosure.
-- 4. For clinician consent access, a 'MedicalRecordAccessed' blockchain outbox event
--    is atomically staged.
-- 5. If authorization or audit logging fails, the transaction rolls back completely.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. ATOMIC RPC: AUTHORIZE & AUDIT CONSENT-BASED RECORD DOWNLOAD
-- ============================================================

CREATE OR REPLACE FUNCTION rpc_access_consent_record(
  p_record_id     UUID,
  p_actor_user_id UUID DEFAULT NULL,
  p_event_id      TEXT DEFAULT NULL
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
  v_mr            RECORD;
  v_consent       RECORD;
  v_is_owner      BOOLEAN := FALSE;
  v_access_log_id UUID;
  v_now           TIMESTAMPTZ := NOW();
  v_event_id      TEXT;
  v_payload       JSONB;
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
    RAISE EXCEPTION 'Unauthorized: Valid authenticated session required';
  END IF;

  -- 2. Lock and verify target medical record
  SELECT * INTO v_mr
  FROM medical_records
  WHERE id = p_record_id AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Medical record % not found or inactive', p_record_id;
  END IF;

  -- 3. Check Patient Ownership
  SELECT EXISTS (
    SELECT 1 FROM patients p
    WHERE p.id = v_mr.patient_id
      AND p.user_id = v_actor_user_id
  ) INTO v_is_owner;

  -- 4. If not patient owner, verify Active, Unexpired Record Consent
  IF NOT v_is_owner THEN
    SELECT * INTO v_consent
    FROM consents c
    WHERE c.patient_id = v_mr.patient_id
      AND c.record_id = v_mr.id
      AND c.requester_id = v_actor_user_id
      AND c.is_active = true
      AND (c.expires_at IS NULL OR c.expires_at > v_now)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Forbidden: Access denied to medical record %', p_record_id;
    END IF;
  END IF;

  -- 5. Insert durable access log (auditable access trail)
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
    'download',
    v_now
  ) RETURNING id INTO v_access_log_id;

  -- 6. For doctor/clinician consent access, stage MedicalRecordAccessed in blockchain outbox
  IF NOT v_is_owner AND v_consent.id IS NOT NULL THEN
    v_event_id := COALESCE(p_event_id, 'pending:record:access:' || v_access_log_id::TEXT);
    IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:record:access:' THEN
      RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:record:access:<uuid>';
    END IF;

    v_payload := jsonb_build_object(
      'accessLogId', v_access_log_id,
      'recordId', v_mr.id,
      'patientId', v_mr.patient_id,
      'actorId', v_actor_user_id,
      'consentId', v_consent.id,
      'ipfsCid', v_mr.ipfs_cid,
      'accessType', 'consent'
    );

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
  END IF;

  -- 7. Return authorized record metadata
  RETURN jsonb_build_object(
    'success', true,
    'accessLogId', v_access_log_id,
    'eventId', v_event_id,
    'isOwner', v_is_owner,
    'hasConsent', (v_consent.id IS NOT NULL),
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
      'encryption_key_ref', v_mr.encryption_key_ref,
      'ipfs_cid', v_mr.ipfs_cid,
      'created_at', v_mr.created_at
    )
  );
END;
$$;

-- Permissions
REVOKE EXECUTE ON FUNCTION rpc_access_consent_record FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_access_consent_record TO authenticated, service_role;
