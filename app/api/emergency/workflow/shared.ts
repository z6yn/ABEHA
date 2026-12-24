/** Guard for the synthetic emergency workflow: demo switch, signed-in user, emergency role, same origin for writes. */
import type { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/services/supabase/server'
import { isSameOriginRequest } from '@/services/auth/demo-login'
import { isWorkflowDemoEnabled } from '@/services/emergency/workflow/store'
import { WORKFLOW_ROLES } from '@/lib/emergency-workflow'
import { fail, failFrom, noStore } from '@/app/api/demo/shared'

export { fail, failFrom, noStore }

export async function guardWorkflow(request: Request, { mutating = false } = {}):
  Promise<{ ok: true; userId: string; supabase: SupabaseClient } | { ok: false; response: NextResponse }> {
  if (!isWorkflowDemoEnabled()) return { ok: false, response: fail(404, 'NOT_AVAILABLE', 'The synthetic emergency workflow is not available') }
  if (mutating && !isSameOriginRequest(request)) return { ok: false, response: fail(403, 'FORBIDDEN', 'Cross-origin request rejected') }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, response: fail(401, 'UNAUTHORIZED', 'Authentication required') }
  const { data: profile } = await supabase.from('users_profile').select('role').eq('user_id', user.id).single()
  if (!profile || !(WORKFLOW_ROLES as readonly string[]).includes(profile.role)) {
    return { ok: false, response: fail(403, 'FORBIDDEN', 'An emergency personnel role is required') }
  }
  return { ok: true, userId: user.id, supabase: supabase as unknown as SupabaseClient }
}
