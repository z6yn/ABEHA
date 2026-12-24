/**
 * ABEHA — Phase 5.8 Medical File Format Handling (offline, mocked)
 *
 * Secure FILE HANDLING only: no AI interpretation of MRI, DICOM or ECG content is claimed or tested.
 * Synthetic fixtures (no real patient data) for each client-accepted type:
 *   PDF medical report, PNG image, JPEG image, DICOM (Part 10) sample, ECG report as PDF.
 * ECG waveform formats (SCP-ECG, HL7 aECG, EDF) are not accepted by the upload form and are not tested.
 *
 * Per format, through the real routes with Pinata (axios) and Supabase mocked:
 *  1. type signature + size check   2. AES-256-GCM envelope before upload
 *  3. mock ciphertext retrieval     4. SHA-256 integrity vs stored descriptor
 *  5. decrypt and byte-compare      6. MIME + attachment + no-store download headers
 *  7. authorization (RPC denial / unauthenticated) blocks retrieval
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import axios from 'axios';
import crypto from 'crypto';
import { MAX_FILE_SIZE_BYTES } from '@/services/encryption/envelope';
import { parseGcmStorageDescriptor } from '@/services/storage/descriptor';
import { sha256Hex } from '@/services/storage/pinata';

const mockCreateClient = jest.fn() as any;
jest.mock('@/services/supabase/server', () => ({ createClient: mockCreateClient }));
const mockFn = (): any => jest.fn();

const USER_ID = '11111111-1111-4111-a111-000000000001';
const PATIENT_ID = '33333333-3333-4333-a333-000000000001';
const FILE_ID = '01a1aaaa-0000-7000-8000-000000000058';
const CID = 'bafkreigsyntheticformattestcid00000000000000000000000000000058';
const GATEWAY = 'gateway.pinata.cloud';

// ---------------- Synthetic fixtures (structurally typed, clinically meaningless) ----------------
const pad = (n: number, seed: string) => crypto.createHash('sha512').update(seed).digest().subarray(0, n);

function syntheticPdf(label: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n` +
      `% SYNTHETIC ${label} - not a real patient record\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
    'latin1'
  );
}
function syntheticPng(): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pad(48, 'png')]);
}
function syntheticJpeg(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad(60, 'jpeg'), Buffer.from([0xff, 0xd9])]);
}
function syntheticDicom(): Buffer {
  // DICOM Part 10: 128-byte preamble + "DICM" + a synthetic PatientName element (0010,0010) "SYNTHETIC^MRI"
  const name = Buffer.from('SYNTHETIC^MRI ', 'latin1');
  const element = Buffer.concat([Buffer.from([0x10, 0x00, 0x10, 0x00]), Buffer.from('PN', 'latin1'),
    Buffer.from([name.length, 0x00]), name]);
  return Buffer.concat([Buffer.alloc(128), Buffer.from('DICM', 'latin1'), element, pad(64, 'dicom')]);
}

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'application/dicom': (b) => b.subarray(128, 132).toString('latin1') === 'DICM',
};

const FORMATS = [
  { label: 'PDF medical report', fileName: 'synthetic_lab_report.pdf', mime: 'application/pdf', recordType: 'lab_report', bytes: syntheticPdf('LAB') },
  { label: 'PNG medical image', fileName: 'synthetic_xray.png', mime: 'image/png', recordType: 'radiology', bytes: syntheticPng() },
  { label: 'JPEG medical image', fileName: 'synthetic_wound.jpg', mime: 'image/jpeg', recordType: 'radiology', bytes: syntheticJpeg() },
  { label: 'DICOM/MRI sample', fileName: 'synthetic_mri.dcm', mime: 'application/dicom', recordType: 'radiology', bytes: syntheticDicom() },
  { label: 'ECG report PDF', fileName: 'synthetic_ecg_12lead.pdf', mime: 'application/pdf', recordType: 'other', bytes: syntheticPdf('ECG') },
];

// ---------------- Harness ----------------
let recordsPost: any;
let downloadGet: any;

function uploadRequest(fileName: string, mime: string, bytes: Buffer, recordType: string): NextRequest {
  const form = new FormData();
  form.append('title', `Synthetic ${fileName}`);
  form.append('record_type', recordType);
  form.append('record_date', '2026-10-31');
  form.append('patient_id', PATIENT_ID);
  form.append('file', new File([new Uint8Array(bytes)], fileName, { type: mime }));
  return new NextRequest('http://localhost:3000/api/records', { method: 'POST', body: form });
}

function mockUploadClient(): Record<string, unknown>[] {
  const inserted: Record<string, unknown>[] = [];
  mockCreateClient.mockResolvedValueOnce({
    auth: { getUser: mockFn().mockResolvedValue({ data: { user: { id: USER_ID } }, error: null }) },
    from: mockFn().mockImplementation(() => ({
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return { select: () => ({ single: async () => ({ data: { ...row }, error: null }) }) };
      },
    })),
  });
  return inserted;
}

function mockDownloadClient(record: Record<string, unknown> | null, deny = false) {
  mockCreateClient.mockResolvedValueOnce({
    auth: { getUser: mockFn().mockResolvedValueOnce({ data: { user: { id: USER_ID } }, error: null }) },
    rpc: mockFn().mockResolvedValueOnce(
      deny
        ? { data: null, error: { message: 'Forbidden: Access denied to medical record' } }
        : { data: { success: true, record }, error: null }
    ),
  });
}

function envelopeBytesFrom(multipart: string): Buffer {
  const marker = 'Content-Type: application/json\r\n\r\n';
  const start = multipart.indexOf(marker);
  return Buffer.from(multipart.slice(start + marker.length, multipart.indexOf('\r\n--', start)), 'utf8');
}

const toArrayBuffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function download(recordId: string) {
  return downloadGet(new NextRequest(`http://localhost:3000/api/records/${recordId}/download`), {
    params: Promise.resolve({ id: recordId }),
  });
}

/** Uploads through the real route and returns the inserted row plus the exact provider bytes. */
async function uploadThroughRoute(f: (typeof FORMATS)[number]) {
  const inserted = mockUploadClient();
  let multipart = '';
  jest.spyOn(axios, 'post').mockImplementationOnce(async (_url, data: any) => {
    multipart = data.getBuffer().toString('latin1');
    return { status: 200, data: { data: { id: FILE_ID, cid: CID } } } as any;
  });
  const res = await recordsPost(uploadRequest(f.fileName, f.mime, f.bytes, f.recordType));
  return { res, row: inserted[0], multipart, stored: envelopeBytesFrom(multipart) };
}

