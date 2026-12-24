import { jest, it, expect, beforeEach, beforeAll, afterAll } from '@jest/globals'
import type { createClient } from '@/services/supabase/server'
import { demoCases } from '@/lib/ai-demo'
import { localServiceUrl } from '@/services/ai/demo-service'

const mockedClient = jest.fn<typeof createClient>()
jest.mock('@/services/supabase/server', () => ({ createClient: mockedClient }))
let POST: typeof import('@/app/api/ai/demo/route').POST
beforeAll(async () => { POST = (await import('@/app/api/ai/demo/route')).POST })
const fetchMock = jest.fn<typeof fetch>()
const originalFetch = global.fetch
const originalUrl = process.env.AI_SERVICE_BASE_URL
const inputAssessment = { status: 'input_review_recommended', review_reasons: ['heart_rate_context_not_provided'],
  heart_rate_context: 'not_provided', heart_rate_reference: 'fixed_80_bpm_all_ages', saturated_features: [],
  fields_at_validation_limit: [], zero_contribution_features: ['oxygen_deficit'],
  model_limitations: ['synthetic_formula_labels', 'no_clinical_validation'], clinical_validation: 'none',
  human_clinical_assessment_required: true, access_authorized: false,
  note: 'The score is a synthetic-model output, not a diagnosis or probability.' }
const riskResult = { risk_score: 5, priority: 'low', factors: [], baseline_score: 5,
  model_version: 'synthetic-linear-v1-seed42', assessed_at: '2026-10-28T10:00:00Z', input_assessment: inputAssessment,
  access_authorized: false, disclaimer: 'Academic prototype; synthetic data only; not clinically validated.' }

const identityFixture = { dataset: 'abeha-synthetic-v1', candidates: [], ambiguous: true, low_confidence: true,
  confirmation_assessment: { status: 'human_review_required', assessed_candidate_reference: null, supporting_identifiers: [],
    review_reasons: ['no_candidates'], policy_version: 'strong-identifier-v1', identity_verified: false,
    human_confirmation_required: true, access_authorized: false,
    note: 'Strong identifier support is not identity verification. A human must confirm identity.' },
  human_confirmation_required: true, access_authorized: false, algorithm_version: 'weighted-indel-v1',
  disclaimer: 'Academic prototype; synthetic data only; no identity or access authorization.' }
