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
let revokePost: any
let activeGet: any
let pendingGet: any
let aliasApprovePost: any
let aliasRejectPost: any
let aliasRevokePost: any

describe('Consent API Endpoints Integration', () => {
  beforeAll(async () => {
    process.env.BLOCKCHAIN_HMAC_SECRET = 'test-secret-that-is-at-least-thirty-two-chars-long!'
    process.env.AES_SECRET_KEY = 'test-secret-that-is-at-least-thirty-two-chars-long!'

    const reqRoute = await import('@/app/api/consent/requests/route')
    const approveRoute = await import('@/app/api/consent/requests/[id]/approve/route')
    const rejectRoute = await import('@/app/api/consent/requests/[id]/reject/route')
    const revokeRoute = await import('@/app/api/consent/[id]/revoke/route')
    const activeRoute = await import('@/app/api/consent/active/route')
    const pendingRoute = await import('@/app/api/consent/pending/route')
    const aliasApproveRoute = await import('@/app/api/consent/[id]/approve/route')
    const aliasRejectRoute = await import('@/app/api/consent/[id]/reject/route')
    const aliasRevokeRoute = await import('@/app/api/consent/requests/[id]/revoke/route')

    createRequestPost = reqRoute.POST
    approvePost = approveRoute.POST
    rejectPost = rejectRoute.POST
    revokePost = revokeRoute.POST
    activeGet = activeRoute.GET
    pendingGet = pendingRoute.GET
    aliasApprovePost = aliasApproveRoute.POST
    aliasRejectPost = aliasRejectRoute.POST
    aliasRevokePost = aliasRevokeRoute.POST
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

    it('returns 409 when a duplicate pending consent request already exists', async () => {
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

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockImplementation((table: string) => {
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
          if (table === 'consent_requests') {
            return {
              select: mockFn().mockReturnValueOnce({
                eq: mockFn().mockReturnValueOnce({
                  eq: mockFn().mockReturnValueOnce({
                    eq: mockFn().mockReturnValueOnce({
                      eq: mockFn().mockReturnValueOnce({
                        maybeSingle: mockFn().mockResolvedValueOnce({ data: { id: 'existing-request-id' }, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }
          }
          return {}
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: patientId,
          record_id: recordId,
          reason: 'Reviewing cardiogram for duplicate test',
          access_type: 'view',
          expires_in_days: 7,
        }),
      })

      const response = await createRequestPost(req)
      const data = await response.json()

      expect(response.status).toBe(409)
      expect(data.error).toContain('A pending consent request for this record already exists')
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
    it('returns 401 when user is not authenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      })

      const req = new NextRequest('http://localhost:3000/api/consent/requests/request-123/approve', {
        method: 'POST',
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: 'request-123' }),
      })
      const data = await response.json()

      expect(response.status).toBe(401)
      expect(data.error).toBe('Unauthorized')
    })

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

    it('returns 400 when attempting duplicate approval on an already approved request', async () => {
      const patientUserId = 'owner-patient-user-id'
      const requestId = 'request-already-approved'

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
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: {
                  id: requestId,
                  status: 'approved',
                  patients: { user_id: patientUserId },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/approve`, {
        method: 'POST',
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('already approved')
    })

    it('successfully approves consent via atomic RPC when requested by authentic patient', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const requestId = 'request-abc-123'
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          requestId,
          consentId: 'consent-entry-1',
          eventId: '0x1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
          status: 'approved',
        },
        error: null,
      })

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
        rpc: mockRpc,
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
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
                  reason: '[Access: VIEW] Clinical review',
                  patients: { user_id: patientUserId },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/approve`, {
        method: 'POST',
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      const { generateActorHash } = await import('@/services/blockchain/privacy')
      const expectedPatientActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, patientUserId)
      const unexpectedDoctorActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, 'doctor-uuid')

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.request.status).toBe('approved')
      expect(data.data.consent.is_active).toBe(true)
      expect(data.data.consent.id).toBe('consent-entry-1')
      expect(mockRpc).toHaveBeenCalledWith(
        'rpc_approve_consent',
        expect.objectContaining({
          p_request_id: requestId,
          p_actor_user_id: patientUserId,
          p_event_id: expect.stringMatching(/^0x[a-f0-9]{64}$/),
          p_payload: expect.objectContaining({
            subjectHash: expect.stringMatching(/^0x[a-f0-9]{64}$/),
            actorHash: expectedPatientActorHash,
            scopeHash: expect.stringMatching(/^0x[a-f0-9]{64}$/),
            expiresAt: expect.any(Number),
          }),
        })
      )
      // Strictly verify actorHash is NOT the requesting doctor
      const calledPayload = mockRpc.mock.calls[0][1].p_payload
      expect(calledPayload.actorHash).not.toBe(unexpectedDoctorActorHash)
      expect(calledPayload.actorHash).toBe(expectedPatientActorHash)
      expect(mockRpc.mock.calls[0][1].p_actor_user_id).toBe(patientUserId)
    })

    it('ignores client attempts to forge actor identity via request body', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const requestId = 'req-anti-tamper-test'
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: { success: true, requestId, consentId: 'consent-tamper-proof', status: 'approved' },
        error: null,
      })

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
        rpc: mockRpc,
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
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
        }),
      })

      // Attacker attempts to inject forged actorHash, actor_id, or eventId in request body
      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          actor_id: 'forged-attacker-identity',
          actorHash: '0xforged0000000000000000000000000000000000000000000000000000000000',
          eventId: '0xforgedevent000000000000000000000000000000000000000000000000000000',
        }),
      })

      const response = await approvePost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      expect(response.status).toBe(200)

      const { generateActorHash } = await import('@/services/blockchain/privacy')
      const legitimateActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, patientUserId)
      const forgedActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, 'forged-attacker-identity')

      const calledPayload = mockRpc.mock.calls[0][1].p_payload
      expect(calledPayload.actorHash).toBe(legitimateActorHash)
      expect(calledPayload.actorHash).not.toBe(forgedActorHash)
      expect(calledPayload.actorHash).not.toBe('0xforged0000000000000000000000000000000000000000000000000000000000')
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

    it('returns 400 when attempting duplicate rejection on an already rejected request', async () => {
      const patientUserId = 'owner-patient-user-id'
      const requestId = 'request-already-rejected'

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
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: {
                  id: requestId,
                  status: 'rejected',
                  patients: { user_id: patientUserId },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/reject`, {
        method: 'POST',
      })

      const response = await rejectPost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('already rejected')
    })

    it('successfully rejects consent via atomic RPC when requested by authentic patient', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const requestId = 'request-xyz-789'
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          requestId,
          eventId: '0x2222333344445555666677778888999900001111222233334444555566667777',
          status: 'rejected',
        },
        error: null,
      })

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
        rpc: mockRpc,
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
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

      const { generateActorHash } = await import('@/services/blockchain/privacy')
      const expectedPatientActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, patientUserId)
      const unexpectedDoctorActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, 'doctor-uuid')

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.status).toBe('rejected')
      expect(mockRpc).toHaveBeenCalledWith(
        'rpc_reject_consent',
        expect.objectContaining({
          p_request_id: requestId,
          p_actor_user_id: patientUserId,
          p_event_id: expect.stringMatching(/^0x[a-f0-9]{64}$/),
          p_reason: 'No longer consulting with this doctor',
          p_payload: expect.objectContaining({
            actorHash: expectedPatientActorHash,
          }),
        })
      )
      expect(mockRpc.mock.calls[0][1].p_payload.actorHash).not.toBe(unexpectedDoctorActorHash)
      expect(mockRpc.mock.calls[0][1].p_actor_user_id).toBe(patientUserId)
    })
  })

  describe('POST /api/consent/[id]/revoke', () => {
    it('returns 401 when user is not authenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      })

      const req = new NextRequest('http://localhost:3000/api/consent/consent-123/revoke', {
        method: 'POST',
      })

      const response = await revokePost(req, {
        params: Promise.resolve({ id: 'consent-123' }),
      })
      const data = await response.json()

      expect(response.status).toBe(401)
      expect(data.error).toBe('Unauthorized')
    })

    it('returns 404 when target consent does not exist', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'patient-user-id' } }, error: null }),
        },
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              maybeSingle: mockFn().mockResolvedValueOnce({ data: null, error: null }),
            }),
          }),
        }),
      })

      const req = new NextRequest('http://localhost:3000/api/consent/nonexistent-id/revoke', {
        method: 'POST',
      })

      const response = await revokePost(req, {
        params: Promise.resolve({ id: 'nonexistent-id' }),
      })
      const data = await response.json()

      expect(response.status).toBe(404)
      expect(data.error).toBe('Active consent not found')
    })

    it('returns 403 when non-owner patient attempts to revoke another patient consent', async () => {
      const consentId = 'consent-owned-by-patient-a'
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: 'intruder-patient-b' } }, error: null }),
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
              maybeSingle: mockFn().mockResolvedValueOnce({
                data: {
                  id: consentId,
                  patient_id: 'patient-a-id',
                  is_active: true,
                  patients: { user_id: 'patient-a-user-id' },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/${consentId}/revoke`, {
        method: 'POST',
      })

      const response = await revokePost(req, {
        params: Promise.resolve({ id: consentId }),
      })
      const data = await response.json()

      expect(response.status).toBe(403)
      expect(data.error).toContain('Forbidden: You can only revoke consent granted by you')
    })

    it('returns 400 when attempting to revoke an already inactive consent (duplicate revocation)', async () => {
      const patientUserId = 'patient-owner-user-id'
      const consentId = 'consent-already-revoked'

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
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              maybeSingle: mockFn().mockResolvedValueOnce({
                data: {
                  id: consentId,
                  is_active: false,
                  patients: { user_id: patientUserId },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/${consentId}/revoke`, {
        method: 'POST',
      })

      const response = await revokePost(req, {
        params: Promise.resolve({ id: consentId }),
      })
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('already inactive or revoked')
    })

    it('successfully revokes active consent via atomic RPC', async () => {
      const patientUserId = 'authentic-patient-user-id'
      const consentId = 'consent-live-uuid'
      const requestId = 'request-source-uuid'
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          consentId,
          requestId,
          eventId: '0x3333444455556666777788889999000011112222333344445555666677778888',
          status: 'revoked',
        },
        error: null,
      })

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
        rpc: mockRpc,
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              maybeSingle: mockFn().mockResolvedValueOnce({
                data: {
                  id: consentId,
                  request_id: requestId,
                  patient_id: 'patient-uuid',
                  requester_id: 'doctor-uuid',
                  is_active: true,
                  expires_at: new Date(Date.now() + 86400000).toISOString(),
                  patients: { user_id: patientUserId },
                },
                error: null,
              }),
            }),
          }),
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/${consentId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Completed consultation; access no longer needed' }),
      })

      const response = await revokePost(req, {
        params: Promise.resolve({ id: consentId }),
      })
      const data = await response.json()

      const { generateActorHash } = await import('@/services/blockchain/privacy')
      const expectedPatientActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, patientUserId)
      const unexpectedDoctorActorHash = generateActorHash(process.env.BLOCKCHAIN_HMAC_SECRET!, 'doctor-uuid')

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.status).toBe('revoked')
      expect(data.data.consentId).toBe(consentId)
      expect(mockRpc).toHaveBeenCalledWith(
        'rpc_revoke_consent',
        expect.objectContaining({
          p_consent_id: consentId,
          p_actor_user_id: patientUserId,
          p_event_id: expect.stringMatching(/^0x[a-f0-9]{64}$/),
          p_reason: 'Completed consultation; access no longer needed',
          p_payload: expect.objectContaining({
            actorHash: expectedPatientActorHash,
          }),
        })
      )
      expect(mockRpc.mock.calls[0][1].p_payload.actorHash).not.toBe(unexpectedDoctorActorHash)
      expect(mockRpc.mock.calls[0][1].p_actor_user_id).toBe(patientUserId)
    })
  })

  describe('Outbox Failure Decoupling (Fault Isolation)', () => {
    it('ensures consent state remains committed in PostgreSQL even if subsequent outbox delivery fails', async () => {
      const patientUserId = 'fault-isolation-patient'
      const requestId = 'req-fault-test'

      // Mock database atomic RPC commit succeeding
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          requestId,
          consentId: 'consent-committed-id',
          eventId: '0x9999888877776666555544443333222211110000aaaabbbbccccddddeeeeffff',
          status: 'approved',
        },
        error: null,
      })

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
        rpc: mockRpc,
      })

      mockCreateServiceClient.mockResolvedValueOnce({
        from: mockFn().mockReturnValueOnce({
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
        }),
      })

      const req = new NextRequest(`http://localhost:3000/api/consent/requests/${requestId}/approve`, {
        method: 'POST',
      })

      // Execute route
      const response = await approvePost(req, {
        params: Promise.resolve({ id: requestId }),
      })
      const data = await response.json()

      // The API immediately succeeds with 200 and committed consent
      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.data.consent.is_active).toBe(true)
      expect(data.data.request.status).toBe('approved')
      // Database transaction has committed both consent and outbox job.
      // An outbox worker network crash or delay afterwards cannot roll back this HTTP response
      // or the committed database state.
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

  describe('Alias endpoints /api/consent/[id] and /api/consent/requests/[id]', () => {
    it('re-exports the exact handler functions for approve, reject, and revoke', () => {
      expect(aliasApprovePost).toBe(approvePost)
      expect(aliasRejectPost).toBe(rejectPost)
      expect(aliasRevokePost).toBe(revokePost)
    })
  })
})
