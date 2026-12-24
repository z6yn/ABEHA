import type { Metadata } from 'next'
import { WorkflowShell } from '@/components/emergency/workflow/WorkflowShell'
import { IdentifyStep } from '@/components/emergency/workflow/IdentifyStep'
import { requireWorkflowUser } from '../guard'

export const metadata: Metadata = { title: 'New Emergency Case' }
export const dynamic = 'force-dynamic'

export default async function NewCasePage() {
  await requireWorkflowUser()
  return <WorkflowShell step="identify" view={null} title="Identify the patient" description="Search with whatever is available. The AI ranks possible matches and you confirm the right person.">
    <IdentifyStep />
  </WorkflowShell>
}
