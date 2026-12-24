import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { NextRequest } from 'next/server'

const mockMiddlewareClient = jest.fn() as jest.Mock<() => unknown>
const mockPageClient = jest.fn() as jest.Mock<() => Promise<unknown>>
const mockRedirect = jest.fn((path: string): never => { throw new Error(`redirect:${path}`) })
jest.mock('@supabase/ssr', () => ({ createServerClient: mockMiddlewareClient }))
jest.mock('@/services/supabase/server', () => ({ createClient: mockPageClient }))
jest.mock('next/navigation', () => ({ redirect: mockRedirect }))
jest.mock('@/services/auth/profile', () => ({ ensureUserProfile: async () => null }))
jest.mock('@/components/layout/Header', () => ({ Header: () => null }))
jest.mock('@/components/layout/DashboardShell', () => ({ DashboardShell: () => null }))
jest.mock('@/components/ai/EmergencyIntelligenceDemo', () => ({ EmergencyIntelligenceDemo: () => null }))

let middleware: typeof import('@/middleware').middleware
let page: typeof import('@/app/(dashboard)/emergency/identify/page').default
beforeAll(async () => {
  middleware = (await import('@/middleware')).middleware
  page = (await import('@/app/(dashboard)/emergency/identify/page')).default
})

function session(role: string | null, authenticated = true, profileError: unknown = null) {
  const client = {
    auth: { getUser: async () => ({ data: { user: authenticated
      ? { id: 'synthetic-user', user_metadata: { role: 'doctor' } } : null }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({
      data: role === null ? null : { user_id: 'synthetic-user', role }, error: profileError,
    }) }) }) }),
  }
  mockMiddlewareClient.mockReturnValue(client)
  mockPageClient.mockResolvedValue(client)
}
const request = (path = '/emergency/identify') => new NextRequest(`http://localhost:3000${path}`)
beforeEach(() => { jest.clearAllMocks(); session('doctor') })

describe('Synthetic AI page policy at middleware and server page boundaries', () => {
  it.each(['doctor', 'hospital_staff', 'emergency_personnel', 'admin'])('allows verified %s through both page guards', async role => {
    session(role)
    const response = await middleware(request())
    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('x-middleware-next')).toBe('1')
    await expect(page()).resolves.toBeTruthy()
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it.each(['patient', 'unknown'])('denies %s at both page guards', async role => {
    session(role)
    expect((await middleware(request())).headers.get('location')).toBe('http://localhost:3000/unauthorized')
    await expect(page()).rejects.toThrow('redirect:/unauthorized')
  })

  it('redirects unauthenticated requests at both page guards', async () => {
    session(null, false)
    expect((await middleware(request())).headers.get('location')).toBe('http://localhost:3000/login')
    await expect(page()).rejects.toThrow('redirect:/login')
  })

  it('does not accept doctor metadata in place of a missing verified profile', async () => {
    session(null)
    expect((await middleware(request())).headers.get('location')).toBe('http://localhost:3000/unauthorized')
    await expect(page()).rejects.toThrow('redirect:/login')
  })

  it('fails closed on a role-profile lookup error', async () => {
    session('doctor', true, { message: 'lookup failed' })
    expect((await middleware(request())).headers.get('location')).toBe('http://localhost:3000/unauthorized')
    await expect(page()).rejects.toThrow('redirect:/login')
  })

  it.each(['/emergency', '/emergency/access', '/emergency/history', '/emergency/identify/other', '/emergency/identify-other'])('keeps doctor denied from %s', async path => {
    expect((await middleware(request(path))).headers.get('location')).toBe('http://localhost:3000/unauthorized')
  })

  it.each(['admin', 'emergency_personnel'])('preserves %s access to existing emergency routes', async role => {
    session(role)
    expect((await middleware(request('/emergency/access'))).headers.get('x-middleware-next')).toBe('1')
  })

  it('keeps hospital staff denied from emergency access', async () => {
    session('hospital_staff')
    expect((await middleware(request('/emergency/access'))).headers.get('location')).toBe('http://localhost:3000/unauthorized')
  })
})
