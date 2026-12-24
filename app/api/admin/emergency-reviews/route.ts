/**
 * /api/admin/emergency-reviews
 *   GET  — emergency requests for post-event review (actor, patient reference, hospital, justification, pathway,
 *          contact verification, records accessed, window, revocation, audit timeline, prior reviews)
 *   POST {"request_id", "status": reviewed|follow_up_required|flagged_for_investigation, "finding", "follow_up"?}
 * The database checks the reviewer (auth.uid(); admin, or hospital staff of the request hospital; never the requester).
 * Reviews are append-only; the audit history is never modified.
 */
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { addReview, AdminActionError, listReviews, reviewSchema } from '@/services/emergency/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const noStore = { 'Cache-Control': 'no-store, private' }
const fail = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: noStore })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function userClient() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user ? (supabase as unknown as SupabaseClient) : null
}
const failFrom = (error: unknown) =>
  error instanceof AdminActionError ? fail(error.status, error.code, error.message) : fail(500, 'INTERNAL_ERROR', 'Request failed')

export async function GET() {
  const client = await userClient()
  if (!client) return fail(401, 'UNAUTHORIZED', 'Authentication required')
  try {
    return NextResponse.json({ requests: await listReviews(client) }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return fail(403, 'FORBIDDEN', 'Cross-origin request rejected')
  const client = await userClient()
  if (!client) return fail(401, 'UNAUTHORIZED', 'Authentication required')
  const text = await request.text().catch(() => '')
  let body: Record<string, unknown> | null = null
  try { body = text.length <= 4096 ? JSON.parse(text) : null } catch { body = null }
  if (!body || typeof body !== 'object' || typeof body.request_id !== 'string' || !UUID.test(body.request_id)) {
    return fail(400, 'INVALID_INPUT', 'Invalid review')
  }
  const { request_id, ...rest } = body
  const parsed = reviewSchema.safeParse(rest)
  if (!parsed.success) return fail(400, 'INVALID_INPUT', parsed.error.issues[0]?.message?.slice(0, 120) ?? 'Invalid review')
  try {
    return NextResponse.json(await addReview(client, request_id as string, parsed.data), { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
