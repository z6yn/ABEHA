-- ============================================================
-- ABEHA — Migration 010: emergency dual-pathway foundation (Phase 7M.2)
-- DRAFT for review. Drafting authorized by OD-30-3 (blueprint Update 32), drafting only.
-- NOT dry-run (§9.4), NOT approved (G-3), NOT applied (G-4). Synthetic academic prototype only.
--
-- Source of truth: docs/PHASE_7M_2_MIGRATION_BLUEPRINT.md (§2.1–§2.7, §3, §4, §5, §6) and
-- docs/PHASE_7M_REPRESENTATIVE_AUTHORIZATION_ARCHITECTURE.md (§5.1, §7.5, §8, §8.1).
--
-- Safety rules (blueprint §3): forward-only (001–009 not edited); additive; no data backfill; no weakening;
-- no client grants on any new object; every new CHECK on emergency_requests is scoped to
-- policy_version = 'dual-pathway-v1' except ck_new_pathway_policy (and the format-only ck_scope_digest_hex);
-- new append-only tables reuse emergency_append_only_guard(); existing emergency functions untouched except F1
-- (has_active_emergency_access, allowlist narrowing); single transaction (supplied by the apply procedure, as for
-- 007–009, which contain no top-level BEGIN/COMMIT); no permissive re-grant.
--
-- No feature is enabled by this migration. ENABLE_EMERGENCY_ACCESS stays false. No RPC is created.
--
-- Sections (dependency order, blueprint §6; see the deviation note on section 3):
--   0. Guards
--   1. hospital_capabilities, patient_representatives (FK targets)
--   2. emergency_requests columns
--   3. Pure IMMUTABLE helpers (needed by CHECK / BEFORE INSERT trigger evaluation)
--   4. emergency_requests: replaced CHECKs, new CHECKs, indexes, triggers
--   5. Tables referencing emergency_requests / representatives; deferred attestation trigger
--   6. Preferences and Emergency Summary provenance
--   7. ALTERs on OTP, permission, permission-event, review and audit tables
--   8. Append-only triggers
--   9. RLS, REVOKE, GRANT on every new table and view
--  10. Logic functions (preference version, validator), bind triggers, function privileges
--  11. F1 replacement with in-migration attribute / ACL guard
--  12. Post-condition assertions
-- ============================================================

-- 0. Guards -----------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
     AND EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '010') THEN
    RAISE EXCEPTION 'mig010 guard: migration 010 is already recorded in schema_migrations';
  END IF;
  IF to_regclass('public.emergency_requests') IS NULL
     OR to_regclass('public.emergency_actor_permissions') IS NULL
     OR to_regclass('public.emergency_permission_events') IS NULL
     OR to_regclass('public.emergency_access_audit') IS NULL
     OR to_regclass('public.emergency_otp_challenges') IS NULL
     OR to_regclass('public.emergency_otp_receipts') IS NULL
     OR to_regclass('public.emergency_reviews') IS NULL
     OR to_regprocedure('public.emergency_append_only_guard()') IS NULL
     OR to_regprocedure('public.has_active_emergency_access(uuid, record_type)') IS NULL THEN
    RAISE EXCEPTION 'mig010 guard: a required 001–009 object is missing';
  END IF;
  IF to_regclass('public.emergency_request_decisions') IS NOT NULL
     OR to_regclass('public.patient_representatives') IS NOT NULL THEN
    RAISE EXCEPTION 'mig010 guard: a 010 object already exists';
  END IF;
  -- §1.4 item 9 stop-gate (fail closed): only the verified legacy policy versions may exist before 010.
  IF EXISTS (SELECT 1 FROM public.emergency_requests
             WHERE policy_version IS NOT NULL AND policy_version NOT IN ('break-glass-v1', 'break-glass-v2')) THEN
    RAISE EXCEPTION 'mig010 guard: emergency_requests contains a policy_version outside {NULL, break-glass-v1, break-glass-v2}';
  END IF;
  -- Replaced constraints must exist under their verified live names.
  IF (SELECT count(*) FROM pg_constraint WHERE conname IN (
        'emergency_requests_pathway_check', 'emergency_requests_identity_basis_check',
        'emergency_permission_events_action_check', 'emergency_otp_receipts_consumed_purpose_check',
        'emergency_access_audit_event_type_check')) <> 5 THEN
    RAISE EXCEPTION 'mig010 guard: a constraint to be replaced is missing or duplicated';
  END IF;
END $$;

-- F1 pre-replacement snapshot (taken in the same transaction; compared in section 11).
DROP TABLE IF EXISTS pg_temp.mig010_f1_before;
CREATE TEMP TABLE mig010_f1_before AS
SELECT p.oid,
       pg_get_function_identity_arguments(p.oid) AS identity_args,
       p.prorettype, p.prolang, p.prosecdef, p.provolatile, p.proconfig, p.proowner,
       p.proacl::text AS acl_text,
       (SELECT coalesce(array_agg(format('%s:%s:%s:%s', a.grantor, a.grantee, a.privilege_type, a.is_grantable)
                                  ORDER BY a.grantor, a.grantee, a.privilege_type), '{}')
          FROM aclexplode(p.proacl) a) AS acl_rows,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS x_anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS x_authenticated,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS x_service_role,
       has_function_privilege('postgres', p.oid, 'EXECUTE') AS x_postgres
FROM pg_proc p
WHERE p.oid = 'public.has_active_emergency_access(uuid, record_type)'::regprocedure;

-- 1. Capability and representative tables (FK targets) -----------------------------------------
CREATE TABLE hospital_capabilities (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES auth.users(id),
  hospital_id             UUID NOT NULL REFERENCES hospitals(id),
  capability              TEXT NOT NULL CHECK (capability IN ('credentialing_officer', 'clinical_reviewer')),
  status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  approved_by_process_ref TEXT NOT NULL,
  evidence_ref            TEXT,
  approved_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_hospital_capabilities_active
  ON hospital_capabilities (user_id, hospital_id, capability) WHERE status = 'active';

CREATE TABLE patient_representatives (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id            UUID NOT NULL REFERENCES patients(id),
  user_id               UUID REFERENCES auth.users(id),
  display_name          TEXT NOT NULL,
  category              TEXT NOT NULL CHECK (category IN ('family_member', 'trusted_person')),
  relationship          TEXT,
  contact_ciphertext    TEXT,
  contact_lookup_digest TEXT CHECK (contact_lookup_digest IS NULL OR contact_lookup_digest ~ '^[0-9a-f]{64}$'),
  contact_masked        TEXT,
  contact_key_version   INTEGER,
  lookup_key_version    INTEGER,
  priority              INTEGER NOT NULL CHECK (priority >= 1),
  status                TEXT NOT NULL DEFAULT 'pending_contact_verification' CHECK (status IN (
                          'pending_contact_verification', 'pending_representative_acknowledgement',
                          'pending_patient_confirmation', 'active', 'revoked', 'expired', 'suspended')),
  authority_status      TEXT NOT NULL DEFAULT 'verification_required' CHECK (authority_status IN (
                          'not_required_by_policy', 'verification_required', 'verified', 'rejected')),
  authority_basis       TEXT,
  scope_categories      record_type[],
  statement_version     TEXT,
  verified_at           TIMESTAMPTZ,
  acknowledged_at       TIMESTAMPTZ,
  confirmed_at          TIMESTAMPTZ,
  valid_until           TIMESTAMPTZ,
  revoked_at            TIMESTAMPTZ,
  revoke_reason         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_patient_representatives_active_priority
  ON patient_representatives (patient_id, priority) WHERE status = 'active';

-- 2. emergency_requests: new columns (no free text; F2 Option B; RV-2) -------------------------
ALTER TABLE emergency_requests
  ADD COLUMN emergency_summary_scope BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN capacity_status TEXT,
  ADD COLUMN requested_duration_minutes INTEGER,
  ADD COLUMN first_granted_at TIMESTAMPTZ,
  ADD COLUMN hard_end_at TIMESTAMPTZ,
  ADD COLUMN renewal_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN authorized_by_kind TEXT,
  ADD COLUMN authorized_by_ref UUID,
  ADD COLUMN related_request_id UUID REFERENCES emergency_requests(id),
  ADD COLUMN scope_digest TEXT,
  ADD COLUMN preference_snapshot_version INTEGER,
  ADD COLUMN incapacity_attested BOOLEAN,
  ADD COLUMN identity_second_clinician UUID REFERENCES auth.users(id),
  ADD COLUMN current_representative_id UUID REFERENCES patient_representatives(id),
  ADD COLUMN first_contacted_at TIMESTAMPTZ,
  ADD COLUMN response_deadline_at TIMESTAMPTZ,
  ADD COLUMN idempotency_key TEXT;

-- 3. Pure IMMUTABLE helpers (§2.6). Created here, before section 4, because a CHECK and a BEFORE INSERT
--    trigger reference them. They read no table. Privileges per §2.6d-2g are set in section 10.
CREATE FUNCTION emergency_record_types_distinct(p_types record_type[])
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT p_types IS NULL
      OR cardinality(p_types) = (SELECT count(DISTINCT t) FROM unnest(p_types) AS t);
$$;

CREATE FUNCTION emergency_scope_digest(
  p_policy_version TEXT,
  p_pathway TEXT,
  p_patient UUID,
  p_clinician UUID,
  p_hospital UUID,
  p_summary BOOLEAN,
  p_categories record_type[],
  p_duration INTEGER,
  p_pref_version INTEGER
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object(
           'v', 1,
           'policy_version', p_policy_version,
           'pathway', p_pathway,
           'patient_id', p_patient::text,
           'clinician_id', p_clinician::text,
           'hospital_id', p_hospital::text,
           'emergency_summary_scope', p_summary,
           'categories', coalesce((SELECT jsonb_agg(c ORDER BY c COLLATE "C")
                                     FROM (SELECT DISTINCT t::text AS c FROM unnest(p_categories) AS t) AS d),
                                  '[]'::jsonb),
           'duration_minutes', p_duration,
           'preference_snapshot_version', p_pref_version
         )::text, 'UTF8')), 'hex');
