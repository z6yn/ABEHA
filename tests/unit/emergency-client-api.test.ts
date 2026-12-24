import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import {
  isEmergencyFeatureEnabledClient,
  requestEmergencyAccess,
  getActiveEmergencySessions,
  getPendingEmergencyRequests,
  approveEmergencyAccess,
  closeEmergencySession,
  getEmergencySessionRecords,
  accessEmergencyRecord,
} from '@/services/emergency/client-api';
import { demoStore, isSyntheticDemoAllowed } from '@/services/emergency/demo-data';

describe('Emergency Client API & Synthetic Demo Engine', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    demoStore.resetToDefaults();
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('Feature Gate Checks', () => {
    it('returns false when NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS is not set or false', () => {
      delete process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS;
      expect(isEmergencyFeatureEnabledClient()).toBe(false);

      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'false';
      expect(isEmergencyFeatureEnabledClient()).toBe(false);
    });

    it('returns true when NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS is true', () => {
      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'true';
      expect(isEmergencyFeatureEnabledClient()).toBe(true);
    });

    it('returns 503 isFeatureGated when client calls API while feature gate is disabled', async () => {
      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'false';

      const res = await requestEmergencyAccess({
        patient_id: '550e8400-e29b-41d4-a716-446655440000',
        hospital_id: '550e8400-e29b-41d4-a716-446655440001',
        reason: 'Trauma intake requiring emergency diagnostics',
        duration_hours: 4,
        allowed_record_types: ['discharge_summary'],
      });

      expect(res.status).toBe(503);
      expect(res.isFeatureGated).toBe(true);
      expect(res.success).toBe(false);
      expect(res.error).toContain('currently unavailable');
    });

    it('returns empty list with 503 when getActiveEmergencySessions called with gate closed', async () => {
      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'false';

      const res = await getActiveEmergencySessions();
      expect(res.status).toBe(503);
      expect(res.isFeatureGated).toBe(true);
      expect(res.data).toEqual([]);
    });
  });

  describe('Live API Calls (Feature Gate Active)', () => {
    beforeEach(() => {
      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'true';
    });

    it('handles requestEmergencyAccess success', async () => {
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          data: {
            emergencyRequestId: 'req-uuid-123',
            status: 'pending',
            eventId: 'pending:emergency:req:req-uuid-123',
          },
        }),
      });
      global.fetch = mockFetch;

      const res = await requestEmergencyAccess({
        patient_id: '550e8400-e29b-41d4-a716-446655440000',
        hospital_id: '550e8400-e29b-41d4-a716-446655440001',
        reason: 'Severe head trauma patient unconscious in trauma bay requiring critical vitals',
        duration_hours: 4,
        allowed_record_types: ['discharge_summary', 'radiology'],
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe(201);
      expect(res.data?.emergencyRequestId).toBe('req-uuid-123');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/emergency/request',
        expect.objectContaining({
          method: 'POST',
        })
      );
    });

    it('handles approveEmergencyAccess error response', async () => {
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          error: 'Forbidden: Two-person authorization required. Requester cannot approve own emergency request',
        }),
      });
      global.fetch = mockFetch;

      const res = await approveEmergencyAccess(
        'req-123',
        'Attempted self approval'
      );

      expect(res.success).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toContain('Two-person authorization required');
    });

    it('handles closeEmergencySession call', async () => {
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            emergencyRequestId: 'req-123',
            status: 'expired',
            closedAt: '2026-10-26T15:00:00Z',
            eventId: 'pending:emergency:expire:req-123',
          },
        }),
      });
      global.fetch = mockFetch;

      const res = await closeEmergencySession('req-123', 'Patient stabilized');
      expect(res.success).toBe(true);
      expect(res.data?.status).toBe('expired');
    });

    it('handles getEmergencySessionRecords call', async () => {
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [
            {
              id: 'rec-001',
              title: 'Brain CT',
              record_type: 'radiology',
              file_name: 'scan.dcm',
            },
          ],
        }),
      });
      global.fetch = mockFetch;

      const res = await getEmergencySessionRecords('session-123');
      expect(res.success).toBe(true);
      expect(res.data?.length).toBe(1);
    });

    it('handles accessEmergencyRecord call', async () => {
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            accessLogId: 'log-uuid-999',
            eventId: 'pending:record:access:log-uuid-999',
            record: {
              id: 'rec-001',
              title: 'Brain CT',
            },
          },
        }),
      });
      global.fetch = mockFetch;

      const res = await accessEmergencyRecord('session-123', 'rec-001');
      expect(res.success).toBe(true);
      expect(res.data?.accessLogId).toBe('log-uuid-999');
    });
  });

  describe('Synthetic Demonstration Engine (Offline Memory Store)', () => {
    it('is permitted in non-production environments', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
      expect(isSyntheticDemoAllowed()).toBe(true);

      (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
      expect(isSyntheticDemoAllowed()).toBe(true);

      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      expect(isSyntheticDemoAllowed()).toBe(false);
    });

    it('initializes with default pending and active sessions', () => {
      const sessions = demoStore.getSessions();
      expect(sessions.length).toBeGreaterThanOrEqual(2);
      expect(sessions.some((s) => s.status === 'pending')).toBe(true);
      expect(sessions.some((s) => s.status === 'active')).toBe(true);
    });

    it('creates a new synthetic request with pending status', () => {
      const newReq = demoStore.createRequest({
        patient_id: 'pat-rahul-sharma-demo',
        hospital_id: 'hosp-apollo-trauma-demo',
        reason: 'Acute respiratory distress and unconscious trauma transfer',
        allowed_record_types: ['lab_report', 'radiology'],
        duration_hours: 4,
        requester_id: 'user-dr-vikram-seth-demo',
      });

      expect(newReq.id).toContain('demo-req-');
      expect(newReq.status).toBe('pending');
      expect(demoStore.getSessions()).toContain(newReq);
    });

    it('enforces two-person authorization rule in synthetic demo store', () => {
      const sessions = demoStore.getSessions();
      const pending = sessions.find((s) => s.status === 'pending')!;

      // Approver cannot be requester
      expect(() => {
        demoStore.approveRequest(pending.id, pending.requester_id);
      }).toThrow('Two-person authorization required');

      // Different supervisor succeeds
      const approved = demoStore.approveRequest(pending.id, 'user-dr-priya-nair-demo');
      expect(approved.status).toBe('active');
      expect(approved.approved_by).toBe('user-dr-priya-nair-demo');
      expect(approved.expires_at).toBeTruthy();
    });

    it('handles getPendingEmergencyRequests call', async () => {
      process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS = 'true';
      const mockFetch = jest.fn() as any;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [{ id: 'req-pending-1', status: 'pending' }],
        }),
      });
      global.fetch = mockFetch;

      const res = await getPendingEmergencyRequests();
      expect(res.success).toBe(true);
      expect(res.data?.length).toBe(1);
    });

    it('closes synthetic session gracefully', () => {
      const sessions = demoStore.getSessions();
      const active = sessions.find((s) => s.status === 'active')!;

      const closed = demoStore.closeSession(active.id);
      expect(closed.status).toBe('expired');
      expect(closed.closed_at).toBeTruthy();
    });

    it('strictly forbids synthetic store operations in production', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';

      expect(demoStore.getSessions()).toEqual([]);
      expect(() => {
        demoStore.createRequest({
          patient_id: 'pat-1',
          hospital_id: 'hosp-1',
          reason: 'Valid clinical reason that is long enough',
          allowed_record_types: ['lab_report'],
          duration_hours: 4,
          requester_id: 'doc-1',
        });
      }).toThrow('prohibited in production');

      expect(() => {
        demoStore.approveRequest('req-1', 'doc-2');
      }).toThrow('prohibited in production');

      expect(() => {
        demoStore.closeSession('req-1');
      }).toThrow('prohibited in production');
    });
  });
});
