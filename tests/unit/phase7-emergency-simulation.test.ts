/**
 * Phase 7 — OTP verification receipt + SEPARATE synthetic emergency-access simulation. Mocked Supabase;
 * the code is random per run and never stored. Proves OTP success alone authorizes nothing and that the
 * simulation never touches medical_records, access_logs or IPFS.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'
import crypto from 'crypto'
import type { createClient } from '@/services/supabase/server'
import { createFakeOtpDb, fakeOtpRpc, type FakeOtpDb } from '../helpers/fake-otp-db'

const mockedClient = jest.fn<typeof createClient>()
// Phase 7K: OTP challenges/receipts are persisted through service-role RPCs (in-memory stand-in mirroring migration 009).
let mockDb: FakeOtpDb = createFakeOtpDb()
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient, createServiceClient: async () => ({
  rpc: async (fn: string, args: Record<string, unknown>) => fakeOtpRpc(mockDb, fn, args) ?? { data: null, error: null } }) }))

let otp: typeof import('@/services/emergency/demo-otp')
const rpcEvents: { type: string; subject: string }[] = []
let eventWriteFails = false
let START: typeof import('@/app/api/emergency/contact-verification/start/route').POST
let VERIFY: typeof import('@/app/api/emergency/contact-verification/verify/route').POST
let SIMULATE: typeof import('@/app/api/emergency/contact-verification/simulate-access/route').POST
beforeAll(async () => {
  otp = await import('@/services/emergency/demo-otp')
  START = (await import('@/app/api/emergency/contact-verification/start/route')).POST
  VERIFY = (await import('@/app/api/emergency/contact-verification/verify/route')).POST
  SIMULATE = (await import('@/app/api/emergency/contact-verification/simulate-access/route')).POST
})

const env = process.env as Record<string, string | undefined>
const original = { ...process.env }
const CODE = String(crypto.randomInt(100000, 1000000))
const ALICE = '33333333-3333-4333-a333-000000000001'
const OTHER_PATIENT = '33333333-3333-4333-a333-000000000099'
const REASON = 'Unconscious trauma arrival; allergy and history check needed'
let currentUser: string | null = 'doctor-user'
let currentRole: string | null = 'doctor'
const SECRET = crypto.randomBytes(32).toString('hex')
const fromCalls: string[] = []

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: currentUser ? null : { message: 'no session' } }),
      getClaims: async () => ({ data: { claims: { session_id: 'session-sim-0001' } } }) },
    rpc: async (name: string, p: { p_event_type: string; p_subject_ref: string }) => {
      if (name !== 'rpc_record_synthetic_demo_event' || eventWriteFails) return { data: null, error: { message: 'unavailable' } }
      rpcEvents.push({ type: p.p_event_type, subject: p.p_subject_ref })
      return { data: 'event-id', error: null }
    },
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

async function verifiedReceipt(): Promise<string> {
  const { challenge_id } = await (await START(req('start', { patient_id: ALICE }))).json() as { challenge_id: string }
  const res = await VERIFY(req('verify', { challenge_id, patient_id: ALICE, code: CODE }))
  const text = await res.text()
  expect(res.status).toBe(200)
  expect(text).not.toContain(CODE)
  const body = JSON.parse(text)
  expect(body.access_authorized).toBe(false)
  return body.verification_receipt
}
const simulate = (body: Record<string, unknown>, h = headers) => SIMULATE(req('simulate-access', body, h))

beforeEach(() => {
  Object.assign(env, { NODE_ENV: 'development', ABEHA_DEMO_OTP_ENABLED: 'true', ABEHA_DEMO_OTP_CODE: CODE, ABEHA_OTP_HMAC_SECRET: SECRET })
  mockDb = createFakeOtpDb()
  delete env.ENABLE_EMERGENCY_ACCESS; delete env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS
  currentUser = 'doctor-user'; currentRole = 'doctor'; fromCalls.length = 0
  rpcEvents.length = 0; eventWriteFails = false
  mockedClient.mockImplementation(async () => client() as unknown as Awaited<ReturnType<typeof createClient>>)
})
afterAll(() => { process.env = original })

describe('OTP success alone authorizes nothing', () => {
  it('verify returns only a single-use receipt and access_authorized=false, no record data', async () => {
    const receipt = await verifiedReceipt()
    expect(receipt).toMatch(/^[0-9a-f]{48}$/)
    expect(fromCalls).not.toContain('medical_records')
    expect(rpcEvents.map(e => e.type)).toEqual(['contact_verification_succeeded'])
  })
})

describe('separate simulated authorization', () => {
  it('grants only a fixed synthetic preview after a separate check, never real records', async () => {
    const receipt = await verifiedReceipt()
    fromCalls.length = 0
    const res = await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ simulation: true, synthetic: true, simulated_authorization: 'granted',
      real_record_access_authorized: false, access_authorized: false, production_emergency_access: 'disabled' })
    expect(Object.values(body.checks).every(Boolean)).toBe(true)
    expect(body.preview.patient).toContain('Synthetic')
    expect(JSON.stringify(body)).not.toMatch(/ipfs|cid|bafy|bafk|encrypted/i)
    expect(fromCalls).toEqual(['users_profile']) // no medical_records, access_logs or storage reads
    expect(rpcEvents.at(-1)).toEqual({ type: 'simulated_emergency_access_granted', subject: 'SYN-ALICE' })
  })

  it('a receipt cannot be replayed', async () => {
    const receipt = await verifiedReceipt()
    expect((await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })).status).toBe(200)
    const replay = await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })
    expect(replay.status).toBe(403)
    expect((await replay.json()).checks.contact_verified_receipt).toBe(false)
  })

  it('is bound to the verifying user (another session is denied; owner can still use it)', async () => {
    const receipt = await verifiedReceipt()
    currentUser = 'other-doctor'
    expect((await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })).status).toBe(403)
    currentUser = 'doctor-user'
    expect((await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })).status).toBe(200)
  })

  it('is bound to the synthetic patient', async () => {
    const receipt = await verifiedReceipt()
    const res = await simulate({ verification_receipt: receipt, patient_id: OTHER_PATIENT, reason: REASON })
    expect(res.status).toBe(403)
    expect((await res.json()).checks.synthetic_patient).toBe(false)
  })

  it('denies an unknown receipt without contact verification', async () => {
    const res = await simulate({ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON })
    expect(res.status).toBe(403)
    expect(rpcEvents.at(-1)?.type).toBe('simulated_emergency_access_denied')
  })

  it('fails closed when the demonstration event cannot be persisted (no receipt, no preview)', async () => {
    const receipt = await verifiedReceipt()
    eventWriteFails = true
    const res = await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })
    const body = await res.json()
    expect(res.status).toBe(503)
    expect(body.preview).toBeUndefined()
    const { challenge_id } = await (await START(req('start', { patient_id: ALICE }))).json() as { challenge_id: string }
    const verify = await VERIFY(req('verify', { challenge_id, patient_id: ALICE, code: CODE }))
    expect(verify.status).toBe(503)
    expect((await verify.json()).verification_receipt).toBeUndefined()
  })

  it('a successful OTP yields only a short-lived receipt (≤ 2 minutes), no record data', async () => {
    const { challenge_id } = await (await START(req('start', { patient_id: ALICE }))).json() as { challenge_id: string }
    const before = Date.now()
    const body = await (await VERIFY(req('verify', { challenge_id, patient_id: ALICE, code: CODE }))).json()
    expect(Object.keys(body).sort()).toEqual(['access_authorized', 'message', 'receipt_expires_at', 'verification_receipt', 'verified'])
    expect(Date.parse(body.receipt_expires_at) - before).toBeLessThanOrEqual(2 * 60 * 1000 + 1000)
  })

  it('never writes the code or receipt to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => {}))
    const receipt = await verifiedReceipt()
    await simulate({ verification_receipt: receipt, patient_id: ALICE, reason: REASON })
    const logged = spies.flatMap(s => s.mock.calls.flat()).map(String).join(' ')
    spies.forEach(s => s.mockRestore())
    expect(logged).not.toContain(CODE)
    expect(logged).not.toContain(receipt)
  })

  it('expired receipts are rejected (persisted expiry)', async () => {
    const receipt = await verifiedReceipt()
    const base = Date.now()
    mockDb.now = () => base + otp.RECEIPT_TTL_MS + 1
    expect(await otp.consumeVerificationReceipt(receipt, 'doctor-user', 'session-sim-0001', ALICE, null, 'synthetic_simulation')).toBe(false)
  })

  it.each([
    [{ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: 'too short' }],
    [{ verification_receipt: 'not-hex', patient_id: ALICE, reason: REASON }],
    [{ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON, role: 'admin' }],
  ])('rejects invalid input with a safe 400 (%#)', async body => {
    const res = await simulate(body)
    const text = await res.text()
    expect(res.status).toBe(400)
    expect(text).not.toContain('too short')
  })
})

describe('gates and access control', () => {
  it.each([
    ['flag disabled', { ABEHA_DEMO_OTP_ENABLED: 'false' }],
    ['secret missing', { ABEHA_DEMO_OTP_CODE: '' }],
    ['production', { NODE_ENV: 'production' }],
  ])('%s → 404 before any database access', async (_l, overrides) => {
    Object.assign(env, overrides)
    expect((await simulate({ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON })).status).toBe(404)
    expect(fromCalls).toEqual([])
  })
  it('unauthenticated → 401', async () => {
    currentUser = null
    expect((await simulate({ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON })).status).toBe(401)
  })
  it.each(['patient', 'hospital_staff'])('role %s → 403', async role => {
    currentRole = role
    expect((await simulate({ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON })).status).toBe(403)
  })
  it('cross-origin → 403', async () => {
    const res = await simulate({ verification_receipt: 'a'.repeat(48), patient_id: ALICE, reason: REASON }, { ...headers, origin: 'http://evil.example' })
    expect(res.status).toBe(403)
  })
})
