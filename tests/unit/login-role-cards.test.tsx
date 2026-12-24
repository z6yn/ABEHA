/** @jest-environment jsdom */
import { jest, it, expect, afterEach, beforeAll } from '@jest/globals'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const mockPush = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush, refresh: jest.fn() }) }))
jest.mock('@/services/supabase/client', () => ({ createClient: jest.fn() }))
import type { DemoRoleOptionProps } from '@/components/auth/LoginForm'
let LoginForm: typeof import('@/components/auth/LoginForm').LoginForm
beforeAll(async () => { LoginForm = (await import('@/components/auth/LoginForm')).LoginForm })

const options: DemoRoleOptionProps[] = [
  { role: 'patient', quickLogin: false, prefillEmail: 'alice.patient@abeha.local' },
  { role: 'doctor', quickLogin: true, prefillEmail: 'dave.doctor@abeha.local' },
  { role: 'hospital_staff', quickLogin: false, prefillEmail: null },
  { role: 'admin', quickLogin: false, prefillEmail: null },
]
const originalFetch = global.fetch
afterEach(() => { global.fetch = originalFetch; mockPush.mockReset() })

it('shows four role cards with descriptions and configuration state', () => {
  render(<LoginForm demoOptions={options} />)
  for (const label of ['Patient', 'Doctor', 'Hospital Staff', 'Admin']) expect(screen.getByText(label)).toBeTruthy()
  expect(screen.getByText('Continue as demo user →')).toBeTruthy()
  expect(screen.getAllByText('Demo account not configured')).toHaveLength(3)
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
})

it('quick-login posts only the allowlisted role and follows the server redirect', async () => {
  const fetchMock = jest.fn(async () => ({ ok: true, json: async () => ({ redirect: '/doctor' }) }) as Response)
  global.fetch = fetchMock as unknown as typeof fetch
  render(<LoginForm demoOptions={options} />)
  fireEvent.click(screen.getByRole('button', { name: /Doctor/ }))
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/doctor'))
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('/api/auth/demo-login')
  expect(JSON.parse(String(init.body))).toEqual({ role: 'doctor' })
})

it('an unconfigured card prefills the synthetic email and keeps manual login', () => {
  const fetchMock = jest.fn()
  global.fetch = fetchMock as unknown as typeof fetch
  render(<LoginForm demoOptions={options} />)
  fireEvent.click(screen.getByRole('button', { name: /Patient/ }))
  expect((document.getElementById('email') as HTMLInputElement).value).toBe('alice.patient@abeha.local')
  expect((document.getElementById('password') as HTMLInputElement).value).toBe('')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.getByText(/Signing in as/).textContent).toContain('Patient')
})

it('shows the server error and stays on the page when quick login is rejected', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, json: async () => ({ error: { message: 'Demo account role does not match the selected shortcut' } }) }) as Response) as unknown as typeof fetch
  render(<LoginForm demoOptions={options} />)
  fireEvent.click(screen.getByRole('button', { name: /Doctor/ }))
  await waitFor(() => expect(screen.getByText('Demo account role does not match the selected shortcut')).toBeTruthy())
  expect(mockPush).not.toHaveBeenCalled()
})

it('renders the normal form when no demo options are provided', () => {
  render(<LoginForm />)
  expect(screen.queryByRole('region', { name: 'Demo role shortcuts' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
})
