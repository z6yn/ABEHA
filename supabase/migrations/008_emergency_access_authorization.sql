-- ============================================================
-- ABEHA — Emergency access authorization hardening (break-glass v1)
-- Migration 008 (Phase 7J)
-- Academic Prototype — Supabase PostgreSQL. Not clinically or regulatorily certified.
-- ============================================================
--
-- WHY
-- Migration 004 lets 'doctor', 'emergency_personnel' and 'admin' request emergency access, raises (and thereby
-- rolls back) every denial, and has no reason codes, identity-confirmation record, contact-verification link or
-- dedicated emergency audit trail. Phase 7J requires a specifically authorized emergency actor, persisted denials,
-- and a separate audit trail.
--
-- WHAT (purely additive; no existing migration is edited, no role or account is changed)
--  1. emergency_actor_permissions: explicit, administrator-granted emergency permission per user and hospital.
--     An authorized emergency actor = users_profile.role 'emergency_personnel' AND an active permission row.
--     No rows are inserted here, so NO account is authorized after this migration (fail closed).
--  2. Additive columns on emergency_requests: reason_code, pathway, identity confirmation, contact verification,
--     consent-bypass acknowledgement, decision reason, post-event review fields, policy version.
--  3. emergency_access_audit: append-only emergency workflow audit (distinct from access_logs, the blockchain
--     outbox, Besu and synthetic demonstration events). Never stores OTP values, secrets, record content or keys.
--  4. v2 RPCs (service_role only; the server passes the authenticated actor id): create request, authorize
--     (independent policy decision; denials are persisted, not raised), access record (delegates to the 004
--     record RPC for access_logs + outbox), revoke (delegates to the 004 close RPC), expiry sweep, OTP audit.
--  5. Direct execution of the 004 emergency RPCs by `authenticated` clients is revoked so the stricter v2
--     policy cannot be bypassed from the browser. service_role keeps them (the v2 RPCs delegate to them).
-- ============================================================

-- 1. Explicit emergency permission -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS emergency_actor_permissions (
  user_id     UUID PRIMARY KEY REFERENCES auth.users(id),
  hospital_id UUID NOT NULL REFERENCES hospitals(id),
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by  UUID NOT NULL REFERENCES auth.users(id),
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at  TIMESTAMPTZ,
  note        TEXT CHECK (note IS NULL OR char_length(note) <= 300)
);
ALTER TABLE emergency_actor_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "emergency_actor_permissions_select" ON emergency_actor_permissions;
CREATE POLICY "emergency_actor_permissions_select" ON emergency_actor_permissions
  FOR SELECT USING (user_id = auth.uid() OR is_admin());
REVOKE ALL ON emergency_actor_permissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON emergency_actor_permissions TO authenticated;
GRANT ALL ON emergency_actor_permissions TO service_role;

CREATE OR REPLACE FUNCTION emergency_actor_is_authorized(p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM users_profile up
    JOIN emergency_actor_permissions ep ON ep.user_id = up.user_id
    WHERE up.user_id = p_user AND up.role = 'emergency_personnel' AND ep.active AND ep.revoked_at IS NULL
  );
$$;

-- 2. Additive request columns -------------------------------------------------------------------
ALTER TABLE emergency_requests
  ADD COLUMN IF NOT EXISTS reason_code TEXT CHECK (reason_code IS NULL OR reason_code IN (
    'unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma', 'altered_mental_status',
    'unable_to_communicate')),
  ADD COLUMN IF NOT EXISTS pathway TEXT CHECK (pathway IS NULL OR pathway IN ('contact_verification', 'break_glass')),
  ADD COLUMN IF NOT EXISTS identity_basis TEXT CHECK (identity_basis IS NULL OR identity_basis IN ('exact_simulated_abha_match')),
  ADD COLUMN IF NOT EXISTS identity_confirmed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS identity_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS contact_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_bypass_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS decision_reason TEXT CHECK (decision_reason IS NULL OR char_length(decision_reason) <= 120),
  ADD COLUMN IF NOT EXISTS post_event_review_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS post_event_reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS post_event_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS policy_version TEXT;

