import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert } from '@/components/shared/Alert'
import { Button } from '@/components/ui/button'
import { WorkflowShell } from '@/components/emergency/workflow/WorkflowShell'
import { PriorityQueue } from '@/components/emergency/workflow/PriorityQueue'
import { buildQueue } from '@/services/emergency/workflow/store'
import { requireStep } from '../../guard'

export const metadata: Metadata = { title: 'Emergency Priority Queue' }
export const dynamic = 'force-dynamic'

export default async function CaseQueuePage({ params }: { params: Promise<{ id: string }> }) {
  const { userId, view } = await requireStep(params, 'queue')
  const queue = await buildQueue(userId)
  const row = queue.rows.find(r => r.caseId === view.id)
  return <WorkflowShell step="queue" view={view} title="Priority queue" description="The queue reorders itself whenever an assessment is completed.">
    {row && <Alert variant="success" role="status" title={`${row.name} is number ${row.rank} of ${queue.rows.length} in the suggested order`}
      message={`Risk score ${Math.round(row.score)}, ${row.category}. A clinician still has to review this.`}
      action={<Button asChild variant="outline"><Link href="/emergency">Return to Command Centre</Link></Button>} />}
    <PriorityQueue queue={queue} highlight={view.id} />
  </WorkflowShell>
}
