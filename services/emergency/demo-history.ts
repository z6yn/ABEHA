/**
 * Phase 7 — history highlights client. Calls the local FastAPI deterministic extraction (not an LLM) and
 * validates the response, including that every highlight cites a listed source. Synthetic fixtures only.
 */
import { historyPatientsSchema, historyResponseSchema, historyReference, historySummarySchema } from '@/lib/emergency-demo'
import { DemoError, localServiceUrl, readLimitedJson } from '@/services/ai/demo-service'

if (typeof window !== 'undefined') {
  throw new Error('demo-history must only run on the server')
}

async function getJson(path: string, fetcher: typeof fetch, timeoutMs = 8000) {
  const response = await fetcher(new URL(path, localServiceUrl()), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
  if (response.status === 404) throw new DemoError(404, 'NOT_FOUND', 'Unknown synthetic history reference')
  if (!response.ok) throw new Error('Upstream unavailable')
  return readLimitedJson(response, 131072)
}

export async function fetchHistoryPatients(fetcher: typeof fetch = fetch) {
  try { return historyPatientsSchema.parse(await getJson('/api/v1/history', fetcher)) }
  catch (e) { if (e instanceof DemoError && e.status === 404) throw e; throw unavailable() }
}

export async function fetchHistory(reference: string, fetcher: typeof fetch = fetch) {
  if (!historyReference.safeParse(reference).success) throw new DemoError(400, 'INVALID_INPUT', 'Invalid synthetic history reference')
  try { return historyResponseSchema.parse(await getJson(`/api/v1/history/${reference}`, fetcher)) }
  catch (e) { if (e instanceof DemoError && e.status === 404) throw e; throw unavailable() }
}

// Local model inference (if ever enabled) can take minutes on CPU; the rule-based fallback returns immediately.
const SUMMARY_TIMEOUT_MS = 180_000

/** Phase 7I: grounded summary (MedGemma only if enabled+grounded on the AI service, else labelled fallback). */
export async function fetchHistorySummary(reference: string, fetcher: typeof fetch = fetch) {
  if (!historyReference.safeParse(reference).success) throw new DemoError(400, 'INVALID_INPUT', 'Invalid synthetic history reference')
  try { return historySummarySchema.parse(await getJson(`/api/v1/history/${reference}/summary`, fetcher, SUMMARY_TIMEOUT_MS)) }
  catch (e) { if (e instanceof DemoError && e.status === 404) throw e; throw unavailable() }
}

function unavailable() {
  return new DemoError(503, 'AI_UNAVAILABLE', 'History service unavailable or returned an invalid result. Nothing was substituted.')
}
