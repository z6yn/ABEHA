/**
 * Phase 7J → 7K — emergency access routes on database policy break-glass-v2 (migration 009). Supabase (session +
 * service client) and storage retrieval are mocked; ENCRYPTION IS REAL: a synthetic document is encrypted with the
 * existing AES-256-GCM envelope under a random per-run test key, so delivery exercises the real decrypt + AAD checks.
 * No live Pinata call is made. The database policy itself is tested against local Postgres in
 * supabase/tests/008_* and 009_*.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'
import crypto from 'crypto'
import { createFakeOtpDb, fakeOtpRpc, type FakeOtpDb } from '../helpers/fake-otp-db'

type Row = Record<string, unknown>
const rpcCalls: { name: string; args: Row }[] = []
let rpcResult: (name: string, args: Row) => { data: unknown; error: unknown } = () => ({ data: null, error: null })
let patientsByAbha: Record<string, Row[]> = {}
let currentUser: string | null = 'actor-1'
let currentSession: string | null = 'session-actor-1-aaaa'
let mockDb: FakeOtpDb = createFakeOtpDb()
let mockRetrieval: jest.Mock<(ref: { ipfs_cid: string; encryption_key_ref: string | null }) => Promise<unknown>>

jest.mock('@/services/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: currentUser ? null : { message: 'x' } }),
      getClaims: async () => ({ data: currentSession ? { claims: { session_id: currentSession } } : null }) },
    from: (table: string) => {
      const result = table === 'users_profile' ? { data: { role: 'emergency_personnel' }, error: null }
        : table === 'patients' ? { data: { id: '33333333-3333-4333-a333-000000000001', full_name: 'Alice Patient (Synthetic Persona)' }, error: null }
        : table === 'emergency_contacts' ? { data: { name: 'Bob Guardian (Synthetic Next-of-Kin)', relationship: 'Spouse', phone: '+91-98765-43210' }, error: null }
        : { data: null, error: null }
      const c: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'order', 'in']) c[m] = () => c
      c.limit = async () => ({ data: [], error: null }); c.single = async () => result; c.maybeSingle = async () => result
      return c
    },
    rpc: async () => ({ data: 'event-id', error: null }),
  }),
  createServiceClient: async () => ({
    rpc: async (name: string, args: Row) => {
      const otp = fakeOtpRpc(mockDb, name, args)
      if (otp) return otp
      rpcCalls.push({ name, args }); return rpcResult(name, args)
    },
    from: (table: string) => {
      let abha = ''
      const c: Record<string, unknown> = {}
      c.select = () => c
      c.eq = (col: string, v: string) => { if (col === 'abha_id') abha = v; return c }
      c.limit = async () => ({ data: patientsByAbha[abha] ?? [], error: null })
      c.maybeSingle = async () => ({ data: table === 'emergency_actor_permissions' ? null : null, error: null })
      return c
    },
  }),
}))
jest.mock('@/services/storage/record-retrieval', () => ({ retrieveRecordEnvelope: (ref: never) => mockRetrieval(ref) }))

const ALICE = '33333333-3333-4333-a333-000000000001'
const OTHER = '33333333-3333-4333-a333-000000000099'
const HOSPITAL_A = '11111111-1111-4111-a111-000000000001'
const ABHA = '91-1111-2222-3333'
const REQ = '6d8e8a86-5c85-4cf9-b165-bb195f429300'
const REC = '44444444-4444-4444-a444-000000000001'
const CID = 'bafkreisecretcidsynthetic000000000000000000000000000000000'
const KEY_REF = 'gcm:v1:pinata:private:secret-descriptor'
const CODE = String(crypto.randomInt(100000, 1000000))
const TEST_KEY = crypto.randomBytes(32).toString('hex')
const env = process.env as Record<string, string | undefined>
const original = { ...process.env }
const headers = { 'Content-Type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }
const post = (path: string, body: unknown, h: Record<string, string> = headers) =>
  new Request(`http://localhost:3000/api/emergency/break-glass/${path}`, { method: 'POST', headers: h, body: JSON.stringify(body) })
const otpPost = (path: string, body: unknown) =>
  new Request(`http://localhost:3000/api/emergency/contact-verification/${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
const JUST = 'Unconscious road traffic arrival; allergy and history needed now'
const validBreakGlass = { simulated_abha: ABHA, reason_code: 'major_trauma', justification: JUST, scope: ['lab_report'], pathway: 'break_glass',
  hospital_id: HOSPITAL_A, acknowledge_consent_bypass: true }
const validContact = { ...validBreakGlass, pathway: 'contact_verification', acknowledge_consent_bypass: undefined }
const PDF = Buffer.from('%PDF-1.4 synthetic emergency lab report (synthetic persona)')
const RECORD_META = { id: REC, patient_id: ALICE, file_name: 'cbc.pdf', file_mime_type: 'application/pdf', file_size: PDF.length }

let IDENTIFY: typeof import('@/app/api/emergency/break-glass/identify/route').POST
let REQUEST: typeof import('@/app/api/emergency/break-glass/request/route').POST
let AUTHORIZE: typeof import('@/app/api/emergency/break-glass/[id]/authorize/route').POST
let REVOKE: typeof import('@/app/api/emergency/break-glass/[id]/revoke/route').POST
let RECORDS: typeof import('@/app/api/emergency/break-glass/[id]/records/route').GET
let RECORD: typeof import('@/app/api/emergency/break-glass/[id]/records/[recordId]/route').GET
let LIST: typeof import('@/app/api/emergency/break-glass/requests/route').GET
let START: typeof import('@/app/api/emergency/contact-verification/start/route').POST
let VERIFY: typeof import('@/app/api/emergency/contact-verification/verify/route').POST
let envelope: typeof import('@/services/encryption/envelope')
beforeAll(async () => {
  IDENTIFY = (await import('@/app/api/emergency/break-glass/identify/route')).POST
  REQUEST = (await import('@/app/api/emergency/break-glass/request/route')).POST
  AUTHORIZE = (await import('@/app/api/emergency/break-glass/[id]/authorize/route')).POST
  REVOKE = (await import('@/app/api/emergency/break-glass/[id]/revoke/route')).POST
  RECORDS = (await import('@/app/api/emergency/break-glass/[id]/records/route')).GET
  RECORD = (await import('@/app/api/emergency/break-glass/[id]/records/[recordId]/route')).GET
  LIST = (await import('@/app/api/emergency/break-glass/requests/route')).GET
  START = (await import('@/app/api/emergency/contact-verification/start/route')).POST
  VERIFY = (await import('@/app/api/emergency/contact-verification/verify/route')).POST
  envelope = await import('@/services/encryption/envelope')
})
const synthEnvelope = () => envelope.encryptMedicalDocument(PDF, { recordId: REC, patientId: ALICE, fileName: 'cbc.pdf', mimeType: 'application/pdf' })
beforeEach(() => {
  rpcCalls.length = 0; currentUser = 'actor-1'; currentSession = 'session-actor-1-aaaa'; mockDb = createFakeOtpDb()
  patientsByAbha = { [ABHA]: [{ id: ALICE, full_name: 'Alice Patient (Synthetic Persona)' }] }
  rpcResult = (name) => name === 'rpc_emergency_v3_create_request'
    ? { data: { status: 'denied', reason: 'actor_not_permitted_for_pathway' }, error: null } : { data: null, error: null }
  mockRetrieval = jest.fn(async () => ({ status: 'ok', envelope: synthEnvelope() }))
  Object.assign(env, { ENABLE_EMERGENCY_ACCESS: 'false', NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS: 'false', AES_SECRET_KEY: TEST_KEY,
    NODE_ENV: 'development', ABEHA_DEMO_OTP_ENABLED: 'true', ABEHA_DEMO_OTP_CODE: CODE, ABEHA_OTP_HMAC_SECRET: crypto.randomBytes(32).toString('hex') })
})
afterAll(() => { process.env = original })
const params = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never

describe('actor authentication and role', () => {
  it('unauthenticated actor → 401 on every endpoint, no RPC', async () => {
    currentUser = null
    expect((await IDENTIFY(post('identify', { simulated_abha: ABHA }))).status).toBe(401)
    expect((await REQUEST(post('request', validBreakGlass))).status).toBe(401)
    expect((await AUTHORIZE(post(`${REQ}/authorize`, {}), params({ id: REQ }))).status).toBe(401)
    expect((await REVOKE(post(`${REQ}/revoke`, { reason: 'long enough reason' }), params({ id: REQ }))).status).toBe(401)
    expect((await LIST(new Request('http://localhost:3000/api/emergency/break-glass/requests'))).status).toBe(401)
    expect(rpcCalls).toEqual([])
  })
  it('cross-origin writes → 403', async () => {
    expect((await REQUEST(post('request', validBreakGlass, { ...headers, origin: 'http://evil.example' }))).status).toBe(403)
  })
  it('role, actor, patient or receipt claims in the body are rejected (strict schema), no RPC', async () => {
    for (const extra of [{ role: 'emergency_personnel' }, { actor_user_id: 'someone-else' }, { patient_id: ALICE }, { verification_receipt: 'a'.repeat(48) }]) {
      expect((await REQUEST(post('request', { ...validBreakGlass, ...extra }))).status).toBe(400)
    }
    expect((await REQUEST(post('request', { ...validBreakGlass, hospital_id: 'not-a-uuid' }))).status).toBe(400)
    expect(rpcCalls).toEqual([])
  })
  it.each(['patient-user', 'doctor-user', 'admin-user', 'emergency-without-permission'])(
    '%s: attempt reaches the v2 database policy with the SESSION actor id and is denied (persisted there)', async user => {
      currentUser = user
      const res = await REQUEST(post('request', validBreakGlass))
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ status: 'denied', reason: 'actor_not_permitted_for_pathway' })
      expect(rpcCalls[0]).toMatchObject({ name: 'rpc_emergency_v3_create_request',
        args: { p_actor_user_id: user, p_patient_id: ALICE, p_hospital_id: HOSPITAL_A, p_pathway: 'break_glass' } })
    })
  it('wrong hospital / inactive permission are database denials reported as such', async () => {
    for (const reason of ['hospital_not_covered_by_permission', 'actor_not_permitted_for_pathway']) {
      rpcResult = () => ({ data: { status: 'denied', reason }, error: null })
      expect(await (await REQUEST(post('request', validBreakGlass))).json()).toMatchObject({ status: 'denied', reason })
    }
  })
})

describe('patient identification', () => {
  it('exact single match → masked display only (no protected details)', async () => {
    const body = await (await IDENTIFY(post('identify', { simulated_abha: ABHA }))).json()
    expect(body).toMatchObject({ status: 'identified', basis: 'exact_simulated_abha_match' })
    expect(body.display).not.toContain('Alice Patient')
    expect(Object.keys(body).sort()).toEqual(['basis', 'display', 'note', 'patient_ref', 'status'])
  })
  it('ambiguous match → 409 manual resolution; request is not created', async () => {
    patientsByAbha[ABHA] = [{ id: ALICE, full_name: 'A' }, { id: OTHER, full_name: 'B' }]
    expect((await IDENTIFY(post('identify', { simulated_abha: ABHA }))).status).toBe(409)
    expect((await REQUEST(post('request', validBreakGlass))).status).toBe(409)
    expect(rpcCalls).toEqual([])
  })
  it('no match → 404; malformed identifier → 400; patient id tampering is impossible (server re-resolves)', async () => {
    expect((await IDENTIFY(post('identify', { simulated_abha: '00-0000-0000-0000' }))).status).toBe(404)
    expect((await IDENTIFY(post('identify', { simulated_abha: "' OR 1=1 --" }))).status).toBe(400)
    rpcResult = () => ({ data: { status: 'pending', request_id: REQ }, error: null })
    await REQUEST(post('request', validBreakGlass))
    expect(rpcCalls[0].args.p_patient_id).toBe(ALICE)
  })
})

describe('contact pathway: request → OTP bound to the request → authorization consumes the receipt', () => {
  async function verifiedReceiptFor(requestId: string) {
    mockDb.pendingContactRequests.set(requestId, { actor: 'actor-1', patient: ALICE })
    const start = await START(otpPost('start', { patient_id: ALICE, emergency_request_id: requestId }))
    expect(start.status).toBe(200)
    const { challenge_id } = await start.json() as { challenge_id: string }
    const v = await VERIFY(otpPost('verify', { challenge_id, patient_id: ALICE, code: CODE }))
    expect(v.status).toBe(200)
    return (await v.json() as { verification_receipt: string }).verification_receipt
  }
  it('creating a contact request accepts no receipt and is only pending', async () => {
    rpcResult = () => ({ data: { status: 'pending', request_id: REQ }, error: null })
    const body = await (await REQUEST(post('request', validContact))).json()
    expect(body).toMatchObject({ status: 'pending', pathway: 'contact_verification' })
    expect(rpcCalls[0].args).not.toHaveProperty('p_contact_verified')
  })
  it('authorization sends only digests of the receipt and session to the database', async () => {
    const receipt = await verifiedReceiptFor(REQ)
    rpcResult = () => ({ data: { status: 'granted', expires_at: '2026-11-10T17:00:00Z', scope: ['lab_report'] }, error: null })
    const res = await AUTHORIZE(post(`${REQ}/authorize`, { verification_receipt: receipt }), params({ id: REQ }))
    expect(res.status).toBe(200)
    const call = rpcCalls.find(c => c.name === 'rpc_emergency_v3_authorize')!
    expect(call.args.p_receipt_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(call.args.p_session_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(rpcCalls)).not.toContain(receipt)
    expect(JSON.stringify(rpcCalls)).not.toContain('session-actor-1-aaaa')
  })
  it('a request-bound challenge cannot be opened for someone else’s or a non-pending request', async () => {
    const res = await START(otpPost('start', { patient_id: ALICE, emergency_request_id: REQ }))
    expect(res.status).toBe(409)
  })
  it('authorization requires a verified session (fails closed without one)', async () => {
    currentSession = null
    expect((await AUTHORIZE(post(`${REQ}/authorize`, {}), params({ id: REQ }))).status).toBe(401)
    expect(rpcCalls).toEqual([])
  })
  it('malformed receipt or extra fields → 400 before the database', async () => {
    expect((await AUTHORIZE(post(`${REQ}/authorize`, { verification_receipt: 'zz' }), params({ id: REQ }))).status).toBe(400)
    expect((await AUTHORIZE(post(`${REQ}/authorize`, { verification_receipt: 'a'.repeat(48), role: 'admin' }), params({ id: REQ }))).status).toBe(400)
    expect(rpcCalls).toEqual([])
  })
})

describe('authorization', () => {
  it('missing reason / short justification / missing consent-bypass acknowledgement / scope too wide → 400', async () => {
    expect((await REQUEST(post('request', { ...validBreakGlass, reason_code: undefined }))).status).toBe(400)
    expect((await REQUEST(post('request', { ...validBreakGlass, justification: 'help' }))).status).toBe(400)
    expect((await REQUEST(post('request', { ...validBreakGlass, acknowledge_consent_bypass: false }))).status).toBe(400)
    expect((await REQUEST(post('request', { ...validBreakGlass, scope: ['lab_report', 'radiology', 'prescription', 'other'] }))).status).toBe(400)
    expect(rpcCalls).toEqual([])
  })
  it('a created request is only pending — never reported as approved', async () => {
    rpcResult = () => ({ data: { status: 'pending', request_id: REQ }, error: null })
    const body = await (await REQUEST(post('request', validBreakGlass))).json()
    expect(body).toMatchObject({ status: 'pending', request_id: REQ })
    expect(JSON.stringify(body)).not.toMatch(/"status":"(granted|approved|active)"/)
    expect(body.message).toContain('has not been granted')
    expect(body.patient_id).toBeUndefined()
  })
  it('break-glass authorization sends no receipt (OTP never authorizes break-glass) and passes the real flag (off)', async () => {
    rpcResult = () => ({ data: { status: 'denied', reason: 'emergency_access_disabled' }, error: null })
    const res = await AUTHORIZE(post(`${REQ}/authorize`, {}), params({ id: REQ }))
    expect(res.status).toBe(403)
    expect(rpcCalls[0]).toMatchObject({ name: 'rpc_emergency_v3_authorize',
      args: { p_actor_user_id: 'actor-1', p_feature_enabled: false, p_receipt_hash: null } })
  })
  it('success is shown only when the database confirms a grant', async () => {
    rpcResult = () => ({ data: { status: 'granted', expires_at: '2026-11-10T17:00:00Z', scope: ['lab_report'] }, error: null })
    const body = await (await AUTHORIZE(post(`${REQ}/authorize`, {}), params({ id: REQ }))).json()
    expect(body).toMatchObject({ status: 'granted', read_only: true, scope: ['lab_report'] })
  })
  it('invalid request id → 400; database error → 503 (no false success)', async () => {
    expect((await AUTHORIZE(post('x/authorize', {}), params({ id: 'not-a-uuid' }))).status).toBe(400)
    rpcResult = () => ({ data: null, error: { message: 'boom' } })
    expect((await AUTHORIZE(post(`${REQ}/authorize`, {}), params({ id: REQ }))).status).toBe(503)
  })
})

describe('record listing and delivery', () => {
  const get = () => RECORD(new Request(`http://localhost:3000/api/emergency/break-glass/${REQ}/records/${REC}`), params({ id: REQ, recordId: REC }))
  const granted = (extra: Row = {}) => (name: string) => name === 'rpc_emergency_v3_access_record'
    ? { data: { status: 'granted', access_log_id: 'log-1', record: RECORD_META, descriptor: { ipfs_cid: CID, encryption_key_ref: KEY_REF }, ...extra }, error: null }
    : { data: null, error: null }
  const outcomes = () => rpcCalls.filter(c => c.name === 'rpc_emergency_v3_record_delivery').map(c => c.args.p_outcome)

  it('production flag off → 503 before any database or storage call (list and download)', async () => {
    expect((await get()).status).toBe(503)
    expect((await RECORDS(new Request(`http://localhost:3000/api/emergency/break-glass/${REQ}/records`), params({ id: REQ }))).status).toBe(503)
    expect(rpcCalls).toEqual([])
    expect(mockRetrieval).not.toHaveBeenCalled()
  })
  it.each(['record_out_of_scope', 'grant_not_active_or_expired', 'grant_revoked', 'record_not_for_this_patient', 'actor_is_not_grant_holder', 'request_not_found'])(
    'database denial %s → generic 404, reason not echoed, storage never touched', async reason => {
      env.ENABLE_EMERGENCY_ACCESS = 'true'
      rpcResult = () => ({ data: { status: 'denied', reason }, error: null })
      const res = await get()
      expect(res.status).toBe(404)
      const text = await res.text()
      expect(text).not.toContain(reason)
      expect(res.headers.get('cache-control')).toContain('no-store')
      expect(mockRetrieval).not.toHaveBeenCalled()
    })
  it('valid grant → real AES-256-GCM decryption server-side, no-store, no CID / key ref in the response', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    const res = await get()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(res.headers.get('content-disposition')).toContain('cbc.pdf')
    const body = Buffer.from(await res.arrayBuffer())
    expect(body.equals(PDF)).toBe(true)
    const all = body.toString() + JSON.stringify([...res.headers.entries()])
    expect(all).not.toContain(CID)
    expect(all).not.toContain(KEY_REF)
    expect(mockRetrieval).toHaveBeenCalledWith({ ipfs_cid: CID, encryption_key_ref: KEY_REF })
    expect(rpcCalls[0]).toMatchObject({ name: 'rpc_emergency_v3_access_record', args: { p_actor_user_id: 'actor-1', p_record_id: REC, p_feature_enabled: true } })
    expect(outcomes()).toEqual(['delivered'])
  })
  it('missing descriptor → generic 404, no storage call, outcome no_document', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted({ descriptor: { ipfs_cid: null, encryption_key_ref: null } })
    expect((await get()).status).toBe(404)
    expect(mockRetrieval).not.toHaveBeenCalled()
    expect(outcomes()).toEqual(['no_document'])
  })
  it('tampered GCM tag → generic 503, plaintext never released, outcome integrity_failure', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    mockRetrieval = jest.fn(async () => { const e = synthEnvelope(); const t = Buffer.from(e.tagHex, 'hex'); t[0] ^= 0xff; return { status: 'ok', envelope: { ...e, tagHex: t.toString('hex') } } })
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('%PDF')
    expect(outcomes()).toEqual(['integrity_failure'])
  })
  it('envelope bound to another patient (AAD mismatch) → generic 503', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    mockRetrieval = jest.fn(async () => ({ status: 'ok', envelope: envelope.encryptMedicalDocument(PDF, { recordId: REC, patientId: OTHER, fileName: 'cbc.pdf', mimeType: 'application/pdf' }) }))
    expect((await get()).status).toBe(503)
    expect(outcomes()).toEqual(['integrity_failure'])
  })
  it('7L: envelope bound to another RECORD (AAD record binding) → generic 503, no plaintext', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    mockRetrieval = jest.fn(async () => ({ status: 'ok', envelope: envelope.encryptMedicalDocument(PDF,
      { recordId: '44444444-4444-4444-a444-000000000002', patientId: ALICE, fileName: 'cbc.pdf', mimeType: 'application/pdf' }) }))
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('%PDF')
    expect(outcomes()).toEqual(['integrity_failure'])
  })
  it('7L: corrupted ciphertext byte → generic 503, no plaintext', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    mockRetrieval = jest.fn(async () => { const e = synthEnvelope(); const c = Buffer.from(e.ciphertextBase64, 'base64'); c[3] ^= 0x01
      return { status: 'ok', envelope: { ...e, ciphertextBase64: c.toString('base64') } } })
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('synthetic emergency lab report')
    expect(outcomes()).toEqual(['integrity_failure'])
  })
  it('7L: database row / envelope metadata mismatch (file name, MIME) → generic 503', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    for (const meta of [{ file_name: 'other.pdf' }, { file_mime_type: 'text/html' }]) {
      rpcCalls.length = 0
      rpcResult = granted({ record: { ...RECORD_META, ...meta } })
      expect((await get()).status).toBe(503)
      expect(outcomes()).toEqual(['integrity_failure'])
    }
  })
  it('7L: tampering with the envelope metadata itself breaks the GCM tag → generic 503', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted({ record: { ...RECORD_META, file_size: PDF.length + 1 } })
    mockRetrieval = jest.fn(async () => ({ status: 'ok', envelope: { ...synthEnvelope(), originalSizeBytes: PDF.length + 1 } }))
    expect((await get()).status).toBe(503)
    expect(outcomes()).toEqual(['integrity_failure'])
  })
  it('7L: success headers forbid every cache layer and sniffing', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    const res = await get()
    expect(res.headers.get('cache-control')).toBe('no-store, no-cache, must-revalidate, private')
    expect(res.headers.get('pragma')).toBe('no-cache')
    expect(res.headers.get('expires')).toBe('0')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-disposition')).toMatch(/^attachment;/)
  })
  it('7L: ciphertext at rest is not plaintext (AES-256-GCM envelope)', () => {
    const e = synthEnvelope()
    expect(Buffer.from(e.ciphertextBase64, 'base64').includes(PDF)).toBe(false)
    expect(e.ivHex).toMatch(/^[0-9a-f]{24}$/)
    expect(e.tagHex).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(e)).not.toContain(TEST_KEY)
  })
  it.each([[{ status: 'storage_error' }, 'storage_unavailable'], [{ status: 'integrity_error' }, 'integrity_failure'], [{ status: 'not_found' }, 'storage_unavailable']])(
    'provider failure %p → generic 503, internal detail not exposed', async (result, outcome) => {
      env.ENABLE_EMERGENCY_ACCESS = 'true'
      rpcResult = granted()
      mockRetrieval = jest.fn(async () => result)
      const res = await get()
      expect(res.status).toBe(503)
      expect(await res.text()).not.toMatch(/pinata|gateway|storage_error|integrity_error/i)
      expect(outcomes()).toEqual([outcome])
    })
  it('provider throwing → generic 503 (no stack or message leaked)', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = granted()
    mockRetrieval = jest.fn(async () => { throw new Error('gateway https://secret.gateway/ipfs/CID token=abc') })
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('secret.gateway')
  })
  it('plaintext is withheld if the delivery outcome cannot be recorded', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = (name) => name === 'rpc_emergency_v3_record_delivery' ? { data: null, error: { message: 'x' } } : granted()(name)
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('%PDF')
  })
  it('in-scope listing returns titles only, never descriptors', async () => {
    env.ENABLE_EMERGENCY_ACCESS = 'true'
    rpcResult = () => ({ data: { status: 'granted', records: [{ id: REC, title: 'CBC', record_type: 'lab_report', record_date: '2026-01-01' }] }, error: null })
    const res = await RECORDS(new Request(`http://localhost:3000/api/emergency/break-glass/${REQ}/records`), params({ id: REQ }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ records: [{ id: REC, title: 'CBC', record_type: 'lab_report', record_date: '2026-01-01' }] })
  })
})

describe('revocation and leakage', () => {
  it('revocation needs a reason; denial and success are reported from the database', async () => {
    expect((await REVOKE(post(`${REQ}/revoke`, { reason: 'short' }), params({ id: REQ }))).status).toBe(400)
    rpcResult = () => ({ data: { status: 'denied', reason: 'not_holder_or_admin' }, error: null })
    expect((await REVOKE(post(`${REQ}/revoke`, { reason: 'Patient regained consciousness' }), params({ id: REQ }))).status).toBe(403)
    rpcResult = () => ({ data: { status: 'revoked' }, error: null })
    expect((await REVOKE(post(`${REQ}/revoke`, { reason: 'Patient regained consciousness' }), params({ id: REQ }))).status).toBe(200)
  })
  it('no code, receipt or HMAC material in responses or console output', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => {}))
    mockDb.pendingContactRequests.set(REQ, { actor: 'actor-1', patient: ALICE })
    const { challenge_id } = await (await START(otpPost('start', { patient_id: ALICE, emergency_request_id: REQ }))).json() as { challenge_id: string }
    const v = await (await VERIFY(otpPost('verify', { challenge_id, patient_id: ALICE, code: CODE }))).json() as { verification_receipt: string }
    rpcResult = () => ({ data: { status: 'denied', reason: 'contact_not_verified' }, error: null })
    const res = await AUTHORIZE(post(`${REQ}/authorize`, { verification_receipt: v.verification_receipt }), params({ id: REQ }))
    const logged = spies.flatMap(s => s.mock.calls.flat()).map(String).join(' ')
    spies.forEach(s => s.mockRestore())
    const text = await res.text()
    for (const secret of [v.verification_receipt, CODE, env.ABEHA_OTP_HMAC_SECRET as string]) {
      expect(text).not.toContain(secret); expect(logged).not.toContain(secret)
    }
    for (const c of mockDb.calls) expect(JSON.stringify(c.args)).not.toContain(CODE)
  })
})
