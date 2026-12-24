/**
 * Phase 7 — history highlights contract and route. Uses the committed real FastAPI output; Supabase mocked.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterEach } from '@jest/globals'
import type { createClient } from '@/services/supabase/server'
import contracts from '../fixtures/phase7-ai-contracts.json'

const mockedClient = jest.fn<typeof createClient>()
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient }))

let lib: typeof import('@/lib/emergency-demo')
let GET: typeof import('@/app/api/demo/history/route').GET
beforeAll(async () => {
  lib = await import('@/lib/emergency-demo')
  GET = (await import('@/app/api/demo/history/route')).GET
})
const alice = () => structuredClone(contracts.history_alice)
let currentRole = 'doctor'
beforeEach(() => {
  currentRole = 'doctor'
  mockedClient.mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'doc' } }, error: null }) },
    from: () => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.single = async () => ({ data: { role: currentRole }, error: null }); return c },
  }) as unknown as Awaited<ReturnType<typeof createClient>>)
  jest.spyOn(global, 'fetch').mockImplementation((async (url: URL) => {
    const path = url.pathname
    if (path === '/api/v1/history') return new Response(JSON.stringify(contracts.history_patients))
    if (path === '/api/v1/history/SYN-HX-ALICE') return new Response(JSON.stringify(alice()))
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 })
  }) as unknown as typeof fetch)
})
afterEach(() => { jest.restoreAllMocks() })

describe('history contract', () => {
  it('accepts the real extraction: historical, unverified, source-linked, no recommendations', () => {
    const h = lib.historyResponseSchema.parse(alice())
    expect(h.llm_used).toBe(false)
    expect(h.doctor_verification_required).toBe(true)
    expect(h.treatment_recommendations).toEqual([])
    const all = [...h.documented_conditions, ...h.historical_medications, ...h.laboratory_findings, ...h.allergies]
    expect(all.every(i => i.status === 'historical_unverified' && i.evidence.length > 0)).toBe(true)
    expect(h.missing_information.length).toBeGreaterThan(0)
    expect(h.conflicts_or_outdated.some(c => c.kind === 'condition_severity_changed')).toBe(true)
  })
  it.each([
    ['highlight citing an unknown source', (h: ReturnType<typeof alice>) => { h.laboratory_findings[0].source_id = 'SRC-99' }],
    ['treatment recommendations', (h: ReturnType<typeof alice>) => { (h.treatment_recommendations as string[]).push('Start steroids') }],
    ['claims an LLM produced it', (h: ReturnType<typeof alice>) => { (h as Record<string, unknown>).llm_used = true }],
    ['claims doctor verification', (h: ReturnType<typeof alice>) => { (h as Record<string, unknown>).human_verification_status = 'verified' }],
    ['marks an item as current', (h: ReturnType<typeof alice>) => { (h.historical_medications[0] as Record<string, unknown>).status = 'current' }],
  ])('rejects %s', (_label, mutate) => {
    const h = alice(); mutate(h)
    expect(lib.historyResponseSchema.safeParse(h).success).toBe(false)
  })
})

describe('history route', () => {
  const get = (q = '') => GET(new Request(`http://localhost:3000/api/demo/history${q}`))
  it('lists fixtures and returns highlights for a doctor', async () => {
    expect((await (await get()).json())[0].reference).toBe('SYN-HX-ALICE')
    const res = await get('?reference=SYN-HX-ALICE')
    expect(res.status).toBe(200)
    expect((await res.json()).patient_reference).toBe('SYN-HX-ALICE')
  })
  it('invalid reference → 400 without echo; unknown → 404', async () => {
    const bad = await get('?reference=../../etc')
    expect(bad.status).toBe(400)
    expect(await bad.text()).not.toContain('etc')
    expect((await get('?reference=SYN-HX-NOBODY')).status).toBe(404)
  })
  it.each(['patient', 'hospital_staff'])('role %s → 403', async role => {
    currentRole = role
    expect((await get('?reference=SYN-HX-ALICE')).status).toBe(403)
  })
})
