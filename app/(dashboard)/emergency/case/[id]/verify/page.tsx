import type { Metadata } from 'next'
import { WorkflowShell } from '@/components/emergency/workflow/WorkflowShell'
import { VerifyStep } from '@/components/emergency/workflow/VerifyStep'
import { requireStep } from '../../guard'

export const metadata: Metadata = { title: 'Verify Emergency Contact' }
export const dynamic = 'force-dynamic'

export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { view } = await requireStep(params, 'verify')
  return <WorkflowShell step="verify" view={view} title="Verify the emergency contact" description="Records stay locked until the patient's emergency contact approves temporary access.">
    <VerifyStep key={view.access.status} initial={view} />
  </WorkflowShell>
}
