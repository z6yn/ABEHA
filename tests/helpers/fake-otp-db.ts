/**
 * In-memory stand-in for the migration-009 OTP RPCs (rpc_otp_create_challenge / rpc_otp_verify /
 * rpc_otp_consume_receipt), mirroring their SQL semantics so route tests exercise the real service layer.
 * Like the database it only ever receives and stores 64-hex digests. Every RPC call is recorded so tests can assert
 * that no plaintext code, receipt or session id is ever sent. The authoritative behaviour (row locks, persistence,
 * concurrency) is verified against PostgreSQL by supabase/tests/009_emergency_admin_otp_review_test.sql.
 */
export interface FakeOtpDb {
  challenges: Map<string, { actor: string; session: string; patient: string; request: string | null; code: string
    attempts: number; status: string; expires: number }>
  receipts: Map<string, { actor: string; session: string; patient: string; request: string | null; expires: number; consumed: boolean }>
  calls: { fn: string; args: Record<string, unknown> }[]
  now: () => number
  pendingContactRequests: Map<string, { actor: string; patient: string }>
}

export function createFakeOtpDb(): FakeOtpDb {
  return { challenges: new Map(), receipts: new Map(), calls: [], now: () => Date.now(), pendingContactRequests: new Map() }
}

const HEX64 = /^[0-9a-f]{64}$/
export function fakeOtpRpc(db: FakeOtpDb, fn: string, a: Record<string, unknown>): { data: unknown; error: unknown } | null {
  const s = (k: string) => a[k] as string
  if (fn === 'rpc_otp_create_challenge') {
    db.calls.push({ fn, args: a })
    if (!HEX64.test(s('p_session_hash')) || !HEX64.test(s('p_code_hmac'))) return { data: null, error: { message: 'Invalid: digest' } }
    const reqId = (a.p_request_id as string | null) ?? null
    if (reqId) {
      const r = db.pendingContactRequests.get(reqId)
      if (!r || r.actor !== s('p_actor_user_id') || r.patient !== s('p_patient_id')) {
        return { data: { status: 'denied', reason: 'request_not_eligible_for_contact_verification' }, error: null }
      }
    }
    for (const c of db.challenges.values()) if (c.actor === s('p_actor_user_id') && c.status === 'open') c.status = 'superseded'
    const expires = db.now() + 5 * 60 * 1000
    db.challenges.set(s('p_challenge_id'), { actor: s('p_actor_user_id'), session: s('p_session_hash'), patient: s('p_patient_id'),
      request: reqId, code: s('p_code_hmac'), attempts: 0, status: 'open', expires })
    return { data: { status: 'created', expires_at: new Date(expires).toISOString() }, error: null }
  }
  if (fn === 'rpc_otp_verify') {
    db.calls.push({ fn, args: a })
    const c = db.challenges.get(s('p_challenge_id'))
    if (!c || c.actor !== s('p_actor_user_id') || c.session !== s('p_session_hash') || c.patient !== s('p_patient_id') || c.status !== 'open') {
      return { data: { status: 'not_found' }, error: null }
    }
    if (c.expires <= db.now()) { c.status = 'expired'; return { data: { status: 'expired' }, error: null } }
    if (c.code === s('p_submitted_hmac')) {
      c.status = 'verified'
      const expires = db.now() + 2 * 60 * 1000
      db.receipts.set(s('p_receipt_hash'), { actor: c.actor, session: c.session, patient: c.patient, request: c.request, expires, consumed: false })
      return { data: { status: 'verified', receipt_expires_at: new Date(expires).toISOString(), emergency_request_id: c.request }, error: null }
    }
    c.attempts += 1
    if (c.attempts >= 5) { c.status = 'locked'; return { data: { status: 'locked' }, error: null } }
    return { data: { status: 'invalid_code', attempts_remaining: 5 - c.attempts }, error: null }
  }
  if (fn === 'rpc_otp_consume_receipt') {
    db.calls.push({ fn, args: a })
    const r = db.receipts.get(s('p_receipt_hash'))
    const ok = !!r && !r.consumed && r.expires > db.now() && r.actor === s('p_actor_user_id') && r.session === s('p_session_hash')
      && r.patient === s('p_patient_id') && r.request === ((a.p_request_id as string | null) ?? null)
    if (ok) r!.consumed = true
    return { data: ok, error: null }
  }
  return null
}
