/**
 * POST /api/demo/queue/decision — clinician action on a synthetic queue entry (persisted, migration 007):
 *   {"action":"mark_reviewed","reference":"SYN-ED-004","expected_version":0}
 *   {"action":"override_priority","reference":"SYN-ED-004","expected_version":1,"priority":"immediate","reason":"..."}
 *   {"action":"reassessment_note","reference":"SYN-ED-004","expected_version":2,"note":"..."}
 * A stale expected_version returns 409 so a concurrent clinician decision is never silently overwritten.
 */
import { NextResponse } from 'next/server'
import { decisionRequestSchema } from '@/lib/emergency-demo'
import { readLimitedJson } from '@/services/ai/demo-service'
import { applyDecision, fetchAiQueue } from '@/services/emergency/demo-queue'
import { fail, failFrom, guardDemo, noStore } from '../../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const guard = await guardDemo(request, { mutating: true })
  if (!guard.ok) return guard.response
  try {
    const parsed = decisionRequestSchema.safeParse(await readLimitedJson(request, 2048))
    if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Invalid clinician decision (an override needs a priority and a reason of at least 10 characters)')
    const decision = await applyDecision(guard.supabase, parsed.data, await fetchAiQueue())
    return NextResponse.json({ reference: parsed.data.reference, clinician: decision, access_authorized: false }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
