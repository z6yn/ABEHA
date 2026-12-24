/** GET /api/emergency/workflow/chain: read-only ledger status and confirmed audit events. */
import { NextResponse } from 'next/server'
import { inspectChain } from '@/services/blockchain/chain-inspector'
import { failFrom, guardWorkflow, noStore } from '../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const guard = await guardWorkflow(request)
  if (!guard.ok) return guard.response
  try { return NextResponse.json({ chain: await inspectChain(guard.supabase) }, { headers: noStore }) }
  catch (error) { return failFrom(error) }
}
