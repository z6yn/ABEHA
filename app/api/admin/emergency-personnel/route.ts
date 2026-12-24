/**
 * /api/admin/emergency-personnel
 *   GET  — existing emergency_personnel accounts with permission status, hospitals, permission history, global switch
 *   POST {"action":"grant", target_user_id, hospital_id, allow_contact_verification, allow_break_glass, reason}
 *        {"action":"revoke", target_user_id, reason}
 * Runs with the caller's own session; the database validates the administrator via auth.uid(). No accounts or roles
 * are created or changed, and the global ENABLE_EMERGENCY_ACCESS switch is only reported, never changed.
 */
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { AdminActionError, grantPermission, grantSchema, listEmergencyPersonnel, listHospitals, listPermissionEvents,
  revokePermission, revokeSchema } from '@/services/emergency/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const noStore = { 'Cache-Control': 'no-store, private' }
const fail = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: noStore })

async function adminClient() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: fail(401, 'UNAUTHORIZED', 'Authentication required') }
  const { data: profile } = await supabase.from('users_profile').select('role').eq('user_id', user.id).single()
  if (profile?.role !== 'admin') return { response: fail(403, 'FORBIDDEN', 'Administrator role required') }
  return { client: supabase as unknown as SupabaseClient }
}

export async function GET() {
  const a = await adminClient()
  if (!a.client) return a.response
  try {
    const [personnel, hospitals, events] = await Promise.all([listEmergencyPersonnel(a.client), listHospitals(a.client), listPermissionEvents(a.client)])
    return NextResponse.json({ personnel, hospitals, events,
      global_emergency_access: isEmergencyWorkflowEnabled() ? 'enabled' : 'disabled' }, { headers: noStore })
  } catch (error) {
    return error instanceof AdminActionError ? fail(error.status, error.code, error.message) : fail(500, 'INTERNAL_ERROR', 'Request failed')
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return fail(403, 'FORBIDDEN', 'Cross-origin request rejected')
  const a = await adminClient()
  if (!a.client) return a.response
  const text = await request.text().catch(() => '')
  let body: Record<string, unknown> | null = null
  try { body = text.length <= 2048 ? JSON.parse(text) : null } catch { body = null }
  if (!body || typeof body !== 'object') return fail(400, 'INVALID_INPUT', 'Invalid request')
  const { action, ...rest } = body
  try {
    if (action === 'grant') {
      const parsed = grantSchema.safeParse(rest)
      if (!parsed.success) return fail(400, 'INVALID_INPUT', parsed.error.issues[0]?.message?.slice(0, 120) ?? 'Invalid grant')
      return NextResponse.json(await grantPermission(a.client, parsed.data), { headers: noStore })
    }
    if (action === 'revoke') {
      const parsed = revokeSchema.safeParse(rest)
      if (!parsed.success) return fail(400, 'INVALID_INPUT', 'A reason of 10-300 characters is required')
      return NextResponse.json(await revokePermission(a.client, parsed.data), { headers: noStore })
    }
    return fail(400, 'INVALID_INPUT', 'Unknown action')
  } catch (error) {
    return error instanceof AdminActionError ? fail(error.status, error.code, error.message) : fail(500, 'INTERNAL_ERROR', 'Request failed')
  }
}
