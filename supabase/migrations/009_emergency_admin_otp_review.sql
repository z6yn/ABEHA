-- ============================================================
-- ABEHA — Emergency access completion: admin permissions, persistent OTP, record delivery, post-event review
-- Migration 009 (Phase 7K). Academic prototype; not clinically or regulatorily certified.
-- ============================================================
-- Purely additive (new tables/columns/functions; one CHECK constraint widened to a superset; v2 entry points
-- superseded by v3 and their EXECUTE revoked). No account, role, consent or 004 grant is changed or re-granted.
--
--  1. Explicit pathway permissions on emergency_actor_permissions (allow_contact_verification / allow_break_glass);
--     break-glass authority is never inferred from the emergency_personnel role alone.
--  2. emergency_permission_events: append-only admin grant/revoke history.
--  3. Admin RPCs (authenticated entry point): identity from auth.uid(), role from users_profile, never current_user.
--     Self-grant, non-emergency targets, cross-hospital changes and missing reasons are rejected.
--  4. Persistent OTP: emergency_otp_challenges / emergency_otp_receipts hold only HMAC/SHA-256 digests computed by the
--     server with a separate secret (never the code or receipt), bound to actor + session + patient (+ request).
--     Atomic, row-locked RPCs enforce 5 attempts, expiry, single use and replay rejection across restarts.
--  5. v3 request/authorize/access RPCs: pathway-specific permission, permission hospital = request hospital, the
--     contact pathway consumes a request-bound receipt atomically at authorization. The access RPC returns the storage
--     descriptor ONLY to the trusted server (service_role) after every check passes.
--  6. emergency_reviews: append-only post-event review (admin, or hospital staff of the request hospital; never the
--     requester). Reviews never modify past access or audit records.
-- ============================================================

-- 1. Explicit pathway permissions ----------------------------------------------------------------------------
ALTER TABLE emergency_actor_permissions
  ADD COLUMN IF NOT EXISTS allow_contact_verification BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_break_glass BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS grant_reason TEXT CHECK (grant_reason IS NULL OR char_length(grant_reason) BETWEEN 10 AND 300),
  ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS revoke_reason TEXT CHECK (revoke_reason IS NULL OR char_length(revoke_reason) BETWEEN 10 AND 300);

CREATE OR REPLACE FUNCTION emergency_actor_pathway_allowed(p_user UUID, p_pathway TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM users_profile up JOIN emergency_actor_permissions ep ON ep.user_id = up.user_id
    WHERE up.user_id = p_user AND up.role = 'emergency_personnel' AND ep.active AND ep.revoked_at IS NULL
      AND ((p_pathway = 'contact_verification' AND ep.allow_contact_verification)
        OR (p_pathway = 'break_glass' AND ep.allow_break_glass)));
$$;

-- 2. Permission history -----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS emergency_permission_events (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id                   UUID NOT NULL REFERENCES auth.users(id),
  target_user_id             UUID NOT NULL REFERENCES auth.users(id),
  hospital_id                UUID NOT NULL REFERENCES hospitals(id),
  action                     TEXT NOT NULL CHECK (action IN ('grant', 'revoke')),
  allow_contact_verification BOOLEAN NOT NULL,
  allow_break_glass          BOOLEAN NOT NULL,
  reason                     TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 300),
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION emergency_append_only_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Append-only emergency record: % cannot be modified', TG_TABLE_NAME;
END;
$$;
DROP TRIGGER IF EXISTS trg_emergency_permission_events_append_only ON emergency_permission_events;
CREATE TRIGGER trg_emergency_permission_events_append_only BEFORE UPDATE OR DELETE ON emergency_permission_events
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
ALTER TABLE emergency_permission_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "emergency_permission_events_select_admin" ON emergency_permission_events;
CREATE POLICY "emergency_permission_events_select_admin" ON emergency_permission_events FOR SELECT USING (is_admin());
REVOKE ALL ON emergency_permission_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON emergency_permission_events TO authenticated;
GRANT ALL ON emergency_permission_events TO service_role;

-- 3. Admin RPCs (authenticated entry point; identity = auth.uid()) ----------------------------------------------
CREATE OR REPLACE FUNCTION emergency_require_admin()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized: authenticated administrator session required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM users_profile WHERE user_id = v_uid AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden: administrator role required';
  END IF;
  RETURN v_uid;
END;
$$;