-- 3. Emergency workflow audit (append-only) -----------------------------------------------------
CREATE TABLE IF NOT EXISTS emergency_access_audit (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type           TEXT NOT NULL CHECK (event_type IN (
                         'request_created', 'request_denied', 'contact_otp_challenge_created', 'contact_otp_verified',
                         'contact_otp_rejected', 'authorization_granted', 'authorization_denied', 'break_glass_invoked',
                         'record_accessed', 'record_access_denied', 'grant_revoked', 'grant_expired')),
  actor_id             UUID REFERENCES auth.users(id),
  patient_id           UUID REFERENCES patients(id),
  emergency_request_id UUID REFERENCES emergency_requests(id),
  reason_code          TEXT,
  scope                record_type[],
  outcome              TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'info')),
  detail               TEXT NOT NULL CHECK (char_length(detail) <= 300),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_emergency_access_audit_created ON emergency_access_audit (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emergency_access_audit_request ON emergency_access_audit (emergency_request_id);

CREATE OR REPLACE FUNCTION emergency_audit_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Emergency access audit records are append-only';
END;
$$;
DROP TRIGGER IF EXISTS trg_emergency_access_audit_append_only ON emergency_access_audit;
CREATE TRIGGER trg_emergency_access_audit_append_only BEFORE UPDATE OR DELETE ON emergency_access_audit
  FOR EACH ROW EXECUTE FUNCTION emergency_audit_append_only();

ALTER TABLE emergency_access_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "emergency_access_audit_select" ON emergency_access_audit;
CREATE POLICY "emergency_access_audit_select" ON emergency_access_audit
  FOR SELECT USING (is_admin() OR actor_id = auth.uid());
REVOKE ALL ON emergency_access_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON emergency_access_audit TO authenticated;
GRANT ALL ON emergency_access_audit TO service_role;

CREATE OR REPLACE FUNCTION emergency_audit(p_type TEXT, p_actor UUID, p_patient UUID, p_request UUID, p_reason TEXT,
  p_scope record_type[], p_outcome TEXT, p_detail TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO emergency_access_audit (event_type, actor_id, patient_id, emergency_request_id, reason_code, scope, outcome, detail)
  VALUES (p_type, p_actor, p_patient, p_request, p_reason, p_scope, p_outcome, left(coalesce(p_detail, ''), 300));
$$;

-- Common guard: v2 RPCs are server-only (service_role) and need a real actor id from the authenticated session.
CREATE OR REPLACE FUNCTION emergency_v2_require_service(p_actor UUID)
RETURNS VOID LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
BEGIN
  IF COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true)) IS DISTINCT FROM 'service_role'
     AND session_user <> 'postgres' THEN  -- current_user is the definer inside SECURITY DEFINER; use session_user
    RAISE EXCEPTION 'Unauthorized: emergency v2 functions are server-only';
  END IF;
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_actor) THEN
    RAISE EXCEPTION 'Unauthorized: authenticated actor required';
  END IF;
END;
$$;

