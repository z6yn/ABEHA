/**
 * ABEHA — Pinata IPFS Storage Adapter Unit & Privacy Audit Suite (Phase 5 Checkpoint 5.5D)
 *
 * Final Offline Private-Storage Safety Audit:
 * 1. Production Network Configuration:
 *    - Strict explicit PINATA_NETWORK requirement in production ("private" | "public").
 *    - Rejection of missing, invalid, or unsupported network values.
 *    - Explicit public is never silently changed to private, and vice versa.
 *    - Default to private in non-production.
 *    - Strict rejection of synthetic storage in production.
 *    - Production private storage requires explicit dedicated PINATA_GATEWAY.
 * 2. Signed URL Validation & Anti-SSRF Host Guards:
 *    - Validates requested target gateway URL before API dispatch.
 *    - Independently validates returned signed download URL.
 *    - Requires HTTPS, rejects unsupported non-443 ports, rejects embedded credentials.
 *    - Enforces narrow allowlist: configured gateway, *.mypinata.cloud, and gateway.pinata.cloud.
 *    - Rejects localhost, IP addresses (IPv4/IPv6), cloud metadata endpoints (169.254.169.254),
 *      and suffix spoofing (evil-mypinata.cloud, attacker.com?mypinata.cloud).
 *    - Rejects path tampering and missing signature query parameters.
 *    - maxRedirects: 0 prevents redirect-based SSRF.
 * 3. Privacy & Sanitization:
 *    - Zero plaintext PHI or identifiers in multipart bytes.
 *    - Errors sanitize query parameters, signatures, and JWT tokens.
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import axios from 'axios';
import crypto from 'crypto';
import {
  PinataStorageAdapter,
  isValidIpfsCid,
  sanitizeGatewayHost,
  isApprovedPinataGatewayHost,
  validateRequestedGatewayUrl,
  validateSignedGatewayUrl,
  DEFAULT_PINATA_GATEWAY,
} from '@/services/storage/pinata';
import { getStorageAdapter } from '@/services/storage';
import {
  encryptMedicalDocument,
  decryptMedicalDocument,
  toOpaqueEnvelope,
  type EncryptedDocumentEnvelope,
  type OpaqueEncryptedEnvelope,
  MAX_FILE_SIZE_BYTES,
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
} from '@/services/encryption/envelope';

describe('Pinata v3 Storage Safety & Anti-SSRF Host Audit (Phase 5.5D)', () => {
  const originalEnv = process.env;
  const testMasterKey = crypto.randomBytes(32);
  const dummyJwt = 'test-mock-pinata-jwt-token-with-sufficient-length-abc123xyz789';

  const sentinelRecordId = '44444444-4444-4444-a444-000000000001';
  const sentinelPatientId = '33333333-3333-4333-a333-000000000001';
  const sentinelFileName = 'CONFIDENTIAL_PATIENT_LAB_DIAGNOSIS_2026.pdf';
  const sentinelMime = 'application/pdf';
  const sentinelPlaintext = 'CONFIDENTIAL_MEDICAL_RECORD_DIAGNOSTIC_DATA_V1';

  const validCidV0 = 'QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco';
  const validCidV1 = 'bafybeic567productioncidnotmock000000000000000000000000000000000';
  const mockFileId = 'e5323ea7-8a02-4486-9b6f-63c788810aeb';

  let sampleEnvelope: EncryptedDocumentEnvelope;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: testMasterKey.toString('hex'),
      PINATA_JWT: dummyJwt,
      PINATA_GATEWAY: 'gateway.pinata.cloud',
      PINATA_NETWORK: 'private', // Healthcare default: private
      NODE_ENV: 'test',
    };

    sampleEnvelope = encryptMedicalDocument(Buffer.from(sentinelPlaintext, 'utf8'), {
      recordId: sentinelRecordId,
      patientId: sentinelPatientId,
      fileName: sentinelFileName,
      mimeType: sentinelMime,
      masterKey: testMasterKey,
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('1. Production & Non-Production Network Configuration', () => {
    it('fails closed in production if PINATA_NETWORK is missing', () => {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.PINATA_NETWORK;

      expect(() => new PinataStorageAdapter()).toThrow(
        'PINATA_NETWORK must be explicitly set ("private" or "public") in production environment'
      );
    });

    it('fails closed if PINATA_NETWORK is invalid or unsupported', () => {
      expect(() => new PinataStorageAdapter({ network: 'hybrid' as any })).toThrow(
        'Invalid PINATA_NETWORK "hybrid"'
      );
      expect(() => new PinataStorageAdapter({ network: 'pvt' as any })).toThrow(
        'Invalid PINATA_NETWORK "pvt"'
      );
    });

    it('fails closed in production if PINATA_JWT is missing', () => {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.PINATA_JWT;
      process.env.PINATA_NETWORK = 'public';

      expect(() => new PinataStorageAdapter()).toThrow(
        'Missing PINATA_JWT environment variable'
      );
    });

    it('fails closed in production if PINATA_NETWORK is private but PINATA_GATEWAY is missing', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.PINATA_NETWORK = 'private';
      delete process.env.PINATA_GATEWAY;

      expect(() => new PinataStorageAdapter()).toThrow(
        'PINATA_GATEWAY dedicated gateway host must be explicitly configured for private storage in production'
      );
    });

    it('strictly accepts explicit PINATA_NETWORK=private in production when gateway is provided', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.PINATA_NETWORK = 'private';
      process.env.PINATA_GATEWAY = 'my-hospital.mypinata.cloud';

      const adapter = new PinataStorageAdapter();
      expect((adapter as any).config.network).toBe('private');
    });

    it('strictly accepts explicit PINATA_NETWORK=public in production without changing it to private', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.PINATA_NETWORK = 'public';

      const adapter = new PinataStorageAdapter();
      expect((adapter as any).config.network).toBe('public');
    });

    it('defaults to private network in development/test when PINATA_NETWORK is unspecified', () => {
      (process.env as any).NODE_ENV = 'test';
      delete process.env.PINATA_NETWORK;

      const adapter = new PinataStorageAdapter();
      expect((adapter as any).config.network).toBe('private');
    });

    it('retains explicit public network in development/test when explicitly requested', () => {
      (process.env as any).NODE_ENV = 'test';
      process.env.PINATA_NETWORK = 'public';

      const adapter = new PinataStorageAdapter();
      expect((adapter as any).config.network).toBe('public');
    });

    it('prohibits synthetic storage provider selection in production', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.STORAGE_PROVIDER = 'synthetic';

      expect(() => getStorageAdapter()).toThrow('strictly prohibited in production');
      expect(() => getStorageAdapter({ provider: 'synthetic' })).toThrow('strictly prohibited in production');
    });
  });

  describe('2. Narrow Host Allowlist & Anti-SSRF Hostname Validation', () => {
    it('approves exact configured gateway host', () => {
      expect(isApprovedPinataGatewayHost('custom-hospital-gw.org', 'custom-hospital-gw.org')).toBe(true);
      expect(isApprovedPinataGatewayHost('CUSTOM-HOSPITAL-GW.ORG', 'custom-hospital-gw.org')).toBe(true);
    });

    it('approves documented dedicated Pinata gateway subdomains (*.mypinata.cloud)', () => {
      expect(isApprovedPinataGatewayHost('blush-fast-impala-660.mypinata.cloud')).toBe(true);
      expect(isApprovedPinataGatewayHost('hospital-secure-123.mypinata.cloud')).toBe(true);
      expect(isApprovedPinataGatewayHost('a.mypinata.cloud')).toBe(true);
    });

    it('approves official default public gateway', () => {
      expect(isApprovedPinataGatewayHost('gateway.pinata.cloud')).toBe(true);
    });

    it('strictly rejects IP addresses to prevent SSRF', () => {
      expect(isApprovedPinataGatewayHost('127.0.0.1')).toBe(false);
      expect(isApprovedPinataGatewayHost('169.254.169.254')).toBe(false); // Cloud metadata
      expect(isApprovedPinataGatewayHost('10.0.0.1')).toBe(false);
      expect(isApprovedPinataGatewayHost('192.168.1.1')).toBe(false);
      expect(isApprovedPinataGatewayHost('0.0.0.0')).toBe(false);
      expect(isApprovedPinataGatewayHost('::1')).toBe(false);
    });

    it('strictly rejects localhost and internal network suffixes', () => {
      expect(isApprovedPinataGatewayHost('localhost')).toBe(false);
      expect(isApprovedPinataGatewayHost('server.local')).toBe(false);
      expect(isApprovedPinataGatewayHost('metadata.internal')).toBe(false);
      expect(isApprovedPinataGatewayHost('corp.localhost')).toBe(false);
    });

    it('strictly rejects suffix spoofing and invalid domain trickery', () => {
      expect(isApprovedPinataGatewayHost('attacker.com?mypinata.cloud')).toBe(false);
      expect(isApprovedPinataGatewayHost('mypinata.cloud.attacker.com')).toBe(false);
      expect(isApprovedPinataGatewayHost('evil-mypinata.cloud')).toBe(false);
      expect(isApprovedPinataGatewayHost('notmypinata.cloud')).toBe(false);
      expect(isApprovedPinataGatewayHost('attacker-controlled.com')).toBe(false);
      expect(isApprovedPinataGatewayHost('')).toBe(false);
    });
  });

  describe('3. Pre-Request Gateway URL & Post-Request Signed URL Validation', () => {
    it('validates target gateway file URL before sending request to Pinata API', () => {
      const validTarget = `https://gateway.pinata.cloud/files/${validCidV1}`;
      const parsed = validateRequestedGatewayUrl(validTarget, 'gateway.pinata.cloud', validCidV1);
      expect(parsed.protocol).toBe('https:');
      expect(parsed.pathname).toBe(`/files/${validCidV1}`);
    });

    it('rejects target gateway file URL with non-HTTPS protocol', () => {
      const insecureTarget = `http://gateway.pinata.cloud/files/${validCidV1}`;
      expect(() => validateRequestedGatewayUrl(insecureTarget, 'gateway.pinata.cloud', validCidV1)).toThrow(
        'Target gateway URL must use HTTPS'
      );
    });

    it('rejects target gateway file URL with non-standard port', () => {
      const targetWithPort = `https://gateway.pinata.cloud:8545/files/${validCidV1}`;
      expect(() => validateRequestedGatewayUrl(targetWithPort, 'gateway.pinata.cloud', validCidV1)).toThrow(
        'unsupported port "8545"'
      );
    });

    it('rejects target gateway file URL with embedded user credentials', () => {
      const targetWithUser = `https://admin:secret@gateway.pinata.cloud/files/${validCidV1}`;
      expect(() => validateRequestedGatewayUrl(targetWithUser, 'gateway.pinata.cloud', validCidV1)).toThrow(
        'embedded user credentials'
      );
    });

    it('validates returned signed URL with legitimate documented dedicated Pinata gateway host', () => {
      const legitimateSignedUrl = `https://blush-fast-impala-660.mypinata.cloud/files/${validCidV1}?X-Algorithm=PINATA1&X-Date=1724875300&X-Expires=30&X-Method=GET&X-Signature=sig123`;
      const parsed = validateSignedGatewayUrl(legitimateSignedUrl, validCidV1, 'gateway.pinata.cloud');
      expect(parsed.hostname).toBe('blush-fast-impala-660.mypinata.cloud');
      expect(parsed.protocol).toBe('https:');
    });

    it('rejects signed URL with missing query signature parameters', () => {
      const urlWithoutSig = `https://gateway.pinata.cloud/files/${validCidV1}`;
      expect(() => validateSignedGatewayUrl(urlWithoutSig, validCidV1, 'gateway.pinata.cloud')).toThrow(
        'missing required signature query parameters'
      );
    });

    it('rejects signed URL with mismatched path or traversal attempt', () => {
      const urlWrongPath = `https://gateway.pinata.cloud/admin/records?X-Signature=123`;
      expect(() => validateSignedGatewayUrl(urlWrongPath, validCidV1, 'gateway.pinata.cloud')).toThrow(
        'does not match expected /files/{cid}'
      );
    });

    it('rejects signed URL with non-standard port (:8080)', () => {
      const urlWithPort = `https://gateway.pinata.cloud:8080/files/${validCidV1}?X-Signature=123`;
      expect(() => validateSignedGatewayUrl(urlWithPort, validCidV1, 'gateway.pinata.cloud')).toThrow(
        'unsupported port "8080"'
      );
    });

    it('rejects signed URL with embedded credentials', () => {
      const urlWithAuth = `https://user:pass@gateway.pinata.cloud/files/${validCidV1}?X-Signature=123`;
      expect(() => validateSignedGatewayUrl(urlWithAuth, validCidV1, 'gateway.pinata.cloud')).toThrow(
        'embedded user credentials'
      );
    });

    it('rejects signed URL pointing to arbitrary external or attacker-controlled hosts', () => {
      const maliciousUrl = `https://attacker-external-host.com/files/${validCidV1}?X-Signature=123`;
      expect(() => validateSignedGatewayUrl(maliciousUrl, validCidV1, 'gateway.pinata.cloud')).toThrow(
        'is not an approved Pinata gateway'
      );
    });
  });

  describe('4. Pinata v3 Files API Upload & Response Schema', () => {
    it('uploads to v3 endpoint and extracts CID from response.data.data.cid', async () => {
      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: {
          data: {
            id: mockFileId,
            name: 'abeha-envelope.json',
            cid: validCidV1,
            size: 1234,
            mime_type: 'application/json',
          },
        },
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'private' });
      const result = await adapter.uploadEnvelope(sampleEnvelope);

      expect(result.cid).toBe(validCidV1);
      expect(result.provider).toBe('pinata');
      expect(result.isMock).toBe(false);
      expect(result.network).toBe('private');
      expect(result.fileId).toBe(mockFileId);

      expect(axiosPostSpy).toHaveBeenCalledTimes(1);
      const [url] = axiosPostSpy.mock.calls[0];
      expect(url).toBe('https://uploads.pinata.cloud/v3/files');
    });

    it('verifies v3 multipart request fields and absence of PHI/identifiers', async () => {
      let capturedFormData: any = null;
      jest.spyOn(axios, 'post').mockImplementationOnce(async (_url, data) => {
        capturedFormData = data;
        return {
          status: 200,
          data: { data: { id: mockFileId, cid: validCidV1 } },
        };
      });

      const adapter = new PinataStorageAdapter({ network: 'private' });
      await adapter.uploadEnvelope(sampleEnvelope);

      const rawPayload = await new Promise<string>((resolve) => {
        const chunks: string[] = [];
        capturedFormData.on('data', (chunk: any) => chunks.push(String(chunk)));
        capturedFormData.on('end', () => resolve(chunks.join('')));
        capturedFormData.resume();
      });

      expect(rawPayload).toContain('name="network"\r\n\r\nprivate');
      expect(rawPayload).toContain('name="name"\r\n\r\nabeha-envelope.json');
      expect(rawPayload).not.toContain(sentinelPlaintext);
      expect(rawPayload).not.toContain(sentinelRecordId);
      expect(rawPayload).not.toContain(sentinelPatientId);
      expect(rawPayload).not.toContain(sentinelFileName);
    });
  });

  describe('5. Private Retrieval Flow with SSRF Prevention & Decryption', () => {
    it('requests signed download link and fetches private file server-side', async () => {
      const opaque = toOpaqueEnvelope(sampleEnvelope);
      const mockSignedUrl = `https://gateway.pinata.cloud/files/${validCidV1}?X-Algorithm=PINATA1&X-Date=1724875300&X-Expires=30&X-Method=GET&X-Signature=sig123`;

      // Mock Step 1: POST /files/private/download_link
      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: { data: mockSignedUrl },
      } as any);

      // Mock Step 2: GET signedUrl
      const axiosGetSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({
        status: 200,
        data: opaque,
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'private' });
      const retrieved = await adapter.retrieveEnvelope(validCidV1);

      expect(retrieved).not.toBeNull();
      expect(retrieved?.magic).toBe(ENVELOPE_MAGIC);

      expect(axiosPostSpy).toHaveBeenCalledTimes(1);
      const [linkUrl, linkBody] = axiosPostSpy.mock.calls[0] as [string, any, any?];
      expect(linkUrl).toBe('https://api.pinata.cloud/v3/files/private/download_link');
      expect(linkBody.url).toBe(`https://gateway.pinata.cloud/files/${validCidV1}`);

      expect(axiosGetSpy).toHaveBeenCalledTimes(1);
      const [fetchUrl, fetchConfig] = axiosGetSpy.mock.calls[0];
      expect(fetchUrl).toBe(mockSignedUrl);
      expect(fetchConfig?.maxRedirects).toBe(0);

      const decrypted = decryptMedicalDocument(retrieved!, {
        expectedRecordId: sentinelRecordId,
        expectedPatientId: sentinelPatientId,
        expectedFileName: sentinelFileName,
        expectedMimeType: sentinelMime,
        expectedSizeBytes: Buffer.from(sentinelPlaintext, 'utf8').length,
        masterKey: testMasterKey,
      });
      expect(decrypted.toString('utf8')).toBe(sentinelPlaintext);
    });

    it('rejects signed download link pointing to unexpected malicious host', async () => {
      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: { data: `https://attacker-controlled.com/files/${validCidV1}?X-Signature=sig` },
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'private' });
      await expect(adapter.retrieveEnvelope(validCidV1)).rejects.toThrow(
        'is not an approved Pinata gateway'
      );
    });

    it('returns null when private download gateway responds with 404', async () => {
      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 200,
        data: { data: `https://gateway.pinata.cloud/files/${validCidV1}?X-Signature=test` },
      } as any);

      jest.spyOn(axios, 'get').mockResolvedValueOnce({
        status: 404,
        data: { error: 'Not found' },
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'private' });
      const result = await adapter.retrieveEnvelope(validCidV1);
      expect(result).toBeNull();
    });
  });

  describe('6. Public Network Retrieval Flow', () => {
    it('retrieves directly from public gateway /ipfs/{cid} without download link API call', async () => {
      const axiosPostSpy = jest.spyOn(axios, 'post');
      const axiosGetSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({
        status: 200,
        data: toOpaqueEnvelope(sampleEnvelope),
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'public' });
      const retrieved = await adapter.retrieveEnvelope(validCidV1);

      expect(retrieved).not.toBeNull();
      expect(axiosPostSpy).not.toHaveBeenCalled();
      expect(axiosGetSpy).toHaveBeenCalledTimes(1);
      const [url] = axiosGetSpy.mock.calls[0];
      expect(url).toBe(`https://gateway.pinata.cloud/ipfs/${validCidV1}`);
    });
  });

  describe('7. Cryptographic Tampering & Legacy Envelope Compatibility', () => {
    it('fails closed when wrong recordId is supplied (cross-record swap rejection)', () => {
      const opaque = toOpaqueEnvelope(sampleEnvelope);

      expect(() =>
        decryptMedicalDocument(opaque as EncryptedDocumentEnvelope, {
          expectedRecordId: '99999999-9999-4999-a999-999999999999',
          expectedPatientId: sentinelPatientId,
          expectedFileName: sentinelFileName,
          expectedMimeType: sentinelMime,
          masterKey: testMasterKey,
        })
      ).toThrow('Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch');
    });

    it('fails closed when wrong patientId is supplied (cross-patient swap rejection)', () => {
      const opaque = toOpaqueEnvelope(sampleEnvelope);

      expect(() =>
        decryptMedicalDocument(opaque as EncryptedDocumentEnvelope, {
          expectedRecordId: sentinelRecordId,
          expectedPatientId: '88888888-8888-4888-a888-888888888888',
          expectedFileName: sentinelFileName,
          expectedMimeType: sentinelMime,
          masterKey: testMasterKey,
        })
      ).toThrow('Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch');
    });

    it('validates and decrypts legacy envelopes containing metadata fields', async () => {
      jest.spyOn(axios, 'get').mockResolvedValueOnce({
        status: 200,
        data: sampleEnvelope,
      } as any);

      const adapter = new PinataStorageAdapter({ network: 'public' });
      const retrieved = await adapter.retrieveEnvelope(validCidV1);
      expect(retrieved?.recordId).toBe(sentinelRecordId);

      const decrypted = decryptMedicalDocument(retrieved!, {
        expectedRecordId: sentinelRecordId,
        expectedPatientId: sentinelPatientId,
        masterKey: testMasterKey,
      });
      expect(decrypted.toString('utf8')).toBe(sentinelPlaintext);
    });
  });

  describe('8. Error Sanitization & Secret Leakage Prevention', () => {
    it('ensures error messages never leak JWT tokens, signatures, or encryption keys', async () => {
      jest.spyOn(axios, 'post').mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 401,
          data: { error: `Invalid token ${dummyJwt} for url https://gateway.pinata.cloud/files/${validCidV1}?X-Signature=secretSig123` },
        },
      });

      const adapter = new PinataStorageAdapter({ network: 'private' });
      try {
        await adapter.retrieveEnvelope(validCidV1);
        expect(true).toBe(false);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        expect(msg).not.toContain(dummyJwt);
        expect(msg).not.toContain('secretSig123');
        expect(msg).not.toContain(testMasterKey.toString('hex'));
      }
    });

    it('handles request timeouts cleanly', async () => {
      jest.spyOn(axios, 'post').mockRejectedValueOnce({
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout of 30000ms exceeded',
      });

      const adapter = new PinataStorageAdapter({ network: 'private' });
      await expect(adapter.retrieveEnvelope(validCidV1)).rejects.toThrow(
        'Request timed out'
      );
    });
  });

  describe('9. Upload Size Limits & CID Validation', () => {
    it('rejects envelopes declared larger than MAX_FILE_SIZE_BYTES (25 MB)', async () => {
      const oversizedEnvelope = {
        ...sampleEnvelope,
        originalSizeBytes: MAX_FILE_SIZE_BYTES + 1024,
      };

      const adapter = new PinataStorageAdapter({ network: 'private' });
      await expect(adapter.uploadEnvelope(oversizedEnvelope)).rejects.toThrow('exceeds limit');
    });

    it('rejects path traversal and invalid IPFS CIDs before making any request', async () => {
      const axiosPostSpy = jest.spyOn(axios, 'post');
      const axiosGetSpy = jest.spyOn(axios, 'get');
      const adapter = new PinataStorageAdapter({ network: 'private' });

      await expect(adapter.retrieveEnvelope('../../../etc/passwd')).rejects.toThrow('Invalid IPFS CID format');
      await expect(adapter.retrieveEnvelope('invalid-cid!@#$%^&*()')).rejects.toThrow('Invalid IPFS CID format');
      await expect(adapter.retrieveEnvelope('')).rejects.toThrow('Invalid IPFS CID format');

      expect(axiosPostSpy).not.toHaveBeenCalled();
      expect(axiosGetSpy).not.toHaveBeenCalled();
    });

    it('correctly validates CIDv0 and CIDv1 format regex', () => {
      expect(isValidIpfsCid(validCidV0)).toBe(true);
      expect(isValidIpfsCid(validCidV1)).toBe(true);
      expect(isValidIpfsCid('bafybeimocklabreport00000000000000000000000000000000000000000')).toBe(true);
      expect(isValidIpfsCid('QmShort')).toBe(false);
      expect(isValidIpfsCid('QmHas/SlashInTheMiddle0000000000000000000000000')).toBe(false);
      expect(isValidIpfsCid(null)).toBe(false);
      expect(isValidIpfsCid(undefined)).toBe(false);
    });

    it('sanitizes and validates gateway hostname format', () => {
      expect(sanitizeGatewayHost('https://my-gateway.mypinata.cloud/')).toBe('my-gateway.mypinata.cloud');
      expect(sanitizeGatewayHost('custom.pinata.gateway')).toBe('custom.pinata.gateway');
      expect(sanitizeGatewayHost('')).toBe(DEFAULT_PINATA_GATEWAY);
      expect(() => sanitizeGatewayHost('invalid host with spaces')).toThrow('Invalid gateway hostname');
    });
  });
});
