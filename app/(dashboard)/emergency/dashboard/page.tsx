import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { BreakGlassWorkflow } from '@/components/emergency/BreakGlassWorkflow'

export const metadata: Metadata = { title: 'Emergency Dashboard' }
export const dynamic = 'force-dynamic'

// Page access follows the existing /emergency route policy (emergency_personnel, admin). Opening the page grants
// nothing: every request and authorization is decided server-side by the break-glass-v2 database policy.
export default async function EmergencyDashboardPage() {
  await requireRole(['emergency_personnel', 'admin'])
  return (
    <>
      <Header title="Emergency Dashboard" />
      <DashboardShell>
        <PageHeader
          title="Emergency dashboard"
          description="Identify the patient, document the reason, then follow contact verification or break-glass. Authorisation is decided independently by the server-side policy, and every step is audited."
        />
        <BreakGlassWorkflow />
      </DashboardShell>
    </>
  )
}
