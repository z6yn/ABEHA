import { requireAuth, getUserProfile } from '@/services/auth/session'
import { redirect } from 'next/navigation'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNavProvider } from '@/components/layout/MobileNavContext'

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

  return (
    <MobileNavProvider>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar
          role={profile.role}
          fullName={profile.full_name}
          email={profile.email}
        />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>
      </div>
    </MobileNavProvider>
  )
}
