import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/services/supabase/server'
import { ensureUserProfile, isPrivilegedRole } from '@/services/auth/profile'
import { PUBLIC_REGISTER_ROLES } from '@/lib/validations/auth'

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized: active authenticated session required' },
        { status: 401 }
      )
    }

    let requestedRole: string | undefined

    try {
      const body = await request.json()
      if (body && typeof body === 'object' && body.role) {
        if (isPrivilegedRole(body.role)) {
          return NextResponse.json(
            { error: 'Forbidden: privileged roles cannot be self-assigned' },
            { status: 403 }
          )
        }

        if (!PUBLIC_REGISTER_ROLES.includes(body.role)) {
          return NextResponse.json(
            { error: 'Invalid role requested' },
            { status: 400 }
          )
        }

        requestedRole = body.role
      }
    } catch {
      // Body is optional (e.g. login recovery without body)
    }

    const profile = await ensureUserProfile(user, requestedRole)

    return NextResponse.json({
      success: true,
      profile,
    })
  } catch (error: unknown) {
    console.error('[/api/auth/profile] Error:', error)
    const message = error instanceof Error ? error.message : 'Internal server error'
    return NextResponse.json(
      { error: message },
      { status: 500 }
    )
  }
}
