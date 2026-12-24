/** Synthetic emergency workflow: step gating, PIN rules, isolation from real access, AI fallback and ledger honesty. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import fs from 'fs'
import path from 'path'
import type { CaseView, ObservationInput } from '@/lib/emergency-workflow'
import { DEMO_PIN, SCENARIOS } from '@/lib/emergency-workflow'

const mockClient = jest.fn() as jest.Mock<() => Promise<unknown>>
jest.mock('@/services/supabase/server', () => ({ createClient: mockClient, createServiceClient: () => { throw new Error('service client must not be used') } }))

let store: typeof import('@/services/emergency/workflow/store')
let ai: typeof import('@/services/emergency/workflow/ai')
let chain: typeof import('@/services/blockchain/chain-inspector')
let identify: typeof import('@/app/api/emergency/workflow/identify/route').POST
let act: typeof import('@/app/api/emergency/workflow/cases/[id]/route').POST
beforeAll(async () => {
  store = await import('@/services/emergency/workflow/store')
  ai = await import('@/services/emergency/workflow/ai')
  chain = await import('@/services/blockchain/chain-inspector')
  identify = (await import('@/app/api/emergency/workflow/identify/route')).POST
  act = (await import('@/app/api/emergency/workflow/cases/[id]/route')).POST
})

const env = process.env as Record<string, string | undefined>
const originalEnv = { ...process.env }, originalFetch = global.fetch
const offline = jest.fn(async () => { throw new Error('offline') })
const USER = 'user-a'
const { age: _a, history_risk_count: _h, ...vitals } = { age: 0, history_risk_count: 0, ...SCENARIOS[0].observations }
const observations = vitals as ObservationInput

function login(role: string | null) {
  mockClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: role ? { id: USER } : null }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role }, error: null }) }) }) }),
  })
}
const request = (body: unknown, origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/emergency/workflow/x', {
  method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', origin } })

async function openCase(user = USER): Promise<CaseView> {
  const match = store.rememberMatch(user, 'roadside', await ai.matchIdentity(SCENARIOS[0].fields as never))
  return store.confirmCandidate(user, match.matchId, 'SYN-P002')
}
async function approve(id: string, user = USER) {
  await store.runAction(user, id, { action: 'send_otp' })
  await store.runAction(user, id, { action: 'verify_otp', code: DEMO_PIN })
  return store.runAction(user, id, { action: 'simulate_approval' })
}

beforeEach(() => {
  jest.useRealTimers()
  global.fetch = offline as unknown as typeof fetch
  Object.assign(env, { NODE_ENV: 'development', ABEHA_DEMO_LOGIN_ENABLED: 'true' })
  store.resetSession(USER); store.resetSession('user-b'); login('emergency_personnel')
})
afterAll(() => { process.env = originalEnv; global.fetch = originalFetch })

describe('identification', () => {
  it('ranks the intended patient first without a model and labels the result as a fallback', async () => {
    const m = await ai.matchIdentity(SCENARIOS[0].fields as never)
    expect(m.source).toBe('demo_fallback')
    expect(m.candidates[0].reference).toBe('SYN-P002')
    expect(m.candidates[0].maskedMobile).toBe('••••••••02')
  })
  it('keeps two people with the same name ambiguous', async () => {
    expect((await ai.matchIdentity(SCENARIOS[2].fields as never)).ambiguous).toBe(true)
  })
  it.each([{ name: 'Someone Real' }, { mobile: '9876543210' }, { simulated_abha: '12-3456-7890-1234' }, { city: 'Delhi', name: 'Arjun' }])('rejects non-synthetic input %o', fields => {
    expect(() => ai.toIdentityQuery({ name: '', mobile: '', approx_age: '', gender: '', city: '', simulated_abha: '', ...fields })).toThrow()
  })
  it('only confirms a candidate from the latest search', async () => {
    const match = store.rememberMatch(USER, 'roadside', await ai.matchIdentity(SCENARIOS[0].fields as never))
    expect(() => store.confirmCandidate(USER, crypto.randomUUID(), 'SYN-P002')).toThrow(/Search again/)
    expect(() => store.confirmCandidate(USER, match.matchId, 'SYN-P999')).toThrow(/candidate/)
  })
})

describe('verification and temporary access', () => {
  it('keeps records locked through identification, notification and a verified PIN', async () => {
    const c = await openCase()
    const locked = () => expect(() => store.getWorkspace(USER, c.id)).toThrow(/not active/)
    locked()
    await expect(store.runAction(USER, c.id, { action: 'simulate_approval' })).rejects.toThrow(/Verify/)
    await store.runAction(USER, c.id, { action: 'send_otp' }); locked()
    await store.runAction(USER, c.id, { action: 'verify_otp', code: DEMO_PIN }); locked()
    expect((await store.runAction(USER, c.id, { action: 'simulate_approval' })).access.status).toBe('active')
    expect(store.getWorkspace(USER, c.id).records.map(r => r.kind)).toEqual(expect.arrayContaining(['mri', 'xray', 'lab']))
  })
  it('locks after five wrong PINs, even for the right one', async () => {
    const c = await openCase()
    await store.runAction(USER, c.id, { action: 'send_otp' })
    let v = c
    for (let i = 0; i < 5; i++) v = await store.runAction(USER, c.id, { action: 'verify_otp', code: '000000' })
    expect(v.otp.status).toBe('locked')
    await expect(store.runAction(USER, c.id, { action: 'verify_otp', code: DEMO_PIN })).rejects.toThrow(/Too many/)
  })
  it('expires after 30 minutes and needs a new PIN', async () => {
    const c = await openCase(); await approve(c.id)
    jest.useFakeTimers({ now: Date.now() + 30 * 60_000 + 1, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    expect(store.getCase(USER, c.id)!.access.status).toBe('expired')
    expect(() => store.getWorkspace(USER, c.id)).toThrow(/not active/)
    await expect(store.runAction(USER, c.id, { action: 'simulate_approval' })).rejects.toThrow(/Verify/)
    await expect(store.runAction(USER, c.id, { action: 'assess', observations })).rejects.toThrow(/ended/)
    expect((await approve(c.id)).access.status).toBe('active')
  })
  it('ends early on request and never exposes a case to another user', async () => {
    const c = await openCase(); await approve(c.id)
    expect(store.getCase('user-b', c.id)).toBeNull()
    expect(() => store.getWorkspace('user-b', c.id)).toThrow()
    await store.runAction(USER, c.id, { action: 'end_access' })
    expect(() => store.getWorkspace(USER, c.id)).toThrow(/not active/)
  })
})

describe('assessment and queue', () => {
  it('fills age and history on the server and moves the patient into the queue', async () => {
    const c = await openCase(); await approve(c.id)
    await expect(store.runAction(USER, c.id, { action: 'enqueue' })).rejects.toThrow(/assessment/)
    const v = await store.runAction(USER, c.id, { action: 'assess', observations })
    expect(v.assessment).toMatchObject({ source: 'demo_fallback', category: 'critical', observations: { history_risk_count: 3 } })
    expect((await store.buildQueue(USER)).rows.some(r => r.caseId === c.id)).toBe(false)
    await store.runAction(USER, c.id, { action: 'enqueue' })
    const q = await store.buildQueue(USER)
    expect(q.rows).toHaveLength(9)
    expect(q.rows.find(r => r.caseId === c.id)).toMatchObject({ rank: 2, access: 'active' })
    expect(q.rows.map(r => r.score)).toEqual([...q.rows.map(r => r.score)].sort((a, b) => b - a))
    expect(q.source).toBe('demo_fallback')
    const calmer = { ...observations, unconscious: false, oxygen_saturation: 97, injury_severity: 0 }
    await store.runAction(USER, c.id, { action: 'assess', observations: calmer })
    expect((await store.buildQueue(USER)).rows.find(r => r.caseId === c.id)!.rank).toBeGreaterThan(2)
  })
})

describe('API guard', () => {
  const body = { scenario_id: 'roadside', fields: SCENARIOS[0].fields }
  it.each(['patient', 'doctor', 'hospital_staff'])('denies %s', async role => { login(role); expect((await identify(request(body))).status).toBe(403) })
  it('requires sign-in and same origin', async () => {
    expect((await identify(request(body, 'http://evil.example'))).status).toBe(403)
    login(null); expect((await identify(request(body))).status).toBe(401)
  })
  it.each([{ NODE_ENV: 'production' }, { ABEHA_DEMO_LOGIN_ENABLED: 'false' }])('is unavailable with %o', async patch => {
    Object.assign(env, patch); expect((await identify(request(body))).status).toBe(404)
  })
  it('rejects client-supplied age, history or score', async () => {
    const c = await openCase(); await approve(c.id)
    const res = await act(request({ action: 'assess', observations: { ...observations, age: 5, history_risk_count: 0 } }), { params: Promise.resolve({ id: c.id }) })
    expect(res.status).toBe(400)
  })
})

describe('isolation', () => {
  it('imports no database, storage or real emergency-access code', () => {
    const dir = path.join(process.cwd(), 'services/emergency/workflow')
    const imports = fs.readdirSync(dir).flatMap(f => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/from '([^']+)'/g)].map(m => m[1]))
    for (const banned of ['supabase', 'storage', 'ipfs', 'break-glass', 'emergency-service', 'record-delivery', 'demo-otp', 'outbox', 'audit-ledger']) {
      expect(imports.filter(i => i.includes(banned))).toEqual([])
    }
  })
  it('never signs or sends a ledger transaction', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'services/blockchain/chain-inspector.ts'), 'utf8')
    expect(source).not.toMatch(/sendRawTransaction|eth_send|Wallet|PRIVATE_KEY/)
  })
})

describe('ledger inspector', () => {
  const rows = [{ tx_hash: '0xabc', block_number: 7, event_type: 'access_log', contract_address: `0x${'1'.repeat(40)}`, created_at: '' }]
  const supabase = { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: rows }) }) }) }) } as never
  it('reports a disconnected node and leaves unverified values empty', async () => {
    env.SMART_CONTRACT_ADDRESS = `0x${'1'.repeat(40)}`
    const v = await chain.inspectChain(supabase)
    expect(v).toMatchObject({ status: 'disconnected', latestBlock: null, latestBlockHash: null })
    expect(v.events).toEqual([expect.objectContaining({ source: 'database', blockHash: null, confirmations: null, timestamp: null })])
  })
  it('reads a long chain in windows the node accepts and returns only real log values', async () => {
    env.SMART_CONTRACT_ADDRESS = `0x${'1'.repeat(40)}`
    const { EVENT_TOPICS } = await import('@/services/blockchain/audit-ledger')
    const log = { topics: [EVENT_TOPICS.ConsentGranted], data: `0x${(1793180665).toString(16).padStart(64, '0')}`, blockNumber: '0x64', blockHash: '0xb10c', transactionHash: '0x7a' }
    const roleGranted = { ...log, topics: ['0x2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d'], data: '0x' }
    const spans: number[] = []
    global.fetch = jest.fn(async (_url: unknown, init: RequestInit) => {
      const { method, params } = JSON.parse(String(init.body))
      if (method === 'eth_getLogs') {
        const from = Number(params[0].fromBlock), to = Number(params[0].toBlock)
        spans.push(to - from + 1)
        return Response.json({ result: from <= 100 && to >= 100 ? [roleGranted, log] : [] })
      }
      return Response.json({ result: { eth_chainId: '0x539', eth_getCode: '0x60', eth_getBlockByNumber: { number: '0x2ee0', hash: '0x1a7e' }, qbft_getValidatorsByBlockNumber: ['0x1'] }[method as string] })
    }) as unknown as typeof fetch
    const v = await chain.inspectChain(supabase)
    expect(Math.max(...spans)).toBeLessThanOrEqual(5000)
    expect(v).toMatchObject({ status: 'connected', latestBlock: 12000, latestBlockHash: '0x1a7e' })
    expect(v.events).toEqual([{ event: 'ConsentGranted', txHash: '0x7a', blockNumber: 100, blockHash: '0xb10c', timestamp: '2026-10-28T09:44:25.000Z', confirmations: 11901, source: 'chain' }])
  })
})