$$;

-- 4. emergency_requests: replaced CHECKs (verified live names) ---------------------------------
ALTER TABLE emergency_requests DROP CONSTRAINT emergency_requests_pathway_check,
  ADD CONSTRAINT emergency_requests_pathway_check CHECK (pathway IS NULL OR pathway IN
    ('contact_verification', 'break_glass', 'standard_otp', 'critical_break_glass'));
ALTER TABLE emergency_requests DROP CONSTRAINT emergency_requests_identity_basis_check,
  ADD CONSTRAINT emergency_requests_identity_basis_check CHECK (identity_basis IS NULL OR identity_basis IN
    ('exact_simulated_abha_match', 'manual_two_clinician'));

-- New NULL-safe CHECKs. Exact text from design §8.1 / blueprint §2.3, §2.5 where the blueprint gives it.
ALTER TABLE emergency_requests
  ADD CONSTRAINT ck_dp1_pathway CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (pathway IS NOT NULL AND pathway IN ('standard_otp', 'critical_break_glass'))
  ),
  ADD CONSTRAINT ck_new_pathway_policy CHECK (
    pathway IS NULL
    OR pathway NOT IN ('standard_otp', 'critical_break_glass')
    OR policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
  ),
  ADD CONSTRAINT ck_dp1_categories CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (allowed_record_types IS NOT NULL AND cardinality(allowed_record_types) BETWEEN 0 AND 3)
  ),
  ADD CONSTRAINT ck_dp1_breakglass_summary CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR pathway IS DISTINCT FROM 'critical_break_glass'
    OR emergency_summary_scope IS TRUE
  ),
  ADD CONSTRAINT ck_dp1_standard_nonempty CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR pathway IS DISTINCT FROM 'standard_otp'
    OR emergency_summary_scope IS TRUE
    OR (allowed_record_types IS NOT NULL AND cardinality(allowed_record_types) >= 1)
  ),
  ADD CONSTRAINT ck_manual_identity_complete CHECK (
    identity_basis IS DISTINCT FROM 'manual_two_clinician'
    OR (policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
        AND identity_confirmed_by IS NOT NULL
        AND identity_second_clinician IS NOT NULL
        AND identity_second_clinician <> identity_confirmed_by
        AND identity_confirmed_at IS NOT NULL)
  ),
  ADD CONSTRAINT ck_dp1_capacity CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (pathway = 'standard_otp' AND capacity_status IS NOT NULL
        AND capacity_status IN ('has_capacity', 'lacks_capacity', 'uncertain'))
    OR (pathway = 'critical_break_glass' AND capacity_status IS NOT DISTINCT FROM 'lacks_capacity')
  ),
  ADD CONSTRAINT ck_dp1_duration CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (pathway = 'standard_otp' AND requested_duration_minutes IS NOT NULL
        AND requested_duration_minutes BETWEEN 1 AND 120)
    OR (pathway = 'critical_break_glass' AND requested_duration_minutes IS NOT NULL
        AND requested_duration_minutes BETWEEN 15 AND 60)
  ),
  ADD CONSTRAINT ck_dp1_renewals CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (renewal_count BETWEEN 0 AND 3
        AND (pathway IS DISTINCT FROM 'standard_otp' OR renewal_count = 0))
  ),
  ADD CONSTRAINT ck_dp1_hard_end CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR pathway IS DISTINCT FROM 'critical_break_glass'
    OR first_granted_at IS NULL
    OR hard_end_at IS NOT DISTINCT FROM first_granted_at + interval '240 minutes'
  ),
  ADD CONSTRAINT ck_dp1_breakglass_attest CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR pathway IS DISTINCT FROM 'critical_break_glass'
    OR incapacity_attested IS TRUE
  ),
  ADD CONSTRAINT ck_dp1_deadline CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR response_deadline_at IS NULL
    OR (first_contacted_at IS NOT NULL AND response_deadline_at = first_contacted_at + interval '10 minutes')
  ),
  ADD CONSTRAINT ck_dp1_authorized_by CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (authorized_by_kind IS NULL AND authorized_by_ref IS NULL AND status <> 'active')
    OR (pathway = 'standard_otp' AND authorized_by_kind IS NOT NULL
        AND authorized_by_kind IN ('patient', 'representative') AND authorized_by_ref IS NOT NULL)
    OR (pathway = 'critical_break_glass' AND authorized_by_kind IS NOT DISTINCT FROM 'clinician_authorization'
        AND authorized_by_ref IS NOT NULL)
  ),
  ADD CONSTRAINT ck_scope_digest_hex CHECK (scope_digest IS NULL OR scope_digest ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT ck_dp1_scope_complete CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (scope_digest IS NOT NULL AND requested_duration_minutes IS NOT NULL AND preference_snapshot_version IS NOT NULL)
  ),
  ADD CONSTRAINT ck_dp1_categories_distinct CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR emergency_record_types_distinct(allowed_record_types) IS TRUE
  ),
  ADD CONSTRAINT ck_dp1_reason_placeholder CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (    reason_code IS NOT NULL
        AND reason_code IN ('unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma',
                            'altered_mental_status', 'unable_to_communicate')
        AND reason IS NOT NULL
        AND reason = 'reason_code:' || reason_code)
  ),
  ADD CONSTRAINT ck_dp1_identity CHECK (
    policy_version IS DISTINCT FROM 'dual-pathway-v1'
    OR (identity_basis IS NOT NULL
        AND identity_confirmed_by IS NOT NULL
        AND identity_confirmed_at IS NOT NULL
        AND (   (identity_basis = 'exact_simulated_abha_match' AND identity_second_clinician IS NULL)
             OR (identity_basis = 'manual_two_clinician'
                 AND identity_second_clinician IS NOT NULL
                 AND identity_second_clinician <> identity_confirmed_by)))
  );

