-- ============================================================
-- ABEHA — Persistence for SYNTHETIC demonstration state
-- Migration 007 (Phase 7H)
-- Academic Prototype — Supabase PostgreSQL
-- ============================================================
--
-- PURPOSE
-- Phase 7 kept emergency-queue clinician decisions and demonstration events in server memory, so they were
-- lost on restart. This migration adds three dedicated, additive tables for SYNTHETIC fixtures only:
--   synthetic_queue_encounters       current clinician decision per fictional queue encounter (SYN-ED-###)
--   synthetic_queue_decision_events  append-only override / review / reassessment trail
--   synthetic_demo_events            append-only demonstration events (OTP simulation, queue actions)
--
-- SAFETY
--  * Every row carries is_synthetic = TRUE (CHECK); encounter references must match ^SYN-ED-###$.
--  * No foreign key to patients, medical_records, consents, access_logs or blockchain tables; nothing here
--    is a medical record, a consent, an access log or a blockchain event. No Besu/outbox writes.
--  * The AI suggestion is NOT stored as the decision: decision events only snapshot the AI score/priority
--    shown at decision time, in separate columns.
--  * Writes only via SECURITY DEFINER RPCs that re-check auth.uid() and the users_profile role.
--    Clients get SELECT only (RLS: doctor/admin; demo events: admin). Events are append-only (trigger).
--  * Optimistic concurrency: a decision must state the encounter version it was based on; a stale
--    version raises 'Conflict:' instead of silently overwriting another clinician's decision.
--  * Purely additive: no existing table, policy, function or migration is modified.
-- ============================================================

CREATE TABLE IF NOT EXISTS synthetic_queue_encounters (
  encounter_ref      TEXT PRIMARY KEY CHECK (encounter_ref ~ '^SYN-ED-[0-9]{3}$'),
  is_synthetic       BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_synthetic),
  version            INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  clinician_priority TEXT CHECK (clinician_priority IN ('immediate', 'urgent', 'standard', 'non_urgent')),
  override_reason    TEXT CHECK (override_reason IS NULL OR char_length(override_reason) BETWEEN 10 AND 300),
  overridden_by      UUID REFERENCES auth.users(id),
  reviewed           BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by        UUID REFERENCES auth.users(id),
  reviewed_at        TIMESTAMPTZ,
  assigned_clinician UUID REFERENCES auth.users(id),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS synthetic_queue_decision_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_ref     TEXT NOT NULL REFERENCES synthetic_queue_encounters(encounter_ref),
  is_synthetic      BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_synthetic),
  event_type        TEXT NOT NULL CHECK (event_type IN ('reviewed', 'priority_override', 'reassessment_note')),
  previous_priority TEXT CHECK (previous_priority IN ('immediate', 'urgent', 'standard', 'non_urgent')),
  new_priority      TEXT CHECK (new_priority IN ('immediate', 'urgent', 'standard', 'non_urgent')),
  reason            TEXT CHECK (reason IS NULL OR char_length(reason) BETWEEN 10 AND 300),
  note              TEXT CHECK (note IS NULL OR char_length(note) BETWEEN 5 AND 500),
  ai_risk_score     NUMERIC(5,2) CHECK (ai_risk_score IS NULL OR ai_risk_score BETWEEN 0 AND 100),
  ai_priority       TEXT CHECK (ai_priority IN ('low', 'moderate', 'high', 'critical')),
  clinician_id      UUID NOT NULL REFERENCES auth.users(id),
  resulting_version INTEGER NOT NULL CHECK (resulting_version > 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (encounter_ref, resulting_version)
);
CREATE INDEX IF NOT EXISTS idx_synthetic_queue_events_ref ON synthetic_queue_decision_events (encounter_ref, created_at);

CREATE TABLE IF NOT EXISTS synthetic_demo_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_synthetic),
  event_type   TEXT NOT NULL CHECK (event_type IN ('queue_reviewed', 'queue_priority_override', 'queue_reassessment_note',
                 'contact_verification_succeeded', 'simulated_emergency_access_granted', 'simulated_emergency_access_denied')),
  actor_id     UUID NOT NULL REFERENCES auth.users(id),
  subject_ref  TEXT NOT NULL CHECK (subject_ref ~ '^SYN-[A-Z0-9-]{2,30}$'),
  detail       TEXT NOT NULL CHECK (char_length(detail) <= 300),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_synthetic_demo_events_created ON synthetic_demo_events (created_at DESC);

