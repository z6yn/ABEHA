/**
 * POST /api/emergency/break-glass/request — create an emergency access request (database policy break-glass-v2).
 * The patient is re-resolved server-side from an exact simulated-ABHA match (no client patient id; ambiguity needs
 * manual resolution, AI similarity is never identity). The hospital must be covered by the actor's administrator-
 * granted permission and the pathway explicitly allowed. A created request is only PENDING: no OTP receipt is
 * accepted here — for the contact pathway the code is verified next, bound to this request, and the receipt is
 * consumed by the separate authorization step. Denials are persisted by the database.
 */
import { NextResponse } from 'next/server'
import { breakGlassRequestSchema } from '@/lib/break-glass'
import { createRequest, identifyPatient } from '@/services/emergency/break-glass'
import { fail, failFrom, guard, noStore, readJson } from '../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const g = await guard(request, { mutating: true })
  if (!g.ok) return g.response
  const parsed = breakGlassRequestSchema.safeParse(await readJson(request))
  if (!parsed.success) return fail(400, 'INVALID_INPUT', parsed.error.issues[0]?.message?.slice(0, 120) ?? 'Invalid emergency request')
  try {
    const identity = await identifyPatient(parsed.data.simulated_abha)
    if (identity.status !== 'identified') {
      return fail(identity.status === 'ambiguous' ? 409 : 404, 'IDENTITY_NOT_CONFIRMED', 'Patient identity must be resolved before an emergency request')
    }
    const result = await createRequest(g.userId, identity.patient_id, parsed.data)
    if (result.status === 'denied') {
      return fail(403, 'REQUEST_DENIED', 'Emergency request denied', { reason: result.reason, status: 'denied' })
    }
    const contact = parsed.data.pathway === 'contact_verification'
    return NextResponse.json({ status: 'pending', request_id: result.request_id, pathway: parsed.data.pathway,
      // The internal patient id is only needed to bind the contact-verification challenge to this request.
      patient_id: contact ? identity.patient_id : undefined,
      message: contact
        ? 'Request recorded. Verify the synthetic emergency contact for this request, then request authorization.'
        : 'Request recorded. Authorization is a separate step and has not been granted.' }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
