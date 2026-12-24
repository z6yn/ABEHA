/**
 * Phase 6E → 7K — emergency-contact verification simulation, DB-backed. Synthetic data, mocked Supabase; the OTP
 * RPCs are served by an in-memory stand-in that mirrors migration 009 and only ever sees keyed digests.
 * The code used here is a random value generated per test run; no real code is stored anywhere.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'
import crypto from 'crypto'
import type { createClient } from '@/services/supabase/server'
import { createFakeOtpDb, fakeOtpRpc, type FakeOtpDb } from '../helpers/fake-otp-db'

const mockedClient = jest.fn<typeof createClient>()
let mockDb: FakeOtpDb = createFakeOtpDb()
let mockServiceDown = false
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient, createServiceClient: async () => ({
  rpc: async (fn: string, args: Record<string, unknown>) => mockServiceDown ? { data: null, error: { message: 'down' } }
    : (fakeOtpRpc(mockDb, fn, args) ?? { data: null, error: null }) }) }))

let otp: typeof import('@/services/emergency/demo-otp')
let START: typeof import('@/app/api/emergency/contact-verification/start/route').POST
let VERIFY: typeof import('@/app/api/emergency/contact-verification/verify/route').POST
beforeAll(async () => {
  otp = await import('@/services/emergency/demo-otp')
  START = (await import('@/app/api/emergency/contact-verification/start/route')).POST
  VERIFY = (await import('@/app/api/emergency/contact-verification/verify/route')).POST
})

const env = process.env as Record<string, string | undefined>
const original = { ...process.env }
const CODE = String(crypto.randomInt(100000, 1000000))
const WRONG = CODE === '123456' ? '654321' : '123456'
const ALICE = '33333333-3333-4333-a333-000000000001'
const OTHER_PATIENT = '33333333-3333-4333-a333-000000000099'
let currentUser: string | null = 'doctor-user'
let currentRole: string | null = 'doctor'
let currentSession: string | null = 'session-aaaaaaaa-1111'
const SECRET = crypto.randomBytes(32).toString('hex')
const fromCalls: string[] = []

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: currentUser ? null : { message: 'no session' } }),
      getClaims: async () => ({ data: currentSession ? { claims: { session_id: currentSession } } : null }) },
    // Phase 7H: verification records a synthetic demonstration event (migration 007) before issuing a receipt.
    rpc: async () => ({ data: 'event-id', error: null }),
    from: (table: string) => {
      fromCalls.push(table)
      const result = table === 'users_profile' ? { data: currentRole ? { role: currentRole } : null, error: null }
        : table === 'patients' ? { data: { id: ALICE, full_name: 'Alice Patient (Synthetic Persona)' }, error: null }
        : table === 'emergency_contacts' ? { data: { name: 'Bob Guardian (Synthetic Next-of-Kin)', relationship: 'Spouse', phone: '+91-98765-43210' }, error: null }
        : { data: null, error: { message: 'unexpected table' } }
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in']) chain[m] = () => chain
      chain.single = async () => result
      chain.maybeSingle = async () => result
      return chain
    },
  }
}
const headers = { 'Content-Type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }
const req = (path: string, body: unknown, h: Record<string, string> = headers) =>
  new Request(`http://localhost:3000/api/emergency/contact-verification/${path}`, { method: 'POST', headers: h, body: JSON.stringify(body) })
async function start(patient_id = ALICE) { return START(req('start', { patient_id })) }
async function verify(challenge_id: string, code: string, patient_id = ALICE) {
  return VERIFY(req('verify', { challenge_id, patient_id, code }))
}
async function openChallenge() {
  const res = await start()
  expect(res.status).toBe(200)
  return (await res.json() as { challenge_id: string }).challenge_id
}

beforeEach(() => {
  Object.assign(env, { NODE_ENV: 'development', ABEHA_DEMO_OTP_ENABLED: 'true', ABEHA_DEMO_OTP_CODE: CODE, ABEHA_OTP_HMAC_SECRET: SECRET })
  currentUser = 'doctor-user'; currentRole = 'doctor'; currentSession = 'session-aaaaaaaa-1111'; fromCalls.length = 0
  mockDb = createFakeOtpDb(); mockServiceDown = false
  mockedClient.mockImplementation(async () => client() as unknown as Awaited<ReturnType<typeof createClient>>)
})
afterAll(() => { process.env = original })

describe('feature gates', () => {
  it.each([
    ['flag disabled', { ABEHA_DEMO_OTP_ENABLED: 'false' }],
    ['code missing', { ABEHA_DEMO_OTP_CODE: '' }],
    ['code not six digits', { ABEHA_DEMO_OTP_CODE: '12345' }],
    ['production', { NODE_ENV: 'production' }],
    ['test env', { NODE_ENV: 'test' }],
    ['HMAC secret missing', { ABEHA_OTP_HMAC_SECRET: '' }],
    ['HMAC secret too short', { ABEHA_OTP_HMAC_SECRET: 'short-secret' }],
  ])('%s → 404 before any database access', async (_label, overrides) => {
    Object.assign(env, overrides)
    expect((await start()).status).toBe(404)
    expect((await verify('a'.repeat(48), CODE)).status).toBe(404)
    expect(fromCalls).toEqual([])
    expect(mockDb.calls).toEqual([])
  })
})

describe('access control', () => {
  it('fails closed without a verified session id', async () => {
    currentSession = null
    expect((await start()).status).toBe(401)
    expect(mockDb.calls).toEqual([])
  })
  it('rejects unauthenticated requests', async () => {
    currentUser = null
    expect((await start()).status).toBe(401)
  })
  it.each(['patient', 'hospital_staff', null])('rejects role %s using the existing emergency role check', async role => {
    currentRole = role
    expect((await start()).status).toBe(403)
  })
  it.each(['doctor', 'admin', 'emergency_personnel'])('allows existing emergency requester role %s', async role => {
    currentRole = role
    expect((await start()).status).toBe(200)
  })
  it('rejects cross-origin requests', async () => {
    expect((await START(req('start', { patient_id: ALICE }, { ...headers, origin: 'http://evil.example' }))).status).toBe(403)
  })
  it('rejects non-synthetic patients and extra fields', async () => {
    expect((await start(OTHER_PATIENT)).status).toBe(404)
    expect((await START(req('start', { patient_id: ALICE, role: 'admin' }))).status).toBe(400)
    expect((await start('not-a-uuid')).status).toBe(400)
  })
})

describe('challenge lifecycle', () => {
  it('start returns a masked synthetic contact and never the code', async () => {
    const res = await start()
    const text = await res.text()
    const body = JSON.parse(text)
    expect(body.contact).toEqual({ name: 'Bob Guardian (Synthetic Next-of-Kin)', relationship: 'Spouse', masked_phone: '+••-•••••-•3210' })
    expect(body.access_authorized).toBe(false)
    expect(text).not.toContain(CODE)
    expect(text).not.toContain('98765')
  })

  it('correct code verifies once and grants no access; replay is rejected', async () => {
    const id = await openChallenge()
    const ok = await verify(id, CODE)
    const text = await ok.text()
    expect(ok.status).toBe(200)
    expect(JSON.parse(text)).toMatchObject({ verified: true, access_authorized: false })
    expect(text).not.toContain(CODE)
    expect((await verify(id, CODE)).status).toBe(404)
  })

  it('incorrect code counts attempts and locks after five', async () => {
    const id = await openChallenge()
    for (let i = 1; i <= 4; i++) {
      const res = await verify(id, WRONG)
      expect(res.status).toBe(401)
      expect((await res.json() as { attempts_remaining: number }).attempts_remaining).toBe(5 - i)
    }
    expect((await verify(id, WRONG)).status).toBe(429)
    expect((await verify(id, CODE)).status).toBe(404) // challenge cleared
  })

  it.each(['12345', '1234567', 'abcdef', '12 456', 123456])('rejects invalid format %p without consuming an attempt', async code => {
    const id = await openChallenge()
    const res = await VERIFY(req('verify', { challenge_id: id, patient_id: ALICE, code }))
    expect(res.status).toBe(400)
    expect((await verify(id, CODE)).status).toBe(200)
  })

  it('is bound to the authenticated user', async () => {
    const id = await openChallenge()
    currentUser = 'another-doctor'
    expect((await verify(id, CODE)).status).toBe(404)
    currentUser = 'doctor-user'
    expect((await verify(id, CODE)).status).toBe(200) // not consumed by the foreign attempt
  })

  it('is bound to the patient', async () => {
    const id = await openChallenge()
    expect((await verify(id, CODE, OTHER_PATIENT)).status).toBe(404)
  })

  it('is bound to the session', async () => {
    const id = await openChallenge()
    currentSession = 'session-bbbbbbbb-2222'
    expect((await verify(id, CODE)).status).toBe(404)
    currentSession = 'session-aaaaaaaa-1111'
    expect((await verify(id, CODE)).status).toBe(200)
  })

  it('expires after five minutes and cannot be verified afterwards', async () => {
    const id = await openChallenge()
    const base = Date.now()
    mockDb.now = () => base + otp.CHALLENGE_TTL_MS + 1
    expect((await verify(id, CODE)).status).toBe(410)
    mockDb.now = () => base
    expect((await verify(id, CODE)).status).toBe(404)
  })

  it('attempts survive a server restart (state lives in the database, not the module)', async () => {
    const id = await openChallenge()
    for (let i = 0; i < 3; i++) expect((await verify(id, WRONG)).status).toBe(401)
    jest.resetModules()
    const VERIFY2 = (await import('@/app/api/emergency/contact-verification/verify/route')).POST
    const res = await VERIFY2(req('verify', { challenge_id: id, patient_id: ALICE, code: WRONG }))
    expect((await res.json() as { attempts_remaining: number }).attempts_remaining).toBe(1)
    expect((await VERIFY2(req('verify', { challenge_id: id, patient_id: ALICE, code: WRONG }))).status).toBe(429)
    expect((await VERIFY2(req('verify', { challenge_id: id, patient_id: ALICE, code: CODE }))).status).toBe(404)
  })

  it('only keyed digests reach the database; the code, receipt and session id never do', async () => {
    const id = await openChallenge()
    const body = await (await verify(id, CODE)).json() as { verification_receipt: string }
    await otp.consumeVerificationReceipt(body.verification_receipt, 'doctor-user', 'session-aaaaaaaa-1111', ALICE, null, 'synthetic_simulation')
    const sent = JSON.stringify(mockDb.calls)
    expect(sent).not.toContain(CODE)
    expect(sent).not.toContain(body.verification_receipt)
    expect(sent).not.toContain('session-aaaaaaaa-1111')
    expect(sent).not.toContain(SECRET)
    for (const c of mockDb.calls) {
      for (const k of ['p_session_hash', 'p_code_hmac', 'p_submitted_hmac', 'p_receipt_hash']) {
        if (k in c.args) expect(c.args[k]).toMatch(/^[0-9a-f]{64}$/)
      }
    }
  })

  it('a receipt is single-use, bound and replay-safe under concurrent consumption', async () => {
    const id = await openChallenge()
    const { verification_receipt: r } = await (await verify(id, CODE)).json() as { verification_receipt: string }
    const consume = (actor = 'doctor-user', session = 'session-aaaaaaaa-1111', patient = ALICE, request: string | null = null) =>
      otp.consumeVerificationReceipt(r, actor, session, patient, request, 'synthetic_simulation')
    expect(await consume('other-user')).toBe(false)
    expect(await consume('doctor-user', 'session-bbbbbbbb-2222')).toBe(false)
    expect(await consume('doctor-user', 'session-aaaaaaaa-1111', OTHER_PATIENT)).toBe(false)
    expect(await consume('doctor-user', 'session-aaaaaaaa-1111', ALICE, '44444444-4444-4444-a444-000000000001')).toBe(false)
    const results = await Promise.all([consume(), consume(), consume()])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await consume()).toBe(false)
  })

  it('an expired receipt is rejected', async () => {
    const id = await openChallenge()
    const { verification_receipt: r } = await (await verify(id, CODE)).json() as { verification_receipt: string }
    const base = Date.now()
    mockDb.now = () => base + otp.RECEIPT_TTL_MS + 1
    expect(await otp.consumeVerificationReceipt(r, 'doctor-user', 'session-aaaaaaaa-1111', ALICE, null, 'synthetic_simulation')).toBe(false)
  })

  it('fails closed (503) when the database is unavailable', async () => {
    mockServiceDown = true
    expect((await start()).status).toBe(503)
  })

  it('a request-bound challenge needs the caller own pending contact request', async () => {
    const res = await START(req('start', { patient_id: ALICE, emergency_request_id: '44444444-4444-4444-a444-000000000001' }))
    expect(res.status).toBe(409)
    mockDb.pendingContactRequests.set('44444444-4444-4444-a444-000000000001', { actor: 'doctor-user', patient: ALICE })
    expect((await START(req('start', { patient_id: ALICE, emergency_request_id: '44444444-4444-4444-a444-000000000001' }))).status).toBe(200)
  })

  it('a new challenge replaces the previous one for the same user', async () => {
    const first = await openChallenge()
    await openChallenge()
    expect((await verify(first, CODE)).status).toBe(404)
  })

  it('never reads or writes medical records, consents or emergency requests', async () => {
    const id = await openChallenge()
    await verify(id, CODE)
    expect(fromCalls.every(t => ['users_profile', 'patients', 'emergency_contacts'].includes(t))).toBe(true)
  })
})

describe('source hygiene', () => {
  it('has no default code and no public env exposure', async () => {
    const fs = await import('fs')
    for (const file of ['services/emergency/demo-otp.ts', 'app/api/emergency/contact-verification/start/route.ts',
      'app/api/emergency/contact-verification/verify/route.ts', 'components/emergency/EmergencyContactVerification.tsx']) {
      const src = fs.readFileSync(file, 'utf8')
      expect(src).not.toMatch(/NEXT_PUBLIC_[A-Z_]*OTP/)
      expect(src).not.toMatch(/ABEHA_DEMO_OTP_CODE\s*\?\?\s*['"]\d/)
      expect(src).not.toMatch(/sms (successfully )?sent/i)
    }
    const ui = fs.readFileSync('components/emergency/EmergencyContactVerification.tsx', 'utf8')
    expect(ui).not.toContain('ABEHA_DEMO_OTP')
  })
})
