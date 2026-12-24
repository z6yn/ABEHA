/** POST /api/emergency/break-glass/{id}/revoke {"reason": "..."} — grant holder or administrator; reason required. */
import { NextResponse } from 'next/server'
import { revokeSchema } from '@/lib/break-glass'
import { revokeRequest } from '@/services/emergency/break-glass'
import { fail, failFrom, guard, noStore, readJson, UUID } from '../../shared'

export const runtime = 'nodejs'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { mutating: true })
  if (!g.ok) return g.response
  const { id } = await params
  if (!UUID.test(id)) return fail(400, 'INVALID_INPUT', 'Invalid request id')
  const parsed = revokeSchema.safeParse(await readJson(request))
  if (!parsed.success) return fail(400, 'INVALID_INPUT', 'A revocation reason of at least 10 characters is required')
  try {
    const result = await revokeRequest(g.userId, id, parsed.data.reason)
    if (result.status !== 'revoked') return fail(403, 'REVOCATION_DENIED', 'Revocation denied', { reason: result.reason })
    return NextResponse.json({ status: 'revoked' }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