-- Append-only trail: no UPDATE or DELETE on event tables, for any role.
CREATE OR REPLACE FUNCTION synthetic_events_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Synthetic demonstration events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS trg_synthetic_queue_events_append_only ON synthetic_queue_decision_events;
CREATE TRIGGER trg_synthetic_queue_events_append_only BEFORE UPDATE OR DELETE ON synthetic_queue_decision_events
  FOR EACH ROW EXECUTE FUNCTION synthetic_events_append_only();
DROP TRIGGER IF EXISTS trg_synthetic_demo_events_append_only ON synthetic_demo_events;
CREATE TRIGGER trg_synthetic_demo_events_append_only BEFORE UPDATE OR DELETE ON synthetic_demo_events
  FOR EACH ROW EXECUTE FUNCTION synthetic_events_append_only();

-- RLS: read-only for permitted roles; no client write policies (writes go through the RPCs below).
ALTER TABLE synthetic_queue_encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE synthetic_queue_decision_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE synthetic_demo_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "synthetic_queue_encounters_select_clinical" ON synthetic_queue_encounters;
CREATE POLICY "synthetic_queue_encounters_select_clinical" ON synthetic_queue_encounters
  FOR SELECT USING (get_user_role() IN ('doctor', 'admin'));
DROP POLICY IF EXISTS "synthetic_queue_events_select_clinical" ON synthetic_queue_decision_events;
CREATE POLICY "synthetic_queue_events_select_clinical" ON synthetic_queue_decision_events
  FOR SELECT USING (get_user_role() IN ('doctor', 'admin'));
DROP POLICY IF EXISTS "synthetic_demo_events_select_admin" ON synthetic_demo_events;
CREATE POLICY "synthetic_demo_events_select_admin" ON synthetic_demo_events
  FOR SELECT USING (is_admin());

REVOKE ALL ON synthetic_queue_encounters, synthetic_queue_decision_events, synthetic_demo_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON synthetic_queue_encounters, synthetic_queue_decision_events, synthetic_demo_events TO authenticated;
GRANT ALL ON synthetic_queue_encounters, synthetic_queue_decision_events, synthetic_demo_events TO service_role;

