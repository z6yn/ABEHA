/**
 * POST /api/emergency/contact-verification/simulate-access
 *   {"verification_receipt":"<hex>","patient_id":"<uuid>","reason":"<20-300 chars>"}
 *
 * DEVELOPMENT-ONLY SYNTHETIC SIMULATION. Same gate as the verification routes (dev + flag + configured code,
 * same-origin, authenticated, existing emergency requester role). It then runs a SEPARATE simulated
 * authorization check and returns a fixed synthetic preview. It never reads Supabase medical_records, never
 * decrypts IPFS content, and never changes the real (disabled) emergency-access workflow.
 */
import { NextResponse } from 'next/server'
import { simulationRequestSchema, SYNTHETIC_EMERGENCY_PREVIEW } from '@/lib/emergency-demo'
import { consumeVerificationReceipt, isSyntheticOtpPatient } from '@/services/emergency/demo-otp'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordDemoEvent } from '@/services/emergency/demo-audit'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { fail, guardRequest, noStore, readSmallJson } from '../shared'

export const runtime = 'nodejs'
const PREVIEW_TTL_MS = 15 * 60 * 1000

export async function POST(request: Request) {
  const guard = await guardRequest(request)
  if (!guard.ok) return guard.response

  const parsed = simulationRequestSchema.safeParse(await readSmallJson(request))
  if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Provide the verification receipt, patient and a reason of at least 20 characters')
  const { verification_receipt, patient_id, reason } = parsed.data

  // Separate simulated authorization check — each condition is evaluated and reported.
  const checks = {
    synthetic_patient: isSyntheticOtpPatient(patient_id),
    contact_verified_receipt: false,
    documented_reason: reason.length >= 20,
    permitted_role: true, // enforced by guardRequest (doctor, emergency_personnel, admin)
  }
  if (checks.synthetic_patient) {
    try {
      // Simulation receipts are those NOT bound to an emergency request; atomic single-use consume in the DB.
      checks.contact_verified_receipt = await consumeVerificationReceipt(verification_receipt, guard.userId, guard.sessionId,
        patient_id, null, 'synthetic_simulation')
    } catch {
      return fail(503, 'UNAVAILABLE', 'The verification receipt could not be checked. Verify the emergency contact again.')
    }
  }
  const granted = Object.values(checks).every(Boolean)
  // Fail closed: the synthetic preview is only shown once its demonstration event is persisted.
  try {
    await recordDemoEvent(guard.supabase as unknown as SupabaseClient,
      granted ? 'simulated_emergency_access_granted' : 'simulated_emergency_access_denied', 'SYN-ALICE',
      granted ? 'Synthetic preview shown after contact verification and simulated authorization check' : 'Simulated authorization check failed')
  } catch {
    return fail(503, 'EVENT_NOT_RECORDED', 'The simulation could not be recorded, so no preview was shown.')
  }

  const base = {
    simulation: true, synthetic: true, checks,
    real_record_access_authorized: false, access_authorized: false,
    production_emergency_access: isEmergencyWorkflowEnabled() ? 'enabled' : 'disabled',
  }
  if (!granted) {
    return NextResponse.json({ ...base, simulated_authorization: 'denied',
      error: { code: 'SIMULATION_DENIED', message: 'Simulated authorization denied. Verify the emergency contact again.' } },
    { status: 403, headers: noStore })
  }
  return NextResponse.json({ ...base, simulated_authorization: 'granted',
    expires_at: new Date(Date.now() + PREVIEW_TTL_MS).toISOString(),
    preview: SYNTHETIC_EMERGENCY_PREVIEW,
    message: 'Synthetic demonstration only. No real medical record was retrieved or decrypted.' }, { headers: noStore })
}
