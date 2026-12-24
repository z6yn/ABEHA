/**
 * Auth session helpers — server-side
 * Provides utilities for working with the authenticated user and their profile.
 */

import { cache } from 'react'
import { createClient } from '@/services/supabase/server'
import { redirect } from 'next/navigation'
import type { UserProfile, UserRole } from '@/lib/types/database'

// Request-scoped memoisation: React `cache()` shares a result only within a single
// server render (one incoming request), so the layout and page do not repeat the same
// GoTrue / users_profile lookups. Nothing persists across requests, every request still
// verifies the session server-side, and middleware (a separate runtime) is unaffected.
// Only identity lookups are memoised here — never consent, emergency-access or other
// authorization decisions, which callers must keep evaluating per call.

/**
 * Get the current user's Supabase auth session.
 * Returns null if no session exists.
 */
export async function getSession() {
  const supabase = await createClient()
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()

  if (error) {
    console.error('[Auth] Session error:', error.message)
    return null
  }

  return session
}

/**
 * Get the current authenticated user.
 * Returns null if not authenticated.
 */
export const getUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) return null
  return user
})

/**
 * Get the current user's profile from users_profile.
 * Returns null if not authenticated or profile not found.
 */
export const getUserProfile = cache(async (): Promise<UserProfile | null> => {
  const user = await getUser()
  if (!user) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('users_profile')
    .select('*')
    .eq('user_id', user.id)
    .single()

  if (error || !data) {
    try {
      const { ensureUserProfile } = await import('@/services/auth/profile')
      return await ensureUserProfile(user)
    } catch (recoveryError: any) {
      console.error('[Auth] Profile recovery error:', recoveryError?.message)
      return null
    }
  }

  return data as UserProfile
})

/**
 * Require authentication. Redirects to /login if not authenticated.
 */
export async function requireAuth() {
  const user = await getUser()
  if (!user) {
    redirect('/login')
  }
  return user
}

/**
 * Require a specific role. Redirects to /unauthorized if role doesn't match.
 */
export async function requireRole(allowedRoles: UserRole[]) {
  const profile = await getUserProfile()
  if (!profile) {
    redirect('/login')
  }

  if (!allowedRoles.includes(profile.role)) {
    redirect('/unauthorized')
  }

  return profile
}

/**
 * Get the default redirect path for a given role after login.
 */
export function getRoleRedirectPath(role: UserRole): string {
  const paths: Record<UserRole, string> = {
    patient: '/patient',
    doctor: '/doctor',
    hospital_staff: '/staff',
    emergency_personnel: '/emergency',
    admin: '/admin',
  }
  return paths[role] ?? '/dashboard'
}
