import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { EmergencyHub } from '@/components/emergency/EmergencyHub'
import { CommandCentre } from '@/components/emergency/workflow/CommandCentre'
import { buildQueue, isWorkflowDemoEnabled } from '@/services/emergency/workflow/store'
import { WORKFLOW_ROLES } from '@/lib/emergency-workflow'

export const metadata: Metadata = { title: 'Emergency Command Centre' }
export const dynamic = 'force-dynamic'

export default async function EmergencyPage() {
  if (!isWorkflowDemoEnabled()) return <EmergencyHub />
  const user = await requireRole([...WORKFLOW_ROLES])
  return <CommandCentre queue={await buildQueue(user.user_id)} />
}
