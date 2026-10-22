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
let pendingGet: any
let aliasApprovePost: any
let aliasRejectPost: any

describe('Consent API Endpoints Integration', () => {
  beforeAll(async () => {
    const reqRoute = await import('@/app/api/consent/requests/route')
    const approveRoute = await import('@/app/api/consent/requests/[id]/approve/route')
    const rejectRoute = await import('@/app/api/consent/requests/[id]/reject/route')
    const activeRoute = await import('@/app/api/consent/active/route')
    const pendingRoute = await import('@/app/api/consent/pending/route')
    const aliasApproveRoute = await import('@/app/api/consent/[id]/approve/route')
    const aliasRejectRoute = await import('@/app/api/consent/[id]/reject/route')

    createRequestPost = reqRoute.POST
    approvePost = approveRoute.POST
    rejectPost = rejectRoute.POST
    activeGet = activeRoute.GET
    pendingGet = pendingRoute.GET
    aliasApprovePost = aliasApproveRoute.POST
    aliasRejectPost = aliasRejectRoute.POST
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

    it('successfully creates a consent request when initiated by a doctor', async () => {
      const patientId = 'c7e84f7b-9bf8-466d-88b9-4704b449b291'
      const recordId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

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

      const mockFrom = mockFn().mockImplementation((table: string) => {
        if (table === 'patients') {
          return {
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({ data: { id: patientId, full_name: 'Jane Doe' }, error: null }),
              }),
            }),
          }
        }
        if (table === 'medical_records') {
          return {
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { id: recordId, title: 'Cardiology ECG', record_type: 'lab_report', patient_id: patientId },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'doctors') {
          return {
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: 'hosp-1', specialization: 'Cardiology', hospitals: { name: 'Metro Hospital' } },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'consent_requests') {
          return {
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                eq: mockFn().mockReturnValueOnce({
                  eq: mockFn().mockReturnValueOnce({
                    eq: mockFn().mockReturnValueOnce({
                      maybeSingle: mockFn().mockResolvedValueOnce({ data: null, error: null }),
                    }),
                  }),
                }),
              }),
            }),
            insert: mockFn().mockReturnValueOnce({
              select: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: 'new-consent-req-id',
                    patient_id: patientId,
                    record_id: recordId,
                    requester_id: 'doctor-user-id',
                    status: 'pending',
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        return {}
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFrom,
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: patientId,
          record_id: recordId,
          reason: 'Reviewing recent electrocardiogram for cardiology consultation',
          access_type: 'view',
          expires_in_days: 7,
        }),
      })

      const response = await createRequestPost(req)
      const data = await response.json()

      expect(response.status).toBe(201)
      expect(data.data).toBeDefined()
      expect(data.data.id).toBe('new-consent-req-id')
      expect(data.data.status).toBe('pending')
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

    it('successfully approves consent when requested by the authentic patient', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const requestId = 'request-abc-123'

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: patientUserId } }, error: null }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: { role: 'patient' }, error: null }),
            }),
          }),
        }),
      })

      const mockFrom = mockFn().mockImplementation((table: string) => {
        if (table === 'consent_requests') {
          return {
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    patient_id: 'patient-uuid',
                    record_id: 'record-uuid',
                    requester_id: 'doctor-uuid',
                    status: 'pending',
                    expires_at: null,
                    patients: { user_id: patientUserId },
                  },
                  error: null,
                }),
              }),
            }),
            update: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                select: mockFn().mockReturnValueOnce({
                  single: mockFn().mockResolvedValueOnce({
                    data: { id: requestId, status: 'approved' },
                    error: null,
                  }),
                }),
              }),
            }),
          }
        }
        if (table === 'consents') {
          return {
            insert: mockFn().mockReturnValueOnce({
              select: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { id: 'consent-entry-1', request_id: requestId, is_active: true },
                  error: null,
                }),
              }),
            }),
          }
        }
        return {}
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFrom,
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/approve`, {
        method: 'POST',
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.request.status).toBe('approved')
      expect(data.data.consent.is_active).toBe(true)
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

    it('successfully rejects consent when requested by the authentic patient', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const requestId = 'request-xyz-789'

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: patientUserId } }, error: null }),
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
        from: mockFn().mockImplementation((table: string) => {
          if (table === 'consent_requests') {
            return {
              select: mockFn().mockReturnValueOnce({
                eq: mockFn().mockReturnValueOnce({
                  single: mockFn().mockResolvedValueOnce({
                    data: {
                      id: requestId,
                      patient_id: 'patient-uuid',
                      record_id: 'record-uuid',
                      requester_id: 'doctor-uuid',
                      status: 'pending',
                      patients: { user_id: patientUserId },
                    },
                    error: null,
                  }),
                }),
              }),
              update: mockFn().mockReturnValueOnce({
                eq: mockFn().mockReturnValueOnce({
                  select: mockFn().mockReturnValueOnce({
                    single: mockFn().mockResolvedValueOnce({
                      data: { id: requestId, status: 'rejected' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }
          }
          return {}
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'No longer consulting with this doctor' }),
      })

      const response = await rejectPost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.status).toBe('rejected')
    })
  })

  describe('GET /api/consent/pending', () => {
    it('returns empty list if user is unauthenticated or patient record does not exist', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'unknown-user' } }, error: null }),
        },
      })
      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({ data: null, error: new Error('Not found') }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/pending')
      const response = await pendingGet(req)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.data).toEqual([])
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

  describe('Alias endpoints /api/consent/[id]/approve and reject', () => {
    it('re-exports the exact handler functions', () => {
      expect(aliasApprovePost).toBe(approvePost)
      expect(aliasRejectPost).toBe(rejectPost)
    })
  })
})
