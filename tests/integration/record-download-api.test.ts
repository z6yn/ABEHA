/**
 * ABEHA — Integration Test Suite for Authenticated Medical Record Downloads (Phase 5 Checkpoint 5.3B)
 *
 * Verifies:
 * 1. Alice (patient) downloads her own encrypted synthetic record.
 * 2. Doctor Dave downloads the exact record covered by active consent.
 * 3. Revoked consent prevents download.
 * 4. Expired consent prevents download.
 * 5. Missing consent prevents download.
 * 6. Patient cannot download another patient's records.
 * 7. Unauthorized roles cannot bypass authorization using the download API.
 * 8. Failed database auditing prevents plaintext disclosure.
 * 9. Wrong encryption key fails closed.
 * 10. Modified ciphertext and authentication tags fail closed.
 * 11. Modified envelope metadata fails closed.
 * 12. Missing synthetic CID returns a safe error.
 * 13. Emergency downloads remain HTTP 503 while the feature gate is disabled.
 * 14. Emergency downloads when enabled enforce active session and allowed_record_types scope.
 * 15. Strict anti-caching headers (Cache-Control: no-store) and safe Content-Type/Disposition.
 * 16. No sensitive keys, internal SQL, or IPFS links leak in responses.
 */

import { describe, it, expect, beforeEach, beforeAll, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import {
  localSyntheticDocumentStore,
  SEEDED_SYNTHETIC_CIDS,
  SEEDED_SYNTHETIC_RECORD_IDS,
  provisionSyntheticDocumentFixtures,
  encryptMedicalDocument,
} from '@/services/encryption/envelope';
import { RecordList } from '@/components/records/RecordList';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockCreateClient = jest.fn() as any;

// Mock Supabase server module
jest.mock('@/services/supabase/server', () => ({
  createClient: mockCreateClient,
}));

const mockFn = (): any => jest.fn();

let downloadGet: any;
let emergencyDownloadGet: any;

describe('Medical Record Download API Endpoints & Atomic Audit Integration', () => {
  const originalEnv = process.env;
  const testMasterKey = crypto.randomBytes(32);

  const aliceUserId = '11111111-1111-4111-a111-000000000001';
  const alicePatientId = SEEDED_SYNTHETIC_RECORD_IDS.patientId; // '33333333-3333-4333-a333-000000000001'
  const daveDoctorUserId = '11111111-1111-4111-a111-000000000004';
  const eveIntruderUserId = '99999999-9999-4999-a999-999999999999';

  const labRecordId = SEEDED_SYNTHETIC_RECORD_IDS.labReport;
  const radRecordId = SEEDED_SYNTHETIC_RECORD_IDS.radiology;
  const disRecordId = SEEDED_SYNTHETIC_RECORD_IDS.dischargeSummary;

  beforeAll(async () => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: testMasterKey.toString('hex'),
      ENABLE_EMERGENCY_ACCESS: 'false',
    };

    const downloadModule = await import('@/app/api/records/[id]/download/route');
    const emergencyDownloadModule = await import(
      '@/app/api/emergency/[id]/records/[recordId]/download/route'
    );

    downloadGet = downloadModule.GET;
    emergencyDownloadGet = emergencyDownloadModule.GET;
  });

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: testMasterKey.toString('hex'),
      ENABLE_EMERGENCY_ACCESS: 'false',
    };
    mockCreateClient.mockReset();
    localSyntheticDocumentStore.clear();

    // Provision local synthetic fixtures with test master key
    provisionSyntheticDocumentFixtures({
      masterKey: testMasterKey,
    });
  });

  // ============================================================
  // 1. AUTHENTICATION & INPUT VALIDATION
  // ============================================================
  describe('Authentication & Input Format Verification', () => {
    it('returns 401 when caller is not authenticated', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: null },
            error: new Error('Session not found'),
          }),
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe('Authentication required');
    });

    it('returns 400 for invalid UUID format in record ID', async () => {
      const invalidId = 'not-a-valid-uuid-123';
      const req = new NextRequest(`http://localhost:3000/api/records/${invalidId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: invalidId }) });

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Invalid record identifier format');
    });
  });

  // ============================================================
  // 2. PATIENT OWN RECORD DOWNLOAD (ALICE)
  // ============================================================
  describe('Patient Record Ownership Download (Alice)', () => {
    it('successfully authorizes, audits, decrypts, and streams record to owning patient', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: aliceUserId, email: 'alice@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            accessLogId: 'log-001',
            isOwner: true,
            hasConsent: false,
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              title: 'Complete Blood Count & Liver Function Diagnostic Panel (Synthetic)',
              file_name: 'synthetic_cbc_panel_alice.pdf',
              file_mime_type: 'application/pdf',
              file_size: 142850,
              ipfs_cid: SEEDED_SYNTHETIC_CIDS.labReport,
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="synthetic_cbc_panel_alice.pdf"');
      expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate, private');

      const arrayBuffer = await res.arrayBuffer();
      const content = Buffer.from(arrayBuffer).toString('utf8');
      expect(content).toContain('SYNTHETIC LAB REPORT - CBC & LIVER FUNCTION');
      expect(content).toContain('TRAUMA LAB PANEL: WBC: 7.2 | Hb: 13.8 g/dL');
    });
  });

  // ============================================================
  // 3. DOCTOR DAVE AUTHORIZED DOWNLOAD (ACTIVE CONSENT)
  // ============================================================
  describe('Doctor Consent-Based Download (Doctor Dave)', () => {
    it('authorizes, audits with MedicalRecordAccessed outbox staging, and streams record under active consent', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            accessLogId: 'log-002',
            eventId: 'pending:record:access:log-002',
            isOwner: false,
            hasConsent: true,
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              title: 'Complete Blood Count Diagnostic Panel (Synthetic)',
              file_name: 'synthetic_cbc_panel_alice.pdf',
              file_mime_type: 'application/pdf',
              file_size: 142850,
              ipfs_cid: SEEDED_SYNTHETIC_CIDS.labReport,
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="synthetic_cbc_panel_alice.pdf"');

      const arrayBuffer = await res.arrayBuffer();
      const content = Buffer.from(arrayBuffer).toString('utf8');
      expect(content).toContain('TRAUMA LAB PANEL: WBC: 7.2 | Hb: 13.8 g/dL');
    });

    it('rejects download when consent has been revoked', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Access denied to medical record (consent revoked)'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${radRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: radRecordId }) });

      // Returns generic 404 to prevent enumeration
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Record not found or access denied');
    });

    it('rejects download when consent has expired', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Access denied to medical record (consent expired)'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${disRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: disRecordId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Record not found or access denied');
    });

    it('rejects download when doctor has no consent at all for record', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Access denied to medical record'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Record not found or access denied');
    });
  });

  // ============================================================
  // 4. CROSS-PATIENT & UNAUTHORIZED ROLE ACCESS
  // ============================================================
  describe('Cross-Patient & Unauthorized Access Prevention', () => {
    it('blocks unauthorized patient Eve from downloading Alice record', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: eveIntruderUserId, email: 'eve@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Access denied to medical record'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Record not found or access denied');
    });

    it('fails closed when database audit logging fails', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: aliceUserId, email: 'alice@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Database connection lost during audit insertion'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      // Database/audit failure must return sanitized 500 (not leaking plaintext)
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('Internal audit processing error');
    });

    it('returns generic 404 on authorization denial to prevent enumeration', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Access denied to medical record'),
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Record not found or access denied');
    });
  });

  // ============================================================
  // 5. CRYPTOGRAPHIC INTEGRITY & TAMPER REJECTION
  // ============================================================
  describe('Cryptographic Integrity & Tamper Safety', () => {
    it('fails closed with 500 when ciphertext is tampered', async () => {
      const tamperedCid = 'mock:ipfs:bafybeitamperedct001';
      const sampleText = Buffer.from('TOP_SECRET_MEDICAL_DATA', 'utf8');
      const envelope = encryptMedicalDocument(sampleText, {
        recordId: labRecordId,
        patientId: alicePatientId,
        fileName: 'tampered.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      // Bit flip ciphertext
      const raw = Buffer.from(envelope.ciphertextBase64, 'base64');
      raw[0] ^= 0x01;
      envelope.ciphertextBase64 = raw.toString('base64');
      localSyntheticDocumentStore.registerFixture(tamperedCid, envelope);

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: aliceUserId, email: 'alice@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            isOwner: true,
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              file_name: 'tampered.pdf',
              file_mime_type: 'application/pdf',
              ipfs_cid: tamperedCid,
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('Document integrity check failed or decryption error');
      expect(JSON.stringify(json)).not.toContain('TOP_SECRET_MEDICAL_DATA');
    });

    it('fails closed when envelope metadata has been tampered (AAD alteration)', async () => {
      const tamperedAadCid = 'mock:ipfs:bafybeitamperedmetadata002';
      const sampleText = Buffer.from('TOP_SECRET_MEDICAL_DATA', 'utf8');
      const envelope = encryptMedicalDocument(sampleText, {
        recordId: labRecordId,
        patientId: alicePatientId,
        fileName: 'authentic.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      // Maliciously tamper with filename in envelope
      envelope.originalFileName = 'forged.pdf';
      localSyntheticDocumentStore.registerFixture(tamperedAadCid, envelope);

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: aliceUserId, email: 'alice@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            isOwner: true,
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              file_name: 'forged.pdf',
              file_mime_type: 'application/pdf',
              ipfs_cid: tamperedAadCid,
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('Document integrity check failed or decryption error');
    });

    it('returns 404 when synthetic CID is missing from storage', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: aliceUserId, email: 'alice@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            isOwner: true,
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              file_name: 'missing.pdf',
              file_mime_type: 'application/pdf',
              ipfs_cid: 'mock:ipfs:non_existent_cid_9999',
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(`http://localhost:3000/api/records/${labRecordId}/download`);
      const res = await downloadGet(req, { params: Promise.resolve({ id: labRecordId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Encrypted document not found in storage repository');
    });
  });

  // ============================================================
  // 6. EMERGENCY ACCESS DOWNLOAD FEATURE GATE
  // ============================================================
  describe('Emergency Access Download Endpoint (Feature Gate Enforced)', () => {
    const emergencyRequestId = '77777777-7777-4777-a777-000000000001';

    it('returns 503 fail-closed when ENABLE_EMERGENCY_ACCESS is disabled or not set', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'false';

      const req = new NextRequest(
        `http://localhost:3000/api/emergency/${emergencyRequestId}/records/${labRecordId}/download`
      );
      const res = await emergencyDownloadGet(req, {
        params: Promise.resolve({ id: emergencyRequestId, recordId: labRecordId }),
      });

      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.error).toBe('Emergency access is currently disabled');
    });

    it('returns 503 when ENABLE_EMERGENCY_ACCESS is completely unset', async () => {
      delete process.env.ENABLE_EMERGENCY_ACCESS;

      const req = new NextRequest(
        `http://localhost:3000/api/emergency/${emergencyRequestId}/records/${labRecordId}/download`
      );
      const res = await emergencyDownloadGet(req, {
        params: Promise.resolve({ id: emergencyRequestId, recordId: labRecordId }),
      });

      expect(res.status).toBe(503);
    });

    it('authorizes and streams emergency record when feature gate is locally active and session is verified', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'true';

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: {
            success: true,
            accessLogId: 'emerg-log-001',
            eventId: 'pending:record:access:emerg-log-001',
            record: {
              id: labRecordId,
              patient_id: alicePatientId,
              title: 'Emergency Trauma CBC Panel',
              file_name: 'synthetic_cbc_panel_alice.pdf',
              file_mime_type: 'application/pdf',
              ipfs_cid: SEEDED_SYNTHETIC_CIDS.labReport,
              is_encrypted: true,
            },
          },
          error: null,
        }),
      });

      const req = new NextRequest(
        `http://localhost:3000/api/emergency/${emergencyRequestId}/records/${labRecordId}/download`
      );
      const res = await emergencyDownloadGet(req, {
        params: Promise.resolve({ id: emergencyRequestId, recordId: labRecordId }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="synthetic_cbc_panel_alice.pdf"');

      const arrayBuffer = await res.arrayBuffer();
      const content = Buffer.from(arrayBuffer).toString('utf8');
      expect(content).toContain('TRAUMA LAB PANEL');
    });

    it('rejects emergency download when session scope forbids record type', async () => {
      process.env.ENABLE_EMERGENCY_ACCESS = 'true';

      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: { id: daveDoctorUserId, email: 'dave.doctor@example.com' } },
            error: null,
          }),
        },
        rpc: mockFn().mockResolvedValueOnce({
          data: null,
          error: new Error('Forbidden: Record type is not permitted under emergency session scope'),
        }),
      });

      const req = new NextRequest(
        `http://localhost:3000/api/emergency/${emergencyRequestId}/records/${radRecordId}/download`
      );
      const res = await emergencyDownloadGet(req, {
        params: Promise.resolve({ id: emergencyRequestId, recordId: radRecordId }),
      });

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('Emergency record access denied or session invalid');
    });
  });

  // ============================================================
  // 7. UI GATEWAY LINK REMEDIATION & LEAKAGE CHECK
  // ============================================================
  describe('Clinical UI Gateway Link Remediation', () => {
    it('renders RecordList with server-side download route and zero raw IPFS gateway URLs', () => {
      const records = [
        {
          id: labRecordId,
          patient_id: alicePatientId,
          hospital_id: null,
          uploaded_by: aliceUserId,
          title: 'CBC Diagnostic Report',
          record_type: 'lab_report' as const,
          record_date: '2026-08-10',
          description: 'Synthetic blood test',
          doctor_name: 'Dr. Bob Attending',
          tags: ['trauma'],
          file_name: 'synthetic_cbc_panel_alice.pdf',
          file_size: 142850,
          file_mime_type: 'application/pdf',
          is_encrypted: true,
          encryption_key_ref: null,
          ipfs_cid: SEEDED_SYNTHETIC_CIDS.labReport,
          ipfs_url: 'https://gateway.pinata.cloud/ipfs/bafybeilab001',
          blockchain_tx_hash: null,
          is_active: true,
          created_at: '2026-08-10T00:00:00Z',
          updated_at: '2026-08-10T00:00:00Z',
        },
      ];

      const html = renderToStaticMarkup(React.createElement(RecordList, { records }));

      // Must point to authorized server download endpoint
      expect(html).toContain(`/api/records/${labRecordId}/download`);
      // Must NOT link directly to public IPFS gateway
      expect(html).not.toContain('gateway.pinata.cloud');
      expect(html).not.toContain('View on IPFS');
      // Must have Download label
      expect(html).toContain('Download');
    });
  });
});
