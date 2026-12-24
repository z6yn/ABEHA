/**
 * ABEHA — emergency-contact verification code SIMULATION, persisted (Phase 6E → 7H → 7K).
 *
 * Nothing is delivered: no SMS/email provider exists. The expected code is owner-configured in the server-only env var
 * ABEHA_DEMO_OTP_CODE (no default) and is never returned, logged or stored. Enabled only when NODE_ENV ===
 * 'development' AND ABEHA_DEMO_OTP_ENABLED === 'true' AND the code is six digits AND the separate server-only
 * ABEHA_OTP_HMAC_SECRET (>= 32 chars) is set — otherwise everything fails closed.
 *
 * Phase 7K: challenges and receipts live in the database (migration 009), never in memory. Only keyed HMAC-SHA256
 * digests are persisted: code digest = HMAC(secret, challengeId + code); receipt digest = HMAC(secret, token);
 * session binding = HMAC(secret, Supabase session_id). Atomic, row-locked RPCs enforce the 5-minute challenge,
 * 5 attempts, 2-minute single-use receipt, actor/session/patient/request binding and replay rejection, so a restart
 * neither resets attempts nor makes a receipt reusable. A verified code is NOT authorization and opens no record.
 */
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/services/supabase/server'

if (typeof window !== 'undefined') {
  throw new Error('demo-otp must only run on the server')
}

export const CHALLENGE_TTL_MS = 5 * 60 * 1000
export const MAX_ATTEMPTS = 5
export const RECEIPT_TTL_MS = 2 * 60 * 1000 // short-lived: only for the immediately following step
const CODE_FORMAT = /^\d{6}$/

/** Only seeded synthetic patients (scripts/seed_local_integration.ts) may be used in the simulation. */
export const SYNTHETIC_OTP_PATIENT_IDS = ['33333333-3333-4333-a333-000000000001'] as const

function hmacSecret(): string | null {
  const s = process.env.ABEHA_OTP_HMAC_SECRET ?? ''
  return s.length >= 32 ? s : null
}

export function isDemoOtpEnabled(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.ABEHA_DEMO_OTP_ENABLED === 'true' &&
    CODE_FORMAT.test(process.env.ABEHA_DEMO_OTP_CODE ?? '') &&
    hmacSecret() !== null
  )
}

export function isValidCodeFormat(code: unknown): code is string {
  return typeof code === 'string' && CODE_FORMAT.test(code)
}

export function isSyntheticOtpPatient(patientId: string): boolean {
  return (SYNTHETIC_OTP_PATIENT_IDS as readonly string[]).includes(patientId)
}

/** Keeps the last four digits only, e.g. "+91-98765-43210" -> "+••-•••••-•3210". */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '').length
  let seen = 0
  return phone.replace(/\d/g, (d) => (++seen > digits - 4 ? d : '•'))
}

export class OtpUnavailableError extends Error {}

function digest(label: string, value: string): string {
  const secret = hmacSecret()
  if (!secret) throw new OtpUnavailableError('OTP HMAC secret not configured')
  return crypto.createHmac('sha256', secret).update(`${label}:${value}`).digest('hex')
}
export const sessionDigest = (sessionId: string) => digest('session', sessionId)
export const receiptDigest = (token: string) => digest('receipt', token)
const codeDigest = (challengeId: string, code: string) => digest('code', `${challengeId}:${code}`)

async function service(): Promise<SupabaseClient> {
  return (await createServiceClient()) as unknown as SupabaseClient
}

/** Opens a persisted challenge (earlier open challenges of the actor are superseded). requestId binds it to a request. */
export async function createChallenge(actorId: string, sessionId: string, patientId: string, requestId: string | null = null) {
  const expected = process.env.ABEHA_DEMO_OTP_CODE ?? ''
  if (!CODE_FORMAT.test(expected)) throw new OtpUnavailableError('OTP code not configured')
  const challengeId = crypto.randomUUID()
  const { data, error } = await (await service()).rpc('rpc_otp_create_challenge', {
    p_actor_user_id: actorId, p_challenge_id: challengeId, p_session_hash: sessionDigest(sessionId),
    p_patient_id: patientId, p_request_id: requestId, p_code_hmac: codeDigest(challengeId, expected),
  })
  if (error || !data) throw new OtpUnavailableError('Challenge could not be persisted')
  if (data.status !== 'created') return { status: 'denied' as const, reason: String(data.reason ?? 'denied') }
  return { status: 'created' as const, challengeId, expiresAt: String(data.expires_at) }
}

export type VerifyResult =
  | { status: 'verified'; receipt: string; receiptExpiresAt: string; requestId: string | null }
  | { status: 'invalid_code'; attemptsRemaining: number }
  | { status: 'locked' }
  | { status: 'expired' }
  | { status: 'not_found' }

/**
 * Verifies a code atomically in the database. A challenge bound to another actor, session or patient is reported as
 * not found and is not consumed. The raw receipt token is returned once to the caller and only its digest is stored.
 */
export async function verifyChallenge(challengeId: string, actorId: string, sessionId: string, patientId: string, code: string): Promise<VerifyResult> {
  if (!CODE_FORMAT.test(code)) return { status: 'not_found' }
  const receipt = crypto.randomBytes(24).toString('hex')
  const { data, error } = await (await service()).rpc('rpc_otp_verify', {
    p_actor_user_id: actorId, p_challenge_id: challengeId, p_session_hash: sessionDigest(sessionId), p_patient_id: patientId,
    p_submitted_hmac: codeDigest(challengeId, code), p_receipt_hash: receiptDigest(receipt),
  })
  if (error || !data) throw new OtpUnavailableError('Verification could not be processed')
  switch (data.status) {
    case 'verified': return { status: 'verified', receipt, receiptExpiresAt: String(data.receipt_expires_at), requestId: data.emergency_request_id ?? null }
    case 'invalid_code': return { status: 'invalid_code', attemptsRemaining: Number(data.attempts_remaining) }
    case 'locked': return { status: 'locked' }
    case 'expired': return { status: 'expired' }
    default: return { status: 'not_found' }
  }
}

/** Atomically consumes a receipt bound to this actor, session, patient and request (null = no request). */
export async function consumeVerificationReceipt(receipt: string, actorId: string, sessionId: string, patientId: string,
  requestId: string | null, purpose: 'synthetic_simulation' | 'authorize_contact_pathway'): Promise<boolean> {
  const { data, error } = await (await service()).rpc('rpc_otp_consume_receipt', {
    p_actor_user_id: actorId, p_receipt_hash: receiptDigest(receipt), p_session_hash: sessionDigest(sessionId),
    p_patient_id: patientId, p_request_id: requestId, p_purpose: purpose,
  })
  if (error) throw new OtpUnavailableError('Receipt could not be checked')
  return data === true
}

/** Verified Supabase session id from the caller's JWT (null → callers must fail closed). */
export async function getSessionId(supabase: { auth: { getClaims?: () => Promise<{ data: { claims?: Record<string, unknown> } | null }> } }) {
  try {
    const result = await supabase.auth.getClaims?.()
    const sid = result?.data?.claims?.session_id
    return typeof sid === 'string' && sid.length >= 8 ? sid : null
  } catch {
    return null
  }
}
