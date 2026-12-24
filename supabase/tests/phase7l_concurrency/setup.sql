-- ABEHA Phase 7L concurrency harness — fixture setup.
-- Runs ONLY in the dedicated, disposable database `abeha_p7l_concurrency` (a schema+data copy of public/auth/extensions
-- made for this harness and dropped afterwards). Never run against the `postgres` application database.
DO $$ BEGIN
  IF current_database() <> 'abeha_p7l_concurrency' THEN RAISE EXCEPTION 'Refusing to run outside abeha_p7l_concurrency'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.p7l_h(p TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

INSERT INTO auth.users (id, email) VALUES ('e7c00000-0000-4000-a000-000000000001', 'er.conc@test.invalid');
INSERT INTO users_profile (user_id, email, role, full_name)
  VALUES ('e7c00000-0000-4000-a000-000000000001', 'er.conc@test.invalid', 'emergency_personnel', 'Synthetic ER concurrency');
INSERT INTO emergency_actor_permissions (user_id, hospital_id, active, granted_by, allow_contact_verification, allow_break_glass, grant_reason)
  VALUES ('e7c00000-0000-4000-a000-000000000001', '11111111-1111-4111-a111-000000000001', TRUE,
          (SELECT id FROM auth.users WHERE email = 'admin@abeha.local'), TRUE, TRUE, 'Concurrency harness fixture');

CREATE TABLE public.p7l_ids (k TEXT PRIMARY KEY, v UUID);
-- Order matters because a new challenge supersedes the actor's open ones: build verified fixtures first.
DO $$
DECLARE er UUID := 'e7c00000-0000-4000-a000-000000000001'; alice UUID := '33333333-3333-4333-a333-000000000001';
  hosp UUID := '11111111-1111-4111-a111-000000000001'; s TEXT := p7l_h('sess'); r JSONB;
  j TEXT := 'Unconscious road traffic arrival; allergy and history needed now';
BEGIN
  DELETE FROM emergency_otp_challenges WHERE actor_id = er;  -- fresh copy DB only (guarded above)
  -- R2: verified simulation receipt (request NULL)
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000002', s, alice, NULL, p7l_h('c2code'));
  PERFORM rpc_otp_verify(er, 'c7c00000-0000-4000-a000-000000000002', s, alice, p7l_h('c2code'), p7l_h('R2'));
  -- BG: pending break-glass request (raced by authorizers)
  r := rpc_emergency_v3_create_request(er, alice, hosp, 'major_trauma', j, '{lab_report}', 'break_glass', 'exact_simulated_abha_match');
  INSERT INTO p7l_ids VALUES ('bg', (r->>'request_id')::uuid);
  -- CV + R4: pending contact request with a request-bound verified receipt (raced by authorizers)
  r := rpc_emergency_v3_create_request(er, alice, hosp, 'unable_to_communicate', j, '{lab_report}', 'contact_verification', 'exact_simulated_abha_match');
  INSERT INTO p7l_ids VALUES ('cv', (r->>'request_id')::uuid);
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000004', s, alice, (r->>'request_id')::uuid, p7l_h('c4code'));
  PERFORM rpc_otp_verify(er, 'c7c00000-0000-4000-a000-000000000004', s, alice, p7l_h('c4code'), p7l_h('R4'));
  -- R5: receipt for the interleaving (lock-wait) proof
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000005', s, alice, NULL, p7l_h('c5code'));
  PERFORM rpc_otp_verify(er, 'c7c00000-0000-4000-a000-000000000005', s, alice, p7l_h('c5code'), p7l_h('R5'));
  -- R6: receipt that will be expired
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000006', s, alice, NULL, p7l_h('c6code'));
  PERFORM rpc_otp_verify(er, 'c7c00000-0000-4000-a000-000000000006', s, alice, p7l_h('c6code'), p7l_h('R6'));
  UPDATE emergency_otp_receipts SET expires_at = now() - interval '1 second' WHERE receipt_hash = p7l_h('R6');
  -- C3: open challenge raced by many WRONG codes (attempt limit); then C1 last (open, raced by correct code)
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000003', s, alice, NULL, p7l_h('c3code'));
END $$;
-- C3 and C1 must both be open: create_challenge supersedes earlier open ones, so re-open C3 by state after creating C1.
DO $$
DECLARE er UUID := 'e7c00000-0000-4000-a000-000000000001'; alice UUID := '33333333-3333-4333-a333-000000000001';
BEGIN
  PERFORM rpc_otp_create_challenge(er, 'c7c00000-0000-4000-a000-000000000001', p7l_h('sess'), alice, NULL, p7l_h('c1code'));
  UPDATE emergency_otp_challenges SET status = 'open' WHERE id = 'c7c00000-0000-4000-a000-000000000003';  -- fixture DB only
END $$;
SELECT id, status, attempts FROM emergency_otp_challenges WHERE actor_id = 'e7c00000-0000-4000-a000-000000000001' ORDER BY id;
SELECT left(receipt_hash, 8) AS receipt, consumed_at IS NOT NULL AS consumed, expires_at > now() AS live FROM emergency_otp_receipts
  WHERE actor_id = 'e7c00000-0000-4000-a000-000000000001' ORDER BY 1;
SELECT k, (SELECT status FROM emergency_requests WHERE id = v) FROM p7l_ids;
