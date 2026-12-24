import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmergencyPersonnelAdmin } from '@/components/emergency/EmergencyPersonnelAdmin'

export const metadata: Metadata = { title: 'Emergency Personnel' }
export const dynamic = 'force-dynamic'

// Admin only (middleware + requireRole); the database re-validates the administrator via auth.uid() on every action.
export default async function EmergencyPersonnelPage() {
  await requireRole(['admin'])
  return (
    <>
      <Header title="Emergency Personnel" />
      <DashboardShell>
        <PageHeader
          title="Emergency personnel permissions"
          description="Grant or revoke emergency permissions for existing accounts, per hospital and with a reason. The history is append-only."
        />
        <EmergencyPersonnelAdmin />
      </DashboardShell>
    </>
  )
}