-- ------------------------------------------------------------
-- rpc_record_synthetic_queue_decision
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION rpc_record_synthetic_queue_decision(
  p_encounter_ref    TEXT,
  p_action           TEXT,
  p_expected_version INTEGER,
  p_priority         TEXT DEFAULT NULL,
  p_reason           TEXT DEFAULT NULL,
  p_note             TEXT DEFAULT NULL,
  p_ai_risk_score    NUMERIC DEFAULT NULL,
  p_ai_priority      TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   UUID := auth.uid();
  v_role  user_role;
  v_row   synthetic_queue_encounters%ROWTYPE;
  v_event TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated clinician session required';
  END IF;
  SELECT role INTO v_role FROM users_profile WHERE user_id = v_uid;
  IF v_role IS NULL OR v_role NOT IN ('doctor', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: only doctors or administrators may record queue decisions';
  END IF;
  IF p_encounter_ref IS NULL OR p_encounter_ref !~ '^SYN-ED-[0-9]{3}$' THEN
    RAISE EXCEPTION 'Invalid: synthetic encounter reference required';
  END IF;
  IF p_action NOT IN ('reviewed', 'priority_override', 'reassessment_note') THEN
    RAISE EXCEPTION 'Invalid: unknown queue action';
  END IF;
  IF p_action = 'priority_override' AND (p_priority IS NULL OR p_reason IS NULL OR char_length(trim(p_reason)) < 10) THEN
    RAISE EXCEPTION 'Invalid: an override needs a priority and a reason of at least 10 characters';
  END IF;
  IF p_action = 'reassessment_note' AND (p_note IS NULL OR char_length(trim(p_note)) < 5) THEN
    RAISE EXCEPTION 'Invalid: a reassessment note of at least 5 characters is required';
  END IF;

  INSERT INTO synthetic_queue_encounters (encounter_ref) VALUES (p_encounter_ref) ON CONFLICT DO NOTHING;
  SELECT * INTO v_row FROM synthetic_queue_encounters WHERE encounter_ref = p_encounter_ref FOR UPDATE;

  IF p_expected_version IS NULL OR v_row.version <> p_expected_version THEN
    RAISE EXCEPTION 'Conflict: encounter % changed (version % expected %); reload before deciding',
      p_encounter_ref, v_row.version, p_expected_version;
  END IF;

  INSERT INTO synthetic_queue_decision_events (encounter_ref, event_type, previous_priority, new_priority, reason, note,
    ai_risk_score, ai_priority, clinician_id, resulting_version)
  VALUES (p_encounter_ref, p_action, v_row.clinician_priority,
    CASE WHEN p_action = 'priority_override' THEN p_priority ELSE NULL END,
    CASE WHEN p_action = 'priority_override' THEN trim(p_reason) ELSE NULL END,
    CASE WHEN p_action = 'reassessment_note' THEN trim(p_note) ELSE NULL END,
    p_ai_risk_score, p_ai_priority, v_uid, v_row.version + 1);

  UPDATE synthetic_queue_encounters SET
    version            = version + 1,
    clinician_priority = CASE WHEN p_action = 'priority_override' THEN p_priority ELSE clinician_priority END,
    override_reason    = CASE WHEN p_action = 'priority_override' THEN trim(p_reason) ELSE override_reason END,
    overridden_by      = CASE WHEN p_action = 'priority_override' THEN v_uid ELSE overridden_by END,
    reviewed           = CASE WHEN p_action IN ('reviewed', 'priority_override') THEN TRUE ELSE reviewed END,
    reviewed_by        = CASE WHEN p_action IN ('reviewed', 'priority_override') THEN v_uid ELSE reviewed_by END,
    reviewed_at        = CASE WHEN p_action IN ('reviewed', 'priority_override') THEN now() ELSE reviewed_at END,
    assigned_clinician = COALESCE(assigned_clinician, v_uid),
    updated_at         = now()
  WHERE encounter_ref = p_encounter_ref
  RETURNING * INTO v_row;

  v_event := CASE p_action WHEN 'reviewed' THEN 'queue_reviewed' WHEN 'priority_override' THEN 'queue_priority_override'
             ELSE 'queue_reassessment_note' END;
  INSERT INTO synthetic_demo_events (event_type, actor_id, subject_ref, detail)
  VALUES (v_event, v_uid, p_encounter_ref,
    CASE WHEN p_action = 'priority_override' THEN left('Clinician priority set to ' || p_priority || ': ' || trim(p_reason), 300)
         WHEN p_action = 'reviewed' THEN 'Clinician marked AI suggestion as reviewed'
         ELSE 'Reassessment note added' END);

  RETURN to_jsonb(v_row);
END;
$$;

-- ------------------------------------------------------------
-- rpc_record_synthetic_demo_event (OTP / simulated-authorization demonstration events only)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION rpc_record_synthetic_demo_event(
  p_event_type  TEXT,
  p_subject_ref TEXT,
  p_detail      TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  UUID := auth.uid();
  v_role user_role;
  v_id   UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated session required';
  END IF;
  SELECT role INTO v_role FROM users_profile WHERE user_id = v_uid;
  IF v_role IS NULL OR v_role NOT IN ('doctor', 'emergency_personnel', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: role cannot record emergency simulation events';
  END IF;
  IF p_event_type NOT IN ('contact_verification_succeeded', 'simulated_emergency_access_granted', 'simulated_emergency_access_denied') THEN
    RAISE EXCEPTION 'Invalid: unsupported synthetic event type';
  END IF;
  INSERT INTO synthetic_demo_events (event_type, actor_id, subject_ref, detail)
  VALUES (p_event_type, v_uid, p_subject_ref, left(coalesce(p_detail, ''), 300))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION rpc_record_synthetic_queue_decision(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_record_synthetic_queue_decision(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, NUMERIC, TEXT) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION rpc_record_synthetic_demo_event(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rpc_record_synthetic_demo_event(TEXT, TEXT, TEXT) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION synthetic_events_append_only() FROM PUBLIC, anon, authenticated;
