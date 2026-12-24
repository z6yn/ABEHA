-- ============================================================
-- ABEHA — Fix owner download in rpc_access_consent_record
-- Migration 006 (Phase 5.7D follow-up)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================
--
-- PROBLEM (observed on local PostgreSQL, 31 Oct 2026):
-- Migration 005 declared `v_consent RECORD` and assigned it only in the
-- non-owner branch. The owner path then read `v_consent.id`, raising:
--   ERROR: record "v_consent" is not assigned yet
-- so every patient download of their own record failed with HTTP 500.
--
-- FIX:
-- Replace the RECORD with a scalar `v_consent_id UUID := NULL`. Only the
-- consent id was ever used. Authorization, locking, audit logging, outbox
-- staging, returned fields and permissions are otherwise unchanged.
-- Signature is unchanged, so CREATE OR REPLACE keeps existing grants; they
-- are re-asserted below for clarity.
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
  v_consent_id    UUID := NULL;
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
    SELECT c.id INTO v_consent_id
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
  IF NOT v_is_owner AND v_consent_id IS NOT NULL THEN
    v_event_id := COALESCE(p_event_id, 'pending:record:access:' || v_access_log_id::TEXT);
    IF p_event_id IS NOT NULL AND p_event_id !~ '^0x[a-fA-F0-9]{64}$' AND p_event_id !~ '^pending:record:access:' THEN
      RAISE EXCEPTION 'Invalid event_id format: must be 32-byte hex or pending:record:access:<uuid>';
    END IF;

    v_payload := jsonb_build_object(
      'accessLogId', v_access_log_id,
      'recordId', v_mr.id,
      'patientId', v_mr.patient_id,
      'actorId', v_actor_user_id,
      'consentId', v_consent_id,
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
    'hasConsent', (v_consent_id IS NOT NULL),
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

-- Permissions (unchanged from 005)
REVOKE EXECUTE ON FUNCTION rpc_access_consent_record FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_access_consent_record TO authenticated, service_role;
