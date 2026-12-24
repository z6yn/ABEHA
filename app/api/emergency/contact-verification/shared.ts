/**
 * Shared guard for the emergency-contact verification simulation routes.
 * Order: feature gate (dev + flag + configured code + HMAC secret) → same-origin → authenticated user → verified
 * session id (for session binding) → existing emergency requester role check (doctor, emergency_personnel, admin).
 */
import { NextResponse } from 'next/server'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { getSessionId, isDemoOtpEnabled } from '@/services/emergency/demo-otp'
import { validateEmergencyRequesterRole } from '@/services/emergency/emergency-service'

export const noStore = { 'Cache-Control': 'no-store' }

export function fail(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message }, ...extra }, { status, headers: noStore })
}

export async function readSmallJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => '')
  if (!text || text.length > 512) return null
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

type Guard =
  | { ok: true; userId: string; sessionId: string; supabase: Awaited<ReturnType<typeof createClient>> }
  | { ok: false; response: NextResponse }

export async function guardRequest(request: Request): Promise<Guard> {
  if (!isDemoOtpEnabled()) return { ok: false, response: fail(404, 'NOT_AVAILABLE', 'Emergency contact verification is not available') }
  if (!isSameOriginRequest(request)) return { ok: false, response: fail(403, 'FORBIDDEN', 'Cross-origin request rejected') }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'Authentication required') }
  const sessionId = await getSessionId(supabase as never)
  if (!sessionId) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'A verified session is required') }
  const { data: profile } = await supabase.from('users_profile').select('role').eq('user_id', user.id).single()
  if (!validateEmergencyRequesterRole(profile?.role).allowed) {
    return { ok: false, response: fail(403, 'FORBIDDEN', 'Your role cannot perform emergency contact verification') }
  }
  return { ok: true, userId: user.id, sessionId, supabase }
}
