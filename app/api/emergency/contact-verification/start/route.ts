/**
 * POST /api/emergency/contact-verification/start  {"patient_id": "<uuid>", "emergency_request_id"?: "<uuid>"}
 * Development-only simulation: opens a persisted 5-minute challenge for a SEEDED SYNTHETIC patient (optionally bound to
 * the caller's pending contact-pathway emergency request) and returns the masked synthetic contact. No code is
 * generated, sent or returned (delivery: none). The database writes the emergency audit row in the same transaction.
 */
import { NextResponse } from 'next/server'
import { createChallenge, isSyntheticOtpPatient, maskPhone, OtpUnavailableError } from '@/services/emergency/demo-otp'
import { fail, guardRequest, noStore, readSmallJson } from '../shared'

export const runtime = 'nodejs'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ALLOWED_KEYS = ['patient_id', 'emergency_request_id']

export async function POST(request: Request) {
  const guard = await guardRequest(request)
  if (!guard.ok) return guard.response

  const body = await readSmallJson(request)
  const patientId = body?.patient_id
  const requestId = body?.emergency_request_id ?? null
  if (!body || Object.keys(body).some((k) => !ALLOWED_KEYS.includes(k)) || typeof patientId !== 'string' || !UUID.test(patientId)
    || (requestId !== null && (typeof requestId !== 'string' || !UUID.test(requestId)))) {
    return fail(400, 'INVALID_INPUT', 'Select a synthetic patient')
  }
  if (!isSyntheticOtpPatient(patientId)) return fail(404, 'NOT_FOUND', 'Patient not available for verification')

  // Read through the caller's RLS-scoped client; existing policy lets doctors/admin read contacts.
  const { data: patient } = await guard.supabase.from('patients').select('id, full_name').eq('id', patientId).maybeSingle()
  const { data: contact } = await guard.supabase
    .from('emergency_contacts').select('name, relationship, phone')
    .eq('patient_id', patientId).eq('is_primary', true).maybeSingle()
  if (!patient || !contact || !String(contact.name).includes('(Synthetic')) {
    return fail(404, 'NOT_FOUND', 'No synthetic emergency contact is registered for this patient')
  }

  try {
    const challenge = await createChallenge(guard.userId, guard.sessionId, patientId, requestId as string | null)
    if (challenge.status !== 'created') return fail(409, 'NOT_ELIGIBLE', 'This emergency request is not awaiting contact verification')
    return NextResponse.json({
      challenge_id: challenge.challengeId,
      expires_at: challenge.expiresAt,
      patient: { id: patient.id, full_name: patient.full_name },
      contact: { name: contact.name, relationship: contact.relationship, masked_phone: maskPhone(String(contact.phone)) },
      access_authorized: false,
    }, { headers: noStore })
  } catch (error) {
    if (error instanceof OtpUnavailableError) return fail(503, 'UNAVAILABLE', 'Verification could not be started. Try again.')
    return fail(500, 'INTERNAL_ERROR', 'Verification could not be started')
  }
}
