/** POST /api/emergency/workflow/reset: restores the caller's own synthetic demo session to its starting state. */
import { NextResponse } from 'next/server'
import { resetSession } from '@/services/emergency/workflow/store'
import { guardWorkflow, noStore } from '../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const guard = await guardWorkflow(request, { mutating: true })
  if (!guard.ok) return guard.response
  resetSession(guard.userId)
  return NextResponse.json({ ok: true }, { headers: noStore })
}
