/**
 * POST /api/auth/demo-login — development-only quick login for EXISTING synthetic demo accounts.
 *
 * Body: {"role": "patient" | "doctor" | "hospital_staff" | "admin" | "emergency_personnel"} (allowlisted; no user IDs or
 * role claims accepted). Signs in with server-held credentials through the normal Supabase cookie
 * session, then verifies users_profile.role equals the selected role; on mismatch the session is
 * signed out. Responses never contain credentials or tokens.
 */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/services/supabase/server'
import {
  DEMO_REDIRECTS,
  DEMO_ROLES,
  getDemoCredentials,
  isDemoLoginEnabled,
  isSameOriginRequest,
  roleMatches,
} from '@/services/auth/demo-login'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'no-store' }
const bodySchema = z.object({ role: z.enum(DEMO_ROLES) }).strict()

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers })
}

export async function POST(request: Request) {
  if (!isDemoLoginEnabled()) return fail(404, 'NOT_AVAILABLE', 'Demo login is not available')
  if (!isSameOriginRequest(request)) return fail(403, 'FORBIDDEN', 'Cross-origin demo login is not allowed')

  const text = await request.text().catch(() => '')
  if (text.length > 200) return fail(400, 'INVALID_INPUT', 'Invalid demo role')
  let parsed
  try {
    parsed = bodySchema.safeParse(JSON.parse(text))
  } catch {
    return fail(400, 'INVALID_INPUT', 'Invalid demo role')
  }
  if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Invalid demo role')
  const role = parsed.data.role

  const credentials = getDemoCredentials(role)
  if (!credentials) return fail(409, 'NOT_CONFIGURED', 'Demo account not configured')

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(credentials)
  if (error || !data.user) return fail(401, 'SIGN_IN_FAILED', 'Demo sign-in failed')

  const { data: profile, error: profileError } = await supabase
    .from('users_profile')
    .select('role')
    .eq('user_id', data.user.id)
    .single()

  if (profileError || !roleMatches(role, profile?.role)) {
    await supabase.auth.signOut()
    return fail(403, 'ROLE_MISMATCH', 'Demo account role does not match the selected shortcut')
  }

  return NextResponse.json({ redirect: DEMO_REDIRECTS[role] }, { headers })
}
