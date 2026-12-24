/** @jest-environment jsdom */
import { jest, it, expect, afterEach, beforeAll } from '@jest/globals'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

let Component: typeof import('@/components/emergency/EmergencyContactVerification').EmergencyContactVerification
beforeAll(async () => { Component = (await import('@/components/emergency/EmergencyContactVerification')).EmergencyContactVerification })
const originalFetch = global.fetch
afterEach(() => { global.fetch = originalFetch })
const patients = [{ id: '33333333-3333-4333-a333-000000000001', full_name: 'Alice Patient (Synthetic Persona)', abha_id: '91-1111-2222-3333' }]
const started = { challenge_id: 'a'.repeat(48), expires_at: new Date(Date.now() + 300000).toISOString(),
  patient: { id: patients[0].id, full_name: patients[0].full_name },
  contact: { name: 'Bob Guardian (Synthetic Next-of-Kin)', relationship: 'Spouse', masked_phone: '+••-•••••-•3210' } }

function respond(...replies: Array<{ ok: boolean; status: number; body: unknown }>) {
  const fn = jest.fn()
  for (const r of replies) fn.mockImplementationOnce(async () => ({ ok: r.ok, status: r.status, json: async () => r.body }))
  global.fetch = fn as unknown as typeof fetch
  return fn
}

it('shows the masked contact, verifies a code and never claims delivery or access', async () => {
  const fetchMock = respond({ ok: true, status: 200, body: started }, { ok: true, status: 200, body: { verified: true, access_authorized: false } })
  render(<Component patients={patients} />)
  fireEvent.click(screen.getByRole('button', { name: /Start contact verification/ }))
  await waitFor(() => expect(screen.getByText('+••-•••••-•3210', { exact: false })).toBeTruthy())
  fireEvent.change(screen.getByLabelText('Enter verification code'), { target: { value: '12a3456' } })
  expect((screen.getByLabelText('Enter verification code') as HTMLInputElement).value).toBe('123456')
  fireEvent.click(screen.getByRole('button', { name: /Verify code/ }))
  await waitFor(() => expect(screen.getByText('Verification successful')).toBeTruthy())
  expect(document.body.textContent).toContain('No records were opened')
  expect(document.body.textContent).not.toMatch(/sms|sent to|access granted/i)
  expect(JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body))).toEqual(
    { challenge_id: started.challenge_id, patient_id: patients[0].id, code: '123456' })
})

it('shows remaining attempts on a wrong code', async () => {
  respond({ ok: true, status: 200, body: started }, { ok: false, status: 401, body: { error: { message: 'Incorrect verification code' }, attempts_remaining: 4 } })
  render(<Component patients={patients} />)
  fireEvent.click(screen.getByRole('button', { name: /Start contact verification/ }))
  await waitFor(() => screen.getByLabelText('Enter verification code'))
  fireEvent.change(screen.getByLabelText('Enter verification code'), { target: { value: '000000' } })
  fireEvent.click(screen.getByRole('button', { name: /Verify code/ }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Incorrect verification code · 4 attempts remaining'))
})
