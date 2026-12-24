/**
 * GET /api/demo/history                          — list synthetic history fixtures
 * GET /api/demo/history?reference=               — deterministic, source-linked history highlights (not an LLM)
 * GET /api/demo/history?reference=&view=summary  — Phase 7I grounded summary (MedGemma only if enabled and fully
 *                                                  grounded on the local AI service; otherwise labelled fallback)
 * Doctor/admin only (existing guard). Synthetic fixtures only; no database or IPFS access.
 */
import { NextResponse } from 'next/server'
import { fetchHistory, fetchHistoryPatients, fetchHistorySummary } from '@/services/emergency/demo-history'
import { fail, failFrom, guardDemo, noStore } from '../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const guard = await guardDemo(request)
  if (!guard.ok) return guard.response
  try {
    const params = new URL(request.url).searchParams
    const reference = params.get('reference')
    const view = params.get('view')
    if (view !== null && view !== 'summary') return fail(400, 'INVALID_INPUT', 'Unknown view')
    if (view === 'summary' && !reference) return fail(400, 'INVALID_INPUT', 'A synthetic history reference is required')
    const body = !reference ? await fetchHistoryPatients()
      : view === 'summary' ? await fetchHistorySummary(reference) : await fetchHistory(reference)
    return NextResponse.json(body, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
