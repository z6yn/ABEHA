/** POST /api/emergency/workflow/cases: opens a synthetic case for the candidate the clinician confirmed. */
import { NextResponse } from 'next/server'
import { createCaseSchema } from '@/lib/emergency-workflow'
import { readLimitedJson } from '@/services/ai/demo-service'
import { confirmCandidate } from '@/services/emergency/workflow/store'
import { fail, failFrom, guardWorkflow, noStore } from '../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const guard = await guardWorkflow(request, { mutating: true })
  if (!guard.ok) return guard.response
  try {
    const parsed = createCaseSchema.safeParse(await readLimitedJson(request, 1024))
    if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Choose a candidate to confirm')
    return NextResponse.json({ case: confirmCandidate(guard.userId, parsed.data.match_id, parsed.data.candidate_reference) }, { headers: noStore })
  } catch (error) { return failFrom(error) }
}
