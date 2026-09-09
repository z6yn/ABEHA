import { redirect } from 'next/navigation'
import { getUser, getUserProfile, getRoleRedirectPath } from '@/services/auth/session'

/**
 * Landing page — redirects authenticated users to their role dashboard.
 * Unauthenticated users are redirected to the login page.
 */
export default async function HomePage() {
  const user = await getUser()

  if (!user) {
    redirect('/login')
  }

  const profile = await getUserProfile()

  if (!profile) {
    redirect('/login')
  }

  redirect(getRoleRedirectPath(profile.role))
}
