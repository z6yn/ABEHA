/** POST /api/emergency/workflow/cases/[id]: one workflow action on the caller's own synthetic case. */
import { NextResponse } from 'next/server'
import { caseActionSchema } from '@/lib/emergency-workflow'
import { readLimitedJson } from '@/services/ai/demo-service'
import { runAction } from '@/services/emergency/workflow/store'
import { fail, failFrom, guardWorkflow, noStore } from '../../shared'

export const runtime = 'nodejs'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWorkflow(request, { mutating: true })
  if (!guard.ok) return guard.response
  try {
    const parsed = caseActionSchema.safeParse(await readLimitedJson(request, 2048))
    if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Check the values and try again')
    return NextResponse.json({ case: await runAction(guard.userId, (await params).id, parsed.data) }, { headers: noStore })
  } catch (error) { return failFrom(error) }
}
