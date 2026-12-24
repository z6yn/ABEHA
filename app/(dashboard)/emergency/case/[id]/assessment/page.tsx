import type { Metadata } from 'next'
import { WorkflowShell } from '@/components/emergency/workflow/WorkflowShell'
import { AccessGate } from '@/components/emergency/workflow/AccessTimer'
import { AssessmentStep } from '@/components/emergency/workflow/AssessmentStep'
import { buildQueue, defaultObservations, getCase, getWorkspace } from '@/services/emergency/workflow/store'
import { requireStep } from '../../guard'

export const metadata: Metadata = { title: 'AI Risk Assessment' }
export const dynamic = 'force-dynamic'

export default async function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId, view: loaded } = await requireStep(params, 'assessment')
  // Seeded waiting-room cases receive their score when the queue is built.
  if (loaded.queued && !loaded.assessment) await buildQueue(userId)
  const view = getCase(userId, loaded.id) ?? loaded
  return <WorkflowShell step="assessment" view={view} title="AI risk assessment" description="Combines what you see now with what the records say. The result supports a clinician and never replaces one.">
    <AccessGate expiresAt={view.access.expiresAt!} verifyHref={`/emergency/case/${view.id}/verify`}>
      <AssessmentStep initial={view} profile={getWorkspace(userId, view.id)} defaults={defaultObservations(userId, view.id)} />
    </AccessGate>
  </WorkflowShell>
}
