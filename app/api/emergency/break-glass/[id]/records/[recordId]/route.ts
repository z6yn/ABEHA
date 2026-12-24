/**
 * GET /api/emergency/break-glass/{id}/records/{recordId} — read-only emergency record delivery (Phase 7K fix).
 * Order: production gate (ENABLE_EMERGENCY_ACCESS) → authenticated actor → services/emergency/record-delivery
 * (database decision on every request, descriptor kept server-side, existing storage helper, existing AES-256-GCM
 * decrypt with AAD checks, outcome recorded). Failures are generic; responses are no-store.
 */
import { NextResponse } from 'next/server'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { deliverEmergencyRecord } from '@/services/emergency/record-delivery'
import { fail, guard, noStore, UUID } from '../../../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string; recordId: string }> }) {
  if (!isEmergencyWorkflowEnabled()) return fail(503, 'EMERGENCY_ACCESS_DISABLED', 'Real emergency record access is disabled in this deployment')
  const g = await guard(request)
  if (!g.ok) return g.response
  const { id, recordId } = await params
  if (!UUID.test(id) || !UUID.test(recordId)) return fail(404, 'NOT_AVAILABLE', 'Record not available under this emergency grant')
  const result = await deliverEmergencyRecord(g.userId, id, recordId)
  if (!result.ok) return fail(result.status, result.code, result.message)
  return new NextResponse(new Uint8Array(result.body), { status: 200, headers: { ...noStore, Expires: '0',
    'X-Content-Type-Options': 'nosniff', 'Content-Type': result.contentType,
    'Content-Disposition': `attachment; filename="${result.fileName}"` } })
}
