import { requireAuth, getUserProfile } from '@/services/auth/session'
import { redirect } from 'next/navigation'
import { createClient } from '@/services/supabase/server'
import { Sidebar } from '@/components/layout/Sidebar'
import { CommandMenu } from '@/components/layout/CommandMenu'
import { MobileNavProvider } from '@/components/layout/MobileNavContext'
import { DemoModeBanner } from '@/components/shared/DemoModeBanner'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireAuth()
  const profile = await getUserProfile()

  if (!profile) {
    redirect('/login')
  }

  // Only patients have a notifications inbox. The count is read with the user's own
  // session (RLS applies); a failed read simply hides the unread indicator.
  let unreadNotifications: number | null = null
  if (profile.role === 'patient') {
    try {
      const supabase = await createClient()
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', profile.user_id)
        .eq('is_read', false)
      unreadNotifications = count ?? 0
    } catch {
      unreadNotifications = 0
    }
  }

  return (
    <MobileNavProvider
      user={{
        role: profile.role,
        fullName: profile.full_name,
        email: profile.email,
        unreadNotifications,
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      <div className="flex h-dvh overflow-hidden bg-background">
        <Sidebar
          role={profile.role}
          fullName={profile.full_name}
          email={profile.email}
        />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <DemoModeBanner />
          {children}
        </div>
      </div>
      <CommandMenu role={profile.role} />
    </MobileNavProvider>
  )
}