-- An administrator affiliated with a facility (doctors / hospital_staff rows) may only manage that facility.
CREATE OR REPLACE FUNCTION emergency_admin_may_manage(p_admin UUID, p_hospital UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT NOT EXISTS (SELECT 1 FROM hospital_staff hs WHERE hs.user_id = p_admin AND hs.hospital_id IS DISTINCT FROM p_hospital)
     AND NOT EXISTS (SELECT 1 FROM doctors d WHERE d.user_id = p_admin AND d.hospital_id IS NOT NULL AND d.hospital_id <> p_hospital);
$$;

CREATE OR REPLACE FUNCTION rpc_admin_list_emergency_personnel()
RETURNS TABLE (user_id UUID, full_name TEXT, email TEXT, hospital_id UUID, hospital_name TEXT, active BOOLEAN,
  allow_contact_verification BOOLEAN, allow_break_glass BOOLEAN, granted_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM emergency_require_admin();
  RETURN QUERY
    SELECT up.user_id, up.full_name, up.email, ep.hospital_id, h.name::text, COALESCE(ep.active AND ep.revoked_at IS NULL, FALSE),
      COALESCE(ep.allow_contact_verification, FALSE), COALESCE(ep.allow_break_glass, FALSE), ep.granted_at, ep.revoked_at
    FROM users_profile up
    LEFT JOIN emergency_actor_permissions ep ON ep.user_id = up.user_id
    LEFT JOIN hospitals h ON h.id = ep.hospital_id
    WHERE up.role = 'emergency_personnel'
    ORDER BY up.full_name;
END;
$$;

CREATE OR REPLACE FUNCTION rpc_admin_grant_emergency_permission(p_target UUID, p_hospital UUID, p_allow_contact BOOLEAN,
  p_allow_break_glass BOOLEAN, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_admin UUID := emergency_require_admin();
  v_existing emergency_actor_permissions%ROWTYPE;
BEGIN
  IF p_target IS NULL OR p_target = v_admin THEN RAISE EXCEPTION 'Forbidden: administrators cannot grant emergency permission to themselves'; END IF;
  IF NOT EXISTS (SELECT 1 FROM users_profile WHERE user_id = p_target AND role = 'emergency_personnel') THEN
    RAISE EXCEPTION 'Invalid: only existing emergency_personnel accounts are eligible';
  END IF;
  IF p_hospital IS NULL OR NOT EXISTS (SELECT 1 FROM hospitals WHERE id = p_hospital) THEN RAISE EXCEPTION 'Invalid: unknown hospital'; END IF;
  IF NOT COALESCE(p_allow_contact, FALSE) AND NOT COALESCE(p_allow_break_glass, FALSE) THEN
    RAISE EXCEPTION 'Invalid: select at least one permitted pathway';
  END IF;
  IF p_reason IS NULL OR char_length(trim(p_reason)) NOT BETWEEN 10 AND 300 THEN RAISE EXCEPTION 'Invalid: a reason of 10-300 characters is required'; END IF;
  IF NOT emergency_admin_may_manage(v_admin, p_hospital) THEN RAISE EXCEPTION 'Forbidden: administrator is not authorized for this hospital'; END IF;

  SELECT * INTO v_existing FROM emergency_actor_permissions WHERE user_id = p_target FOR UPDATE;
  IF FOUND AND v_existing.active AND v_existing.revoked_at IS NULL AND v_existing.hospital_id <> p_hospital THEN
    RAISE EXCEPTION 'Forbidden: active permission belongs to another hospital; revoke it first';
  END IF;
  INSERT INTO emergency_actor_permissions (user_id, hospital_id, active, granted_by, granted_at, revoked_at, revoked_by, revoke_reason,
    allow_contact_verification, allow_break_glass, grant_reason)
  VALUES (p_target, p_hospital, TRUE, v_admin, now(), NULL, NULL, NULL, COALESCE(p_allow_contact, FALSE), COALESCE(p_allow_break_glass, FALSE), trim(p_reason))
  ON CONFLICT (user_id) DO UPDATE SET hospital_id = EXCLUDED.hospital_id, active = TRUE, granted_by = v_admin, granted_at = now(),
    revoked_at = NULL, revoked_by = NULL, revoke_reason = NULL, allow_contact_verification = EXCLUDED.allow_contact_verification,
    allow_break_glass = EXCLUDED.allow_break_glass, grant_reason = EXCLUDED.grant_reason;
  INSERT INTO emergency_permission_events (admin_id, target_user_id, hospital_id, action, allow_contact_verification, allow_break_glass, reason)
  VALUES (v_admin, p_target, p_hospital, 'grant', COALESCE(p_allow_contact, FALSE), COALESCE(p_allow_break_glass, FALSE), trim(p_reason));
  RETURN jsonb_build_object('status', 'granted');
END;
$$;

CREATE OR REPLACE FUNCTION rpc_admin_revoke_emergency_permission(p_target UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_admin UUID := emergency_require_admin();
  v_perm emergency_actor_permissions%ROWTYPE;
BEGIN
  IF p_reason IS NULL OR char_length(trim(p_reason)) NOT BETWEEN 10 AND 300 THEN RAISE EXCEPTION 'Invalid: a reason of 10-300 characters is required'; END IF;
  SELECT * INTO v_perm FROM emergency_actor_permissions WHERE user_id = p_target FOR UPDATE;
  IF NOT FOUND OR NOT v_perm.active OR v_perm.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Invalid: no active permission to revoke'; END IF;
  IF NOT emergency_admin_may_manage(v_admin, v_perm.hospital_id) THEN RAISE EXCEPTION 'Forbidden: administrator is not authorized for this hospital'; END IF;
  UPDATE emergency_actor_permissions SET active = FALSE, revoked_at = now(), revoked_by = v_admin, revoke_reason = trim(p_reason)
  WHERE user_id = p_target;
  INSERT INTO emergency_permission_events (admin_id, target_user_id, hospital_id, action, allow_contact_verification, allow_break_glass, reason)
  VALUES (v_admin, p_target, v_perm.hospital_id, 'revoke', v_perm.allow_contact_verification, v_perm.allow_break_glass, trim(p_reason));
  RETURN jsonb_build_object('status', 'revoked');
END;
$$;

-- 4. Persistent OTP state (digests only) ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS emergency_otp_challenges (
  id                   UUID PRIMARY KEY,
  actor_id             UUID NOT NULL REFERENCES auth.users(id),
  session_hash         TEXT NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  patient_id           UUID NOT NULL REFERENCES patients(id),
  emergency_request_id UUID REFERENCES emergency_requests(id),
  code_hmac            TEXT NOT NULL CHECK (code_hmac ~ '^[0-9a-f]{64}$'),
  attempts             INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  status               TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'verified', 'locked', 'expired', 'superseded')),
  expires_at           TIMESTAMPTZ NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at          TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_emergency_otp_challenges_actor ON emergency_otp_challenges (actor_id, status);
CREATE TABLE IF NOT EXISTS emergency_otp_receipts (
  receipt_hash         TEXT PRIMARY KEY CHECK (receipt_hash ~ '^[0-9a-f]{64}$'),
  challenge_id         UUID NOT NULL REFERENCES emergency_otp_challenges(id),
  actor_id             UUID NOT NULL REFERENCES auth.users(id),
  session_hash         TEXT NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  patient_id           UUID NOT NULL REFERENCES patients(id),
  emergency_request_id UUID REFERENCES emergency_requests(id),
  expires_at           TIMESTAMPTZ NOT NULL,
  consumed_at          TIMESTAMPTZ,
  consumed_purpose     TEXT CHECK (consumed_purpose IS NULL OR consumed_purpose IN ('authorize_contact_pathway', 'synthetic_simulation')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE emergency_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_otp_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_otp_challenges, emergency_otp_receipts FROM PUBLIC, anon, authenticated;
GRANT ALL ON emergency_otp_challenges, emergency_otp_receipts TO service_role;  -- no client policies: server-only

CREATE OR REPLACE FUNCTION rpc_otp_create_challenge(p_actor_user_id UUID, p_challenge_id UUID, p_session_hash TEXT,
  p_patient_id UUID, p_request_id UUID, p_code_hmac TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_req emergency_requests%ROWTYPE; v_exp TIMESTAMPTZ := now() + interval '5 minutes';
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  IF p_patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id) THEN
    RETURN jsonb_build_object('status', 'denied', 'reason', 'patient_not_found');
  END IF;
  IF p_request_id IS NOT NULL THEN
    SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
    IF NOT FOUND OR v_req.requester_id <> p_actor_user_id OR v_req.patient_id <> p_patient_id
       OR v_req.pathway IS DISTINCT FROM 'contact_verification' OR v_req.status <> 'pending' THEN
      RETURN jsonb_build_object('status', 'denied', 'reason', 'request_not_eligible_for_contact_verification');
    END IF;
  END IF;
  UPDATE emergency_otp_challenges SET status = 'superseded' WHERE actor_id = p_actor_user_id AND status = 'open';
  INSERT INTO emergency_otp_challenges (id, actor_id, session_hash, patient_id, emergency_request_id, code_hmac, expires_at)
  VALUES (p_challenge_id, p_actor_user_id, p_session_hash, p_patient_id, p_request_id, p_code_hmac, v_exp);
  PERFORM emergency_audit('contact_otp_challenge_created', p_actor_user_id, p_patient_id, p_request_id, NULL, NULL, 'info',
    'Contact verification challenge created (simulated delivery)');
  RETURN jsonb_build_object('status', 'created', 'expires_at', v_exp);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_otp_verify(p_actor_user_id UUID, p_challenge_id UUID, p_session_hash TEXT, p_patient_id UUID,
  p_submitted_hmac TEXT, p_receipt_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_ch emergency_otp_challenges%ROWTYPE; v_rexp TIMESTAMPTZ := now() + interval '2 minutes';
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_ch FROM emergency_otp_challenges WHERE id = p_challenge_id FOR UPDATE;  -- serializes concurrent attempts
  -- A challenge bound to another actor, session or patient is reported as not found and is NOT consumed.
  IF NOT FOUND OR v_ch.actor_id <> p_actor_user_id OR v_ch.session_hash <> p_session_hash OR v_ch.patient_id <> p_patient_id
     OR v_ch.status <> 'open' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF v_ch.expires_at <= now() THEN
    UPDATE emergency_otp_challenges SET status = 'expired' WHERE id = p_challenge_id;
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  IF p_submitted_hmac IS NOT NULL AND p_submitted_hmac = v_ch.code_hmac THEN
    UPDATE emergency_otp_challenges SET status = 'verified', verified_at = now() WHERE id = p_challenge_id;
    INSERT INTO emergency_otp_receipts (receipt_hash, challenge_id, actor_id, session_hash, patient_id, emergency_request_id, expires_at)
    VALUES (p_receipt_hash, p_challenge_id, p_actor_user_id, p_session_hash, p_patient_id, v_ch.emergency_request_id, v_rexp);
    PERFORM emergency_audit('contact_otp_verified', p_actor_user_id, p_patient_id, v_ch.emergency_request_id, NULL, NULL, 'info',
      'Contact channel verified; this is not consent or authorization');
    RETURN jsonb_build_object('status', 'verified', 'receipt_expires_at', v_rexp, 'emergency_request_id', v_ch.emergency_request_id);
  END IF;
  UPDATE emergency_otp_challenges SET attempts = attempts + 1,
    status = CASE WHEN attempts + 1 >= 5 THEN 'locked' ELSE status END WHERE id = p_challenge_id
  RETURNING * INTO v_ch;
  PERFORM emergency_audit('contact_otp_rejected', p_actor_user_id, p_patient_id, v_ch.emergency_request_id, NULL, NULL, 'denied',
    'Incorrect contact verification code');
  IF v_ch.status = 'locked' THEN RETURN jsonb_build_object('status', 'locked'); END IF;
  RETURN jsonb_build_object('status', 'invalid_code', 'attempts_remaining', 5 - v_ch.attempts);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_otp_consume_receipt(p_actor_user_id UUID, p_receipt_hash TEXT, p_session_hash TEXT,
  p_patient_id UUID, p_request_id UUID, p_purpose TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_found TEXT;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  UPDATE emergency_otp_receipts SET consumed_at = now(), consumed_purpose = p_purpose
  WHERE receipt_hash = p_receipt_hash AND consumed_at IS NULL AND expires_at > now() AND actor_id = p_actor_user_id
    AND session_hash = p_session_hash AND patient_id = p_patient_id AND emergency_request_id IS NOT DISTINCT FROM p_request_id
  RETURNING receipt_hash INTO v_found;
  RETURN v_found IS NOT NULL;
END;
$$;

-- 5. Audit event types (superset) and v3 emergency RPCs ------------------------------------------------------
ALTER TABLE emergency_access_audit DROP CONSTRAINT IF EXISTS emergency_access_audit_event_type_check;
ALTER TABLE emergency_access_audit ADD CONSTRAINT emergency_access_audit_event_type_check CHECK (event_type IN (
  'request_created', 'request_denied', 'contact_otp_challenge_created', 'contact_otp_verified', 'contact_otp_rejected',
  'authorization_granted', 'authorization_denied', 'break_glass_invoked', 'record_accessed', 'record_access_denied',
  'grant_revoked', 'grant_expired', 'grant_records_listed', 'record_delivered', 'record_delivery_failed', 'review_recorded'));

CREATE OR REPLACE FUNCTION rpc_emergency_v3_create_request(p_actor_user_id UUID, p_patient_id UUID, p_hospital_id UUID,
  p_reason_code TEXT, p_justification TEXT, p_scope record_type[], p_pathway TEXT, p_identity_basis TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_perm emergency_actor_permissions%ROWTYPE; v_id UUID; v_deny TEXT;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_perm FROM emergency_actor_permissions WHERE user_id = p_actor_user_id;
  IF p_pathway NOT IN ('contact_verification', 'break_glass') THEN v_deny := 'invalid_pathway';
  ELSIF NOT emergency_actor_pathway_allowed(p_actor_user_id, p_pathway) THEN v_deny := 'actor_not_permitted_for_pathway';
  ELSIF p_hospital_id IS NULL OR p_hospital_id <> v_perm.hospital_id THEN v_deny := 'hospital_not_covered_by_permission';
  ELSIF p_patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id) THEN v_deny := 'patient_not_identified';
  ELSIF p_identity_basis IS DISTINCT FROM 'exact_simulated_abha_match' THEN v_deny := 'identity_not_confirmed';
  ELSIF p_reason_code IS NULL OR p_reason_code NOT IN ('unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma',
        'altered_mental_status', 'unable_to_communicate') THEN v_deny := 'missing_or_invalid_reason_code';
  ELSIF p_justification IS NULL OR char_length(trim(p_justification)) < 30 OR char_length(p_justification) > 500 THEN
    v_deny := 'missing_or_insufficient_justification';
  ELSIF p_scope IS NULL OR cardinality(p_scope) < 1 OR cardinality(p_scope) > 3 THEN v_deny := 'invalid_scope';
  END IF;
  IF v_deny IS NOT NULL THEN
    PERFORM emergency_audit('request_denied', p_actor_user_id,
      CASE WHEN EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id) THEN p_patient_id END, NULL, p_reason_code, p_scope, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;
  INSERT INTO emergency_requests (requester_id, patient_id, hospital_id, reason, status, access_type, allowed_record_types, reason_code,
    pathway, identity_basis, identity_confirmed_by, identity_confirmed_at, consent_bypass_acknowledged, policy_version)
  VALUES (p_actor_user_id, p_patient_id, p_hospital_id, trim(p_justification), 'pending', 'emergency', p_scope, p_reason_code,
    p_pathway, p_identity_basis, p_actor_user_id, now(), p_pathway = 'break_glass', 'break-glass-v2')
  RETURNING id INTO v_id;
  PERFORM emergency_audit('request_created', p_actor_user_id, p_patient_id, v_id, p_reason_code, p_scope, 'info',
    'Emergency request created (' || p_pathway || '); authorization pending');
  RETURN jsonb_build_object('status', 'pending', 'request_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_v3_authorize(p_actor_user_id UUID, p_request_id UUID, p_feature_enabled BOOLEAN,
  p_receipt_hash TEXT, p_session_hash TEXT, p_duration_minutes INTEGER DEFAULT 30)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_req emergency_requests%ROWTYPE; v_deny TEXT; v_exp TIMESTAMPTZ;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM emergency_audit('authorization_denied', p_actor_user_id, NULL, NULL, NULL, NULL, 'denied', 'request_not_found');
    RETURN jsonb_build_object('status', 'denied', 'reason', 'request_not_found');
  END IF;
  IF v_req.policy_version IS DISTINCT FROM 'break-glass-v2' THEN v_deny := 'request_not_created_under_v2_policy';
  ELSIF v_req.status <> 'pending' THEN v_deny := 'request_not_pending';
  ELSIF v_req.requester_id <> p_actor_user_id THEN v_deny := 'actor_is_not_requester';
  ELSIF NOT emergency_actor_pathway_allowed(p_actor_user_id, v_req.pathway) THEN v_deny := 'actor_not_permitted_for_pathway';
  ELSIF NOT EXISTS (SELECT 1 FROM emergency_actor_permissions WHERE user_id = p_actor_user_id AND hospital_id = v_req.hospital_id) THEN
    v_deny := 'hospital_not_covered_by_permission';
  ELSIF NOT COALESCE(p_feature_enabled, FALSE) THEN v_deny := 'emergency_access_disabled';
  ELSIF v_req.identity_confirmed_at IS NULL THEN v_deny := 'identity_not_confirmed';
  ELSIF v_req.reason_code IS NULL OR char_length(coalesce(v_req.reason, '')) < 30 THEN v_deny := 'missing_reason_or_justification';
  ELSIF v_req.pathway = 'break_glass' AND NOT v_req.consent_bypass_acknowledged THEN v_deny := 'consent_bypass_not_acknowledged';
  ELSIF v_req.pathway = 'contact_verification' AND (p_receipt_hash IS NULL OR NOT rpc_otp_consume_receipt(p_actor_user_id, p_receipt_hash,
        p_session_hash, v_req.patient_id, v_req.id, 'authorize_contact_pathway')) THEN v_deny := 'contact_not_verified';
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
    approval_reason = 'policy:break-glass-v2 (' || v_req.pathway || ')', expires_at = v_exp, decision_reason = 'granted',
    contact_verified_at = CASE WHEN v_req.pathway = 'contact_verification' THEN now() END,
    post_event_review_required = TRUE, updated_at = now()
  WHERE id = p_request_id;
  PERFORM emergency_audit('authorization_granted', p_actor_user_id, v_req.patient_id, p_request_id, v_req.reason_code,
    v_req.allowed_record_types, 'success', 'Read-only scoped grant until ' || to_char(v_exp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  IF v_req.pathway = 'break_glass' THEN
    PERFORM emergency_audit('break_glass_invoked', p_actor_user_id, v_req.patient_id, p_request_id, v_req.reason_code,
      v_req.allowed_record_types, 'info', 'Normal consent bypassed under break-glass-v2; post-event review required');
  END IF;
  RETURN jsonb_build_object('status', 'granted', 'expires_at', v_exp, 'scope', v_req.allowed_record_types);
END;
$$;

-- Shared grant check for v3 record operations; returns NULL when allowed, else a denial reason.
CREATE OR REPLACE FUNCTION emergency_v3_grant_denial(p_actor UUID, p_req emergency_requests, p_feature_enabled BOOLEAN)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN p_req.id IS NULL THEN 'request_not_found'
    WHEN NOT COALESCE(p_feature_enabled, FALSE) THEN 'emergency_access_disabled'
    WHEN p_req.policy_version IS DISTINCT FROM 'break-glass-v2' THEN 'request_not_created_under_v2_policy'
    WHEN p_req.requester_id <> p_actor THEN 'actor_is_not_grant_holder'
    WHEN NOT emergency_actor_pathway_allowed(p_actor, p_req.pathway) THEN 'actor_permission_no_longer_valid'
    WHEN p_req.closed_at IS NOT NULL THEN 'grant_revoked'
    WHEN p_req.status <> 'active' OR p_req.expires_at IS NULL OR p_req.expires_at <= now() THEN 'grant_not_active_or_expired'
  END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_v3_list_records(p_actor_user_id UUID, p_request_id UUID, p_feature_enabled BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_req emergency_requests%ROWTYPE; v_deny TEXT; v_rows JSONB;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
  v_deny := emergency_v3_grant_denial(p_actor_user_id, v_req, p_feature_enabled);
  IF v_deny IS NOT NULL THEN RETURN jsonb_build_object('status', 'denied', 'reason', v_deny); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'record_type', record_type, 'record_date', record_date)
    ORDER BY record_date DESC), '[]'::jsonb) INTO v_rows
  FROM medical_records WHERE patient_id = v_req.patient_id AND is_active AND record_type = ANY (v_req.allowed_record_types);
  PERFORM emergency_audit('grant_records_listed', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
    v_req.allowed_record_types, 'info', 'In-scope record list viewed (' || jsonb_array_length(v_rows) || ' records)');
  RETURN jsonb_build_object('status', 'granted', 'records', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_v3_access_record(p_actor_user_id UUID, p_request_id UUID, p_record_id UUID, p_feature_enabled BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_req emergency_requests%ROWTYPE; v_deny TEXT; v_result JSONB; v_mr medical_records%ROWTYPE;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
  v_deny := emergency_v3_grant_denial(p_actor_user_id, v_req, p_feature_enabled);
  IF v_deny IS NULL THEN
    SELECT * INTO v_mr FROM medical_records WHERE id = p_record_id AND is_active;
    IF NOT FOUND OR v_mr.patient_id <> v_req.patient_id THEN v_deny := 'record_not_for_this_patient';
    ELSIF NOT (v_mr.record_type = ANY (v_req.allowed_record_types)) THEN v_deny := 'record_out_of_scope';
    END IF;
  END IF;
  IF v_deny IS NOT NULL THEN
    PERFORM emergency_audit('record_access_denied', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
      v_req.allowed_record_types, 'denied', v_deny);
    RETURN jsonb_build_object('status', 'denied', 'reason', v_deny);
  END IF;
  -- Authoritative 004 path: re-checks the grant, writes access_logs (emergency) and stages a PENDING outbox job.
  v_result := rpc_access_emergency_record(p_request_id, p_record_id, NULL, p_actor_user_id);
  PERFORM emergency_audit('record_accessed', p_actor_user_id, v_req.patient_id, v_req.id, v_req.reason_code,
    v_req.allowed_record_types, 'success', 'Read-only emergency access authorized for one in-scope record (access log ' ||
    (v_result->>'accessLogId') || ')');
  -- The storage descriptor is returned ONLY to the trusted server (service_role); routes never forward it.
  RETURN jsonb_build_object('status', 'granted', 'access_log_id', v_result->>'accessLogId', 'record', v_result->'record',
    'descriptor', jsonb_build_object('ipfs_cid', v_mr.ipfs_cid, 'encryption_key_ref', v_mr.encryption_key_ref));
END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_v3_record_delivery(p_actor_user_id UUID, p_request_id UUID, p_delivered BOOLEAN, p_outcome TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_req emergency_requests%ROWTYPE;
BEGIN
  PERFORM emergency_v2_require_service(p_actor_user_id);
  IF p_outcome NOT IN ('delivered', 'no_document', 'storage_unavailable', 'integrity_failure') THEN
    RAISE EXCEPTION 'Invalid: unknown delivery outcome';
  END IF;
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id;
  PERFORM emergency_audit(CASE WHEN p_delivered THEN 'record_delivered' ELSE 'record_delivery_failed' END, p_actor_user_id,
    v_req.patient_id, v_req.id, v_req.reason_code, v_req.allowed_record_types, CASE WHEN p_delivered THEN 'success' ELSE 'denied' END,
    'Delivery outcome: ' || p_outcome);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_v3_expire_sweep(p_limit INTEGER DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_ids UUID[]; v_row RECORD;
BEGIN
  IF COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true)) IS DISTINCT FROM 'service_role'
     AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'Unauthorized: server-only';
  END IF;
  SELECT array_agg(id) INTO v_ids FROM (SELECT id FROM emergency_requests WHERE status IN ('approved', 'active') AND expires_at <= now()
    AND closed_at IS NULL AND policy_version IN ('break-glass-v1', 'break-glass-v2') ORDER BY expires_at LIMIT LEAST(GREATEST(p_limit, 1), 200)) s;
  IF v_ids IS NULL THEN RETURN jsonb_build_object('expired', 0); END IF;
  UPDATE emergency_requests SET status = 'expired', updated_at = now() WHERE id = ANY (v_ids);
  FOR v_row IN SELECT id, patient_id, reason_code, allowed_record_types FROM emergency_requests WHERE id = ANY (v_ids) LOOP
    PERFORM emergency_audit('grant_expired', NULL, v_row.patient_id, v_row.id, v_row.reason_code, v_row.allowed_record_types, 'info',
      'Grant reached its expiry time');
  END LOOP;
  RETURN jsonb_build_object('expired', cardinality(v_ids));
END;
$$;

-- 6. Post-event review (append-only) -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS emergency_reviews (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emergency_request_id UUID NOT NULL REFERENCES emergency_requests(id),
  reviewer_id          UUID NOT NULL REFERENCES auth.users(id),
  status               TEXT NOT NULL CHECK (status IN ('reviewed', 'follow_up_required', 'flagged_for_investigation')),
  finding              TEXT NOT NULL CHECK (char_length(finding) BETWEEN 10 AND 1000),
  follow_up            TEXT CHECK (follow_up IS NULL OR char_length(follow_up) <= 500),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_emergency_reviews_append_only ON emergency_reviews;
CREATE TRIGGER trg_emergency_reviews_append_only BEFORE UPDATE OR DELETE ON emergency_reviews
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
ALTER TABLE emergency_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "emergency_reviews_select_admin" ON emergency_reviews;
CREATE POLICY "emergency_reviews_select_admin" ON emergency_reviews FOR SELECT USING (is_admin());
REVOKE ALL ON emergency_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON emergency_reviews TO authenticated;
GRANT ALL ON emergency_reviews TO service_role;

CREATE OR REPLACE FUNCTION emergency_reviewer_may_review(p_reviewer UUID, p_req emergency_requests)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_reviewer IS NOT NULL AND p_reviewer <> p_req.requester_id AND (
    EXISTS (SELECT 1 FROM users_profile WHERE user_id = p_reviewer AND role = 'admin')
    OR EXISTS (SELECT 1 FROM users_profile up JOIN hospital_staff hs ON hs.user_id = up.user_id
               WHERE up.user_id = p_reviewer AND up.role = 'hospital_staff' AND hs.hospital_id = p_req.hospital_id));
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_review_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM users_profile WHERE user_id = v_uid AND role IN ('admin', 'hospital_staff')) THEN
    RAISE EXCEPTION 'Forbidden: reviewer role required';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(item ORDER BY (item->>'created_at') DESC) FROM (
    SELECT jsonb_build_object(
      'id', r.id, 'status', r.status, 'pathway', r.pathway, 'reason_code', r.reason_code, 'justification', r.reason,
      'scope', r.allowed_record_types, 'created_at', r.created_at, 'approved_at', r.approved_at, 'expires_at', r.expires_at,
      'closed_at', r.closed_at, 'closure_reason', r.closure_reason, 'decision_reason', r.decision_reason,
      'contact_verified_at', r.contact_verified_at, 'consent_bypass_acknowledged', r.consent_bypass_acknowledged,
      'post_event_review_required', r.post_event_review_required, 'post_event_reviewed_at', r.post_event_reviewed_at,
      'policy_version', r.policy_version,
      'actor', jsonb_build_object('id', r.requester_id, 'name', (SELECT full_name FROM users_profile WHERE user_id = r.requester_id)),
      'patient_ref', r.patient_id, 'hospital', (SELECT name FROM hospitals WHERE id = r.hospital_id),
      'records_accessed', (SELECT COALESCE(jsonb_agg(jsonb_build_object('record_id', al.record_id, 'title', mr.title, 'at', al.created_at)
          ORDER BY al.created_at), '[]'::jsonb) FROM access_logs al JOIN medical_records mr ON mr.id = al.record_id
          WHERE al.accessor_id = r.requester_id AND al.patient_id = r.patient_id AND al.access_type = 'emergency'
            AND al.created_at >= r.approved_at AND al.created_at <= COALESCE(r.closed_at, r.expires_at, now())),
      'timeline', (SELECT COALESCE(jsonb_agg(jsonb_build_object('event', a.event_type, 'outcome', a.outcome, 'detail', a.detail,
          'at', a.created_at) ORDER BY a.created_at), '[]'::jsonb) FROM emergency_access_audit a WHERE a.emergency_request_id = r.id),
      'reviews', (SELECT COALESCE(jsonb_agg(jsonb_build_object('status', v.status, 'finding', v.finding, 'follow_up', v.follow_up,
          'reviewer', (SELECT full_name FROM users_profile WHERE user_id = v.reviewer_id), 'at', v.created_at) ORDER BY v.created_at), '[]'::jsonb)
          FROM emergency_reviews v WHERE v.emergency_request_id = r.id),
      'may_review', emergency_reviewer_may_review(v_uid, r)) AS item
    FROM emergency_requests r
    WHERE r.policy_version IN ('break-glass-v1', 'break-glass-v2')
      AND (EXISTS (SELECT 1 FROM users_profile WHERE user_id = v_uid AND role = 'admin')
           OR EXISTS (SELECT 1 FROM hospital_staff hs WHERE hs.user_id = v_uid AND hs.hospital_id = r.hospital_id))
  ) s), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION rpc_emergency_review_add(p_request_id UUID, p_status TEXT, p_finding TEXT, p_follow_up TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid UUID := auth.uid(); v_req emergency_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized: authenticated reviewer session required'; END IF;
  SELECT * INTO v_req FROM emergency_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.policy_version NOT IN ('break-glass-v1', 'break-glass-v2') THEN RAISE EXCEPTION 'Invalid: unknown emergency request'; END IF;
  IF NOT emergency_reviewer_may_review(v_uid, v_req) THEN RAISE EXCEPTION 'Forbidden: not an eligible reviewer for this request'; END IF;
  IF p_status NOT IN ('reviewed', 'follow_up_required', 'flagged_for_investigation') THEN RAISE EXCEPTION 'Invalid: unknown review status'; END IF;
  IF p_finding IS NULL OR char_length(trim(p_finding)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Invalid: a finding of 10-1000 characters is required'; END IF;
  IF p_status = 'follow_up_required' AND (p_follow_up IS NULL OR char_length(trim(p_follow_up)) < 5) THEN
    RAISE EXCEPTION 'Invalid: follow-up details are required';
  END IF;
  INSERT INTO emergency_reviews (emergency_request_id, reviewer_id, status, finding, follow_up)
  VALUES (p_request_id, v_uid, p_status, trim(p_finding), NULLIF(trim(coalesce(p_follow_up, '')), ''));
  IF p_status = 'reviewed' THEN
    UPDATE emergency_requests SET post_event_reviewed_by = v_uid, post_event_reviewed_at = now(), updated_at = now() WHERE id = p_request_id;
  END IF;
  PERFORM emergency_audit('review_recorded', v_uid, v_req.patient_id, v_req.id, v_req.reason_code, v_req.allowed_record_types, 'info',
    'Post-event review recorded: ' || p_status);
  RETURN jsonb_build_object('status', 'recorded');
END;
$$;

-- 7. Grants -----------------------------------------------------------------------------------------------------
DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'emergency_actor_pathway_allowed(uuid, text)', 'emergency_append_only_guard()', 'emergency_require_admin()',
    'emergency_admin_may_manage(uuid, uuid)', 'rpc_admin_list_emergency_personnel()',
    'rpc_admin_grant_emergency_permission(uuid, uuid, boolean, boolean, text)', 'rpc_admin_revoke_emergency_permission(uuid, text)',
    'rpc_otp_create_challenge(uuid, uuid, text, uuid, uuid, text)', 'rpc_otp_verify(uuid, uuid, text, uuid, text, text)',
    'rpc_otp_consume_receipt(uuid, text, text, uuid, uuid, text)',
    'rpc_emergency_v3_create_request(uuid, uuid, uuid, text, text, record_type[], text, text)',
    'rpc_emergency_v3_authorize(uuid, uuid, boolean, text, text, integer)', 'emergency_v3_grant_denial(uuid, emergency_requests, boolean)',
    'rpc_emergency_v3_list_records(uuid, uuid, boolean)', 'rpc_emergency_v3_access_record(uuid, uuid, uuid, boolean)',
    'rpc_emergency_v3_record_delivery(uuid, uuid, boolean, text)', 'rpc_emergency_v3_expire_sweep(integer)',
    'emergency_reviewer_may_review(uuid, emergency_requests)', 'rpc_emergency_review_list()', 'rpc_emergency_review_add(uuid, text, text, text)']
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
-- Authenticated entry points (identity from auth.uid(); role checks inside):
GRANT EXECUTE ON FUNCTION rpc_admin_list_emergency_personnel() TO authenticated;
GRANT EXECUTE ON FUNCTION rpc_admin_grant_emergency_permission(uuid, uuid, boolean, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION rpc_admin_revoke_emergency_permission(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION rpc_emergency_review_list() TO authenticated;
GRANT EXECUTE ON FUNCTION rpc_emergency_review_add(uuid, text, text, text) TO authenticated;
-- Server-only entry points (service_role; actor id from the verified session):
GRANT EXECUTE ON FUNCTION rpc_otp_create_challenge(uuid, uuid, text, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_otp_verify(uuid, uuid, text, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_otp_consume_receipt(uuid, text, text, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_create_request(uuid, uuid, uuid, text, text, record_type[], text, text) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_authorize(uuid, uuid, boolean, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_list_records(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_access_record(uuid, uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_record_delivery(uuid, uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION rpc_emergency_v3_expire_sweep(integer) TO service_role;
-- v2 request/authorize/access are superseded by v3 (pathway permissions); no caller may use the old policy path.
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_create_request(UUID, UUID, TEXT, TEXT, record_type[], TEXT, TEXT, BOOLEAN) FROM service_role;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_authorize(UUID, UUID, BOOLEAN, INTEGER) FROM service_role;
REVOKE EXECUTE ON FUNCTION rpc_emergency_v2_access_record(UUID, UUID, UUID, BOOLEAN) FROM service_role;
