/**
 * Phase 7J break-glass route guard: authenticated session (role is NOT trusted from the client and NOT pre-filtered
 * here, so every attempt reaches the database policy and denials are persisted), same-origin for writes,
 * no-store responses, and errors that never echo input.
 */
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { BreakGlassError } from '@/services/emergency/break-glass'
import { getSessionId } from '@/services/emergency/demo-otp'

export const noStore = { 'Cache-Control': 'no-store, no-cache, must-revalidate, private', Pragma: 'no-cache' }
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function fail(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message }, ...extra }, { status, headers: noStore })
}
export function failFrom(error: unknown) {
  return error instanceof BreakGlassError ? fail(error.status, error.code, error.message) : fail(500, 'INTERNAL_ERROR', 'Request could not be processed')
}
export async function readJson(request: Request, limit = 2048): Promise<unknown> {
  const text = await request.text().catch(() => '')
  if (!text || text.length > limit) return null
  try { return JSON.parse(text) } catch { return null }
}

export async function guard(request: Request, { mutating = false, requireSession = false } = {}):
  Promise<{ ok: true; userId: string; sessionId: string | null; userClient: SupabaseClient } | { ok: false; response: NextResponse }> {
  if (mutating && !isSameOriginRequest(request)) return { ok: false, response: fail(403, 'FORBIDDEN', 'Cross-origin request rejected') }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'Authentication required') }
  const sessionId = requireSession ? await getSessionId(supabase as never) : null
  if (requireSession && !sessionId) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'A verified session is required') }
  return { ok: true, userId: user.id, sessionId, userClient: supabase as unknown as SupabaseClient }
}
