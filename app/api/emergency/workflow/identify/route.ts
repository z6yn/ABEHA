/** POST /api/emergency/workflow/identify: ranks synthetic candidates. Confirms nothing. */
import { NextResponse } from 'next/server'
import { identifyRequestSchema } from '@/lib/emergency-workflow'
import { readLimitedJson } from '@/services/ai/demo-service'
import { matchIdentity } from '@/services/emergency/workflow/ai'
import { rememberMatch } from '@/services/emergency/workflow/store'
import { fail, failFrom, guardWorkflow, noStore } from '../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const guard = await guardWorkflow(request, { mutating: true })
  if (!guard.ok) return guard.response
  try {
    const parsed = identifyRequestSchema.safeParse(await readLimitedJson(request, 2048))
    if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Check the search details')
    const match = rememberMatch(guard.userId, parsed.data.scenario_id, await matchIdentity(parsed.data.fields))
    return NextResponse.json({ match }, { headers: noStore })
  } catch (error) { return failFrom(error) }
}
