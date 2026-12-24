/**
 * ABEHA — Phase 5.7C Public IPFS Storage Offline Tests
 *
 * OFFLINE ONLY: Pinata HTTP (axios) and Supabase are mocked. Encryption uses the real
 * AES-256-GCM envelope service. These tests do NOT prove live Pinata integration,
 * account permissions, or gateway behaviour.
 *
 * Covers:
 *  1. Encryption before upload            8. Invalid authentication tag / digest mismatch
 *  2. V3 public multipart request         9. Authentication / RPC authorization before retrieval
 *  3. Ciphertext-only upload             10. Provider and gateway failures
 *  4. Non-identifying metadata           11. Targeted deletion by provider file ID + compensation
 *  5. File ID / CID / record ID split    12. No direct IPFS links in client responses / UI
 *  6. Public gateway retrieval           13. Legacy AES-CBC record compatibility
 *  7. Digest + AES-GCM decryption round trip
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { encryptMedicalDocument, toOpaqueEnvelope } from '@/services/encryption/envelope';
import { PinataStorageAdapter, CiphertextIntegrityError, sha256Hex } from '@/services/storage/pinata';
import {
  buildGcmStorageDescriptor,
  parseGcmStorageDescriptor,
  classifyEncryptionKeyRef,
} from '@/services/storage/descriptor';
import { RecordList } from '@/components/records/RecordList';

const mockCreateClient = jest.fn() as any;
jest.mock('@/services/supabase/server', () => ({
  createClient: mockCreateClient,
}));

const mockFn = (): any => jest.fn();

let recordsPost: any;
let downloadGet: any;

const GATEWAY = 'abeha-test-gw.mypinata.cloud';
const FILE_ID = 'e5323ea7-8a02-4486-9b6f-63c788810aeb';
const CID = 'bafybeic567productioncidnotmock000000000000000000000000000000000';
const USER_ID = '11111111-1111-4111-a111-000000000001';
const PATIENT_ID = '33333333-3333-4333-a333-000000000001';
// Synthetic sentinel values only — no real patient data
const SENTINEL_PLAINTEXT = 'SYNTHETIC_CONFIDENTIAL_LAB_VALUE_HB_13_2';
const SENTINEL_FILENAME = 'SYNTHETIC_PATIENT_ALICE_LAB_2026.pdf';
const MIME = 'application/pdf';

function extractEnvelopeBytes(multipart: string): Buffer {
  const marker = 'Content-Type: application/json\r\n\r\n';
  const start = multipart.indexOf(marker);
  const end = multipart.indexOf('\r\n--', start);
  return Buffer.from(multipart.slice(start + marker.length, end), 'utf8');
}

function asArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function buildUploadRequest(): NextRequest {
  const form = new FormData();
  form.append('title', 'Synthetic CBC panel');
  form.append('record_type', 'lab_report');
  form.append('record_date', '2026-10-01');
  form.append('patient_id', PATIENT_ID);
  form.append('file', new File([Buffer.from(SENTINEL_PLAINTEXT)], SENTINEL_FILENAME, { type: MIME }));
  return new NextRequest('http://localhost:3000/api/records', { method: 'POST', body: form });
}

function mockUploadSupabase(insertResult?: { error: { message: string } }) {
  const inserted: Record<string, unknown>[] = [];
  const client = {
    auth: {
      getUser: mockFn().mockResolvedValue({ data: { user: { id: USER_ID } }, error: null }),
    },
    from: mockFn().mockImplementation(() => ({
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return {
          select: () => ({
            single: async () =>
              insertResult?.error
                ? { data: null, error: insertResult.error }
                : { data: { ...row, created_at: '2026-10-31T00:00:00Z' }, error: null },
          }),
        };
      },
    })),
  };
  mockCreateClient.mockResolvedValueOnce(client);
  return inserted;
}

function mockDownloadSupabase(record: Record<string, unknown> | null, rpcError?: { message: string }) {
  const rpc = mockFn().mockResolvedValueOnce(
    rpcError
      ? { data: null, error: rpcError }
      : { data: record ? { success: true, record } : { success: false }, error: null }
  );
  mockCreateClient.mockResolvedValueOnce({
    auth: {
      getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: USER_ID } }, error: null }),
    },
    rpc,
  });
  return rpc;
}

async function callDownload(recordId: string) {
  const req = new NextRequest(`http://localhost:3000/api/records/${recordId}/download`);
  return downloadGet(req, { params: Promise.resolve({ id: recordId }) });
}

describe('Phase 5.7C — Pinata V3 public IPFS storage (offline, mocked)', () => {
  const originalEnv = process.env;
  const testMasterKey = crypto.randomBytes(32);

  beforeAll(async () => {
    process.env = { ...originalEnv, AES_SECRET_KEY: testMasterKey.toString('hex') };
    recordsPost = (await import('@/app/api/records/route')).POST;
    downloadGet = (await import('@/app/api/records/[id]/download/route')).GET;
  });

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: testMasterKey.toString('hex'),
      STORAGE_PROVIDER: 'pinata',
      PINATA_JWT: 'test-offline-jwt-not-a-real-credential-0000000000',
      PINATA_NETWORK: 'public',
      PINATA_GATEWAY: GATEWAY,
      ENABLE_EMERGENCY_ACCESS: 'false',
    };
    mockCreateClient.mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Encrypts a synthetic record exactly as the upload route does and returns stored state. */
  function makeStoredPublicRecord(recordId: string) {
    const envelope = encryptMedicalDocument(Buffer.from(SENTINEL_PLAINTEXT), {
      recordId,
      patientId: PATIENT_ID,
      fileName: SENTINEL_FILENAME,
      mimeType: MIME,
      masterKey: testMasterKey,
      keyId: 'env:AES_SECRET_KEY',
    });
    const bytes = Buffer.from(JSON.stringify(toOpaqueEnvelope(envelope)), 'utf8');
    const record = {
      id: recordId,
      patient_id: PATIENT_ID,
      file_name: SENTINEL_FILENAME,
      file_mime_type: MIME,
      file_size: Buffer.byteLength(SENTINEL_PLAINTEXT),
      ipfs_cid: CID,
      encryption_key_ref: buildGcmStorageDescriptor({
        keyId: 'env:AES_SECRET_KEY',
        provider: 'pinata',
        network: 'public',
        fileId: FILE_ID,
        ciphertextSha256: sha256Hex(bytes),
      }),
    };
    return { envelope, bytes, record };
  }

  // ------------------------------------------------------------------
  // 1–5. Upload route: encryption, V3 request, privacy, identifier split
  // ------------------------------------------------------------------
  describe('Upload route (POST /api/records)', () => {
    it('encrypts before upload and sends a V3 public multipart request with ciphertext only', async () => {
      const inserted = mockUploadSupabase();
      let captured = '';
      const postSpy = jest.spyOn(axios, 'post').mockImplementationOnce(async (url, data: any) => {
        captured = data.getBuffer().toString('utf8');
        return { status: 200, data: { data: { id: FILE_ID, cid: CID, size: 999 } } } as any;
      });

      const res = await recordsPost(buildUploadRequest());
      expect(res.status).toBe(200);

      // 2. Correct V3 endpoint, Bearer auth, network=public
      expect(postSpy).toHaveBeenCalledTimes(1);
      const [url, , config] = postSpy.mock.calls[0] as any[];
      expect(url).toBe('https://uploads.pinata.cloud/v3/files');
      expect(config.headers.Authorization).toMatch(/^Bearer /);
      expect(captured).toContain('name="network"\r\n\r\npublic');
      expect(captured).toContain('name="file"; filename="abeha-envelope.json"');

      // 1 + 3. Encrypted GCM envelope only; no plaintext or identifiers
      const envelopeJson = JSON.parse(extractEnvelopeBytes(captured).toString('utf8'));
      expect(envelopeJson.magic).toBe('ABEHA_GCM_V1');
      expect(Object.keys(envelopeJson).sort()).toEqual(
        ['ciphertextBase64', 'ivHex', 'keyId', 'magic', 'saltHex', 'tagHex', 'version'].sort()
      );
      const recordId = inserted[0].id as string;
      for (const forbidden of [SENTINEL_PLAINTEXT, SENTINEL_FILENAME, PATIENT_ID, recordId, USER_ID]) {
        expect(captured).not.toContain(forbidden);
      }
      expect(captured).not.toContain(Buffer.from(SENTINEL_PLAINTEXT).toString('base64'));

      // 4. Non-identifying name + keyvalues
      expect(captured).toContain('name="name"\r\n\r\nabeha-envelope.json');
      const kvMatch = captured.match(/name="keyvalues"\r\n\r\n([^\r]+)/);
      expect(JSON.parse(kvMatch![1])).toEqual({ project: 'ABEHA', schema: 'ABEHA_GCM_V1', encrypted: 'true' });
    });

    it('keeps ABEHA record ID, Pinata file ID, CID and key reference distinct', async () => {
      const inserted = mockUploadSupabase();
      let uploadedBytes: Buffer = Buffer.alloc(0);
      jest.spyOn(axios, 'post').mockImplementationOnce(async (_url, data: any) => {
        uploadedBytes = extractEnvelopeBytes(data.getBuffer().toString('utf8'));
        return { status: 200, data: { data: { id: FILE_ID, cid: CID } } } as any;
      });

      await recordsPost(buildUploadRequest());
      const row = inserted[0];

      expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(row.id).not.toBe(FILE_ID);
      expect(row.ipfs_cid).toBe(CID);
      expect(row.ipfs_url).toBeNull();
      expect(row.is_encrypted).toBe(true);

      const descriptor = parseGcmStorageDescriptor(row.encryption_key_ref as string);
      expect(descriptor).toEqual({
        version: 1,
        keyId: 'env:AES_SECRET_KEY',
        provider: 'pinata',
        network: 'public',
        fileId: FILE_ID,
        ciphertextSha256: sha256Hex(uploadedBytes),
      });
      expect(row.encryption_key_ref).not.toContain(CID);
      expect(row.encryption_key_ref).not.toContain(row.id as string);
      expect(row.encryption_key_ref).not.toContain(testMasterKey.toString('hex'));
    });

    it('never returns encryption_key_ref, file ID or gateway URLs to the client (12)', async () => {
      mockUploadSupabase();
      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: { data: { id: FILE_ID, cid: CID } },
      } as any);

      const res = await recordsPost(buildUploadRequest());
      const text = await res.text();
      const json = JSON.parse(text);

      expect(json.data.encryption_key_ref).toBeUndefined();
      expect(json.data.ipfs_url).toBeUndefined();
      expect(text).not.toContain(FILE_ID);
      expect(text).not.toContain(GATEWAY);
      expect(text).not.toMatch(/\/ipfs\//);
      expect(text).not.toContain('Bearer');
    });

    it('returns 401 and performs no upload when unauthenticated (9)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: { getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('x') }) },
      });
      const postSpy = jest.spyOn(axios, 'post');
      const res = await recordsPost(buildUploadRequest());
      expect(res.status).toBe(401);
      expect(postSpy).not.toHaveBeenCalled();
    });

    it('fails closed with 502 and no DB insert when Pinata rejects the upload (10)', async () => {
      const inserted = mockUploadSupabase();
      const err: any = new Error('Request failed with status code 403');
      err.isAxiosError = true;
      err.response = { status: 403 };
      jest.spyOn(axios, 'post').mockRejectedValueOnce(err);

      const res = await recordsPost(buildUploadRequest());
      expect(res.status).toBe(502);
      expect(inserted).toHaveLength(0);
      const text = await res.text();
      expect(text).not.toContain('test-offline-jwt');
    });

    it('rejects a CID-only / legacy receipt without a provider file ID (10)', async () => {
      const inserted = mockUploadSupabase();
      jest.spyOn(axios, 'post').mockResolvedValueOnce({ status: 200, data: { IpfsHash: CID } } as any);
      const res = await recordsPost(buildUploadRequest());
      expect(res.status).toBe(502);
      expect(inserted).toHaveLength(0);
    });

    it('development default (synthetic) round-trips upload → authorized download with no HTTP', async () => {
      delete process.env.STORAGE_PROVIDER;
      const inserted = mockUploadSupabase();
      const postSpy = jest.spyOn(axios, 'post');
      const getSpy = jest.spyOn(axios, 'get');

      const up = await recordsPost(buildUploadRequest());
      expect(up.status).toBe(200);
      const row = inserted[0];
      expect(parseGcmStorageDescriptor(row.encryption_key_ref as string).provider).toBe('synthetic');

      mockDownloadSupabase({ ...row });
      const res = await callDownload(row.id as string);
      expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).toString('utf8')).toBe(SENTINEL_PLAINTEXT);
      expect(postSpy).not.toHaveBeenCalled();
      expect(getSpy).not.toHaveBeenCalled();

      // Remove only the local synthetic fixture this test created
      const fixturesDir = path.join(process.cwd(), '.temp', 'synthetic_fixtures');
      const prefix = String(row.ipfs_cid).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
      if (fs.existsSync(fixturesDir)) {
        for (const f of fs.readdirSync(fixturesDir).filter((n) => n.startsWith(`${prefix}_`))) {
          fs.unlinkSync(path.join(fixturesDir, f));
        }
      }
    });

    it('compensates a failed DB insert by deleting only the uploaded file ID (11)', async () => {
      mockUploadSupabase({ error: { message: 'insert denied' } });
      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: { data: { id: FILE_ID, cid: CID } },
      } as any);
      const deleteSpy = jest.spyOn(axios, 'delete').mockResolvedValueOnce({ status: 200, data: {} } as any);

      const res = await recordsPost(buildUploadRequest());
      expect(res.status).toBe(500);
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy.mock.calls[0][0]).toBe(`https://api.pinata.cloud/v3/files/public/${FILE_ID}`);
    });
  });

  // ------------------------------------------------------------------
  // 6–10, 13. Download route: authorization, gateway, integrity, legacy
  // ------------------------------------------------------------------
  describe('Download route (GET /api/records/[id]/download)', () => {
    const recordId = '44444444-4444-4444-a444-0000000057c1';

    it('retrieves ciphertext from the public gateway, verifies digest and decrypts (6, 7)', async () => {
      const { bytes, record } = makeStoredPublicRecord(recordId);
      mockDownloadSupabase(record);
      const postSpy = jest.spyOn(axios, 'post');
      const getSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({
        status: 200,
        data: asArrayBuffer(bytes),
      } as any);

      const res = await callDownload(recordId);
      expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).toString('utf8')).toBe(SENTINEL_PLAINTEXT);
      expect(res.headers.get('cache-control')).toContain('no-store');

      expect(postSpy).not.toHaveBeenCalled(); // no private download_link request
      const [url, config] = getSpy.mock.calls[0] as any[];
      expect(url).toBe(`https://${GATEWAY}/ipfs/${CID}`);
      expect(config.responseType).toBe('arraybuffer');
      expect(config.maxRedirects).toBe(0);
    });

    it('uses the network recorded on the record, even if env now says private', async () => {
      process.env.PINATA_NETWORK = 'private';
      const { bytes, record } = makeStoredPublicRecord(recordId);
      mockDownloadSupabase(record);
      const postSpy = jest.spyOn(axios, 'post');
      const getSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: asArrayBuffer(bytes) } as any);

      const res = await callDownload(recordId);
      expect(res.status).toBe(200);
      expect(postSpy).not.toHaveBeenCalled();
      expect(getSpy.mock.calls[0][0]).toBe(`https://${GATEWAY}/ipfs/${CID}`);
    });

    it('fails closed on an invalid authentication tag even when digest metadata matches (8)', async () => {
      const { envelope, record } = makeStoredPublicRecord(recordId);
      const tampered = { ...toOpaqueEnvelope(envelope), tagHex: '0'.repeat(32) };
      const tamperedBytes = Buffer.from(JSON.stringify(tampered), 'utf8');
      record.encryption_key_ref = buildGcmStorageDescriptor({
        keyId: 'env:AES_SECRET_KEY',
        provider: 'pinata',
        network: 'public',
        fileId: FILE_ID,
        ciphertextSha256: sha256Hex(tamperedBytes),
      });
      mockDownloadSupabase(record);
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: asArrayBuffer(tamperedBytes) } as any);

      const res = await callDownload(recordId);
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).not.toContain(SENTINEL_PLAINTEXT);
      expect(text).toContain('integrity check failed');
    });

    it('fails closed when gateway bytes do not match the stored ciphertext digest (7, 8)', async () => {
      const { bytes, record } = makeStoredPublicRecord(recordId);
      const swapped = Buffer.from(bytes.toString('utf8').replace('"version":1', '"version":1 '), 'utf8');
      mockDownloadSupabase(record);
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: asArrayBuffer(swapped) } as any);

      const res = await callDownload(recordId);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain(SENTINEL_PLAINTEXT);
    });

    it('authorizes via RPC before any gateway fetch; denial returns 404 without retrieval (9)', async () => {
      const rpc = mockDownloadSupabase(null, { message: 'Forbidden: no active consent' });
      const getSpy = jest.spyOn(axios, 'get');

      const res = await callDownload(recordId);
      expect(res.status).toBe(404);
      expect(rpc).toHaveBeenCalledWith('rpc_access_consent_record', {
        p_record_id: recordId,
        p_actor_user_id: USER_ID,
      });
      expect(getSpy).not.toHaveBeenCalled();
    });

    it('returns 401 without retrieval for unauthenticated callers (9)', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: { getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('x') }) },
      });
      const getSpy = jest.spyOn(axios, 'get');
      const res = await callDownload(recordId);
      expect(res.status).toBe(401);
      expect(getSpy).not.toHaveBeenCalled();
    });

    it('maps gateway 5xx to a sanitized 502 (10)', async () => {
      const { record } = makeStoredPublicRecord(recordId);
      mockDownloadSupabase(record);
      const err: any = new Error('Request failed with status code 503');
      err.isAxiosError = true;
      err.response = { status: 503 };
      jest.spyOn(axios, 'get').mockRejectedValueOnce(err);

      const res = await callDownload(recordId);
      expect(res.status).toBe(502);
      const text = await res.text();
      expect(text).not.toContain(GATEWAY);
      expect(text).not.toContain(CID);
    });

    it('returns 404 when the gateway reports the CID missing (10)', async () => {
      const { record } = makeStoredPublicRecord(recordId);
      mockDownloadSupabase(record);
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 404, data: asArrayBuffer(Buffer.from('')) } as any);
      const res = await callDownload(recordId);
      expect(res.status).toBe(404);
    });

    it('fails closed with 500 when the master key is missing', async () => {
      const { bytes, record } = makeStoredPublicRecord(recordId);
      delete process.env.AES_SECRET_KEY;
      mockDownloadSupabase(record);
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: asArrayBuffer(bytes) } as any);
      const res = await callDownload(recordId);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain(SENTINEL_PLAINTEXT);
    });

    it('rejects a malformed gcm:v1 descriptor without contacting the gateway', async () => {
      const { record } = makeStoredPublicRecord(recordId);
      record.encryption_key_ref = 'gcm:v1;kid=env:AES_SECRET_KEY;prov=pinata;net=public;sha256=zz';
      mockDownloadSupabase(record);
      const getSpy = jest.spyOn(axios, 'get');
      const res = await callDownload(recordId);
      expect(res.status).toBe(500);
      expect(getSpy).not.toHaveBeenCalled();
    });

    it('never reinterprets a legacy AES-CBC record as GCM; returns 409 with no fetch (13)', async () => {
      mockDownloadSupabase({
        id: recordId,
        patient_id: PATIENT_ID,
        file_name: 'legacy.pdf',
        file_mime_type: MIME,
        file_size: 10,
        ipfs_cid: CID,
        encryption_key_ref: 'env:AES_SECRET_KEY:iv:0123456789abcdef0123456789abcdef',
      });
      const getSpy = jest.spyOn(axios, 'get');
      const postSpy = jest.spyOn(axios, 'post');
      const deleteSpy = jest.spyOn(axios, 'delete');

      const res = await callDownload(recordId);
      expect(res.status).toBe(409);
      expect(getSpy).not.toHaveBeenCalled();
      expect(postSpy).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();
    });
  });

  // ------------------------------------------------------------------
  // 11. Adapter deletion by provider file ID
  // ------------------------------------------------------------------
  describe('PinataStorageAdapter.deleteEnvelope', () => {
    it('sends DELETE /v3/files/public/{fileId} with Bearer auth', async () => {
      const deleteSpy = jest.spyOn(axios, 'delete').mockResolvedValueOnce({ status: 200, data: {} } as any);
      const adapter = new PinataStorageAdapter({ network: 'public' });
      await expect(adapter.deleteEnvelope(FILE_ID)).resolves.toEqual({ deleted: true, notFound: false });
      const [url, config] = deleteSpy.mock.calls[0] as any[];
      expect(url).toBe(`https://api.pinata.cloud/v3/files/public/${FILE_ID}`);
      expect(config.headers.Authorization).toMatch(/^Bearer /);
      expect(config.maxRedirects).toBe(0);
    });

    it('reports notFound for 404 without throwing', async () => {
      jest.spyOn(axios, 'delete').mockResolvedValueOnce({ status: 404, data: null } as any);
      const adapter = new PinataStorageAdapter({ network: 'public' });
      await expect(adapter.deleteEnvelope(FILE_ID)).resolves.toEqual({ deleted: false, notFound: true });
    });

    it('rejects CIDs, paths and injection strings as file IDs without any request', async () => {
      const deleteSpy = jest.spyOn(axios, 'delete');
      const adapter = new PinataStorageAdapter({ network: 'public' });
      for (const bad of ['', '../private/x', 'abc?x=1', `${FILE_ID}/extra`, 'id with space']) {
        await expect(adapter.deleteEnvelope(bad)).rejects.toThrow('Invalid Pinata file ID format');
      }
      expect(deleteSpy).not.toHaveBeenCalled();
    });

    it('sanitizes provider auth failures without leaking the JWT', async () => {
      const err: any = new Error('Request failed with status code 403');
      err.isAxiosError = true;
      err.response = { status: 403 };
      jest.spyOn(axios, 'delete').mockRejectedValueOnce(err);
      const adapter = new PinataStorageAdapter({ network: 'public' });
      await expect(adapter.deleteEnvelope(FILE_ID)).rejects.toThrow(/deletion failed \(403\)/);
    });
  });

  // ------------------------------------------------------------------
  // Adapter retrieval integrity + descriptor contract
  // ------------------------------------------------------------------
  describe('Retrieval integrity and descriptor contract', () => {
    it('throws CiphertextIntegrityError when expected digest cannot be verified', async () => {
      const { bytes } = makeStoredPublicRecord('44444444-4444-4444-a444-0000000057c2');
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: asArrayBuffer(bytes) } as any);
      const adapter = new PinataStorageAdapter({ network: 'public', gatewayHost: GATEWAY });
      await expect(
        adapter.retrieveEnvelope(CID, { expectedSha256: 'a'.repeat(64) })
      ).rejects.toBeInstanceOf(CiphertextIntegrityError);
    });

    it('classifies key refs without treating CBC metadata as GCM (13)', () => {
      expect(classifyEncryptionKeyRef('env:AES_SECRET_KEY:iv:0123456789abcdef0123456789abcdef')).toBe('legacy-cbc');
      expect(classifyEncryptionKeyRef(null)).toBe('none');
      expect(classifyEncryptionKeyRef('vault:opaque')).toBe('unversioned');
      expect(() => parseGcmStorageDescriptor('env:AES_SECRET_KEY:iv:00')).toThrow();
    });

    it('rejects descriptors with unknown/duplicate fields or missing Pinata file ID', () => {
      const sha = 'b'.repeat(64);
      expect(() => parseGcmStorageDescriptor(`gcm:v1;kid=k;prov=pinata;net=public;sha256=${sha}`)).toThrow(
        'file ID is required'
      );
      expect(() =>
        parseGcmStorageDescriptor(`gcm:v1;kid=k;prov=pinata;net=public;fid=${FILE_ID};sha256=${sha};url=x`)
      ).toThrow('unknown or duplicate');
      expect(() =>
        parseGcmStorageDescriptor(`gcm:v1;kid=k;kid=j;prov=synthetic;sha256=${sha}`)
      ).toThrow('unknown or duplicate');
    });
  });

  // ------------------------------------------------------------------
  // 12. Frontend renders no direct IPFS / gateway links
  // ------------------------------------------------------------------
  describe('Frontend link exposure', () => {
    it('RecordList links only to the authenticated download API', () => {
      const html = renderToStaticMarkup(
        React.createElement(RecordList as any, {
          records: [
            {
              id: '44444444-4444-4444-a444-0000000057c1',
              patient_id: PATIENT_ID,
              title: 'Synthetic CBC panel',
              record_type: 'lab_report',
              record_date: '2026-10-01',
              ipfs_cid: CID,
              is_encrypted: true,
              tags: null,
            },
          ],
        })
      );
      const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g)).map((m) => m[1]);
      expect(hrefs).toEqual(['/api/records/44444444-4444-4444-a444-0000000057c1/download']);
      expect(html).not.toContain(GATEWAY);
      expect(html).not.toMatch(/\/ipfs\//);
    });
  });
});
