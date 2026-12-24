/** @jest-environment jsdom */
import { jest, it, expect, afterEach } from '@jest/globals'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { EmergencyIntelligenceDemo } from '@/components/ai/EmergencyIntelligenceDemo'
import contract from '../fixtures/ai-fastapi-contract.json'

const originalFetch = global.fetch
afterEach(() => { global.fetch = originalFetch })
it('shows synthetic labels, four cases, no prefilled predictions or access controls', () => {
  render(<EmergencyIntelligenceDemo />)
  expect(screen.getByText('Demonstration only. Not clinically validated.')).toBeTruthy()
  expect(screen.getAllByRole('option')).toHaveLength(4)
  expect(screen.getByText(/No prediction is prefilled/)).toBeTruthy()
  expect(screen.queryByRole('button', {name: /grant|download|authorize/i})).toBeNull()
})
it('submits a selected case and field names, never raw patient input', async () => {
  const mockedFetch = jest.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => ({ok: false, json: async () => ({error: {message: 'Local AI service unavailable'}})} as Response))
  global.fetch = mockedFetch
  render(<EmergencyIntelligenceDemo />)
  fireEvent.change(screen.getByLabelText('Reproducible synthetic case'), {target: {value: 'ambiguous'}})
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Local AI service unavailable'))
  expect(JSON.parse(String(mockedFetch.mock.calls[0][1]?.body))).toEqual({case_id: 'ambiguous', mode: 'identity', fields: ['name']})
  expect(screen.queryByText(/% similarity/)).toBeNull()
})
it('disables matching when every identity field is omitted', () => {
  render(<EmergencyIntelligenceDemo />)
  screen.getAllByRole('checkbox').forEach(checkbox => fireEvent.click(checkbox))
  expect((screen.getByRole('button', {name: 'Run identity match'}) as HTMLButtonElement).disabled).toBe(true)
})
const candidate = {candidate_reference: 'SYN-P004', display_name: 'Demo Dev Menon', similarity_score: 100,
  matched_fields: ['name', 'simulated_abha'], missing_fields: ['mobile', 'date_of_birth', 'gender', 'city'], conflicting_fields: [],
  explanation: 'name: 100% field similarity. Similarity is not a probability or identity confirmation.', ambiguous: false}
