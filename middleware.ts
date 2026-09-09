import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Routes that don't require authentication
const PUBLIC_ROUTES = ['/login', '/register', '/unauthorized', '/']

// Routes requiring specific roles (prefix-matched)
const ROLE_ROUTES: Record<string, string[]> = {
  '/patient': ['patient', 'admin'],
  '/doctor': ['doctor', 'admin'],
  '/staff': ['hospital_staff', 'admin'],
  '/emergency': ['emergency_personnel', 'admin'],
  '/admin': ['admin'],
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
  const matchedRoute = Object.entries(ROLE_ROUTES).find(([route]) =>
    pathname.startsWith(route)
  )

  if (matchedRoute) {
    const [, allowedRoles] = matchedRoute
    const { data: profile } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (!profile || !allowedRoles.includes(profile.role)) {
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