CREATE UNIQUE INDEX ux_emergency_requests_idem ON emergency_requests (requester_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_emergency_requests_rep_deadline ON emergency_requests (response_deadline_at)
  WHERE status = 'pending' AND pathway = 'standard_otp';

-- Immutability (§2.5, rules evaluated in the order IM-A, IM-B, IM-D, IM-C, IM-E). No role exception.
CREATE FUNCTION emergency_requests_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_field TEXT;
BEGIN
  v_field := CASE
    -- IM-A (all rows)
    WHEN NEW.policy_version IS DISTINCT FROM OLD.policy_version THEN 'policy_version'
    -- IM-B (all rows)
    WHEN NEW.pathway IS DISTINCT FROM OLD.pathway THEN 'pathway'
    -- IM-D (all rows): scope-defining fields
    WHEN NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN 'patient_id'
    WHEN NEW.requester_id IS DISTINCT FROM OLD.requester_id THEN 'requester_id'
    WHEN NEW.hospital_id IS DISTINCT FROM OLD.hospital_id THEN 'hospital_id'
    WHEN NEW.allowed_record_types IS DISTINCT FROM OLD.allowed_record_types THEN 'allowed_record_types'
    WHEN NEW.emergency_summary_scope IS DISTINCT FROM OLD.emergency_summary_scope THEN 'emergency_summary_scope'
    WHEN NEW.requested_duration_minutes IS DISTINCT FROM OLD.requested_duration_minutes THEN 'requested_duration_minutes'
    WHEN NEW.preference_snapshot_version IS DISTINCT FROM OLD.preference_snapshot_version THEN 'preference_snapshot_version'
    WHEN NEW.scope_digest IS DISTINCT FROM OLD.scope_digest THEN 'scope_digest'
    ELSE NULL
  END;

  -- IM-C (rows with OLD.policy_version = 'dual-pathway-v1')
  IF v_field IS NULL AND OLD.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1' THEN
    v_field := CASE
      WHEN NEW.reason_code IS DISTINCT FROM OLD.reason_code THEN 'reason_code'
      WHEN NEW.reason IS DISTINCT FROM OLD.reason THEN 'reason'
      WHEN NEW.incapacity_attested IS DISTINCT FROM OLD.incapacity_attested THEN 'incapacity_attested'
      ELSE NULL
    END;
  END IF;

  -- IM-E (v1 rows, or rows whose identity confirmation is complete)
  IF v_field IS NULL AND (OLD.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
                          OR OLD.identity_confirmed_at IS NOT NULL) THEN
    v_field := CASE
      WHEN NEW.identity_basis IS DISTINCT FROM OLD.identity_basis THEN 'identity_basis'
      WHEN NEW.identity_confirmed_by IS DISTINCT FROM OLD.identity_confirmed_by THEN 'identity_confirmed_by'
      WHEN NEW.identity_confirmed_at IS DISTINCT FROM OLD.identity_confirmed_at THEN 'identity_confirmed_at'
      WHEN NEW.identity_second_clinician IS DISTINCT FROM OLD.identity_second_clinician THEN 'identity_second_clinician'
      ELSE NULL
    END;
  END IF;

  IF v_field IS NOT NULL THEN
    RAISE EXCEPTION 'emergency_requests.% is immutable', v_field
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_emergency_requests_immutable_fields
  BEFORE UPDATE ON emergency_requests
  FOR EACH ROW EXECUTE FUNCTION emergency_requests_immutable_fields();

-- Scope digest at insert (§2.6): computed only by the database; a supplied mismatching digest is rejected.
CREATE FUNCTION emergency_dp1_scope_digest_set()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_digest TEXT;
BEGIN
  IF NEW.policy_version IS DISTINCT FROM 'dual-pathway-v1' THEN
    RETURN NEW;
  END IF;
  v_digest := emergency_scope_digest(NEW.policy_version, NEW.pathway, NEW.patient_id, NEW.requester_id,
                                     NEW.hospital_id, NEW.emergency_summary_scope, NEW.allowed_record_types,
                                     NEW.requested_duration_minutes, NEW.preference_snapshot_version);
  IF NEW.scope_digest IS NULL THEN
    NEW.scope_digest := v_digest;  -- NULL when an input is NULL (STRICT); ck_dp1_scope_complete then rejects
  ELSIF v_digest IS NULL OR NEW.scope_digest <> v_digest THEN
    RAISE EXCEPTION 'emergency_requests.scope_digest does not match the computed scope digest'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_dp1_scope_digest_set
  BEFORE INSERT ON emergency_requests
  FOR EACH ROW EXECUTE FUNCTION emergency_dp1_scope_digest_set();

-- 5. Tables referencing emergency_requests / representatives ----------------------------------
-- F2 Option B: restricted narrative and identity evidence (svc-only; append-only).
CREATE TABLE emergency_request_attestations (
  request_id                 UUID PRIMARY KEY REFERENCES emergency_requests(id),
  immediate_need             TEXT CHECK (immediate_need IS NULL OR char_length(immediate_need) BETWEEN 10 AND 500),
  delay_impracticable_reason TEXT CHECK (delay_impracticable_reason IS NULL
                                         OR char_length(delay_impracticable_reason) BETWEEN 10 AND 500),
  clinical_justification     TEXT CHECK (clinical_justification IS NULL
                                         OR char_length(clinical_justification) BETWEEN 30 AND 1000),
  identity_resolution_ref    TEXT CHECK (identity_resolution_ref IS NULL
                                         OR char_length(identity_resolution_ref) BETWEEN 5 AND 300),
  recorded_by                UUID NOT NULL REFERENCES auth.users(id),
  recorded_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE FUNCTION emergency_attestation_insert_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_policy TEXT;
  v_requester UUID;
BEGIN
  SELECT er.policy_version, er.requester_id INTO v_policy, v_requester
  FROM emergency_requests er WHERE er.id = NEW.request_id
  FOR SHARE;
  IF NOT FOUND OR v_policy IS DISTINCT FROM 'dual-pathway-v1' THEN
    RAISE EXCEPTION 'attestation allowed only for a dual-pathway-v1 request' USING ERRCODE = '23514';
  END IF;
  IF NEW.recorded_by IS NULL OR NEW.recorded_by IS DISTINCT FROM v_requester THEN
    RAISE EXCEPTION 'attestation recorded_by must equal the request requester_id' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_emergency_request_attestations_insert_check
  BEFORE INSERT ON emergency_request_attestations
  FOR EACH ROW EXECUTE FUNCTION emergency_attestation_insert_check();

-- Pathway A consent decisions only (patient or representative). Bind trigger in section 10.
CREATE TABLE emergency_request_decisions (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id                  UUID NOT NULL REFERENCES emergency_requests(id),
  decided_by_kind             TEXT NOT NULL CHECK (decided_by_kind IN ('patient', 'representative')),
  decided_by_ref              UUID NOT NULL,
  decision                    TEXT NOT NULL CHECK (decision IN ('approved', 'declined')),
  scope_digest                TEXT NOT NULL CHECK (scope_digest ~ '^[0-9a-f]{64}$'),
  preference_snapshot_version INTEGER NOT NULL,
  policy_version              TEXT NOT NULL,
  verification_ref            TEXT,
  at                          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_emergency_request_decisions_one_approval
  ON emergency_request_decisions (request_id) WHERE decision = 'approved';

-- Pathway B clinician authorization (never consent). Bind trigger in section 10.
CREATE TABLE emergency_breakglass_authorizations (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id                  UUID NOT NULL UNIQUE REFERENCES emergency_requests(id),
  clinician_id                UUID NOT NULL REFERENCES auth.users(id),
  hospital_id                 UUID NOT NULL REFERENCES hospitals(id),
  permission_snapshot         JSONB NOT NULL,
  authorization_basis         TEXT NOT NULL CHECK (authorization_basis IN ('credentialed_clinician_critical_break_glass')),
  scope_digest                TEXT NOT NULL CHECK (scope_digest ~ '^[0-9a-f]{64}$'),
  preference_snapshot_version INTEGER NOT NULL,
  attestation_present         BOOLEAN NOT NULL CHECK (attestation_present IS TRUE),
  authorized_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE emergency_grant_renewals (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id                  UUID NOT NULL REFERENCES emergency_requests(id),
  renewal_no                  INTEGER NOT NULL CHECK (renewal_no BETWEEN 1 AND 3),
  justification               TEXT NOT NULL,
  requested_minutes           INTEGER NOT NULL CHECK (requested_minutes BETWEEN 15 AND 60),
  granted_minutes             INTEGER NOT NULL CHECK (granted_minutes BETWEEN 15 AND 60),
  prev_expires_at             TIMESTAMPTZ NOT NULL,
  new_expires_at              TIMESTAMPTZ NOT NULL,
  actor_id                    UUID NOT NULL REFERENCES auth.users(id),
  scope_digest                TEXT NOT NULL CHECK (scope_digest ~ '^[0-9a-f]{64}$'),
  preference_snapshot_version INTEGER NOT NULL,
  at                          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ux_emergency_grant_renewals_no UNIQUE (request_id, renewal_no)
);

CREATE TABLE emergency_review_assignments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        UUID NOT NULL UNIQUE REFERENCES emergency_requests(id),
  hospital_id       UUID NOT NULL REFERENCES hospitals(id),
  assigned_reviewer UUID REFERENCES auth.users(id),
  status            TEXT NOT NULL DEFAULT 'pending_assignment'
                    CHECK (status IN ('pending_assignment', 'assigned', 'in_review', 'completed')),
  due_at            TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_review_assignment_reviewer CHECK ((assigned_reviewer IS NULL) = (status = 'pending_assignment'))
);

CREATE TABLE emergency_review_escalations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES emergency_review_assignments(id),
  kind          TEXT NOT NULL CHECK (kind IN ('unassigned_at_activation', 'overdue_unassigned', 'overdue_review')),
  at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Notice metadata only: no contact or content column.
CREATE TABLE emergency_representative_notices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        UUID NOT NULL REFERENCES emergency_requests(id),
  representative_id UUID NOT NULL REFERENCES patient_representatives(id),
  notice_key        TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued', 'sent_simulated', 'failed', 'failed_final', 'suppressed')),
  attempts          INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at   TIMESTAMPTZ,
  suppressed_reason TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- kind list: DRAFT values (blueprint gives "list incl. Q7 alerts" and identity_doubt, §2.7) — needs G-3 review.
CREATE TABLE emergency_investigation_flags (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES emergency_requests(id),
  flagged_by UUID NOT NULL REFERENCES auth.users(id),
  kind       TEXT NOT NULL CHECK (kind IN (
               'identity_doubt',
               'clinician_activation_rate',
               'patient_activation_rate',
               'breakglass_after_declined_standard',
               'admin_investigation')),
  note       TEXT CHECK (note IS NULL OR char_length(note) <= 300),
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE representative_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  representative_id UUID NOT NULL REFERENCES patient_representatives(id),
  patient_id        UUID NOT NULL REFERENCES patients(id),
  event             TEXT NOT NULL CHECK (event IN (
                      'nominated', 'verified', 'acknowledged', 'confirmed', 'reordered',
                      'replaced', 'revoked', 'expired', 'suspended')),
  policy_version    TEXT NOT NULL,
  statement_version TEXT NOT NULL,
  actor_ref         TEXT,
  at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- action list: DRAFT values matching hospital_capabilities.status transitions — needs G-3 review.
CREATE TABLE hospital_capability_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_id   UUID NOT NULL REFERENCES hospital_capabilities(id),
  action          TEXT NOT NULL CHECK (action IN ('grant', 'revoke')),
  executed_by_ref TEXT NOT NULL,
  approved_by_ref TEXT NOT NULL,
  reason          TEXT,
  at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_capability_event_two_person CHECK (approved_by_ref <> executed_by_ref)
);

-- Attestation completeness at COMMIT (§2.3).
CREATE FUNCTION emergency_dp1_attestation_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Early return: rows subject to neither requirement never touch the attestation table. This keeps the
  -- commit-time check from depending on the committing role's privileges for legacy and other non-applicable rows.
  IF NOT (   (NEW.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
              AND NEW.pathway IS NOT DISTINCT FROM 'critical_break_glass')
          OR NEW.identity_basis IS NOT DISTINCT FROM 'manual_two_clinician') THEN
    RETURN NULL;
  END IF;

  IF NEW.policy_version IS NOT DISTINCT FROM 'dual-pathway-v1'
     AND NEW.pathway IS NOT DISTINCT FROM 'critical_break_glass' THEN
    IF NOT EXISTS (
         SELECT 1 FROM emergency_request_attestations a
         WHERE a.request_id = NEW.id
           AND nullif(btrim(a.immediate_need), '') IS NOT NULL
           AND nullif(btrim(a.delay_impracticable_reason), '') IS NOT NULL
           AND nullif(btrim(a.clinical_justification), '') IS NOT NULL) THEN
      RAISE EXCEPTION 'dual-pathway-v1 critical_break_glass request % has no complete attestation', NEW.id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.identity_basis IS NOT DISTINCT FROM 'manual_two_clinician' THEN
    IF NOT EXISTS (
         SELECT 1 FROM emergency_request_attestations a
         WHERE a.request_id = NEW.id
           AND nullif(btrim(a.identity_resolution_ref), '') IS NOT NULL) THEN
      RAISE EXCEPTION 'manual_two_clinician request % has no identity_resolution_ref attestation', NEW.id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER trg_dp1_attestation_complete
  AFTER INSERT OR UPDATE OF pathway, identity_basis, policy_version ON emergency_requests
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION emergency_dp1_attestation_check();

-- 6. Preferences and Emergency Summary provenance ---------------------------------------------
CREATE TABLE patient_emergency_preference_versions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id              UUID NOT NULL REFERENCES patients(id),
  version                 INTEGER NOT NULL CHECK (version >= 1),
  excluded_summary_items  TEXT[] NOT NULL DEFAULT '{}'
                          CHECK (excluded_summary_items <@ ARRAY['allergy', 'current_medication',
                                                                 'important_condition', 'blood_type']::text[]),
  excluded_categories     record_type[] NOT NULL DEFAULT '{}',
  notification_preference TEXT,
  directive_ref           TEXT,
  minor_or_guardianship   BOOLEAN NOT NULL DEFAULT false,
  created_by_ref          TEXT,
  at                      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ux_patient_emergency_preference_versions UNIQUE (patient_id, version)
);

CREATE TABLE patient_emergency_preferences (
  patient_id      UUID PRIMARY KEY REFERENCES patients(id),
  current_version INTEGER NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_patient_emergency_preferences_version FOREIGN KEY (patient_id, current_version)
    REFERENCES patient_emergency_preference_versions (patient_id, version)
);

CREATE TABLE patient_emergency_summary_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id          UUID NOT NULL REFERENCES patients(id),
  item_kind           TEXT NOT NULL CHECK (item_kind IN ('allergy', 'current_medication', 'important_condition', 'blood_type')),
  value_text          TEXT NOT NULL,
  source_kind         TEXT NOT NULL CHECK (source_kind IN ('patient_reported', 'clinician_recorded', 'record_extracted')),
  source_record_id    UUID REFERENCES medical_records(id),
  source_date         DATE NOT NULL,
  recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by         UUID NOT NULL REFERENCES auth.users(id),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'clinician_verified')),
  verified_by         UUID REFERENCES auth.users(id),
  verified_at         TIMESTAMPTZ,
  version             INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  supersedes_id       UUID REFERENCES patient_emergency_summary_items(id),
  superseded_at       TIMESTAMPTZ,
  CONSTRAINT ck_summary_item_source CHECK (source_kind <> 'record_extracted' OR source_record_id IS NOT NULL),
  CONSTRAINT ck_summary_item_verified CHECK (
    verification_status <> 'clinician_verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);

-- Current facts: rows not superseded by a later version (the table is append-only, so supersession is a new row).
CREATE VIEW patient_emergency_summary_current WITH (security_invoker = true) AS
SELECT i.*
FROM patient_emergency_summary_items i
WHERE i.superseded_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM patient_emergency_summary_items s WHERE s.supersedes_id = i.id);