function identityResult(assessment: Record<string, unknown>) {
  return {dataset: 'abeha-synthetic-v1', candidates: [candidate], ambiguous: false, low_confidence: false,
    confirmation_assessment: {assessed_candidate_reference: 'SYN-P004', supporting_identifiers: [], review_reasons: [],
      policy_version: 'strong-identifier-v1', identity_verified: false, human_confirmation_required: true, access_authorized: false,
      note: 'Strong identifier support is not identity verification. A human must confirm identity.', ...assessment},
    human_confirmation_required: true, access_authorized: false, algorithm_version: 'weighted-indel-v1',
    disclaimer: 'Academic prototype; synthetic data only; no identity or access authorization.'}
}
it('shows strong identifier support separately from ranking and never as verification', async () => {
  global.fetch = jest.fn(async () => ({ok: true, json: async () => identityResult({status: 'strongly_supported', supporting_identifiers: ['simulated_abha']})} as Response))
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  const assessment = await screen.findByRole('region', {name: 'Confirmation assessment'})
  expect(assessment.textContent).toContain('Strong identifier support for SYN-P004 (Simulated ID) — not identity verification.')
  expect(screen.getByText('Candidate ranking by similarity')).toBeTruthy()
  expect(screen.getByText('100% similarity')).toBeTruthy()
  expect(screen.queryByText(/verified identity|identity confirmed|access granted/i)).toBeNull()
})
it('lists review reasons when human review is required', async () => {
  global.fetch = jest.fn(async () => ({ok: true, json: async () => identityResult({status: 'human_review_required',
    review_reasons: ['strong_identifier_mismatch', 'supplied_field_conflict']})} as Response))
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  const assessment = await screen.findByRole('region', {name: 'Confirmation assessment'})
  expect(assessment.textContent).toContain('Human review required: supplied strong identifier does not match the top candidate; a supplied field conflicts.')
})
function respondWith(body: unknown) {
  global.fetch = jest.fn(async () => ({ok: true, json: async () => body} as Response))
}
it('renders real FastAPI identity results with ranking and assessment kept apart', async () => {
  respondWith(contract.identity.demo_ambiguous.response)
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  const assessment = await screen.findByRole('region', {name: 'Confirmation assessment'})
  expect(assessment.textContent).toContain('Human review required: no complete simulated ID or unmasked mobile supplied; ranking is ambiguous.')
  expect(screen.getByText('Candidate ranking by similarity')).toBeTruthy()
  expect(screen.getAllByText(/% similarity$/).length).toBe(contract.identity.demo_ambiguous.response.candidates.length)
  expect(document.body.textContent).not.toMatch(/identity (is )?verified|verified identity|probability of/i)
  expect(assessment.textContent).toContain('no consent, record access or emergency access is granted')
})
it('labels strong identifier support as not identity verification', async () => {
  respondWith(contract.identity.demo_stable.response)
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  const assessment = await screen.findByRole('region', {name: 'Confirmation assessment'})
  expect(assessment.textContent).toContain('Strong identifier support for SYN-P004 (Simulated ID, Non-dialable mobile) — not identity verification.')
})
it('labels no configured input flags without implying safety or clearance', async () => {
  respondWith(contract.risk.no_configured_flags.response)
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Assess synthetic risk'}))
  const panel = await screen.findByRole('region', {name: 'Input assessment'})
  expect(panel.textContent).toContain('No configured input flags detected. This is not a finding that the case is safe, normal or clinically cleared; human clinical assessment is still required.')
  expect(screen.getByText('Synthetic priority score (not a diagnosis or probability)')).toBeTruthy()
  expect(screen.getByText('Synthetic urgency category')).toBeTruthy()
})
it.each([['partial_unknown', 'unknown', 'heart-rate measurement context unknown'],
  ['partial_after_activity', 'after activity', 'heart rate measured after activity'],
  ['demo_partial', 'not provided', 'heart-rate measurement context not provided']] as const)('shows %s heart-rate context accurately', async (fixture, label, reason) => {
  respondWith(contract.risk[fixture].response)
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Assess synthetic risk'}))
  const panel = await screen.findByRole('region', {name: 'Input assessment'})
  expect(panel.textContent).toContain(`Heart-rate context: ${label} (not used in the score)`)
  expect(panel.textContent).toContain(`Review recommended: ${reason}.`)
})
it('shows a loading state and an honest error without stale results', async () => {
  let resolve: (value: Response) => void = () => {}
  global.fetch = jest.fn(() => new Promise<Response>(r => { resolve = r }))
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Assess synthetic risk'}))
  expect(screen.getByRole('button', {name: 'Assessing synthetic case…'})).toBeTruthy()
  resolve({ok: false, json: async () => ({error: {message: 'Local AI service unavailable or returned an invalid result.'}})} as Response)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Local AI service unavailable'))
  expect(screen.queryByRole('region', {name: 'Input assessment'})).toBeNull()
})
it('rejects a forged result in the browser too', async () => {
  respondWith({...contract.identity.demo_stable.response, confirmation_assessment: {...contract.identity.demo_stable.response.confirmation_assessment, identity_verified: true}})
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Run identity match'}))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('AI service returned an invalid result'))
  expect(screen.queryByRole('region', {name: 'Confirmation assessment'})).toBeNull()
})
it('renders real response priority and factor explanations', async () => {
  global.fetch = jest.fn(async () => ({ok: true, json: async () => ({risk_score: 90, priority: 'critical', factors: [{feature: 'unconscious', contribution: 20, explanation: 'Synthetic consciousness indicator: unresponsive'}], baseline_score: 5,
    model_version: 'synthetic-linear-v1-seed42', assessed_at: '2026-10-28T10:00:00Z', access_authorized: false,
    input_assessment: {status: 'input_review_recommended', review_reasons: ['heart_rate_context_not_provided', 'heart_rate_reference_not_age_adjusted'],
      heart_rate_context: 'not_provided', heart_rate_reference: 'fixed_80_bpm_all_ages', saturated_features: [], fields_at_validation_limit: [],
      zero_contribution_features: ['oxygen_deficit', 'pressure_deficit'], model_limitations: ['synthetic_formula_labels', 'no_clinical_validation'], clinical_validation: 'none',
      human_clinical_assessment_required: true, access_authorized: false,
      note: 'The score is a synthetic-model output, not a diagnosis or probability.'},
    disclaimer: 'Academic prototype; synthetic data only; not clinically validated.'})} as Response))
  render(<EmergencyIntelligenceDemo />)
  fireEvent.click(screen.getByRole('button', {name: 'Assess synthetic risk'}))
  await waitFor(() => expect(screen.getByText('CRITICAL')).toBeTruthy())
  expect(screen.getByText('Synthetic consciousness indicator: unresponsive')).toBeTruthy()
  expect(screen.getByText(/synthetic-linear-v1-seed42/)).toBeTruthy()
  const panel = screen.getByRole('region', {name: 'Input assessment'})
  expect(panel.textContent).toContain('Review recommended: heart-rate measurement context not provided; heart-rate reference is not age-adjusted for this age.')
  expect(panel.textContent).toContain('Heart-rate context: not provided (not used in the score)')
  expect(panel.textContent).toContain('Features adding no points: oxygen_deficit, pressure_deficit')
  expect(panel.textContent).not.toMatch(/treat|validated|authori[sz]ed/i)
})
