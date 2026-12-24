import { describe, it, expect, beforeEach, beforeAll, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';

const mockCreateClient = jest.fn() as any;
const mockCreateServiceClient = jest.fn() as any;

// Mock Supabase server module
jest.mock('@/services/supabase/server', () => ({
  createClient: mockCreateClient,
  createServiceClient: mockCreateServiceClient,
}));

const mockFn = (): any => jest.fn();

let requestPost: any;
let activeGet: any;
let pendingGet: any;
let approvePost: any;
let expirePost: any;
let recordsGet: any;
let recordsPost: any;

describe('Emergency Access API Endpoints & Atomic RPC Integration', () => {
  beforeAll(async () => {
    process.env.BLOCKCHAIN_HMAC_SECRET = 'test-secret-that-is-at-least-thirty-two-chars-long!';
    process.env.AES_SECRET_KEY = 'test-secret-that-is-at-least-thirty-two-chars-long!';
    process.env.ENABLE_EMERGENCY_ACCESS = 'true';

    const reqRoute = await import('@/app/api/emergency/request/route');
    const actRoute = await import('@/app/api/emergency/active/route');
    const pendRoute = await import('@/app/api/emergency/pending/route');
    const appRoute = await import('@/app/api/emergency/[id]/approve/route');
    const expRoute = await import('@/app/api/emergency/[id]/expire/route');
    const recRoute = await import('@/app/api/emergency/[id]/records/route');

    requestPost = reqRoute.POST;
    activeGet = actRoute.GET;
    pendingGet = pendRoute.GET;
    approvePost = appRoute.POST;
    expirePost = expRoute.POST;
    recordsGet = recRoute.GET;
    recordsPost = recRoute.POST;
  });

  beforeEach(() => {
    process.env.ENABLE_EMERGENCY_ACCESS = 'true';
    mockCreateClient.mockReset();
    mockCreateServiceClient.mockReset();
  });

  // ============================================================
  // 1. FEATURE GATE / FAIL-CLOSED SAFEGUARD
  // ============================================================
  describe('Safety Feature Gate (Fail-Closed)', () => {
    it('returns 503 Service Unavailable when ENABLE_EMERGENCY_ACCESS is disabled or not set', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'false';

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(503);
      expect(data.error).toContain('currently inactive pending database migration 004');
    });

    it('returns 503 on records route when feature gate is disabled', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'false';

      const req = new NextRequest('http://localhost:3000/api/emergency/550e8400-e29b-41d4-a716-446655440000/records');
      const res = await recordsGet(req, {
        params: Promise.resolve({ id: '550e8400-e29b-41d4-a716-446655440000' }),
      });
      const data = await res.json();

      expect(res.status).toBe(503);
      expect(data.error).toContain('currently inactive');
    });
  });

  // ============================================================
  // 2. POST /api/emergency/request
  // ============================================================
  describe('POST /api/emergency/request', () => {
    it('returns 401 when caller is unauthenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      });

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.error).toBe('Unauthorized');
    });

    it('returns 400 when validation fails (invalid UUID, short justification)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-user-uuid' } },
            error: null,
          }),
        },
      });

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: 'not-a-uuid',
          hospital_id: '550e8400-e29b-41d4-a716-446655440000',
          reason: 'Too short',
        }),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toBe('Validation failed');
    });

    it('returns 403 when caller is a patient attempting break-glass request', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'patient-user-uuid' } },
            error: null,
          }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: { role: 'patient' },
                error: null,
              }),
            }),
          }),
        }),
      });

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: '550e8400-e29b-41d4-a716-446655440001',
          hospital_id: '550e8400-e29b-41d4-a716-446655440002',
          reason: 'Severe head trauma patient unconscious in trauma bay requiring critical vitals',
        }),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('Patients cannot initiate emergency break-glass overrides');
    });

    it('returns 403 when doctor hospital affiliation does not match target emergency hospital', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-user-uuid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'doctor' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: '550e8400-e29b-41d4-a716-446655440099' },
                  error: null,
                }),
              }),
            }),
          }),
      });

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: '550e8400-e29b-41d4-a716-446655440001',
          hospital_id: '550e8400-e29b-41d4-a716-446655440002', // Mismatched hospital
          reason: 'Severe head trauma patient unconscious in trauma bay requiring critical vitals',
        }),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('Requester facility does not match target emergency hospital');
    });

    it('returns 201 and invokes rpc_request_emergency_access when clinician inputs are valid', async () => {
      const mockRpcResult = {
        success: true,
        emergencyRequestId: '550e8400-e29b-41d4-a716-446655449999',
        status: 'pending',
        eventId: 'pending:emergency:req:550e8400-e29b-41d4-a716-446655449999',
      };

      const mockRpc = mockFn().mockResolvedValueOnce({
        data: mockRpcResult,
        error: null,
      });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-user-uuid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'doctor' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: '550e8400-e29b-41d4-a716-446655440002' },
                  error: null,
                }),
              }),
            }),
          }),
        rpc: mockRpc,
      });

      const req = new NextRequest('http://localhost:3000/api/emergency/request', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: '550e8400-e29b-41d4-a716-446655440001',
          hospital_id: '550e8400-e29b-41d4-a716-446655440002',
          reason: 'Severe head trauma patient unconscious in trauma bay requiring critical vitals',
          duration_hours: 4,
          allowed_record_types: ['discharge_summary', 'lab_report'],
        }),
      });

      const res = await requestPost(req);
      const data = await res.json();

      expect(res.status).toBe(201);
      expect(data.success).toBe(true);
      expect(data.data.emergencyRequestId).toBe('550e8400-e29b-41d4-a716-446655449999');
      expect(mockRpc).toHaveBeenCalledWith('rpc_request_emergency_access', {
        p_patient_id: '550e8400-e29b-41d4-a716-446655440001',
        p_hospital_id: '550e8400-e29b-41d4-a716-446655440002',
        p_reason: 'Severe head trauma patient unconscious in trauma bay requiring critical vitals',
        p_allowed_record_types: ['discharge_summary', 'lab_report'],
        p_duration_hours: 4,
        p_actor_user_id: 'doctor-user-uuid',
      });
    });
  });

  // ============================================================
  // 3. GET /api/emergency/active
  // ============================================================
  describe('GET /api/emergency/active', () => {
    it('returns 401 when caller is unauthenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      });

      const res = await activeGet();
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.error).toBe('Unauthorized');
    });

    it('scopes active sessions query to patient identity when caller is a patient', async () => {
      const mockEq = mockFn().mockResolvedValueOnce({
        data: [{ id: 'session-1', patient_id: 'patient-row-id', status: 'active' }],
        error: null,
      });
      const mockOrder = mockFn().mockReturnValueOnce({ eq: mockEq });
      const mockGt = mockFn().mockReturnValueOnce({ order: mockOrder });
      const mockIs = mockFn().mockReturnValueOnce({ gt: mockGt });
      const mockIn = mockFn().mockReturnValueOnce({ is: mockIs });
      const mockSelect = mockFn().mockReturnValueOnce({ in: mockIn });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'patient-auth-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'patient' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { id: 'patient-row-id' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockSelect,
          }),
      });

      const res = await activeGet();
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.length).toBe(1);
      expect(mockEq).toHaveBeenCalledWith('patient_id', 'patient-row-id');
    });
  });

  // ============================================================
  // 3B. GET /api/emergency/pending
  // Supervisory pending queue listing
  // ============================================================
  describe('GET /api/emergency/pending', () => {
    it('returns 503 when feature gate is disabled', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'false';
      const res = await pendingGet();
      const data = await res.json();
      expect(res.status).toBe(503);
      expect(data.error).toContain('currently inactive');
    });

    it('returns 401 when caller is unauthenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      });

      const res = await pendingGet();
      const data = await res.json();
      expect(res.status).toBe(401);
      expect(data.error).toBe('Unauthorized');
    });

    it('returns 403 when caller is a patient', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'patient-auth-uid' } },
            error: null,
          }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: { role: 'patient' },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await pendingGet();
      const data = await res.json();
      expect(res.status).toBe(403);
      expect(data.error).toContain('Insufficient permissions');
    });

    it('scopes pending requests to supervisor hospital facility', async () => {
      const mockOrder = mockFn().mockResolvedValueOnce({
        data: [{ id: 'req-pending-1', hospital_id: 'hospital-uuid-1', status: 'pending' }],
        error: null,
      });
      const mockEqHospital = mockFn().mockReturnValueOnce({ order: mockOrder });
      const mockIs = mockFn().mockReturnValueOnce({ eq: mockEqHospital });
      const mockEqStatus = mockFn().mockReturnValueOnce({ is: mockIs });
      const mockSelect = mockFn().mockReturnValueOnce({ eq: mockEqStatus });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-auth-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'doctor' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: 'hospital-uuid-1' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockSelect,
          }),
      });

      const res = await pendingGet();
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.length).toBe(1);
      expect(mockEqHospital).toHaveBeenCalledWith('hospital_id', 'hospital-uuid-1');
    });

    it('scopes pending requests to hospital_staff facility', async () => {
      const mockOrder = mockFn().mockResolvedValueOnce({
        data: [{ id: 'req-pending-staff-1', hospital_id: 'hospital-uuid-2', status: 'pending' }],
        error: null,
      });
      const mockEqHospital = mockFn().mockReturnValueOnce({ order: mockOrder });
      const mockIs = mockFn().mockReturnValueOnce({ eq: mockEqHospital });
      const mockEqStatus = mockFn().mockReturnValueOnce({ is: mockIs });
      const mockSelect = mockFn().mockReturnValueOnce({ eq: mockEqStatus });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'staff-auth-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'hospital_staff' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: 'hospital-uuid-2' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockSelect,
          }),
      });

      const res = await pendingGet();
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.length).toBe(1);
      expect(mockEqHospital).toHaveBeenCalledWith('hospital_id', 'hospital-uuid-2');
    });

    it('returns empty array when supervisor has no affiliated facility', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'unaffiliated-doctor-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'doctor' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: null,
                  error: null,
                }),
              }),
            }),
          }),
      });

      const res = await pendingGet();
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data).toEqual([]);
    });
  });

  // ============================================================
  // 4. POST /api/emergency/[id]/approve
  // Two-person supervisory authorization
  // ============================================================
  describe('POST /api/emergency/[id]/approve', () => {
    const requestId = '550e8400-e29b-41d4-a716-446655440000';

    it('returns 401 when approver is unauthenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approval_reason: 'Supervisory approval verified' }),
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.error).toBe('Unauthorized');
    });

    it('returns 400 when approval reason is too short', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'supervisor-uid' } },
            error: null,
          }),
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approval_reason: 'ok' }), // < 10 chars
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toBe('Validation failed');
    });

    it('returns 403 when approver has unauthorized role (e.g. patient)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'patient-uid' } },
            error: null,
          }),
        },
        from: mockFn().mockReturnValueOnce({
          select: mockFn().mockReturnValueOnce({
            eq: mockFn().mockReturnValueOnce({
              single: mockFn().mockResolvedValueOnce({
                data: { role: 'patient' },
                error: null,
              }),
            }),
          }),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approval_reason: 'Supervisory approval verified by supervisor' }),
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('is not authorized to approve emergency access');
    });

    it('returns 403 when requester attempts to self-approve (Two-person authorization violation at API layer)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-requester-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'doctor' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    requester_id: 'doctor-requester-uid', // same as logged-in user
                    hospital_id: '550e8400-e29b-41d4-a716-446655440002',
                    status: 'pending',
                  },
                  error: null,
                }),
              }),
            }),
          }),
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approval_reason: 'Attempted self-approval by attending physician' }),
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('Two-person authorization required');
    });

    it('returns 403 when approving staff facility does not match emergency request facility (cross-hospital approval)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'staff-hospital-b-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'hospital_staff' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    requester_id: 'doctor-requester-uid',
                    hospital_id: '550e8400-e29b-41d4-a716-446655440002', // Hospital A
                    status: 'pending',
                  },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: '550e8400-e29b-41d4-a716-446655440099' }, // Hospital B
                  error: null,
                }),
              }),
            }),
          }),
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approval_reason: 'Unauthorized cross-hospital supervisor approval' }),
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('Approving staff facility does not match emergency request facility');
    });

    it('returns 200 and invokes rpc_authorize_emergency_access when supervisory staff from matching hospital approves', async () => {
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          emergencyRequestId: requestId,
          status: 'active',
          expiresAt: '2026-10-26T18:00:00.000Z',
          eventId: '0x1111111111111111111111111111111111111111111111111111111111111111',
        },
        error: null,
      });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'supervisor-staff-uid' } },
            error: null,
          }),
        },
        from: mockFn()
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: { role: 'hospital_staff' },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    requester_id: 'doctor-requester-uid',
                    hospital_id: '550e8400-e29b-41d4-a716-446655440002',
                    status: 'pending',
                  },
                  error: null,
                }),
              }),
            }),
          })
          .mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                maybeSingle: mockFn().mockResolvedValueOnce({
                  data: { hospital_id: '550e8400-e29b-41d4-a716-446655440002' }, // Matching hospital
                  error: null,
                }),
              }),
            }),
          }),
        rpc: mockRpc,
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          approval_reason: 'Supervisory review confirmed level-1 trauma admission',
          duration_hours: 4,
        }),
      });

      const res = await approvePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.status).toBe('active');
      expect(mockRpc).toHaveBeenCalledWith('rpc_authorize_emergency_access', expect.objectContaining({
        p_emergency_request_id: requestId,
        p_approval_reason: 'Supervisory review confirmed level-1 trauma admission',
        p_actor_user_id: 'supervisor-staff-uid',
      }));
    });
  });

  // ============================================================
  // 5. POST /api/emergency/[id]/expire
  // Manual / Early session closure
  // ============================================================
  describe('POST /api/emergency/[id]/expire', () => {
    const requestId = '550e8400-e29b-41d4-a716-446655440000';

    it('returns 401 when caller is unauthenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') }),
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/expire`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Emergency access concluded' }),
      });

      const res = await expirePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.error).toBe('Unauthorized');
    });

    it('returns 403 when non-holder non-admin caller attempts closure', async () => {
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: null,
        error: new Error('Forbidden: Only the session holder, approver, or administrator can close this emergency session'),
      });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'unauthorized-doctor-uid' } },
            error: null,
          }),
        },
        rpc: mockRpc,
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/expire`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Premature closure attempt' }),
      });

      const res = await expirePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toContain('Only the session holder');
    });

    it('returns 200 when session holder terminates session, invoking rpc_close_emergency_session', async () => {
      const mockRpc = mockFn().mockResolvedValueOnce({
        data: {
          success: true,
          emergencyRequestId: requestId,
          status: 'expired',
          closedAt: '2026-10-26T15:30:00.000Z',
          eventId: '0x2222222222222222222222222222222222222222222222222222222222222222',
        },
        error: null,
      });

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: 'doctor-holder-uid' } },
            error: null,
          }),
        },
        rpc: mockRpc,
      });

      const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/expire`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Patient stabilized and transferred to ICU' }),
      });

      const res = await expirePost(req, { params: Promise.resolve({ id: requestId }) });
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.status).toBe('expired');
      expect(mockRpc).toHaveBeenCalledWith('rpc_close_emergency_session', expect.objectContaining({
        p_emergency_request_id: requestId,
        p_closure_reason: 'Patient stabilized and transferred to ICU',
        p_actor_user_id: 'doctor-holder-uid',
      }));
    });
  });

  // ============================================================
  // 6. GET & POST /api/emergency/[id]/records
  // Scoped record listing and atomic access verification
  // ============================================================
  describe('GET & POST /api/emergency/[id]/records', () => {
    const requestId = '550e8400-e29b-41d4-a716-446655440000';
    const recordId = '550e8400-e29b-41d4-a716-446655440001';

    describe('GET /api/emergency/[id]/records', () => {
      it('returns 403 when caller is not the session holder', async () => {
        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'other-user-uid' } },
              error: null,
            }),
          },
          from: mockFn().mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    requester_id: 'authorized-holder-uid',
                    status: 'active',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`);
        const res = await recordsGet(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(403);
        expect(data.error).toContain('You are not the authorized clinician');
      });

      it('returns 403 when emergency session has expired or been closed', async () => {
        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
          from: mockFn().mockReturnValueOnce({
            select: mockFn().mockReturnValueOnce({
              eq: mockFn().mockReturnValueOnce({
                single: mockFn().mockResolvedValueOnce({
                  data: {
                    id: requestId,
                    requester_id: 'authorized-holder-uid',
                    status: 'expired',
                    closed_at: '2026-10-26T12:00:00.000Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`);
        const res = await recordsGet(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(403);
        expect(data.error).toContain('Emergency session has expired');
      });

      it('returns scoped medical records and strictly strips encryption_key_ref', async () => {
        const futureDate = new Date(Date.now() + 3600 * 1000).toISOString();
        const mockRecords = [
          {
            id: recordId,
            patient_id: 'patient-uuid',
            title: 'Emergency Lab Panel',
            record_type: 'lab_report',
            encryption_key_ref: 'vault:key-ref-secret-should-be-stripped',
          },
        ];

        const mockIn = mockFn().mockResolvedValueOnce({
          data: mockRecords,
          error: null,
        });
        const mockOrder = mockFn().mockReturnValueOnce({ in: mockIn });
        const mockEqActive = mockFn().mockReturnValueOnce({ order: mockOrder });
        const mockEqPatient = mockFn().mockReturnValueOnce({ eq: mockEqActive });
        const mockSelectRecords = mockFn().mockReturnValueOnce({ eq: mockEqPatient });

        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
          from: mockFn()
            .mockReturnValueOnce({
              select: mockFn().mockReturnValueOnce({
                eq: mockFn().mockReturnValueOnce({
                  single: mockFn().mockResolvedValueOnce({
                    data: {
                      id: requestId,
                      requester_id: 'authorized-holder-uid',
                      patient_id: 'patient-uuid',
                      status: 'active',
                      closed_at: null,
                      expires_at: futureDate,
                      allowed_record_types: ['lab_report'],
                    },
                    error: null,
                  }),
                }),
              }),
            })
            .mockReturnValueOnce({
              select: mockSelectRecords,
            }),
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`);
        const res = await recordsGet(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
        expect(data.data.length).toBe(1);
        expect(data.data[0].id).toBe(recordId);
        expect(data.data[0].encryption_key_ref).toBeUndefined();
      });
    });

    describe('POST /api/emergency/[id]/records (Atomic record access)', () => {
      it('returns 400 when record_id is not a valid UUID', async () => {
        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`, {
          method: 'POST',
          body: JSON.stringify({ record_id: 'invalid-id' }),
        });

        const res = await recordsPost(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(400);
        expect(data.error).toBe('Validation failed');
      });

      it('returns 403 when session is expired or concurrent closure occurs (RPC check)', async () => {
        const mockRpc = mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Emergency session is no longer active or has expired'),
        });

        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
          rpc: mockRpc,
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`, {
          method: 'POST',
          body: JSON.stringify({ record_id: recordId }),
        });

        const res = await recordsPost(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(403);
        expect(data.error).toContain('is no longer active or has expired');
      });

      it('returns 403 when record does not match session scope or patient', async () => {
        const mockRpc = mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Medical record does not belong to emergency patient'),
        });

        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
          rpc: mockRpc,
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`, {
          method: 'POST',
          body: JSON.stringify({ record_id: recordId }),
        });

        const res = await recordsPost(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(403);
        expect(data.error).toContain('does not belong to emergency patient');
      });

      it('returns 200, creates individual access log, stages MedicalRecordAccessed outbox, and omits encryption_key_ref', async () => {
        const mockRpcResult = {
          success: true,
          accessLogId: '550e8400-e29b-41d4-a716-446655440088',
          eventId: 'pending:record:access:550e8400-e29b-41d4-a716-446655440088',
          record: {
            id: recordId,
            patient_id: 'patient-uuid',
            title: 'Diagnostic ECG Report',
            record_type: 'diagnostic_report',
            encryption_key_ref: 'vault:key-secret-leak-attempt', // should be scrubbed
          },
        };

        const mockRpc = mockFn().mockResolvedValueOnce({
          data: mockRpcResult,
          error: null,
        });

        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: { user: { id: 'authorized-holder-uid' } },
              error: null,
            }),
          },
          rpc: mockRpc,
        });

        const req = new NextRequest(`http://localhost:3000/api/emergency/${requestId}/records`, {
          method: 'POST',
          body: JSON.stringify({ record_id: recordId }),
        });

        const res = await recordsPost(req, { params: Promise.resolve({ id: requestId }) });
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
        expect(data.data.accessLogId).toBe('550e8400-e29b-41d4-a716-446655440088');
        expect(data.data.record.encryption_key_ref).toBeUndefined();
        expect(data.data.record.ipfs_cid).toBeUndefined();
        expect(mockRpc).toHaveBeenCalledWith('rpc_access_emergency_record', {
          p_emergency_request_id: requestId,
          p_record_id: recordId,
          p_actor_user_id: 'authorized-holder-uid',
        });
      });
    });
  });

  // ============================================================
  // 7. OFFLINE EMERGENCY SESSION SWEEP HELPER
  // ============================================================
  describe('sweepLapsedEmergencySessions helper', () => {
    it('invokes rpc_expire_lapsed_emergency_sessions with default limit', async () => {
      const { sweepLapsedEmergencySessions } = await import('@/services/emergency/emergency-service');

      const mockRpc = mockFn().mockResolvedValueOnce({
        data: { success: true, expiredCount: 3, evaluatedAt: '2026-10-26T15:00:00.000Z' },
        error: null,
      });

      const fakeClient = { rpc: mockRpc };
      const res = await sweepLapsedEmergencySessions(fakeClient);

      expect(res.success).toBe(true);
      expect(res.expiredCount).toBe(3);
      expect(mockRpc).toHaveBeenCalledWith('rpc_expire_lapsed_emergency_sessions', { p_limit: 50 });
    });
  });

  // ============================================================
  // 8. STATIC SQL & RPC STRUCTURE INTEGRITY ASSERTIONS
  // Checks draft migration 004 schema, locking, and atomic outbox writes
  // ============================================================
  describe('Static Migration 004 Structure & Security Assertions', () => {
    let sqlContent: string;

    beforeAll(() => {
      const migrationPath = path.resolve(process.cwd(), 'supabase/migrations/004_emergency_access_workflow.sql');
      expect(fs.existsSync(migrationPath)).toBe(true);
      sqlContent = fs.readFileSync(migrationPath, 'utf8');
    });

    it('defines additive accountability columns without altering existing applied tables destructively', () => {
      expect(sqlContent).toContain('ALTER TABLE emergency_requests');
      expect(sqlContent).toContain('ADD COLUMN IF NOT EXISTS approved_by');
      expect(sqlContent).toContain('ADD COLUMN IF NOT EXISTS approval_reason');
      expect(sqlContent).toContain('ADD COLUMN IF NOT EXISTS closure_reason');
    });

    it('defines rpc_request_emergency_access with atomic outbox insertion', () => {
      expect(sqlContent).toContain('CREATE OR REPLACE FUNCTION rpc_request_emergency_access');
      expect(sqlContent).toContain('INSERT INTO emergency_requests');
      expect(sqlContent).toContain('INSERT INTO blockchain_audit_outbox');
      expect(sqlContent).toContain("'EmergencyAccessRequested'");
    });

    it('enforces two-person authorization and facility affiliation inside rpc_authorize_emergency_access', () => {
      expect(sqlContent).toContain('CREATE OR REPLACE FUNCTION rpc_authorize_emergency_access');
      expect(sqlContent).toContain('FOR UPDATE');
      expect(sqlContent).toContain('v_actor_user_id = v_req.requester_id');
      expect(sqlContent).toContain('Two-person authorization required');
      expect(sqlContent).toContain('d.hospital_id = v_req.hospital_id');
      expect(sqlContent).toContain('hs.hospital_id = v_req.hospital_id');
      expect(sqlContent).toContain('INSERT INTO notifications');
      expect(sqlContent).toContain('In-App Notice: Emergency Break-Glass Access Activated');
      expect(sqlContent).toContain("'EmergencyAccessGranted'");
    });

    it('defines rpc_close_emergency_session with row locking and outbox staging matching Solidity ABI', () => {
      expect(sqlContent).toContain('CREATE OR REPLACE FUNCTION rpc_close_emergency_session');
      expect(sqlContent).toContain('FOR UPDATE');
      expect(sqlContent).toContain("status = 'expired'");
      expect(sqlContent).toContain("'EmergencyAccessExpired'");
      // Ensure reason is excluded from the on-chain outbox payload to match Solidity ABI
      expect(sqlContent).toContain("'actorId', v_actor_user_id\n  );");
    });

    it('defines rpc_access_emergency_record with pessimistic locking and strictly strips ipfs_cid from returned JSON', () => {
      expect(sqlContent).toContain('CREATE OR REPLACE FUNCTION rpc_access_emergency_record');
      expect(sqlContent).toContain('FOR UPDATE');
      expect(sqlContent).toContain('FOR SHARE');
      expect(sqlContent).toContain('d.hospital_id != v_req.hospital_id');
      expect(sqlContent).toContain('INSERT INTO access_logs');
      expect(sqlContent).toContain("'MedicalRecordAccessed'");
      expect(sqlContent).toContain('v_access_log_id');
      // Returned record JSON excludes ipfs_cid
      expect(sqlContent).not.toMatch(/'record',\s*jsonb_build_object\([^)]*'ipfs_cid'/);
    });

    it('defines idempotent rpc_expire_lapsed_emergency_sessions with FOR UPDATE SKIP LOCKED and ON CONFLICT DO NOTHING', () => {
      expect(sqlContent).toContain('CREATE OR REPLACE FUNCTION rpc_expire_lapsed_emergency_sessions');
      expect(sqlContent).toContain('FOR UPDATE SKIP LOCKED');
      expect(sqlContent).toContain('ON CONFLICT (event_id) DO NOTHING');
      expect(sqlContent).toContain("'EmergencyAccessExpired'");
    });

    it('enforces SECURITY DEFINER, search_path hygiene, and revokes from PUBLIC/anon on all 5 RPCs', () => {
      const funcs = [
        'rpc_request_emergency_access',
        'rpc_authorize_emergency_access',
        'rpc_close_emergency_session',
        'rpc_access_emergency_record',
        'rpc_expire_lapsed_emergency_sessions',
      ];

      for (const fn of funcs) {
        expect(sqlContent).toContain(`REVOKE EXECUTE ON FUNCTION ${fn} FROM PUBLIC, anon;`);
        expect(sqlContent).toContain(`GRANT EXECUTE ON FUNCTION ${fn} TO authenticated, service_role;`);
      }

      // Check search_path isolation
      const searchPathOccurrences = (sqlContent.match(/SET search_path = public, pg_temp/g) || []).length;
      expect(searchPathOccurrences).toBeGreaterThanOrEqual(5);
    });
  });
});
