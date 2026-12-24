/**
 * POST /api/emergency/contact-verification/verify
 *   {"challenge_id": "<uuid>", "patient_id": "<uuid>", "code": "<6 digits>"}
 * Development-only simulation. The submitted code is turned into a keyed digest and compared atomically in the database
 * (attempts, expiry, binding and audit rows are persisted there); the code is never returned, stored or logged.
 * Success verifies the emergency contact only — it does NOT grant emergency or record access (access_authorized is
 * always false). The single-use, 2-minute receipt is returned once; only its digest is stored.
 */
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isValidCodeFormat, OtpUnavailableError, verifyChallenge } from '@/services/emergency/demo-otp'
import { recordDemoEvent } from '@/services/emergency/demo-audit'
import { fail, guardRequest, noStore, readSmallJson } from '../shared'

export const runtime = 'nodejs'
const ALLOWED_KEYS = ['challenge_id', 'patient_id', 'code']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const guard = await guardRequest(request)
  if (!guard.ok) return guard.response

  const body = await readSmallJson(request)
  if (!body || Object.keys(body).some((k) => !ALLOWED_KEYS.includes(k))
    || typeof body.challenge_id !== 'string' || !UUID.test(body.challenge_id)
    || typeof body.patient_id !== 'string' || !UUID.test(body.patient_id)) {
    return fail(400, 'INVALID_INPUT', 'Invalid verification request')
  }
  if (!isValidCodeFormat(body.code)) return fail(400, 'INVALID_CODE_FORMAT', 'Enter the six-digit verification code')

  let result
  try {
    result = await verifyChallenge(body.challenge_id, guard.userId, guard.sessionId, body.patient_id, body.code)
  } catch (error) {
    if (error instanceof OtpUnavailableError) return fail(503, 'UNAVAILABLE', 'Verification could not be processed. Start a new verification.', { access_authorized: false })
    return fail(500, 'INTERNAL_ERROR', 'Verification could not be processed', { access_authorized: false })
  }
  switch (result.status) {
    case 'verified': {
      // Synthetic demonstration event (7H). Fail closed: if it cannot be recorded, the receipt is withheld.
      try {
        await recordDemoEvent(guard.supabase as unknown as SupabaseClient, 'contact_verification_succeeded', 'SYN-ALICE',
          'Emergency contact code verified (simulated delivery)')
      } catch {
        return fail(503, 'EVENT_NOT_RECORDED', 'Verification could not be recorded. Start a new verification.', { access_authorized: false })
      }
      // The single-use receipt only proves the contact channel was verified (synthetic simulation, or the contact
      // pathway of a break-glass request). It is never consent or authorization and never opens a record.
      return NextResponse.json({
        verified: true,
        access_authorized: false,
        verification_receipt: result.receipt,
        receipt_expires_at: result.receiptExpiresAt,
        message: 'Code verified. Emergency contact verification does not grant record access.',
      }, { headers: noStore })
    }
    case 'invalid_code':
      return fail(401, 'INVALID_CODE', 'Incorrect verification code', { attempts_remaining: result.attemptsRemaining, access_authorized: false })
    case 'locked':
      return fail(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Start a new verification.', { access_authorized: false })
    case 'expired':
      return fail(410, 'EXPIRED', 'Verification expired. Start a new verification.', { access_authorized: false })
    default:
      return fail(404, 'NOT_FOUND', 'Verification not found. Start a new verification.', { access_authorized: false })
  }
}