-- 4a. Create request ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_create_request(
  p_actor_user_id  UUID,
  p_patient_id     UUID,
  p_reason_code    TEXT,
  p_justification  TEXT,
  p_scope          record_type[],
  p_pathway        TEXT,
  p_identity_basis TEXT,
  p_contact_verified BOOLEAN DEFAULT FALSE
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_perm emergency_actor_permissions%ROWTYPE;
  v_id   UUID;
  v_deny TEXT;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);

  IF NOT emergency_actor_is_authorized(p_actor_user_id) THEN
    v_deny := 'actor_not_authorized_emergency_personnel';
  ELSIF p_patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id) THEN
    v_deny := 'patient_not_identified';
  ELSIF p_identity_basis IS DISTINCT FROM 'exact_simulated_abha_match' THEN
    v_deny := 'identity_not_confirmed';
  ELSIF p_reason_code IS NULL OR p_reason_code NOT IN ('unconscious_or_unresponsive', 'life_threatening_condition',
        'major_trauma', 'altered_mental_status', 'unable_to_communicate') THEN
    v_deny := 'missing_or_invalid_reason_code';
  ELSIF p_justification IS NULL OR char_length(trim(p_justification)) < 30 OR char_length(p_justification) > 500 THEN
    v_deny := 'missing_or_insufficient_justification';
  ELSIF p_scope IS NULL OR cardinality(p_scope) < 1 OR cardinality(p_scope) > 3 THEN
    v_deny := 'invalid_scope';
  ELSIF p_pathway NOT IN ('contact_verification', 'break_glass') THEN
    v_deny := 'invalid_pathway';
  ELSIF p_pathway = 'contact_verification' AND NOT COALESCE(p_contact_verified, FALSE) THEN
    v_deny := 'contact_not_verified';
  END IF;

  IF v_deny IS NOT NULL THEN
    PERFORM emergency_audit('request_denied', p_actor_user_id,
      CASE WHEN EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id) THEN p_patient_id END,
      NULL, p_reason_code, p_scope, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;

  SELECT * INTO v_perm FROM emergency_actor_permissions WHERE user_id = p_actor_user_id;
  INSERT INTO emergency_requests (requester_id, patient_id, hospital_id, reason, status, access_type, allowed_record_types,
    reason_code, pathway, identity_basis, identity_confirmed_by, identity_confirmed_at, contact_verified_at,
    consent_bypass_acknowledged, policy_version)
  VALUES (p_actor_user_id, p_patient_id, v_perm.hospital_id, trim(p_justification), 'pending', 'emergency', p_scope,
    p_reason_code, p_pathway, p_identity_basis, p_actor_user_id, now(),
    CASE WHEN p_pathway = 'contact_verification' THEN now() END,
    p_pathway = 'break_glass', 'break-glass-v1')
  RETURNING id INTO v_id;

  PERFORM emergency_audit('request_created', p_actor_user_id, p_patient_id, v_id, p_reason_code, p_scope, 'info',
    'Emergency request created (' || p_pathway || '); authorization pending');
  RETURN jsonb_build_object('status', 'pending', 'request_id', v_id);
END;
$$;

