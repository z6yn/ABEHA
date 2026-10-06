import { describe, it, expect, beforeEach, beforeAll, jest } from '@jest/globals'
import { NextRequest } from 'next/server'

const mockCreateClient = jest.fn() as any
const mockCreateServiceClient = jest.fn() as any

// Register mock before importing routes
jest.mock('@/services/supabase/server', () => ({
  createClient: mockCreateClient,
  createServiceClient: mockCreateServiceClient,
}))

const mockFn = (): any => jest.fn()

let createRequestPost: any
let approvePost: any
let rejectPost: any
let activeGet: any

describe('Consent API Endpoints Integration', () => {
  beforeAll(async () => {
    const reqRoute = await import('@/app/api/consent/requests/route')
    const approveRoute = await import('@/app/api/consent/requests/[id]/approve/route')
    const rejectRoute = await import('@/app/api/consent/requests/[id]/reject/route')
    const activeRoute = await import('@/app/api/consent/active/route')

    createRequestPost = reqRoute.POST
    approvePost = approveRoute.POST
    rejectPost = rejectRoute.POST
    activeGet = activeRoute.GET
  })

  beforeEach(() => {
    mockCreateClient.mockReset()
    mockCreateServiceClient.mockReset()
  })

  describe('POST /api/consent/requests', () => {
    it('returns 401 when user is not authenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests', {
        method: 'POST',
        body: JSON.stringify({}),
      })

      const response = await createRequestPost(req)
      const data = await response.json()

      expect(response.status).toBe(401)
      expect(data.error).toBe('Unauthorized')
    })

    it('returns 403 when authenticated user is a patient instead of doctor/staff', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'patient-user-id' } }, error: null }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: { role: 'patient', full_name: 'John Doe' }, error: null }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: 'c7e84f7b-9bf8-466d-88b9-4704b449b291',
          record_id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          reason: 'Attempted self-request',
        }),
      })

      const response = await createRequestPost(req)
      const data = await response.json()

      expect(response.status).toBe(403)
      expect(data.error).toContain('Only healthcare providers')
    })

    it('returns 400 when input validation fails (e.g. invalid UUID)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'doctor-user-id' } }, error: null }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: { role: 'doctor', full_name: 'Dr. Sharma' }, error: null }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: 'invalid-uuid',
          record_id: 'also-not-a-uuid',
          reason: 'Too short reason: x',
        }),
      })

      const response = await createRequestPost(req)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toBe('Validation failed')
      expect(data.details).toBeDefined()
    })
  })

  describe('POST /api/consent/requests/[id]/approve', () => {
    it('returns 403 when logged-in user is not the owner patient of the request', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'intruder-user-id' } }, error: null }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: { role: 'patient' }, error: null }),
            }),
          }),
        }),
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: {
                  id: 'request-123',
                  status: 'pending',
                  patients: {
                    user_id: 'legitimate-patient-user-id',
                  },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests/request-123/approve', {
        method: 'POST',
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: 'request-123' }),
      })
      const data = await response.json()

      expect(response.status).toBe(403)
      expect(data.error).toContain('Forbidden: You can only approve consent requests directed to you')
    })
  })

  describe('POST /api/consent/requests/[id]/reject', () => {
    it('returns 403 when non-owner patient tries to reject a request', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'intruder-user-id' } }, error: null }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: { role: 'patient' }, error: null }),
            }),
          }),
        }),
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: {
                  id: 'request-123',
                  status: 'pending',
                  patients: {
                    user_id: 'owner-patient-user-id',
                  },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests/request-123/reject', {
        method: 'POST',
        body: JSON.stringify({ reason: 'Malicious rejection attempt' }),
      })

      const response = await rejectPost(req, {
        params: Promise.resolve({ id: 'request-123' }),
      })
      const data = await response.json()

      expect(response.status).toBe(403)
      expect(data.error).toContain('Forbidden')
    })
  })

  describe('GET /api/consent/active', () => {
    it('returns 400 when query parameters are missing', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'doctor-id' } }, error: null }),
        },
      })

      const req = new NextRequest('http://localhost:3000/api/consent/active')
      const response = await activeGet(req)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required query parameters')
    })
  })
})