-- 7. ALTERs on existing tables ----------------------------------------------------------------
ALTER TABLE emergency_otp_challenges
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'clinician_contact_sim',
  ADD COLUMN representative_id UUID REFERENCES patient_representatives(id),
  ADD COLUMN resend_seq INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT ck_otp_purpose CHECK (purpose IN ('clinician_contact_sim', 'nomination_contact', 'representative_request')),
  ADD CONSTRAINT ck_otp_representative CHECK (purpose = 'clinician_contact_sim' OR representative_id IS NOT NULL),
  ADD CONSTRAINT ck_otp_resend_seq CHECK (resend_seq BETWEEN 0 AND 2);

ALTER TABLE emergency_otp_receipts
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'clinician_contact_sim',
  ADD COLUMN representative_id UUID REFERENCES patient_representatives(id),
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active',
  ADD CONSTRAINT ck_receipt_status CHECK (status IN ('active', 'consumed', 'expired', 'superseded'));
ALTER TABLE emergency_otp_receipts DROP CONSTRAINT emergency_otp_receipts_consumed_purpose_check,
  ADD CONSTRAINT emergency_otp_receipts_consumed_purpose_check CHECK (consumed_purpose IS NULL OR consumed_purpose IN
    ('authorize_contact_pathway', 'synthetic_simulation', 'representative_decision'));
