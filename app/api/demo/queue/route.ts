/** GET /api/demo/queue — synthetic AI queue suggestion with persisted clinician decisions shown separately. */
import { NextResponse } from 'next/server'
import { fetchAiQueue, mergeQueue } from '@/services/emergency/demo-queue'
import { failFrom, guardDemo, noStore } from '../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const guard = await guardDemo(request)
  if (!guard.ok) return guard.response
  try {
    return NextResponse.json(await mergeQueue(await fetchAiQueue(), guard.supabase), { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
