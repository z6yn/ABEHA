import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmergencyQueueBoard } from '@/components/emergency/EmergencyQueueBoard'

export const metadata: Metadata = { title: 'Emergency Queue' }
export const dynamic = 'force-dynamic'

export default async function EmergencyQueuePage() {
  await requireRole(['doctor', 'admin'])
  return (
    <>
      <Header title="Emergency Queue" />
      <DashboardShell>
        <PageHeader
          title="Emergency department queue"
          description="Synthetic arrivals with an experimental, system-suggested order. You review each case and set the priority that counts."
        />
        <EmergencyQueueBoard />
      </DashboardShell>
    </>
  )
}