CREATE UNIQUE INDEX ux_emergency_otp_receipts_rep_decision_active ON emergency_otp_receipts (emergency_request_id)
  WHERE purpose = 'representative_decision' AND status = 'active';

ALTER TABLE emergency_actor_permissions
  ADD COLUMN allow_standard BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN valid_from TIMESTAMPTZ,
  ADD COLUMN valid_until TIMESTAMPTZ,
  ADD COLUMN evidence_ref TEXT,
  ADD CONSTRAINT ck_perm_status CHECK (status IN ('active', 'suspended', 'revoked')),
  ADD CONSTRAINT ck_perm_validity CHECK (valid_from IS NULL OR valid_until IS NULL OR valid_until > valid_from);

ALTER TABLE emergency_permission_events
  ADD COLUMN actor_capability TEXT,
  ADD COLUMN allow_standard BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE emergency_permission_events DROP CONSTRAINT emergency_permission_events_action_check,
  ADD CONSTRAINT emergency_permission_events_action_check CHECK (action IN ('grant', 'revoke', 'suspend'));

ALTER TABLE emergency_reviews
  ADD COLUMN outcome TEXT,
  ADD CONSTRAINT ck_review_outcome CHECK (outcome IS NULL OR outcome IN ('appropriate', 'inappropriate', 'inconclusive'));

-- The outcome CHECK (success, denied, info) is NOT changed (Update 14).
ALTER TABLE emergency_access_audit
  ADD COLUMN pathway TEXT,
  ADD CONSTRAINT ck_audit_pathway CHECK (pathway IS NULL OR pathway IN
    ('contact_verification', 'break_glass', 'standard_otp', 'critical_break_glass'));
ALTER TABLE emergency_access_audit DROP CONSTRAINT emergency_access_audit_event_type_check,
  ADD CONSTRAINT emergency_access_audit_event_type_check CHECK (event_type IN (
    -- legacy, 008 (12)
    'request_created', 'request_denied', 'contact_otp_challenge_created', 'contact_otp_verified',
    'contact_otp_rejected', 'authorization_granted', 'authorization_denied', 'break_glass_invoked',
    'record_accessed', 'record_access_denied', 'grant_revoked', 'grant_expired',
    -- legacy, 009 (4)
    'grant_records_listed', 'record_delivered', 'record_delivery_failed', 'review_recorded',
    -- notices and representatives (5)
    'notice_enqueue_failed', 'notice_enqueue_retried', 'notice_enqueue_retry_failed',
    'representative_timeout', 'late_decision_rejected',
    -- pathway decisions (5)
    'patient_consent_decided', 'representative_consent_decided', 'clinician_breakglass_authorized',
    'clinician_breakglass_renewed', 'clinician_breakglass_denied',
    -- validator and review (8)
    'preference_version_changed', 'preference_version_unverifiable', 'missing_consent_decision',
    'missing_clinician_authorization', 'cross_pathway_record_present', 'scope_digest_mismatch',
    'review_pending_assignment', 'review_escalated',
    -- v1 read transaction (2)
    'record_authorized_prepared', 'summary_authorized_prepared',
    -- v1 failure follow-up (4)
    'record_read_failed', 'record_read_client_cancelled', 'record_read_storage_timeout', 'record_read_connection_lost',
    -- v1 send-result follow-up (2)
    'response_send_completed', 'response_send_failed'));

-- 8. Append-only triggers (existing guard) -----------------------------------------------------
CREATE TRIGGER trg_emergency_request_attestations_append_only BEFORE UPDATE OR DELETE ON emergency_request_attestations
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_emergency_request_decisions_append_only BEFORE UPDATE OR DELETE ON emergency_request_decisions
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_emergency_breakglass_authorizations_append_only BEFORE UPDATE OR DELETE ON emergency_breakglass_authorizations
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_emergency_grant_renewals_append_only BEFORE UPDATE OR DELETE ON emergency_grant_renewals
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_emergency_review_escalations_append_only BEFORE UPDATE OR DELETE ON emergency_review_escalations
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_emergency_investigation_flags_append_only BEFORE UPDATE OR DELETE ON emergency_investigation_flags
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_representative_events_append_only BEFORE UPDATE OR DELETE ON representative_events
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_hospital_capability_events_append_only BEFORE UPDATE OR DELETE ON hospital_capability_events
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_patient_emergency_preference_versions_append_only BEFORE UPDATE OR DELETE ON patient_emergency_preference_versions
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();
CREATE TRIGGER trg_patient_emergency_summary_items_append_only BEFORE UPDATE OR DELETE ON patient_emergency_summary_items
  FOR EACH ROW EXECUTE FUNCTION emergency_append_only_guard();

-- 9. RLS, REVOKE, GRANT (svc-only; no client policies; F3 explicit REVOKE against default privileges) ----
ALTER TABLE hospital_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospital_capability_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_representatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE representative_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_request_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_request_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_breakglass_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_grant_renewals ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_review_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_review_escalations ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_representative_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_investigation_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_emergency_preference_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_emergency_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_emergency_summary_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON hospital_capabilities, hospital_capability_events, patient_representatives, representative_events,
  emergency_request_attestations, emergency_request_decisions, emergency_breakglass_authorizations,
  emergency_grant_renewals, emergency_review_assignments, emergency_review_escalations,
  emergency_representative_notices, emergency_investigation_flags, patient_emergency_preference_versions,
  patient_emergency_preferences, patient_emergency_summary_items, patient_emergency_summary_current
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON hospital_capabilities, hospital_capability_events, patient_representatives, representative_events,
  emergency_request_attestations, emergency_request_decisions, emergency_breakglass_authorizations,
  emergency_grant_renewals, emergency_review_assignments, emergency_review_escalations,
  emergency_representative_notices, emergency_investigation_flags, patient_emergency_preference_versions,
  patient_emergency_preferences, patient_emergency_summary_items, patient_emergency_summary_current
  TO service_role;

-- 10. Logic functions and bind triggers (§2.6, §2.6a, §2.6b, §2.6c lock order) ------------------
-- Global lock order: 1 patients FOR SHARE; 2 patient_emergency_preferences FOR SHARE; 3 emergency_requests FOR SHARE;
-- 4 emergency_actor_permissions FOR SHARE; 5 decision / authorization / renewal rows: plain reads.
-- The validator is a reader and takes row 3 FOR SHARE. The three bind triggers run inside writer transactions
-- (decision, authorization, renewal, then activation / renewal UPDATE of the request), so they take row 3 FOR UPDATE,
-- the §2.6c writer mode, at the same position in the order (after 1 and 2, before 4). This avoids a FOR SHARE ->
-- FOR UPDATE upgrade on the request row in the same transaction.

