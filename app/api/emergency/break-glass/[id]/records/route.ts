/**
 * GET /api/emergency/break-glass/{id}/records — in-scope record list for an active grant (titles, types, dates only;
 * never storage descriptors). Re-checked in the database on every call; the listing is audited.
 */
import { NextResponse } from 'next/server'
import { listGrantRecords } from '@/services/emergency/break-glass'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { fail, failFrom, guard, noStore, UUID } from '../../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isEmergencyWorkflowEnabled()) return fail(503, 'EMERGENCY_ACCESS_DISABLED', 'Real emergency record access is disabled in this deployment')
  const g = await guard(request)
  if (!g.ok) return g.response
  const { id } = await params
  if (!UUID.test(id)) return fail(400, 'INVALID_INPUT', 'Invalid request id')
  try {
    const result = await listGrantRecords(g.userId, id)
    if (result.status !== 'granted') return fail(403, 'ACCESS_DENIED', 'No active emergency grant', { reason: result.reason })
    return NextResponse.json({ records: result.records ?? [] }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
