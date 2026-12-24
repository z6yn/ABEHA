/**
 * Guard for Phase 7 synthetic demonstration routes: authenticated user whose users_profile role is doctor or
 * admin; state-changing requests must also be same-origin. Returns the caller's own Supabase client so all
 * persistence runs under RLS. Errors never echo input.
 */
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { QUEUE_DEMO_ROLES } from '@/lib/emergency-demo'
import { DemoError } from '@/services/ai/demo-service'

export const noStore = { 'Cache-Control': 'no-store' }

export function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: noStore })
}

export function failFrom(error: unknown) {
  return error instanceof DemoError ? fail(error.status, error.code, error.message) : fail(500, 'INTERNAL_ERROR', 'Request could not be processed')
}

export async function guardDemo(request: Request, { mutating = false } = {}):
  Promise<{ ok: true; userId: string; supabase: SupabaseClient } | { ok: false; response: NextResponse }> {
  if (mutating && !isSameOriginRequest(request)) return { ok: false, response: fail(403, 'FORBIDDEN', 'Cross-origin request rejected') }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'Authentication required') }
  const { data: profile } = await supabase.from('users_profile').select('role').eq('user_id', user.id).single()
  if (!profile || !(QUEUE_DEMO_ROLES as readonly string[]).includes(profile.role)) {
    return { ok: false, response: fail(403, 'FORBIDDEN', 'A doctor or administrator role is required') }
  }
  return { ok: true, userId: user.id, supabase: supabase as unknown as SupabaseClient }
}
