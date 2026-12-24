import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { AI_DEMO_ROLES } from '@/lib/ai-demo'

// Routes that don't require authentication
const PUBLIC_ROUTES = ['/login', '/register', '/unauthorized', '/', '/auth/callback']
// Unauthenticated by necessity; the route itself is development-only and same-origin only.
const PUBLIC_API_ROUTES = ['/api/auth/demo-login']

// Routes requiring specific roles (prefix-matched)
const ROLE_ROUTES: Record<string, string[]> = {
  '/patient': ['patient', 'admin'],
  '/doctor': ['doctor', 'admin'],
  '/staff': ['hospital_staff', 'admin'],
  '/emergency': ['emergency_personnel', 'admin'],
  '/admin': ['admin'],
  '/audit': ['admin'],
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  if (PUBLIC_API_ROUTES.includes(pathname)) {
    return supabaseResponse
  }

  // Allow public routes
  if (PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    // If logged in and hitting login/register, redirect to dashboard
    if (user && (pathname === '/login' || pathname === '/register')) {
      const { data: profile } = await supabase
        .from('users_profile')
        .select('role')
        .eq('user_id', user.id)
        .single()

      const role = profile?.role ?? 'patient'
      const redirectPaths: Record<string, string> = {
        patient: '/patient',
        doctor: '/doctor',
        hospital_staff: '/staff',
        emergency_personnel: '/emergency',
        admin: '/admin',
      }

      return NextResponse.redirect(
        new URL(redirectPaths[role] ?? '/patient', request.url)
      )
    }
    return supabaseResponse
  }

  // Require authentication for all other routes
  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Check role-based access
  // The fixture-only AI page has a separate policy from emergency access.
  // Match exactly so sibling/child emergency routes retain their restrictions.
  const isAiDemoPage = pathname === '/emergency/identify'
  const allowedRoles: readonly string[] | undefined = isAiDemoPage
    ? AI_DEMO_ROLES
    : Object.entries(ROLE_ROUTES).find(([route]) => pathname.startsWith(route))?.[1]

  if (allowedRoles) {
    const { data: profile, error: profileError } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (isAiDemoPage && (profileError || !profile)) {
      return NextResponse.redirect(new URL('/unauthorized', request.url))
    }

    if (!profile) {
      // Authenticated user with missing profile row (e.g. interrupted signup)
      // Safely default to non-privileged candidate role to allow dashboard self-healing
      const candidateRole = user.user_metadata?.role === 'doctor' ? 'doctor' : 'patient'
      if (!allowedRoles.includes(candidateRole)) {
        return NextResponse.redirect(new URL('/unauthorized', request.url))
      }
      return supabaseResponse
    }

    if (!allowedRoles.includes(profile.role)) {
      return NextResponse.redirect(new URL('/unauthorized', request.url))
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
