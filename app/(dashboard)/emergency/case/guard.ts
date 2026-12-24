import { redirect } from 'next/navigation'
import { requireRole } from '@/services/auth/session'
import { getCase, isWorkflowDemoEnabled } from '@/services/emergency/workflow/store'
import { WORKFLOW_ROLES, canOpen, type StepKey } from '@/lib/emergency-workflow'

/** Demo switch and role check for every workflow page. */
export async function requireWorkflowUser(): Promise<string> {
  const user = await requireRole([...WORKFLOW_ROLES])
  if (!isWorkflowDemoEnabled()) redirect('/emergency')
  return user.user_id
}

/** Loads the caller's own case and sends them back when this step is not open yet (typed URLs, back button, expiry). */
export async function requireStep(params: Promise<{ id: string }>, step: StepKey) {
  const userId = await requireWorkflowUser()
  const view = getCase(userId, (await params).id)
  if (!view) redirect('/emergency')
  if (!canOpen(step, view)) redirect(`/emergency/case/${view.id}/${step === 'queue' && view.access.status === 'active' ? 'assessment' : 'verify'}`)
  return { userId, view }
}