-- Current preference version: version, 0 for a verified "none", NULL for unverifiable (fail closed).
CREATE FUNCTION emergency_current_preference_version(p_patient UUID)
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current INTEGER;
BEGIN
  PERFORM 1 FROM patients WHERE id = p_patient FOR SHARE;                                  -- lock order 1
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT pr.current_version INTO v_current
  FROM patient_emergency_preferences pr WHERE pr.patient_id = p_patient FOR SHARE;       -- lock order 2
  IF FOUND THEN
    IF v_current IS NOT NULL AND EXISTS (
         SELECT 1 FROM patient_emergency_preference_versions v
         WHERE v.patient_id = p_patient AND v.version = v_current) THEN
      RETURN v_current;
    END IF;
    RETURN NULL;                                       -- current row points at a missing version: unverifiable
  END IF;
  IF EXISTS (SELECT 1 FROM patient_emergency_preference_versions v WHERE v.patient_id = p_patient) THEN
    RETURN NULL;                                       -- versions without a current row: unverifiable
  END IF;
  RETURN 0;                                            -- verified "no preferences recorded"
END;
$$;

-- Validator (TRUE only when every §2.6 / §2.6a / §2.6b condition holds). Returns boolean only; the calling RPC
-- (7M.5 / 7M.6) determines and audits the specific denial reason.
CREATE FUNCTION emergency_scope_is_valid(p_request_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_patient    UUID;
  v_pref       INTEGER;
  r            emergency_requests%ROWTYPE;
  v_role       user_role;
  p            emergency_actor_permissions%ROWTYPE;
  v_auth_time  TIMESTAMPTZ;
  v_n_approved INTEGER;
  v_n_decision INTEGER;
  v_n_bga      INTEGER;
BEGIN
  SELECT er.patient_id INTO v_patient FROM emergency_requests er WHERE er.id = p_request_id;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  v_pref := emergency_current_preference_version(v_patient);                              -- lock order 1, 2
  SELECT * INTO r FROM emergency_requests er WHERE er.id = p_request_id FOR SHARE;         -- lock order 3

  -- 1a: dual-pathway-v1 only
  IF r.policy_version IS DISTINCT FROM 'dual-pathway-v1' OR r.patient_id IS DISTINCT FROM v_patient THEN
    RETURN FALSE;
  END IF;
  -- 1b: digest recomputed from the current row
  IF r.scope_digest IS NULL OR r.scope_digest IS DISTINCT FROM emergency_scope_digest(
       r.policy_version, r.pathway, r.patient_id, r.requester_id, r.hospital_id, r.emergency_summary_scope,
       r.allowed_record_types, r.requested_duration_minutes, r.preference_snapshot_version) THEN
    RETURN FALSE;
  END IF;
  -- 1c: preference version (§2.6a); NULL = unverifiable, fail closed
  IF v_pref IS NULL OR v_pref IS DISTINCT FROM r.preference_snapshot_version THEN
    RETURN FALSE;
  END IF;

  -- Pathway records (lock order 5: plain reads of append-only rows)
  SELECT count(*) FILTER (WHERE d.decision = 'approved' AND d.decided_by_kind IN ('patient', 'representative')),
         count(*)
    INTO v_n_approved, v_n_decision
  FROM emergency_request_decisions d WHERE d.request_id = r.id;
  SELECT count(*) INTO v_n_bga FROM emergency_breakglass_authorizations b WHERE b.request_id = r.id;

  IF r.pathway = 'standard_otp' THEN
    -- 2d, 2e, 2f
    IF v_n_approved <> 1 OR v_n_bga <> 0 THEN
      RETURN FALSE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM emergency_request_decisions d
                   WHERE d.request_id = r.id AND d.decision = 'approved'
                     AND d.scope_digest = r.scope_digest
                     AND d.preference_snapshot_version = r.preference_snapshot_version) THEN
      RETURN FALSE;
    END IF;
    v_auth_time := r.created_at;
  ELSIF r.pathway = 'critical_break_glass' THEN
    -- 3g, 3h, 3i
    IF v_n_bga <> 1 OR v_n_decision <> 0 THEN
      RETURN FALSE;
    END IF;
    SELECT b.authorized_at INTO v_auth_time
    FROM emergency_breakglass_authorizations b
    WHERE b.request_id = r.id AND b.clinician_id = r.requester_id
      AND b.scope_digest = r.scope_digest
      AND b.preference_snapshot_version = r.preference_snapshot_version;
    IF NOT FOUND THEN
      RETURN FALSE;
    END IF;
  ELSE
    RETURN FALSE;
  END IF;

  -- 1c2: live credential (§2.6b CR-a … CR-g); never from the snapshot
  SELECT up.role INTO v_role FROM users_profile up WHERE up.user_id = r.requester_id;
  IF v_role IS NULL OR v_role NOT IN ('doctor', 'emergency_personnel') THEN                -- CR-a
    RETURN FALSE;
  END IF;
  SELECT * INTO p FROM emergency_actor_permissions ap WHERE ap.user_id = r.requester_id FOR SHARE;  -- lock order 4
  IF NOT FOUND THEN                                                                         -- CR-b
    RETURN FALSE;
  END IF;
  IF p.hospital_id IS DISTINCT FROM r.hospital_id                                           -- CR-c
     OR p.status IS NULL OR p.status <> 'active' OR p.active IS NOT TRUE OR p.revoked_at IS NOT NULL  -- CR-d
     OR (p.valid_from IS NOT NULL AND p.valid_from > now())                                -- CR-e
     OR (p.valid_until IS NOT NULL AND now() >= p.valid_until)
     OR (r.pathway = 'critical_break_glass' AND p.allow_break_glass IS NOT TRUE)            -- CR-f
     OR (r.pathway = 'standard_otp' AND p.allow_standard IS NOT TRUE)
     OR p.granted_at IS NULL OR v_auth_time IS NULL OR p.granted_at > v_auth_time THEN      -- CR-g
    RETURN FALSE;
  END IF;
  RETURN TRUE;
END;
$$;

-- Pathway A bind (§2.6, §2.6a, §2.6b requester credential).
CREATE FUNCTION emergency_decision_digest_bind()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_patient UUID;
  v_pref    INTEGER;
  r         emergency_requests%ROWTYPE;
  v_role    user_role;
  p         emergency_actor_permissions%ROWTYPE;
BEGIN
  SELECT er.patient_id INTO v_patient FROM emergency_requests er WHERE er.id = NEW.request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'decision: request not found' USING ERRCODE = '23514';
  END IF;
  v_pref := emergency_current_preference_version(v_patient);                              -- lock order 1, 2
  SELECT * INTO r FROM emergency_requests er WHERE er.id = NEW.request_id FOR UPDATE;      -- lock order 3 (writer)
  IF r.policy_version IS DISTINCT FROM 'dual-pathway-v1' OR r.pathway IS DISTINCT FROM 'standard_otp' THEN
    RAISE EXCEPTION 'decision: allowed only for a dual-pathway-v1 standard_otp request' USING ERRCODE = '23514';
  END IF;
  IF NEW.policy_version IS DISTINCT FROM r.policy_version THEN
    RAISE EXCEPTION 'decision: policy_version mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.scope_digest IS NULL OR NEW.scope_digest IS DISTINCT FROM r.scope_digest
     OR NEW.scope_digest IS DISTINCT FROM emergency_scope_digest(
          r.policy_version, r.pathway, r.patient_id, r.requester_id, r.hospital_id, r.emergency_summary_scope,
          r.allowed_record_types, r.requested_duration_minutes, r.preference_snapshot_version) THEN
    RAISE EXCEPTION 'decision: scope_digest_mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.preference_snapshot_version IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'decision: preference snapshot mismatch' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS NULL THEN
    RAISE EXCEPTION 'decision: preference_version_unverifiable' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'decision: preference_version_changed' USING ERRCODE = '23514';
  END IF;
  SELECT up.role INTO v_role FROM users_profile up WHERE up.user_id = r.requester_id;
  SELECT * INTO p FROM emergency_actor_permissions ap WHERE ap.user_id = r.requester_id FOR SHARE;  -- lock order 4
  IF NOT FOUND
     OR v_role IS NULL OR v_role NOT IN ('doctor', 'emergency_personnel')
     OR p.hospital_id IS DISTINCT FROM r.hospital_id
     OR p.status IS NULL OR p.status <> 'active' OR p.active IS NOT TRUE OR p.revoked_at IS NOT NULL
     OR (p.valid_from IS NOT NULL AND p.valid_from > now())
     OR (p.valid_until IS NOT NULL AND now() >= p.valid_until)
     OR p.allow_standard IS NOT TRUE
     OR p.granted_at IS NULL OR p.granted_at > r.created_at THEN
    RAISE EXCEPTION 'decision: requester credential invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_decision_digest_bind
  BEFORE INSERT ON emergency_request_decisions
  FOR EACH ROW EXECUTE FUNCTION emergency_decision_digest_bind();

