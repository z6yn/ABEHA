/**
 * POST /api/emergency/break-glass/{id}/authorize  {"verification_receipt"?: "<hex>"}
 * Independent server-side authorization (database policy break-glass-v2). Contact pathway: the single-use receipt is
 * hashed here and consumed inside the authorization transaction, bound to this request, actor, session and patient.
 * Break-glass: no receipt is used (OTP never authorizes break-glass); explicit pathway permission, justification and
 * the recorded consent bypass are required. Grants are read-only, scoped, 30 minutes, revocable and need post-event
 * review. With ENABLE_EMERGENCY_ACCESS=false every authorization is denied (and persisted).
 */
import { NextResponse } from 'next/server'
import { authorizeSchema } from '@/lib/break-glass'
import { authorizeRequest } from '@/services/emergency/break-glass'
import { fail, failFrom, guard, noStore, readJson, UUID } from '../../shared'

export const runtime = 'nodejs'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { mutating: true, requireSession: true })
  if (!g.ok) return g.response
  const { id } = await params
  if (!UUID.test(id)) return fail(400, 'INVALID_INPUT', 'Invalid request id')
  const parsed = authorizeSchema.safeParse((await readJson(request, 512)) ?? {})
  if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Invalid authorization request')
  try {
    const result = await authorizeRequest(g.userId, id, g.sessionId as string, parsed.data.verification_receipt ?? null)
    if (result.status !== 'granted') return fail(403, 'AUTHORIZATION_DENIED', 'Emergency authorization denied', { status: 'denied', reason: result.reason })
    return NextResponse.json({ status: 'granted', expires_at: result.expires_at, scope: result.scope, read_only: true,
      message: 'Read-only, scoped emergency access granted until the expiry time. Post-event review is required.' }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