function auth(role: string | null = 'doctor', authenticated = true, profileError: unknown = null, authError: unknown = null) {
  const single = jest.fn<() => Promise<unknown>>().mockResolvedValue({ data: role === null ? null : { role }, error: profileError })
  const eq = jest.fn().mockReturnValue({ single })
  const select = jest.fn().mockReturnValue({ eq })
  const from = jest.fn().mockReturnValue({ select })
  mockedClient.mockResolvedValue({ auth: { getUser: jest.fn<() => Promise<unknown>>().mockResolvedValue({
    data: { user: authenticated ? { id: 'synthetic-user' } : null }, error: authError,
  }) }, from } as unknown as Awaited<ReturnType<typeof createClient>>)
  return from
}
function request(body: unknown) {
  return new Request('http://localhost/api/ai/demo', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
}
beforeEach(() => { jest.clearAllMocks(); global.fetch = fetchMock; process.env.AI_SERVICE_BASE_URL = 'http://127.0.0.1:8000'; auth() })
afterAll(() => { global.fetch = originalFetch; if (originalUrl === undefined) delete process.env.AI_SERVICE_BASE_URL; else process.env.AI_SERVICE_BASE_URL = originalUrl })

it('requires authenticated users before calling AI', async () => {
  auth('doctor', false)
  expect((await POST(request({ case_id: 'stable', mode: 'risk' }))).status).toBe(401)
  expect(fetchMock).not.toHaveBeenCalled()
})
it.each(['patient', 'unknown'])('rejects unauthorized role %s', async role => {
  auth(role)
  expect((await POST(request({ case_id: 'stable', mode: 'risk' }))).status).toBe(403)
  expect(fetchMock).not.toHaveBeenCalled()
})
it('fails closed on profile error', async () => {
  auth('doctor', true, { message: 'secret-canary' })
  const response = await POST(request({ case_id: 'stable', mode: 'risk' }))
  expect(response.status).toBe(403); expect(await response.text()).not.toContain('secret-canary')
})
it('denies a direct API request with no stored role profile', async () => {
  auth(null)
  expect((await POST(request({ case_id: 'stable', mode: 'risk' }))).status).toBe(403)
  expect(fetchMock).not.toHaveBeenCalled()
})
it('denies a direct API request when user verification reports an error', async () => {
  auth('doctor', true, null, { message: 'secret-canary' })
  const response = await POST(request({ case_id: 'stable', mode: 'risk' }))
  expect(response.status).toBe(401)
  expect(await response.text()).not.toContain('secret-canary')
  expect(fetchMock).not.toHaveBeenCalled()
})
it.each(['doctor', 'hospital_staff', 'emergency_personnel', 'admin'])('permits synthetic risk for %s without record queries', async role => {
  const from = auth(role)
  fetchMock.mockResolvedValueOnce(Response.json(riskResult))
  const response = await POST(request({ case_id: 'stable', mode: 'risk' }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual(riskResult)
  expect(from.mock.calls.map(call => call[0])).toEqual(['users_profile'])
  const [url, options] = fetchMock.mock.calls[0]
  expect(String(url)).toBe('http://127.0.0.1:8000/api/v1/risk/assess')
  expect(JSON.parse(String(options?.body))).toEqual({ dataset: 'abeha-synthetic-v1', ...demoCases[0].risk })
  expect(options?.redirect).toBe('error')
  expect(options?.headers).toEqual({ 'Content-Type': 'application/json' })
  expect(response.headers.get('cache-control')).toBe('no-store')
})
it.each(['doctor', 'hospital_staff', 'emergency_personnel', 'admin'])('permits direct synthetic identity requests for %s without granting access', async role => {
  const from = auth(role)
  fetchMock.mockResolvedValueOnce(Response.json(identityFixture))
  const response = await POST(request({ case_id: 'stable', mode: 'identity' }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual(identityFixture)
  expect(from.mock.calls.map(call => call[0])).toEqual(['users_profile'])
})
it.each([
  ['identity_verified', true], ['access_authorized', true], ['human_confirmation_required', false], ['status', 'verified'],
])('rejects a confirmation assessment claiming %s=%s', async (field, value) => {
  auth('doctor')
  fetchMock.mockResolvedValueOnce(Response.json({ ...identityFixture,
    confirmation_assessment: { ...identityFixture.confirmation_assessment, [field]: value } }))
  const response = await POST(request({ case_id: 'stable', mode: 'identity' }))
  expect(response.status).not.toBe(200)
  expect(JSON.stringify(await response.json())).not.toContain('"identity_verified":true')
})
it('sends only selected fixture identity fields', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({}))
  await POST(request({ case_id: 'stable', mode: 'identity', fields: ['name'] }))
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ dataset: 'abeha-synthetic-v1', name: demoCases[0].identity.name })
})
it.each([
  { case_id: 'real-patient', mode: 'risk' }, { case_id: 'stable', mode: 'grant_access' },
  { case_id: 'stable', mode: 'identity', name: 'Actual Patient', private_key: 'secret-canary' },
  { case_id: 'stable', mode: 'identity', fields: [] },
  { case_id: 'ambiguous', mode: 'identity', fields: ['simulated_abha'] },
])('rejects arbitrary patient data or invalid selections', async body => {
  const response = await POST(request(body))
  expect(response.status).toBe(400); expect(fetchMock).not.toHaveBeenCalled()
  expect(await response.text()).not.toContain('secret-canary')
})
it('rejects oversized and malformed bodies', async () => {
  expect((await POST(new Request('http://localhost/api/ai/demo', {method: 'POST', body: 'x'.repeat(2049)}))).status).toBe(413)
  expect((await POST(new Request('http://localhost/api/ai/demo', {method: 'POST', body: '{'}))).status).toBe(400)
  expect(fetchMock).not.toHaveBeenCalled()
})
it.each(['http://example.com:8000', 'https://127.0.0.1:8000', 'http://localhost.evil:8000', 'http://user:secret@localhost:8000', 'http://localhost:8000/path', 'invalid'])('rejects non-local or unsafe configuration %s', async url => {
  process.env.AI_SERVICE_BASE_URL = url
  expect(() => localServiceUrl()).toThrow('loopback-only')
  expect((await POST(request({case_id: 'stable', mode: 'risk'}))).status).toBe(503)
  expect(fetchMock).not.toHaveBeenCalled()
})
it('reports service failure honestly without leaking errors or substituting results', async () => {
  fetchMock.mockRejectedValueOnce(new Error('secret-canary'))
  const response = await POST(request({ case_id: 'stable', mode: 'risk' }))
  const text = await response.text()
  expect(response.status).toBe(503); expect(text).not.toContain('secret-canary')
  expect(text).toContain('no prediction was substituted')
})
it.each([{ ...riskResult, access_authorized: true }, {...riskResult, private_key: 'secret-canary'}, {...riskResult, risk_score: 101},
  { ...riskResult, input_assessment: { ...inputAssessment, access_authorized: true } },
  { ...riskResult, input_assessment: { ...inputAssessment, human_clinical_assessment_required: false } },
  { ...riskResult, input_assessment: { ...inputAssessment, clinical_validation: 'validated' } },
  (({ input_assessment: _omitted, ...rest }) => rest)(riskResult)])('rejects unsafe or invalid upstream results', async result => {
  fetchMock.mockResolvedValueOnce(Response.json(result))
  const response = await POST(request({case_id: 'stable', mode: 'risk'}))
  expect(response.status).toBe(503); expect(await response.text()).not.toContain('secret-canary')
})
it('sanitizes authentication infrastructure errors', async () => {
  mockedClient.mockRejectedValueOnce(new Error('secret-canary'))
  const response = await POST(request({case_id: 'stable', mode: 'risk'}))
  expect(response.status).toBe(500); expect(await response.text()).not.toContain('secret-canary')
})