describe('Phase 5.8 — supported medical file formats: secure handling (offline)', () => {
  const originalEnv = process.env;
  const masterKey = crypto.randomBytes(32).toString('hex');

  beforeAll(async () => {
    process.env = { ...originalEnv, AES_SECRET_KEY: masterKey };
    recordsPost = (await import('@/app/api/records/route')).POST;
    downloadGet = (await import('@/app/api/records/[id]/download/route')).GET;
  });

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: masterKey,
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

  describe.each(FORMATS)('$label ($mime)', (f) => {
    it('fixture has the expected type signature and is within the server size limit', () => {
      expect(SIGNATURES[f.mime](f.bytes)).toBe(true);
      expect(f.bytes.length).toBeGreaterThan(0);
      expect(f.bytes.length).toBeLessThanOrEqual(MAX_FILE_SIZE_BYTES);
    });

    it('encrypts before upload, verifies SHA-256, decrypts byte-identically and serves safe headers', async () => {
      const { res, row, multipart, stored } = await uploadThroughRoute(f);
      expect(res.status).toBe(200);

      // Ciphertext only: no format signature, filename or plaintext bytes reach the provider
      const envelope = JSON.parse(stored.toString('utf8'));
      expect(envelope.magic).toBe('ABEHA_GCM_V1');
      expect(multipart).not.toContain(f.fileName);
      expect(multipart).not.toContain(f.bytes.toString('latin1'));
      expect(multipart).not.toContain(f.bytes.toString('base64'));
      expect(row.file_mime_type).toBe(f.mime);
      expect(row.file_size).toBe(f.bytes.length);

      // Integrity reference recorded at upload equals the provider bytes
      const descriptor = parseGcmStorageDescriptor(row.encryption_key_ref as string);
      expect(descriptor.ciphertextSha256).toBe(sha256Hex(stored));

      mockDownloadClient({ ...row });
      const getSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: toArrayBuffer(stored) } as any);
      const down = await download(row.id as string);

      expect(down.status).toBe(200);
      expect(getSpy.mock.calls[0][0]).toBe(`https://${GATEWAY}/ipfs/${CID}`);
      const body = Buffer.from(await down.arrayBuffer());
      expect(body.equals(f.bytes)).toBe(true);
      expect(SIGNATURES[f.mime](body)).toBe(true);
      expect(down.headers.get('content-type')).toBe(f.mime);
      expect(down.headers.get('content-disposition')).toBe(`attachment; filename="${f.fileName}"`);
      expect(down.headers.get('cache-control')).toContain('no-store');
      expect(down.headers.get('content-length')).toBe(String(f.bytes.length));
    });

    it('fails closed when retrieved ciphertext does not match the stored digest', async () => {
      const { row, stored } = await uploadThroughRoute(f);
      const flipped = Buffer.from(stored);
      flipped[flipped.length - 3] ^= 0x01;
      mockDownloadClient({ ...row });
      jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: toArrayBuffer(flipped) } as any);
      const down = await download(row.id as string);
      expect(down.status).toBe(500);
      expect(Buffer.from(await down.arrayBuffer()).includes(f.bytes)).toBe(false);
    });

    it('denies download without retrieval when the consent RPC refuses access', async () => {
      const { row } = await uploadThroughRoute(f);
      mockDownloadClient(null, true);
      const getSpy = jest.spyOn(axios, 'get');
      const down = await download(row.id as string);
      expect(down.status).toBe(404);
      expect(getSpy).not.toHaveBeenCalled();
    });
  });

  it('rejects unauthenticated uploads before any encryption or provider call', async () => {
    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: mockFn().mockResolvedValueOnce({ data: { user: null }, error: new Error('no session') }) },
    });
    const postSpy = jest.spyOn(axios, 'post');
    const res = await recordsPost(uploadRequest('synthetic_mri.dcm', 'application/dicom', syntheticDicom(), 'radiology'));
    expect(res.status).toBe(401);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('rejects files above the 25 MB server limit with 413 and no provider call', async () => {
    mockUploadClient();
    const postSpy = jest.spyOn(axios, 'post');
    const oversized = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(MAX_FILE_SIZE_BYTES)]);
    const res = await recordsPost(uploadRequest('synthetic_big.pdf', 'application/pdf', oversized, 'lab_report'));
    expect(res.status).toBe(413);
    expect(postSpy).not.toHaveBeenCalled();
  });
});
