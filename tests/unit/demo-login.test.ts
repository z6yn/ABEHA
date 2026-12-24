/**
 * Phase 6E — development-only demo quick login. Supabase is mocked; no accounts are created or changed.
 * Credentials below are fake test values that exist only in this test process.
 */
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'
import type { createClient } from '@/services/supabase/server'

const mockedClient = jest.fn<typeof createClient>()
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient }))

let POST: typeof import('@/app/api/auth/demo-login/route').POST
let demo: typeof import('@/services/auth/demo-login')
beforeAll(async () => {
  POST = (await import('@/app/api/auth/demo-login/route')).POST
  demo = await import('@/services/auth/demo-login')
})

const env = process.env as Record<string, string | undefined>
const original = { ...process.env }
const FAKE = { email: 'synthetic.doctor@example.test', password: 'fake-test-only-value' }
const signIn = jest.fn<(c: unknown) => Promise<unknown>>()
const signOut = jest.fn<() => Promise<unknown>>()
let profileRole: string | null = 'doctor'

function enable(extra: Record<string, string> = {}) {
  Object.assign(env, { NODE_ENV: 'development', ABEHA_DEMO_LOGIN_ENABLED: 'true',
    ABEHA_DEMO_DOCTOR_EMAIL: FAKE.email, ABEHA_DEMO_DOCTOR_PASSWORD: FAKE.password }, extra)
}
function call(body: unknown, headers: Record<string, string> = { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }) {
  return POST(new Request('http://localhost:3000/api/auth/demo-login', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers } }))
}

beforeEach(() => {
  for (const key of Object.keys(env)) if (key.startsWith('ABEHA_DEMO_')) delete env[key]
  env.NODE_ENV = 'test'
  jest.clearAllMocks()
  profileRole = 'doctor'
  signIn.mockResolvedValue({ data: { user: { id: 'synthetic-user-id' }, session: { access_token: 'secret-access-token' } }, error: null })
  signOut.mockResolvedValue({ error: null })
  const single = jest.fn<() => Promise<unknown>>().mockImplementation(async () => ({ data: profileRole ? { role: profileRole } : null, error: profileRole ? null : { message: 'none' } }))
  mockedClient.mockResolvedValue({
    auth: { signInWithPassword: signIn, signOut },
    from: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ eq: jest.fn().mockReturnValue({ single }) }) }),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
})
afterAll(() => { process.env = original })

describe('availability gates', () => {
  it('is unavailable when the feature flag is off', async () => {
    enable({ ABEHA_DEMO_LOGIN_ENABLED: 'false' })
    expect((await call({ role: 'doctor' })).status).toBe(404)
    expect(signIn).not.toHaveBeenCalled()
  })
  it.each(['production', 'test'])('is unavailable in %s even when the flag is on', async nodeEnv => {
    enable({ NODE_ENV: nodeEnv })
    expect((await call({ role: 'doctor' })).status).toBe(404)
    expect(signIn).not.toHaveBeenCalled()
  })
})

describe('request validation', () => {
  it.each([
    [{}, 'missing origin'],
    [{ origin: 'http://evil.example' }, 'foreign origin'],
    [{ origin: 'http://localhost:3000', 'sec-fetch-site': 'cross-site' }, 'cross-site fetch'],
  ])('rejects %o (%s) with 403', async (headers, _label) => {
    enable()
    expect((await call({ role: 'doctor' }, headers as Record<string, string>)).status).toBe(403)
    expect(signIn).not.toHaveBeenCalled()
  })
  it.each([
    { role: 'superadmin' }, { role: 'doctor', user_id: 'x' },
    { role: 'doctor', claimed_role: 'admin' }, 'not-json', { role: 'x'.repeat(300) },
  ])('rejects invalid body %o with 400', async (body) => {
    enable()
    expect((await call(body)).status).toBe(400)
    expect(signIn).not.toHaveBeenCalled()
  })
})

describe('sign-in behaviour', () => {
  it('reports missing credentials without attempting sign-in', async () => {
    enable()
    const res = await call({ role: 'admin' })
    expect(res.status).toBe(409)
    expect((await res.json() as { error: { code: string } }).error.code).toBe('NOT_CONFIGURED')
    expect(signIn).not.toHaveBeenCalled()
  })
  it('signs in with server-held credentials and returns only a redirect', async () => {
    enable()
    const res = await call({ role: 'doctor' })
    const text = await res.text()
    expect(res.status).toBe(200)
    expect(JSON.parse(text)).toEqual({ redirect: '/doctor' })
    expect(signIn).toHaveBeenCalledWith(FAKE)
    for (const secret of [FAKE.password, FAKE.email, 'secret-access-token']) expect(text).not.toContain(secret)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
  // Owner decision, 24 Dec 2026: emergency personnel may use the development-only shortcut.
  it('signs in emergency personnel only when the stored role matches', async () => {
    enable({ ABEHA_DEMO_EMERGENCY_EMAIL: 'er@example.test', ABEHA_DEMO_EMERGENCY_PASSWORD: 'fake' })
    expect((await call({ role: 'emergency_personnel' })).status).toBe(403)
    expect(signOut).toHaveBeenCalledTimes(1)
    profileRole = 'emergency_personnel'
    const res = await call({ role: 'emergency_personnel' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ redirect: '/emergency' })
  })
  it('signs out and rejects when the stored role does not match the shortcut', async () => {
    enable()
    profileRole = 'patient'
    const res = await call({ role: 'doctor' })
    expect(res.status).toBe(403)
    expect(signOut).toHaveBeenCalledTimes(1)
  })
  it('signs out and rejects when no profile exists', async () => {
    enable()
    profileRole = null
    expect((await call({ role: 'doctor' })).status).toBe(403)
    expect(signOut).toHaveBeenCalledTimes(1)
  })
  it('returns a generic error for failed sign-in', async () => {
    enable()
    signIn.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login credentials for synthetic.doctor@example.test' } })
    const res = await call({ role: 'doctor' })
    const text = await res.text()
    expect(res.status).toBe(401)
    expect(text).not.toContain(FAKE.email)
  })
})

describe('client-safe options', () => {
  it('exposes booleans and emails only, never passwords', () => {
    enable()
    const options = demo.getDemoRoleOptions()
    expect(options.map(o => o.role)).toEqual(['patient', 'doctor', 'hospital_staff', 'admin', 'emergency_personnel'])
    expect(options.find(o => o.role === 'doctor')).toEqual({ role: 'doctor', quickLogin: true, prefillEmail: FAKE.email })
    expect(options.find(o => o.role === 'admin')?.quickLogin).toBe(false)
    expect(JSON.stringify(options)).not.toContain(FAKE.password)
  })
  it('exposes nothing outside development', () => {
    enable({ NODE_ENV: 'production' })
    expect(demo.getDemoRoleOptions().every(o => !o.quickLogin && o.prefillEmail === null)).toBe(true)
  })
  it('uses the documented server-only variable names', () => {
    enable({ ABEHA_DEMO_HOSPITAL_EMAIL: 'staff@example.test', ABEHA_DEMO_HOSPITAL_PASSWORD: 'fake' })
    expect(demo.getDemoCredentials('hospital_staff')).toEqual({ email: 'staff@example.test', password: 'fake' })
  })
})
