import { NextResponse } from 'next/server'
import { createClient } from '@/services/supabase/server'
import { AI_DEMO_ROLES, demoRequestSchema } from '@/lib/ai-demo'
import { DemoError, readLimitedJson, runSyntheticDemo } from '@/services/ai/demo-service'

export const runtime = 'nodejs'
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const client = await createClient()
    const { data: { user }, error } = await client.auth.getUser()
    if (error || !user) return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to use the synthetic AI demo' } }, { status: 401, headers })
    const { data: profile, error: profileError } = await client.from('users_profile').select('role').eq('user_id', user.id).single()
    if (profileError || !profile || !(AI_DEMO_ROLES as readonly string[]).includes(profile.role)) {
      return NextResponse.json({ error: { code: 'FORBIDDEN', message: 'An authorized hospital role is required' } }, { status: 403, headers })
    }
    const parsed = demoRequestSchema.safeParse(await readLimitedJson(request, 2048))
    if (!parsed.success) throw new DemoError(400, 'INVALID_INPUT', 'Choose a synthetic case, mode and valid identity fields')
    return NextResponse.json(await runSyntheticDemo(parsed.data), { headers })
  } catch (error) {
    const known = error instanceof DemoError
    return NextResponse.json({ error: { code: known ? error.code : 'INTERNAL_ERROR',
      message: known ? error.message : 'AI demo could not process the request' } }, { status: known ? error.status : 500, headers })
  }
}
