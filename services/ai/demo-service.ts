import { demoCases, demoRequestSchema, identityResponseSchema, riskResponseSchema } from '@/lib/ai-demo'
import type { z } from 'zod'

export class DemoError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message) }
}
export async function readLimitedJson(source: Request | Response, limit: number): Promise<unknown> {
  const reader = source.body?.getReader()
  if (!reader) throw new DemoError(400, 'INVALID_INPUT', 'A JSON body is required')
  let size = 0
  const decoder = new TextDecoder()
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) { await reader.cancel(); throw new DemoError(413, 'BODY_TOO_LARGE', 'Demo request or response exceeds the size limit') }
    text += decoder.decode(value, { stream: true })
  }
  try { return JSON.parse(text + decoder.decode()) }
  catch { throw new DemoError(400, 'INVALID_INPUT', 'Expected a valid JSON body') }
}
export function localServiceUrl() {
  try {
    const url = new URL(process.env.AI_SERVICE_BASE_URL || 'http://127.0.0.1:8000')
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error()
    return url
  } catch { throw new DemoError(503, 'AI_CONFIGURATION', 'Configure a loopback-only AI_SERVICE_BASE_URL') }
}
export async function runSyntheticDemo(input: z.infer<typeof demoRequestSchema>) {
  const demo = demoCases.find(c => c.id === input.case_id)
  if (!demo) throw new DemoError(400, 'INVALID_INPUT', 'Unknown synthetic case')
  const base = localServiceUrl()
  let payload: Record<string, unknown> = { dataset: 'abeha-synthetic-v1' }
  if (input.mode === 'identity') {
    const selected = input.fields || Object.keys(demo.identity)
    const fixture = demo.identity as Record<string, unknown>
    if (!selected.every(field => Object.hasOwn(fixture, field))) throw new DemoError(400, 'INVALID_INPUT', 'Select fields available in this synthetic case')
    payload = { ...payload, ...Object.fromEntries(selected.map(field => [field, fixture[field]])) }
  } else payload = { ...payload, ...demo.risk }
  try {
    const response = await fetch(new URL(input.mode === 'identity' ? '/api/v1/identity/match' : '/api/v1/risk/assess', base), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new Error('Upstream unavailable')
    const data = await readLimitedJson(response, 32768)
    return input.mode === 'identity' ? identityResponseSchema.parse(data) : riskResponseSchema.parse(data)
  } catch {
    throw new DemoError(503, 'AI_UNAVAILABLE', 'Local AI service unavailable or returned an invalid result. Start FastAPI and retry; no prediction was substituted.')
  }
}