-- 4b. Independent authorization decision -----------------------------------------------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_authorize(
  p_actor_user_id    UUID,
  p_request_id       UUID,
  p_feature_enabled  BOOLEAN,
  p_duration_minutes INTEGER DEFAULT 30
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_req  emergency_requests%ROWTYPE;
  v_deny TEXT;
  v_exp  TIMESTAMPTZ;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM emergency_audit('authorization_denied', p_actor_user_id, NULL, NULL, NULL, NULL, 'denied', 'request_not_found');
    RETURN jsonb_build_object('status', 'denied', 'reason', 'request_not_found');
  END IF;

  IF v_req.policy_version IS DISTINCT FROM 'break-glass-v1' THEN
    v_deny := 'request_not_created_under_v1_policy';
  ELSIF v_req.status <> 'pending' THEN
    v_deny := 'request_not_pending';               -- replayed or concurrent authorization attempt
  ELSIF v_req.requester_id <> p_actor_user_id THEN
    v_deny := 'actor_is_not_requester';
  ELSIF NOT emergency_actor_is_authorized(p_actor_user_id) THEN
    v_deny := 'actor_not_authorized_emergency_personnel';
  ELSIF NOT COALESCE(p_feature_enabled, FALSE) THEN
    v_deny := 'emergency_access_disabled';
  ELSIF v_req.identity_confirmed_at IS NULL OR v_req.identity_basis IS NULL THEN
    v_deny := 'identity_not_confirmed';
  ELSIF v_req.reason_code IS NULL OR char_length(coalesce(v_req.reason, '')) < 30 THEN
    v_deny := 'missing_reason_or_justification';
  ELSIF v_req.pathway = 'contact_verification' AND v_req.contact_verified_at IS NULL THEN
    v_deny := 'contact_not_verified';
  ELSIF v_req.pathway = 'break_glass' AND NOT v_req.consent_bypass_acknowledged THEN
    v_deny := 'consent_bypass_not_acknowledged';
  END IF;

  IF v_deny IS NOT NULL THEN
    IF v_req.status = 'pending' THEN
      UPDATE emergency_requests SET status = 'rejected', decision_reason = v_deny, updated_at = now() WHERE id = p_request_id;
    END IF;
    PERFORM emergency_audit('authorization_denied', p_actor_user_id, v_req.patient_id, p_request_id, v_req.reason_code,
      v_req.allowed_record_types, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;

  v_exp := now() + make_interval(mins => LEAST(GREATEST(COALESCE(p_duration_minutes, 30), 5), 60));
  UPDATE emergency_requests SET status = 'active', approved_at = now(), approved_by = p_actor_user_id,
    approval_reason = 'policy:break-glass-v1 (' || v_req.pathway || ')', expires_at = v_exp,
    decision_reason = 'granted', post_event_review_required = TRUE, updated_at = now()
  WHERE id = p_request_id;
  PERFORM emergency_audit('authorization_granted', p_actor_user_id, v_req.patient_id, p_request_id, v_req.reason_code,
    v_req.allowed_record_types, 'success', 'Read-only scoped grant until ' || to_char(v_exp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  IF v_req.pathway = 'break_glass' THEN
    PERFORM emergency_audit('break_glass_invoked', p_actor_user_id, v_req.patient_id, p_request_id, v_req.reason_code,
      v_req.allowed_record_types, 'info', 'Normal consent bypassed under break-glass-v1; post-event review required');
  END IF;
  RETURN jsonb_build_object('status', 'granted', 'expires_at', v_exp, 'scope', v_req.allowed_record_types);
END;
$$;

-- 4c. Record access (delegates to the 004 RPC for access_logs + outbox staging) -----------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_access_record(
  p_actor_user_id UUID,
  p_request_id    UUID,
  p_record_id     UUID,
  p_feature_enabled BOOLEAN
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_req    emergency_requests%ROWTYPE;
  v_deny   TEXT;
  v_result JSONB;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    v_deny := 'request_not_found';
  ELSIF NOT COALESCE(p_feature_enabled, FALSE) THEN
    v_deny := 'emergency_access_disabled';
  ELSIF v_req.policy_version IS DISTINCT FROM 'break-glass-v1' THEN
    v_deny := 'request_not_created_under_v1_policy';
  ELSIF v_req.requester_id <> p_actor_user_id THEN
    v_deny := 'actor_is_not_grant_holder';
  ELSIF NOT emergency_actor_is_authorized(p_actor_user_id) THEN
    v_deny := 'actor_permission_no_longer_valid';
  ELSIF v_req.closed_at IS NOT NULL THEN
    v_deny := 'grant_revoked';
  ELSIF v_req.status <> 'active' OR v_req.expires_at IS NULL OR v_req.expires_at <= now() THEN
    v_deny := 'grant_not_active_or_expired';
  ELSIF NOT EXISTS (SELECT 1 FROM medical_records WHERE id = p_record_id AND patient_id = v_req.patient_id AND is_active) THEN
    v_deny := 'record_not_for_this_patient';
  ELSIF NOT EXISTS (SELECT 1 FROM medical_records WHERE id = p_record_id AND record_type = ANY (v_req.allowed_record_types)) THEN
    v_deny := 'record_out_of_scope';
  END IF;

  IF v_deny IS NOT NULL THEN
    PERFORM emergency_audit('record_access_denied', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
      v_req.allowed_record_types, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;

  -- Authoritative 004 path: re-checks status/expiry/holder/patient/scope, writes access_logs (emergency) and
  -- stages a MedicalRecordAccessed outbox job (NOT a confirmed blockchain event).
  v_result := rpc_access_emergency_record(p_request_id, p_record_id, NULL, p_actor_user_id);
  PERFORM emergency_audit('record_accessed', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
    v_req.allowed_record_types, 'success', 'Read-only emergency access to one in-scope record (access log ' ||
    (v_result->>'accessLogId') || ')');
  RETURN jsonb_build_object('status', 'granted', 'record', v_result->'record', 'access_log_id', v_result->>'accessLogId');
END;
$$;

-- 4d. Revocation (delegates to the 004 close RPC) ------------------------------------------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_revoke(p_actor_user_id UUID, p_request_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_req  emergency_requests%ROWTYPE;
  v_role user_role;
  v_deny TEXT;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
  SELECT role INTO v_role FROM users_profile WHERE user_id = p_actor_user_id;
  IF v_req.id IS NULL THEN
    v_deny := 'request_not_found';
  ELSIF v_req.requester_id <> p_actor_user_id AND v_role IS DISTINCT FROM 'admin' THEN
    v_deny := 'not_holder_or_admin';
  ELSIF v_req.closed_at IS NOT NULL OR v_req.status NOT IN ('approved', 'active') THEN
    v_deny := 'grant_not_active';
  ELSIF p_reason IS NULL OR char_length(trim(p_reason)) < 10 THEN
    v_deny := 'revocation_reason_required';
  END IF;
  IF v_deny IS NOT NULL THEN
    PERFORM emergency_audit('grant_revoked', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
      v_req.allowed_record_types, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;
  PERFORM rpc_close_emergency_session(p_request_id, left(trim(p_reason), 300), NULL, p_actor_user_id);
  PERFORM emergency_audit('grant_revoked', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
    v_req.allowed_record_types, 'success', 'Grant revoked: ' || left(trim(p_reason), 200));
  RETURN jsonb_build_object('status', 'revoked');
END;
$$;

-- 4e. Expiry sweep (records grant_expired for each lapsed v1 grant) -------------------------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_expire_sweep(p_limit INTEGER DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ids UUID[];
  v_row RECORD;
BEGIN
  IF COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true)) IS DISTINCT FROM 'service_role'
     AND session_user <> 'postgres' THEN  -- current_user is the definer inside SECURITY DEFINER; use session_user
    RAISE EXCEPTION 'Unauthorized: emergency v2 functions are server-only';
  END IF;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT id FROM emergency_requests WHERE status IN ('approved', 'active') AND expires_at <= now()
      AND closed_at IS NULL AND policy_version = 'break-glass-v1' ORDER BY expires_at LIMIT LEAST(GREATEST(p_limit, 1), 200)) s;
  IF v_ids IS NULL THEN
    RETURN jsonb_build_object('expired', 0);
  END IF;
  UPDATE emergency_requests SET status = 'expired', updated_at = now() WHERE id = ANY (v_ids);
  FOR v_row IN SELECT id, requester_id, patient_id, reason_code, allowed_record_types FROM emergency_requests WHERE id = ANY (v_ids) LOOP
    PERFORM emergency_audit('grant_expired', NULL, v_row.patient_id, v_row.id, v_row.reason_code, v_row.allowed_record_types,
      'info', 'Grant reached its expiry time');
  END LOOP;
  RETURN jsonb_build_object('expired', cardinality(v_ids));
END;
$$;

-- 4f. OTP audit events (no codes, receipts or contact details are ever passed) ---------------------------
CREATE OR REPLACE FUNCTION rpc_emergency_v2_record_otp_event(p_actor_user_id UUID, p_patient_id UUID, p_event_type TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  IF p_event_type NOT IN ('contact_otp_challenge_created', 'contact_otp_verified', 'contact_otp_rejected') THEN
    RAISE EXCEPTION 'Invalid: unsupported OTP audit event';
  END IF;
  PERFORM emergency_audit(p_event_type, p_actor_user_id, p_patient_id, NULL, NULL, NULL,
    CASE p_event_type WHEN 'contact_otp_rejected' THEN 'denied' ELSE 'info' END,
    CASE p_event_type WHEN 'contact_otp_challenge_created' THEN 'Contact verification challenge created (simulated delivery)'
                      WHEN 'contact_otp_verified' THEN 'Contact channel verified; this is not consent or authorization'
                      ELSE 'Incorrect contact verification code' END);
END;
$$;

-- 5. Grants ------------------------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION emergency_actor_is_authorized(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_audit(TEXT, UUID, UUID, UUID, TEXT, record_type[], TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_v2_require_service(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_audit_append_only() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_create_request(UUID, UUID, TEXT, TEXT, record_type[], TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_authorize(UUID, UUID, BOOLEAN, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_access_record(UUID, UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_revoke(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_expire_sweep(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_record_otp_event(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION emergency_actor_is_authorized(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_create_request(UUID, UUID, TEXT, TEXT, record_type[], TEXT, TEXT, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_authorize(UUID, UUID, BOOLEAN, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_access_record(UUID, UUID, UUID, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_revoke(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_expire_sweep(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v2_record_otp_event(UUID, UUID, TEXT) TO service_role;

-- 004 emergency RPCs: no longer directly executable by browser sessions (service_role retained for delegation).
REVOKE EXECUTE ON FUNCTION rpc_request_emergency_access(UUID, UUID, TEXT, record_type[], INTEGER, TEXT, UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION rpc_authorize_emergency_access(UUID, TEXT, INTEGER, TEXT, UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION rpc_access_emergency_record(UUID, UUID, TEXT, UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION rpc_close_emergency_session(UUID, TEXT, TEXT, UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION rpc_expire_lapsed_emergency_sessions(INTEGER) FROM authenticated;
