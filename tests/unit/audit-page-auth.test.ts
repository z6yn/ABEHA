/**
 * Phase 6E — /audit reads all patients' access logs with the service-role client, so it is admin-only
 * at both the middleware and the server-page boundary. Also checks that sibling role audit pages keep
 * their own policies and that only the exact demo-login API path bypasses the auth redirect.
 */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { NextRequest } from 'next/server'

const mockMiddlewareClient = jest.fn() as jest.Mock<() => unknown>
const mockPageClient = jest.fn() as jest.Mock<() => Promise<unknown>>
const mockServiceClient = jest.fn() as jest.Mock<() => Promise<unknown>>
const mockRedirect = jest.fn((path: string): never => { throw new Error(`redirect:${path}`) })
jest.mock('@supabase/ssr', () => ({ createServerClient: mockMiddlewareClient }))
jest.mock('@/services/supabase/server', () => ({ createClient: mockPageClient, createServiceClient: mockServiceClient }))
jest.mock('next/navigation', () => ({ redirect: mockRedirect }))
jest.mock('@/services/auth/profile', () => ({ ensureUserProfile: async () => null }))
jest.mock('@/components/layout/Header', () => ({ Header: () => null }))
jest.mock('@/components/layout/DashboardShell', () => ({
  DashboardShell: () => null, PageHeader: () => null, StatCard: () => null, Grid: () => null,
}))

let middleware: typeof import('@/middleware').middleware
let page: typeof import('@/app/(dashboard)/audit/page').default
beforeAll(async () => {
  middleware = (await import('@/middleware')).middleware
  page = (await import('@/app/(dashboard)/audit/page')).default
})

function session(role: string | null, authenticated = true) {
  const client = {
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: 'synthetic-user', user_metadata: {} } : null }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({
      data: role === null ? null : { user_id: 'synthetic-user', role }, error: null,
    }) }) }) }),
  }
  mockMiddlewareClient.mockReturnValue(client)
  mockPageClient.mockResolvedValue(client)
}
const query = { select: () => query, order: () => query, limit: async () => ({ data: [] }) }
const request = (path: string, init?: RequestInit) => new NextRequest(`http://localhost:3000${path}`, init as never)
beforeEach(() => {
  jest.clearAllMocks()
  mockServiceClient.mockResolvedValue({ from: () => query })
})

describe('/audit is admin-only', () => {
  it.each(['patient', 'doctor', 'hospital_staff', 'emergency_personnel'])('denies %s at middleware and page without reading logs', async role => {
    session(role)
    expect((await middleware(request('/audit'))).headers.get('location')).toBe('http://localhost:3000/unauthorized')
    await expect(page()).rejects.toThrow('redirect:/unauthorized')
    expect(mockServiceClient).not.toHaveBeenCalled()
  })

  it('allows admin through both guards', async () => {
    session('admin')
    const response = await middleware(request('/audit'))
    expect(response.headers.get('location')).toBeNull()
    await expect(page()).resolves.toBeTruthy()
    expect(mockServiceClient).toHaveBeenCalled()
  })

  it('redirects unauthenticated users to login', async () => {
    session(null, false)
    expect((await middleware(request('/audit'))).headers.get('location')).toBe('http://localhost:3000/login')
  })
})

describe('sibling audit pages keep their own role policy', () => {
  it.each([['/patient/audit', 'patient'], ['/doctor/audit', 'doctor'], ['/admin/audit', 'admin']])('%s allows %s', async (path, role) => {
    session(role)
    expect((await middleware(request(path))).headers.get('location')).toBeNull()
  })
})

describe('demo-login API path', () => {
  it('is reachable unauthenticated only at its exact path', async () => {
    session(null, false)
    expect((await middleware(request('/api/auth/demo-login', { method: 'POST' }))).headers.get('location')).toBeNull()
    expect((await middleware(request('/api/auth/demo-login/other', { method: 'POST' }))).headers.get('location'))
      .toBe('http://localhost:3000/login')
  })
})
