/**
 * Phase 7I — history summary contract (Zod) and route. Uses the committed real FastAPI output for the default
 * configuration (MedGemma disabled → labelled rule-based fallback). Supabase is mocked. No live model involved.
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
type Summary = typeof contracts.history_alice_summary
const summary = (): Summary => structuredClone(contracts.history_alice_summary)
let upstream: unknown = null
let currentRole: string | null = 'doctor'
let currentUser: string | null = 'doc'

beforeEach(() => {
  upstream = summary(); currentRole = 'doctor'; currentUser = 'doc'
  mockedClient.mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: currentUser ? null : { message: 'x' } }) },
    from: () => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.single = async () => ({ data: currentRole ? { role: currentRole } : null, error: null }); return c },
  }) as unknown as Awaited<ReturnType<typeof createClient>>)
  jest.spyOn(global, 'fetch').mockImplementation((async (url: URL) => {
    if (url.pathname === '/api/v1/history/SYN-HX-ALICE/summary') return new Response(JSON.stringify(upstream))
    if (url.pathname === '/api/v1/history') return new Response(JSON.stringify(contracts.history_patients))
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 })
  }) as unknown as typeof fetch)
})
afterEach(() => { jest.restoreAllMocks() })

describe('summary contract', () => {
  it('default configuration: MedGemma disabled → verified rule-based fallback, never labelled as AI', () => {
    const s = lib.historySummarySchema.parse(summary())
    expect(s.model_metadata).toMatchObject({ engine: 'rule_based_fallback', llm_used: false, model_id: null, revision: null,
      inference_mode: 'none', fallback_reason: 'disabled' })
    expect(s.human_review_required).toBe(true)
    expect(s.treatment_recommendations).toEqual([])
    expect(s.medication_history.every(m => m.status === 'historical')).toBe(true)
    expect(s.conflicting_information[0].quotes.length).toBe(2)
    expect(s.disclaimer).toContain('requires doctor verification')
  })
  it('accepts a correctly labelled MedGemma result (pinned revision, local mode)', () => {
    const s = summary() as Record<string, unknown> & Summary
    s.model_metadata = { ...s.model_metadata, engine: 'medgemma', llm_used: true, model_id: lib.MEDGEMMA_MODEL_ID,
      revision: '91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b', inference_mode: 'local_transformers_cpu', fallback_reason: null } as never
    expect(lib.historySummarySchema.safeParse(s).success).toBe(true)
  })
  it.each([
    ['fallback claiming model output', (s: Summary) => { (s.model_metadata as Record<string, unknown>).llm_used = true }],
    ['fallback naming the model', (s: Summary) => { (s.model_metadata as Record<string, unknown>).model_id = 'google/medgemma-1.5-4b-it' }],
    ['MedGemma label without pinned revision', (s: Summary) => { Object.assign(s.model_metadata, { engine: 'medgemma', llm_used: true,
      model_id: 'google/medgemma-1.5-4b-it', revision: null, inference_mode: 'local_transformers_cpu', fallback_reason: null }) }],
    ['a generic model posing as MedGemma', (s: Summary) => { Object.assign(s.model_metadata, { engine: 'medgemma', llm_used: true,
      model_id: 'meta-llama/Llama-3-8B', revision: '91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b', inference_mode: 'local_transformers_cpu', fallback_reason: null }) }],
    ['an unverified quote', (s: Summary) => { (s.allergies[0] as Record<string, unknown>).verification_status = 'unverified' }],
    ['a current_verified status', (s: Summary) => { (s.historical_conditions[0] as Record<string, unknown>).status = 'current_verified' }],
    ['a conflicting medication status', (s: Summary) => { (s.medication_history[0] as Record<string, unknown>).status = 'conflicting' }],
    ['a finding citing an unlisted source', (s: Summary) => { s.important_findings[0].source_id = 'SRC-99' }],
    ['treatment recommendations', (s: Summary) => { (s.treatment_recommendations as string[]).push('Start inhaled steroids') }],
    ['an invented confidence field', (s: Summary) => { (s as Record<string, unknown>).confidence = 0.93 }],
    ['an invented missing-information category', (s: Summary) => { (s.missing_information as string[]).push('Social history') }],
  ])('rejects %s', (_label, mutate) => {
    const s = summary(); mutate(s)
    expect(lib.historySummarySchema.safeParse(s).success).toBe(false)
  })
})

describe('summary route', () => {
  const get = (q: string) => GET(new Request(`http://localhost:3000/api/demo/history${q}`))
  it('doctor receives the validated summary', async () => {
    const res = await get('?reference=SYN-HX-ALICE&view=summary')
    expect(res.status).toBe(200)
    expect((await res.json()).model_metadata.engine).toBe('rule_based_fallback')
  })
  it('an upstream result that violates the contract is not passed through (503, nothing substituted)', async () => {
    const bad = summary(); (bad.allergies[0] as Record<string, unknown>).verification_status = 'unverified'
    upstream = bad
    const res = await get('?reference=SYN-HX-ALICE&view=summary')
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('Penicillin')
  })
  it.each([['patient', 403], ['hospital_staff', 403], ['emergency_personnel', 403]])('role %s → %i', async (role, status) => {
    currentRole = role
    expect((await get('?reference=SYN-HX-ALICE&view=summary')).status).toBe(status)
  })
  it('unauthenticated → 401', async () => {
    currentUser = null
    expect((await get('?reference=SYN-HX-ALICE&view=summary')).status).toBe(401)
  })
  it('unknown view or missing reference → safe 400', async () => {
    expect((await get('?reference=SYN-HX-ALICE&view=raw')).status).toBe(400)
    expect((await get('?view=summary')).status).toBe(400)
    expect((await get('?reference=../x&view=summary')).status).toBe(400)
  })
})
