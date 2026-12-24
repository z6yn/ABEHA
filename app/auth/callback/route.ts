import { createClient } from '@/services/supabase/server'
import { ensureUserProfile } from '@/services/auth/profile'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error && data.user) {
      try {
        const profile = await ensureUserProfile(data.user)
        const redirectPaths: Record<string, string> = {
          patient: '/patient',
          doctor: '/doctor',
          hospital_staff: '/staff',
          emergency_personnel: '/emergency',
          admin: '/admin',
        }
        const targetPath = redirectPaths[profile.role] ?? '/patient'
        return NextResponse.redirect(`${origin}${targetPath}`)
      } catch (profileErr) {
        console.error('[auth/callback] Error creating profile after email confirmation:', profileErr)
        return NextResponse.redirect(`${origin}/login?confirmed=true`)
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=email_verification_failed`)
}
