/**
 * Phase 7/7H — synthetic ED queue: contract validation, ordering, PERSISTED clinician decisions and guards.
 * Uses the committed real FastAPI output (tests/fixtures/phase7-ai-contracts.json). Supabase is replaced by a
 * small fake that keeps state OUTSIDE the app modules and mimics the migration-007 RPC contract (role check,
 * expected-version conflict, append-only trail), so a module reload models a server restart. The SQL itself
 * (RLS, locking, append-only trigger) is tested against local Postgres in supabase/tests/007_*.sql.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterEach } from '@jest/globals'
import type { createClient } from '@/services/supabase/server'
import contracts from '../fixtures/phase7-ai-contracts.json'

const mockedClient = jest.fn<typeof createClient>()
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient }))

type Row = Record<string, unknown>
const db = { encounters: new Map<string, Row>(), events: [] as Row[], demo: [] as Row[], down: false }
let currentUser: string | null = 'doctor-user'
let currentRole: string | null = 'doctor'
let clock = Date.parse('2026-11-10T05:00:00Z')

function query(rows: Row[]) {
  let out = [...rows]
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (col: string, v: unknown) => { out = out.filter(r => r[col] === v); return chain },
    in: (col: string, vs: unknown[]) => { out = out.filter(r => vs.includes(r[col])); return chain },
    order: () => chain,
    single: async () => ({ data: out[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve(db.down ? { data: null, error: { message: 'connection refused' } } : { data: out, error: null }),
  }
  return chain
}
function rpc(name: string, p: Row) {
  if (db.down) return { data: null, error: { message: 'connection refused' } }
  if (!currentUser) return { data: null, error: { message: 'Unauthorized: session required' } }
  if (name !== 'rpc_record_synthetic_queue_decision') return { data: null, error: { message: 'unexpected rpc' } }
  if (!['doctor', 'admin'].includes(currentRole ?? '')) return { data: null, error: { message: 'Forbidden: role' } }
  const ref = p.p_encounter_ref as string
  const row = db.encounters.get(ref) ?? { encounter_ref: ref, version: 0, reviewed: false, reviewed_by: null, reviewed_at: null,
    clinician_priority: null, override_reason: null, overridden_by: null, assigned_clinician: null, updated_at: null }
  if (row.version !== p.p_expected_version) return { data: null, error: { message: `Conflict: encounter ${ref} changed` } }
  const at = new Date(clock += 1000).toISOString()
  db.events.push({ encounter_ref: ref, event_type: p.p_action, previous_priority: row.clinician_priority,
    new_priority: p.p_action === 'priority_override' ? p.p_priority : null, reason: p.p_action === 'priority_override' ? p.p_reason : null,
    note: p.p_action === 'reassessment_note' ? p.p_note : null, ai_risk_score: String(p.p_ai_risk_score), ai_priority: p.p_ai_priority,
    clinician_id: currentUser, created_at: at })
  const next = { ...row, version: (row.version as number) + 1, updated_at: at, assigned_clinician: row.assigned_clinician ?? currentUser }
  if (p.p_action === 'priority_override') Object.assign(next, { clinician_priority: p.p_priority, override_reason: p.p_reason, overridden_by: currentUser })
  if (p.p_action !== 'reassessment_note') Object.assign(next, { reviewed: true, reviewed_by: currentUser, reviewed_at: at })
  db.encounters.set(ref, next)
  db.demo.push({ event_type: `queue_${p.p_action}`, subject_ref: ref })
  return { data: next, error: null }
}
function client() {
  return {
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: currentUser ? null : { message: 'x' } }) },
    from: (table: string) => table === 'users_profile' ? query(currentRole ? [{ user_id: currentUser, role: currentRole }] : [])
      : table === 'synthetic_queue_encounters' ? query([...db.encounters.values()])
      : table === 'synthetic_queue_decision_events' ? query(db.events) : query([]),
    rpc: async (name: string, p: Row) => rpc(name, p),
  }
}

let queue: typeof import('@/services/emergency/demo-queue')
let lib: typeof import('@/lib/emergency-demo')
let GET_QUEUE: typeof import('@/app/api/demo/queue/route').GET
let POST_DECISION: typeof import('@/app/api/demo/queue/decision/route').POST
async function loadModules() {
  queue = await import('@/services/emergency/demo-queue')
  lib = await import('@/lib/emergency-demo')
  GET_QUEUE = (await import('@/app/api/demo/queue/route')).GET
  POST_DECISION = (await import('@/app/api/demo/queue/decision/route')).POST
}
beforeAll(loadModules)

const fixture = () => structuredClone(contracts.queue)
const okFetch = (body: unknown = fixture()) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
const headers = { 'Content-Type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }
const decide = (body: unknown, h: Record<string, string> = headers) =>
  POST_DECISION(new Request('http://localhost:3000/api/demo/queue/decision', { method: 'POST', headers: h, body: JSON.stringify(body) }))
const getQueue = async () => (await GET_QUEUE(new Request('http://localhost:3000/api/demo/queue'))).json()
const entry = (body: { entries: { ai_suggestion: { reference: string } }[] }, ref: string) =>
  body.entries.find(e => e.ai_suggestion.reference === ref) as unknown as { ai_suggestion: { risk: { priority: string; risk_score: number } }; clinician: Record<string, unknown> & { history: Row[]; notes: Row[] } }

beforeEach(() => {
  db.encounters.clear(); db.events.length = 0; db.demo.length = 0; db.down = false
  currentUser = 'doctor-user'; currentRole = 'doctor'
  mockedClient.mockImplementation(async () => client() as unknown as Awaited<ReturnType<typeof createClient>>)
  jest.spyOn(global, 'fetch').mockImplementation(okFetch())
})
afterEach(() => { jest.restoreAllMocks() })

describe('AI queue contract', () => {
  it('accepts multiple synthetic patients ordered by score, highest first, with stable ties', async () => {
    const q = await queue.fetchAiQueue(okFetch())
    expect(q.entries.length).toBe(6)
    const scores = q.entries.map(e => e.risk.risk_score)
    expect(scores).toEqual([...scores].sort((a, b) => b - a))
    expect(q.entries.filter(e => e.risk.risk_score === 5).map(e => e.reference)).toEqual(['SYN-ED-001', 'SYN-ED-006'])
    expect(q.label).toBe(lib.QUEUE_LABEL)
    expect(JSON.stringify(q)).not.toMatch(/\bESI\b/)
  })
  it('rejects an upstream queue that is out of order or claims authorization', async () => {
    const swapped = fixture(); swapped.entries.reverse()
    await expect(queue.fetchAiQueue(okFetch(swapped))).rejects.toMatchObject({ status: 503 })
    const authorized = fixture() as Record<string, unknown>; authorized.access_authorized = true
    await expect(queue.fetchAiQueue(okFetch(authorized))).rejects.toMatchObject({ status: 503 })
  })
  it('surfaces an unavailable AI service as 503 without substituting a result', async () => {
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    await expect(queue.fetchAiQueue(down)).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' })
  })
})

describe('persisted clinician decisions', () => {
  it('a decision persists across a page reload', async () => {
    expect((await decide({ action: 'override_priority', reference: 'SYN-ED-005', expected_version: 0, priority: 'immediate',
      reason: 'Hypotension on clinician reassessment' })).status).toBe(200)
    const reloaded = entry(await getQueue(), 'SYN-ED-005')
    expect(reloaded.clinician).toMatchObject({ clinician_priority: 'immediate', override_reason: 'Hypotension on clinician reassessment', version: 1, reviewed: true })
    expect(reloaded.clinician.reviewed_by).toMatch(/^user-[0-9a-f]{8}$/) // pseudonymous tag, never the raw id
  })
  it('a decision persists across a server restart (fresh module instances)', async () => {
    await decide({ action: 'reassessment_note', reference: 'SYN-ED-002', expected_version: 0, note: 'Repeat SpO2 93%' })
    jest.resetModules()
    await loadModules()
    const restarted = entry(await getQueue(), 'SYN-ED-002')
    expect(restarted.clinician.notes.map(n => n.note)).toEqual(['Repeat SpO2 93%'])
    expect(restarted.clinician.version).toBe(1)
  })
  it('keeps an override audit trail with previous and new priority and the AI snapshot', async () => {
    await decide({ action: 'override_priority', reference: 'SYN-ED-001', expected_version: 0, priority: 'urgent', reason: 'Clinician concern on review' })
    await decide({ action: 'override_priority', reference: 'SYN-ED-001', expected_version: 1, priority: 'immediate', reason: 'Deteriorated on reassessment' })
    const trail = entry(await getQueue(), 'SYN-ED-001').clinician.history
    expect(trail.map(h => [h.previous_priority, h.new_priority])).toEqual([[null, 'urgent'], ['urgent', 'immediate']])
    expect(trail.every(h => h.ai_risk_score === 5 && h.ai_priority === 'low')).toBe(true)
  })
  it('keeps reassessment history in order', async () => {
    await decide({ action: 'reassessment_note', reference: 'SYN-ED-004', expected_version: 0, note: 'Airway secured' })
    await decide({ action: 'reassessment_note', reference: 'SYN-ED-004', expected_version: 1, note: 'Second set of vitals taken' })
    expect(entry(await getQueue(), 'SYN-ED-004').clinician.notes.map(n => n.note)).toEqual(['Airway secured', 'Second set of vitals taken'])
  })
  it('a concurrent update based on a stale version gets 409 and does not overwrite', async () => {
    expect((await decide({ action: 'override_priority', reference: 'SYN-ED-003', expected_version: 0, priority: 'urgent', reason: 'First clinician decision' })).status).toBe(200)
    const stale = await decide({ action: 'override_priority', reference: 'SYN-ED-003', expected_version: 0, priority: 'non_urgent', reason: 'Second clinician, stale view' })
    expect(stale.status).toBe(409)
    expect(entry(await getQueue(), 'SYN-ED-003').clinician.clinician_priority).toBe('urgent')
  })
  it('a refreshed AI suggestion never overwrites the doctor decision, and the AI order is unchanged', async () => {
    await decide({ action: 'override_priority', reference: 'SYN-ED-001', expected_version: 0, priority: 'immediate', reason: 'Clinician concern on review' })
    const body = await getQueue()
    expect(entry(body, 'SYN-ED-001').clinician.clinician_priority).toBe('immediate')
    expect(entry(body, 'SYN-ED-001').ai_suggestion.risk.priority).toBe('low')
    expect(body.entries.map((e: { ai_suggestion: { reference: string } }) => e.ai_suggestion.reference)).toEqual(fixture().entries.map(e => e.reference))
    expect(body.entries.map((e: { ai_suggestion: unknown }) => e.ai_suggestion)).toEqual(fixture().entries)
    expect(body.persistence).toBe('database')
  })
  it('database unavailable → 503, no in-memory fallback and no assumed decision', async () => {
    db.down = true
    expect((await GET_QUEUE(new Request('http://localhost:3000/api/demo/queue'))).status).toBe(503)
    expect((await decide({ action: 'mark_reviewed', reference: 'SYN-ED-004', expected_version: 0 })).status).toBe(503)
  })
})

describe('validation and permissions', () => {
  it('override requires a reason and an expected version (schema)', () => {
    const base = { action: 'override_priority', reference: 'SYN-ED-005', priority: 'urgent' }
    expect(lib.decisionRequestSchema.safeParse({ ...base, expected_version: 0 }).success).toBe(false)
    expect(lib.decisionRequestSchema.safeParse({ ...base, expected_version: 0, reason: 'short' }).success).toBe(false)
    expect(lib.decisionRequestSchema.safeParse({ ...base, reason: 'long enough reason' }).success).toBe(false)
    expect(lib.decisionRequestSchema.safeParse({ ...base, expected_version: 0, priority: 'esi1', reason: 'long enough reason' }).success).toBe(false)
  })
  it('unknown queue entry → 404', async () => {
    expect((await decide({ action: 'mark_reviewed', reference: 'SYN-ED-099', expected_version: 0 })).status).toBe(404)
  })
  it.each([['patient', 403], ['hospital_staff', 403], ['emergency_personnel', 403]])('role %s → %i on read and write', async (role, status) => {
    currentRole = role
    expect((await GET_QUEUE(new Request('http://localhost:3000/api/demo/queue'))).status).toBe(status)
    expect((await decide({ action: 'mark_reviewed', reference: 'SYN-ED-004', expected_version: 0 })).status).toBe(status)
    expect(db.events).toEqual([])
  })
  it('unauthenticated → 401', async () => {
    currentUser = null
    expect((await GET_QUEUE(new Request('http://localhost:3000/api/demo/queue'))).status).toBe(401)
  })
  it('cross-origin write → 403; invalid input → safe 400 without echo', async () => {
    expect((await decide({ action: 'mark_reviewed', reference: 'SYN-ED-004', expected_version: 0 }, { ...headers, origin: 'http://evil.example' })).status).toBe(403)
    const bad = await decide({ action: 'override_priority', reference: 'SYN-ED-004', expected_version: 0, priority: 'immediate', reason: '<script>' })
    expect(bad.status).toBe(400)
    expect(await bad.text()).not.toContain('<script>')
    expect(db.events).toEqual([])
  })
})