-- Pathway B bind (§2.6, §2.6a, §2.6b).
CREATE FUNCTION emergency_breakglass_authorization_bind()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_patient UUID;
  v_pref    INTEGER;
  r         emergency_requests%ROWTYPE;
  v_role    user_role;
  p         emergency_actor_permissions%ROWTYPE;
BEGIN
  SELECT er.patient_id INTO v_patient FROM emergency_requests er WHERE er.id = NEW.request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'breakglass authorization: request not found' USING ERRCODE = '23514';
  END IF;
  v_pref := emergency_current_preference_version(v_patient);                              -- lock order 1, 2
  SELECT * INTO r FROM emergency_requests er WHERE er.id = NEW.request_id FOR UPDATE;      -- lock order 3 (writer)
  IF r.policy_version IS DISTINCT FROM 'dual-pathway-v1' OR r.pathway IS DISTINCT FROM 'critical_break_glass' THEN
    RAISE EXCEPTION 'breakglass authorization: allowed only for a dual-pathway-v1 critical_break_glass request'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.clinician_id IS DISTINCT FROM r.requester_id THEN
    RAISE EXCEPTION 'breakglass authorization: clinician must be the requester' USING ERRCODE = '23514';
  END IF;
  IF NEW.hospital_id IS DISTINCT FROM r.hospital_id THEN
    RAISE EXCEPTION 'breakglass authorization: hospital mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.scope_digest IS NULL OR NEW.scope_digest IS DISTINCT FROM r.scope_digest
     OR NEW.scope_digest IS DISTINCT FROM emergency_scope_digest(
          r.policy_version, r.pathway, r.patient_id, r.requester_id, r.hospital_id, r.emergency_summary_scope,
          r.allowed_record_types, r.requested_duration_minutes, r.preference_snapshot_version) THEN
    RAISE EXCEPTION 'breakglass authorization: scope_digest_mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.preference_snapshot_version IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'breakglass authorization: preference snapshot mismatch' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS NULL THEN
    RAISE EXCEPTION 'breakglass authorization: preference_version_unverifiable' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'breakglass authorization: preference_version_changed' USING ERRCODE = '23514';
  END IF;
  SELECT up.role INTO v_role FROM users_profile up WHERE up.user_id = r.requester_id;
  SELECT * INTO p FROM emergency_actor_permissions ap WHERE ap.user_id = r.requester_id FOR SHARE;  -- lock order 4
  IF NOT FOUND
     OR v_role IS NULL OR v_role NOT IN ('doctor', 'emergency_personnel')
     OR p.hospital_id IS DISTINCT FROM r.hospital_id
     OR p.status IS NULL OR p.status <> 'active' OR p.active IS NOT TRUE OR p.revoked_at IS NOT NULL
     OR (p.valid_from IS NOT NULL AND p.valid_from > now())
     OR (p.valid_until IS NOT NULL AND now() >= p.valid_until)
     OR p.allow_break_glass IS NOT TRUE
     OR p.granted_at IS NULL OR p.granted_at > NEW.authorized_at THEN
    RAISE EXCEPTION 'breakglass authorization: clinician credential invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_breakglass_authorization_bind
  BEFORE INSERT ON emergency_breakglass_authorizations
  FOR EACH ROW EXECUTE FUNCTION emergency_breakglass_authorization_bind();

-- Renewal bind (§4.7, §2.6a, §2.6b): critical_break_glass only; actor = requester; never changes scope.
CREATE FUNCTION emergency_grant_renewal_bind()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_patient   UUID;
  v_pref      INTEGER;
  r           emergency_requests%ROWTYPE;
  v_role      user_role;
  p           emergency_actor_permissions%ROWTYPE;
  v_auth_time TIMESTAMPTZ;
BEGIN
  SELECT er.patient_id INTO v_patient FROM emergency_requests er WHERE er.id = NEW.request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'renewal: request not found' USING ERRCODE = '23514';
  END IF;
  v_pref := emergency_current_preference_version(v_patient);                              -- lock order 1, 2
  SELECT * INTO r FROM emergency_requests er WHERE er.id = NEW.request_id FOR UPDATE;      -- lock order 3 (writer)
  IF r.policy_version IS DISTINCT FROM 'dual-pathway-v1' OR r.pathway IS DISTINCT FROM 'critical_break_glass' THEN
    RAISE EXCEPTION 'renewal: allowed only for a dual-pathway-v1 critical_break_glass request' USING ERRCODE = '23514';
  END IF;
  IF NEW.actor_id IS DISTINCT FROM r.requester_id THEN
    RAISE EXCEPTION 'renewal: actor must be the requester' USING ERRCODE = '23514';
  END IF;
  IF NEW.scope_digest IS NULL OR NEW.scope_digest IS DISTINCT FROM r.scope_digest
     OR NEW.scope_digest IS DISTINCT FROM emergency_scope_digest(
          r.policy_version, r.pathway, r.patient_id, r.requester_id, r.hospital_id, r.emergency_summary_scope,
          r.allowed_record_types, r.requested_duration_minutes, r.preference_snapshot_version) THEN
    RAISE EXCEPTION 'renewal: scope_digest_mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.preference_snapshot_version IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'renewal: preference snapshot mismatch' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS NULL THEN
    RAISE EXCEPTION 'renewal: preference_version_unverifiable' USING ERRCODE = '23514';
  END IF;
  IF v_pref IS DISTINCT FROM r.preference_snapshot_version THEN
    RAISE EXCEPTION 'renewal: preference_version_changed' USING ERRCODE = '23514';
  END IF;
  SELECT b.authorized_at INTO v_auth_time
  FROM emergency_breakglass_authorizations b
  WHERE b.request_id = r.id AND b.clinician_id = r.requester_id;                          -- lock order 5 (plain read)
  IF NOT FOUND THEN
    RAISE EXCEPTION 'renewal: missing_clinician_authorization' USING ERRCODE = '23514';
  END IF;
  SELECT up.role INTO v_role FROM users_profile up WHERE up.user_id = r.requester_id;
  SELECT * INTO p FROM emergency_actor_permissions ap WHERE ap.user_id = r.requester_id FOR SHARE;  -- lock order 4
  IF NOT FOUND
     OR v_role IS NULL OR v_role NOT IN ('doctor', 'emergency_personnel')
     OR p.hospital_id IS DISTINCT FROM r.hospital_id
     OR p.status IS NULL OR p.status <> 'active' OR p.active IS NOT TRUE OR p.revoked_at IS NOT NULL
     OR (p.valid_from IS NOT NULL AND p.valid_from > now())
     OR (p.valid_until IS NOT NULL AND now() >= p.valid_until)
     OR p.allow_break_glass IS NOT TRUE
     OR p.granted_at IS NULL OR p.granted_at > v_auth_time THEN
    RAISE EXCEPTION 'renewal: clinician credential invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_grant_renewal_bind
  BEFORE INSERT ON emergency_grant_renewals
  FOR EACH ROW EXECUTE FUNCTION emergency_grant_renewal_bind();

