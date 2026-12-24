import type { Metadata } from 'next'
import { WorkflowShell } from '@/components/emergency/workflow/WorkflowShell'
import { AccessGate } from '@/components/emergency/workflow/AccessTimer'
import { RecordsWorkspace } from '@/components/emergency/workflow/RecordsWorkspace'
import { getWorkspace } from '@/services/emergency/workflow/store'
import { requireStep } from '../../guard'

export const metadata: Metadata = { title: 'Emergency Patient Workspace' }
export const dynamic = 'force-dynamic'

export default async function RecordsPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId, view } = await requireStep(params, 'records')
  return <WorkflowShell step="records" view={view} title="Medical records" description="Read-only and time-limited. Historical information may be out of date, so confirm anything critical.">
    <AccessGate expiresAt={view.access.expiresAt!} verifyHref={`/emergency/case/${view.id}/verify`}>
      <RecordsWorkspace view={view} profile={getWorkspace(userId, view.id)} />
    </AccessGate>
  </WorkflowShell>
}
