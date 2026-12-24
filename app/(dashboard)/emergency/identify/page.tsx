import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmergencyIntelligenceDemo } from '@/components/ai/EmergencyIntelligenceDemo'
import { AI_DEMO_ROLES } from '@/lib/ai-demo'

export const metadata: Metadata = { title: 'AI Decision Support' }

export default async function EmergencyIdentifyPage() {
  await requireRole([...AI_DEMO_ROLES])
  return <>
    <Header title="AI Decision Support" />
    <DashboardShell>
      <PageHeader
        title="AI decision support"
        description="Rank synthetic identity candidates and score a synthetic case. Both outputs are suggestions that need human review."
      />
      <EmergencyIntelligenceDemo />
    </DashboardShell>
  </>
}