-- Function privileges (matrix §2.6d-2g). No abeha_v1_* role is referenced in 010 (those grants are 7M.6).
REVOKE ALL ON FUNCTION emergency_scope_digest(TEXT, TEXT, UUID, UUID, UUID, BOOLEAN, record_type[], INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION emergency_record_types_distinct(record_type[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION emergency_scope_is_valid(UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION emergency_current_preference_version(UUID) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION emergency_scope_digest(TEXT, TEXT, UUID, UUID, UUID, BOOLEAN, record_type[], INTEGER, INTEGER)
  TO service_role;
GRANT EXECUTE ON FUNCTION emergency_record_types_distinct(record_type[]) TO service_role;

-- Trigger functions: EXECUTE revoked from clients.
REVOKE EXECUTE ON FUNCTION emergency_requests_immutable_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_dp1_scope_digest_set() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_attestation_insert_check() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_dp1_attestation_check() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_decision_digest_bind() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_breakglass_authorization_bind() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION emergency_grant_renewal_bind() FROM PUBLIC, anon, authenticated;

-- 11. F1: narrow has_active_emergency_access to the verified legacy policy versions (§2.1, G-1b confirmed,
--     Update 32). 003 body verbatim plus the allowlist predicate BEFORE the scope test. Identical signature;
--     every attribute restated. No GRANT or REVOKE on this function. Final exact SQL needs G-3.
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
        er.policy_version IS NULL
        OR er.policy_version IN ('break-glass-v1', 'break-glass-v2')
      )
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

-- F1 guard: attributes, owner, ACL and effective privileges must equal the pre-replacement snapshot.
DO $$
DECLARE
  b mig010_f1_before%ROWTYPE;
  a RECORD;
BEGIN
  SELECT * INTO b FROM mig010_f1_before;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'mig010 F1 guard: no pre-replacement snapshot';
  END IF;
  SELECT p.oid,
         pg_get_function_identity_arguments(p.oid) AS identity_args,
         p.prorettype, p.prolang, p.prosecdef, p.provolatile, p.proconfig, p.proowner,
         p.proacl::text AS acl_text,
         (SELECT coalesce(array_agg(format('%s:%s:%s:%s', x.grantor, x.grantee, x.privilege_type, x.is_grantable)
                                    ORDER BY x.grantor, x.grantee, x.privilege_type), '{}')
            FROM aclexplode(p.proacl) x) AS acl_rows,
         has_function_privilege('anon', p.oid, 'EXECUTE') AS x_anon,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS x_authenticated,
         has_function_privilege('service_role', p.oid, 'EXECUTE') AS x_service_role,
         has_function_privilege('postgres', p.oid, 'EXECUTE') AS x_postgres
    INTO a
  FROM pg_proc p
  WHERE p.oid = 'public.has_active_emergency_access(uuid, record_type)'::regprocedure;
  IF a.oid IS DISTINCT FROM b.oid
     OR a.identity_args IS DISTINCT FROM b.identity_args
     OR a.prorettype IS DISTINCT FROM b.prorettype
     OR a.prolang IS DISTINCT FROM b.prolang
     OR a.prosecdef IS DISTINCT FROM b.prosecdef
     OR a.provolatile IS DISTINCT FROM b.provolatile
     OR a.proconfig IS DISTINCT FROM b.proconfig
     OR a.proowner IS DISTINCT FROM b.proowner
     OR a.acl_text IS DISTINCT FROM b.acl_text
     OR a.acl_rows IS DISTINCT FROM b.acl_rows
     OR a.x_anon IS DISTINCT FROM b.x_anon
     OR a.x_authenticated IS DISTINCT FROM b.x_authenticated
     OR a.x_service_role IS DISTINCT FROM b.x_service_role
     OR a.x_postgres IS DISTINCT FROM b.x_postgres THEN
    RAISE EXCEPTION 'mig010 F1 guard: has_active_emergency_access attributes or privileges changed';
  END IF;
  IF a.prosecdef IS NOT TRUE OR a.provolatile <> 's'
     OR a.prolang <> (SELECT oid FROM pg_language WHERE lanname = 'sql') THEN
    RAISE EXCEPTION 'mig010 F1 guard: unexpected security, volatility or language';
  END IF;
END $$;
DROP TABLE mig010_f1_before;

-- 12. Post-condition assertions ----------------------------------------------------------------
DO $$
DECLARE
  v_obj  TEXT;
  v_role TEXT;
  v_priv TEXT;
BEGIN
  FOREACH v_obj IN ARRAY ARRAY[
    'hospital_capabilities', 'hospital_capability_events', 'patient_representatives', 'representative_events',
    'emergency_request_attestations', 'emergency_request_decisions', 'emergency_breakglass_authorizations',
    'emergency_grant_renewals', 'emergency_review_assignments', 'emergency_review_escalations',
    'emergency_representative_notices', 'emergency_investigation_flags', 'patient_emergency_preference_versions',
    'patient_emergency_preferences', 'patient_emergency_summary_items', 'patient_emergency_summary_current']
  LOOP
    FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
        IF has_table_privilege(v_role, 'public.' || v_obj, v_priv) THEN
          RAISE EXCEPTION 'mig010 post-condition: % has % on %', v_role, v_priv, v_obj;
        END IF;
      END LOOP;
    END LOOP;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || v_obj)::regclass)
       AND v_obj <> 'patient_emergency_summary_current' THEN
      RAISE EXCEPTION 'mig010 post-condition: RLS not enabled on %', v_obj;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = v_obj) THEN
      RAISE EXCEPTION 'mig010 post-condition: unexpected policy on %', v_obj;
    END IF;
  END LOOP;

  FOREACH v_obj IN ARRAY ARRAY[
    'public.emergency_scope_digest(text,text,uuid,uuid,uuid,boolean,record_type[],integer,integer)',
    'public.emergency_record_types_distinct(record_type[])',
    'public.emergency_scope_is_valid(uuid)',
    'public.emergency_current_preference_version(uuid)',
    'public.emergency_requests_immutable_fields()',
    'public.emergency_dp1_scope_digest_set()',
    'public.emergency_attestation_insert_check()',
    'public.emergency_dp1_attestation_check()',
    'public.emergency_decision_digest_bind()',
    'public.emergency_breakglass_authorization_bind()',
    'public.emergency_grant_renewal_bind()']
  LOOP
    IF has_function_privilege('anon', v_obj, 'EXECUTE') OR has_function_privilege('authenticated', v_obj, 'EXECUTE') THEN
      RAISE EXCEPTION 'mig010 post-condition: client EXECUTE on %', v_obj;
    END IF;
    IF (SELECT prosecdef FROM pg_proc WHERE oid = v_obj::regprocedure) THEN
      RAISE EXCEPTION 'mig010 post-condition: % must be SECURITY INVOKER', v_obj;
    END IF;
  END LOOP;
  IF has_function_privilege('service_role', 'public.emergency_scope_is_valid(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.emergency_current_preference_version(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'mig010 post-condition: service_role must not execute the validator or preference-version function';
  END IF;

  IF has_function_privilege('authenticated', 'public.rpc_access_emergency_record(uuid,uuid,text,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.rpc_request_emergency_access(uuid,uuid,text,record_type[],integer,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'mig010 post-condition: a 004 emergency RPC is authenticated-executable';
  END IF;

  IF EXISTS (SELECT 1 FROM patient_emergency_summary_items)
     OR EXISTS (SELECT 1 FROM patient_representatives)
     OR EXISTS (SELECT 1 FROM emergency_requests WHERE policy_version = 'dual-pathway-v1') THEN
    RAISE EXCEPTION 'mig010 post-condition: unexpected data (no backfill is permitted)';
  END IF;
END $$;

-- The schema_migrations row is recorded by the apply procedure (as for 007–009), not by this file.
