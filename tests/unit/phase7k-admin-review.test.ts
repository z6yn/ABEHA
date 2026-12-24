/**
 * Phase 7K — admin emergency-permission routes and post-event review routes. Supabase is mocked; the database rules
 * (auth.uid() admin check, self-grant, eligibility, hospital scoping, append-only history and reviews) are verified
 * against local Postgres in supabase/tests/009_emergency_admin_otp_review_test.sql. These tests prove the routes use
 * the caller's own session (never the service role), gate on role before any RPC, validate reasons, map database
 * errors safely, and never change the global switch.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'

type Row = Record<string, unknown>
const userRpc: { name: string; args: Row }[] = []
let serviceUsed = 0
let currentUser: string | null = 'admin-1'
let currentRole = 'admin'
let rpcImpl: (name: string, args: Row) => { data: unknown; error: unknown } = () => ({ data: [], error: null })

jest.mock('@/services/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null } }) },
    rpc: async (name: string, args: Row) => { userRpc.push({ name, args }); return rpcImpl(name, args) },
    from: (table: string) => {
      const c: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'order']) c[m] = () => c
      c.single = async () => ({ data: table === 'users_profile' ? { role: currentRole } : null, error: null })
      c.limit = async () => ({ data: table === 'emergency_permission_events' ? [{ id: 'e1', action: 'grant', reason: 'Synthetic test reason' }] : [], error: null })
      c.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'hospitals' ? [{ id: 'h1', name: 'Hospital A (Synthetic)' }] : [], error: null })
      return c
    },
  }),
  createServiceClient: async () => { serviceUsed++; return {} },
}))

const headers = { 'Content-Type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }
const TARGET = '22222222-2222-4222-a222-000000000009'
const HOSPITAL = '11111111-1111-4111-a111-000000000001'
const REQ = '6d8e8a86-5c85-4cf9-b165-bb195f429300'
const env = process.env as Record<string, string | undefined>
const original = { ...process.env }
const grant = { action: 'grant', target_user_id: TARGET, hospital_id: HOSPITAL, allow_contact_verification: true, allow_break_glass: false,
  reason: 'Synthetic on-call paramedic for Hospital A demo' }

let PERSONNEL_GET: typeof import('@/app/api/admin/emergency-personnel/route').GET
let PERSONNEL_POST: typeof import('@/app/api/admin/emergency-personnel/route').POST
let REVIEW_GET: typeof import('@/app/api/admin/emergency-reviews/route').GET
let REVIEW_POST: typeof import('@/app/api/admin/emergency-reviews/route').POST
beforeAll(async () => {
  ;({ GET: PERSONNEL_GET, POST: PERSONNEL_POST } = await import('@/app/api/admin/emergency-personnel/route'))
  ;({ GET: REVIEW_GET, POST: REVIEW_POST } = await import('@/app/api/admin/emergency-reviews/route'))
})
beforeEach(() => {
  userRpc.length = 0; serviceUsed = 0; currentUser = 'admin-1'; currentRole = 'admin'
  rpcImpl = () => ({ data: [], error: null })
  env.ENABLE_EMERGENCY_ACCESS = 'false'
})
afterAll(() => { process.env = original })
const post = (path: string, body: unknown, h: Record<string, string> = headers) =>
  new Request(`http://localhost:3000/api/admin/${path}`, { method: 'POST', headers: h, body: JSON.stringify(body) })

describe('admin emergency personnel', () => {
  it('unauthenticated → 401; non-admin roles → 403, before any RPC', async () => {
    currentUser = null
    expect((await PERSONNEL_GET()).status).toBe(401)
    currentUser = 'u1'
    for (const role of ['doctor', 'hospital_staff', 'emergency_personnel', 'patient']) {
      currentRole = role
      expect((await PERSONNEL_GET()).status).toBe(403)
      expect((await PERSONNEL_POST(post('emergency-personnel', grant))).status).toBe(403)
    }
    expect(userRpc).toEqual([])
  })
  it('lists only what the database returns for emergency_personnel; empty state is an empty list; switch reported disabled', async () => {
    const res = await PERSONNEL_GET()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ personnel: [], global_emergency_access: 'disabled' })
    expect(body.hospitals).toHaveLength(1)
    expect(body.events).toHaveLength(1)
    expect(userRpc.map(c => c.name)).toEqual(['rpc_admin_list_emergency_personnel'])
    expect(serviceUsed).toBe(0) // always the caller's own session — the database checks auth.uid()
  })
  it('grant passes exactly the validated fields to the database with the caller session', async () => {
    rpcImpl = () => ({ data: { status: 'granted' }, error: null })
    const res = await PERSONNEL_POST(post('emergency-personnel', grant))
    expect(res.status).toBe(200)
    expect(userRpc[0]).toEqual({ name: 'rpc_admin_grant_emergency_permission', args: { p_target: TARGET, p_hospital: HOSPITAL,
      p_allow_contact: true, p_allow_break_glass: false, p_reason: grant.reason } })
    expect(env.ENABLE_EMERGENCY_ACCESS).toBe('false')
  })
  it.each([
    [{ ...grant, reason: 'short' }],
    [{ ...grant, reason: undefined }],
    [{ ...grant, allow_contact_verification: false, allow_break_glass: false }],
    [{ ...grant, hospital_id: 'not-a-uuid' }],
    [{ ...grant, role: 'emergency_personnel' }],
    [{ ...grant, admin_id: 'someone' }],
    [{ action: 'revoke', target_user_id: TARGET, reason: 'tiny' }],
    [{ action: 'promote', target_user_id: TARGET }],
  ])('invalid input → 400 before the database (%#)', async body => {
    expect((await PERSONNEL_POST(post('emergency-personnel', body))).status).toBe(400)
    expect(userRpc).toEqual([])
  })
  it.each([
    ['Forbidden: administrators cannot grant emergency permission to themselves', 403],
    ['Invalid: only existing emergency_personnel accounts are eligible', 400],
    ['Forbidden: administrator is not authorized for this hospital', 403],
    ['Forbidden: active permission belongs to another hospital; revoke it first', 403],
    ['Unauthorized: authenticated session required', 401],
  ])('database rule "%s" → %i with that safe message', async (message, status) => {
    rpcImpl = () => ({ data: null, error: { message } })
    const res = await PERSONNEL_POST(post('emergency-personnel', grant))
    expect(res.status).toBe(status)
    expect((await res.json()).error.message).toBe(message.split(': ')[1])
  })
  it('unexpected database errors are generic (no internals leaked)', async () => {
    rpcImpl = () => ({ data: null, error: { message: 'relation "x" does not exist at character 42' } })
    const res = await PERSONNEL_POST(post('emergency-personnel', grant))
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('relation')
  })
  it('revoke requires a reason and uses the caller session', async () => {
    rpcImpl = () => ({ data: { status: 'revoked' }, error: null })
    const res = await PERSONNEL_POST(post('emergency-personnel', { action: 'revoke', target_user_id: TARGET, reason: 'Shift ended; synthetic demo complete' }))
    expect(res.status).toBe(200)
    expect(userRpc[0].name).toBe('rpc_admin_revoke_emergency_permission')
  })
  it('cross-origin POST → 403', async () => {
    expect((await PERSONNEL_POST(post('emergency-personnel', grant, { ...headers, origin: 'http://evil.example' }))).status).toBe(403)
  })
})

describe('post-event review', () => {
  const review = { request_id: REQ, status: 'reviewed', finding: 'Access matched the documented trauma emergency.' }
  it('unauthenticated → 401 without RPC; reviewer eligibility is decided by the database', async () => {
    currentUser = null
    expect((await REVIEW_GET()).status).toBe(401)
    expect((await REVIEW_POST(post('emergency-reviews', review))).status).toBe(401)
    expect(userRpc).toEqual([])
    currentUser = 'doctor-1'
    rpcImpl = () => ({ data: null, error: { message: 'Forbidden: reviewer role required' } })
    expect((await REVIEW_GET()).status).toBe(403)
  })
  it('lists review items via the caller session', async () => {
    rpcImpl = () => ({ data: [{ id: REQ, status: 'expired' }], error: null })
    const res = await REVIEW_GET()
    expect(await res.json()).toEqual({ requests: [{ id: REQ, status: 'expired' }] })
    expect(serviceUsed).toBe(0)
  })
  it.each([
    [{ ...review, finding: 'short' }],
    [{ ...review, status: 'deleted' }],
    [{ ...review, status: 'follow_up_required' }],
    [{ ...review, request_id: 'x' }],
    [{ ...review, reviewer_id: 'someone' }],
  ])('invalid review → 400 before the database (%#)', async body => {
    expect((await REVIEW_POST(post('emergency-reviews', body))).status).toBe(400)
    expect(userRpc).toEqual([])
  })
  it('mark reviewed / follow-up / flag are append-only inserts through the review RPC', async () => {
    rpcImpl = () => ({ data: { status: 'recorded' }, error: null })
    for (const body of [review, { ...review, status: 'follow_up_required', follow_up: 'Confirm consent with patient on recovery' },
      { ...review, status: 'flagged_for_investigation' }]) {
      expect((await REVIEW_POST(post('emergency-reviews', body))).status).toBe(200)
    }
    expect(userRpc.map(c => [c.name, c.args.p_status])).toEqual([
      ['rpc_emergency_review_add', 'reviewed'], ['rpc_emergency_review_add', 'follow_up_required'], ['rpc_emergency_review_add', 'flagged_for_investigation']])
  })
  it('7L: the role-neutral /api/emergency/reviews path uses the exact same handlers (no broadened permission)', async () => {
    const alias = await import('@/app/api/emergency/reviews/route')
    expect(alias.GET).toBe(REVIEW_GET)
    expect(alias.POST).toBe(REVIEW_POST)
  })
  it('7L: Hospital B staff reviewing a Hospital A event is a database denial surfaced as 403', async () => {
    currentUser = 'staff-b'; currentRole = 'hospital_staff'
    rpcImpl = () => ({ data: null, error: { message: 'Forbidden: not an eligible reviewer for this request' } })
    expect((await REVIEW_POST(post('emergency-reviews', review))).status).toBe(403)
  })
  it('the requester cannot review their own request (database rule surfaced as 403)', async () => {
    rpcImpl = () => ({ data: null, error: { message: 'Forbidden: not an eligible reviewer for this request' } })
    expect((await REVIEW_POST(post('emergency-reviews', review))).status).toBe(403)
  })
})

describe('source hygiene', () => {
  it('admin and review services never use the service role or touch roles / accounts', async () => {
    const fs = await import('fs')
    const src = fs.readFileSync('services/emergency/admin.ts', 'utf8') + fs.readFileSync('app/api/admin/emergency-personnel/route.ts', 'utf8')
      + fs.readFileSync('app/api/admin/emergency-reviews/route.ts', 'utf8')
    expect(src).not.toContain('createServiceClient')
    expect(src).not.toMatch(/auth\.admin|createUser|\.update\(\s*\{\s*role/)
    expect(src).not.toMatch(/ENABLE_EMERGENCY_ACCESS\s*=/)
  })
  it('the 009 migration never identifies the caller with current_user', async () => {
    const fs = await import('fs')
    const sql = fs.readFileSync('supabase/migrations/009_emergency_admin_otp_review.sql', 'utf8').replace(/--.*$/gm, '')
    expect(sql).not.toMatch(/\bcurrent_user\b/i)
  })
})
