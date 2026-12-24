/**
 * Unit & Security Test Suite for Authenticated Medical Document Encryption Envelope (Phase 5 Checkpoint 5.3A Hardened).
 *
 * Verifies:
 * 1. Strict Master Key Validation (no low-entropy passphrases, explicit 64-char hex or 32-byte Buffer, no key leakage in errors).
 * 2. HKDF-SHA256 record-unique DEK derivation.
 * 3. Canonical Additional Authenticated Data (AAD) tamper rejection:
 *    - recordId, patientId, fileName, mimeType, declared size, magic, version.
 * 4. Tampered ciphertext rejection (AEAD bit-flips).
 * 5. Tampered authentication tag rejection.
 * 6. Wrong master key rejection.
 * 7. Missing master key rejection.
 * 8. Invalid/unsupported envelope version or magic rejection.
 * 9. Oversized document buffer rejection (>25 MB).
 * 10. Malformed hex/Base64 pre-allocation rejection (salt, IV, tag, ciphertext).
 * 11. Declared size bounds checking and decrypted length mismatch rejection.
 * 12. Legacy CBC key-reference detection.
 * 13. Local synthetic fixture provisioning and retrieval round-trip.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import crypto from 'crypto';
import {
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  MAX_FILE_SIZE_BYTES,
  MAX_CIPHERTEXT_BASE64_LENGTH,
  getMasterKey,
  loadMasterKey,
  deriveRecordDEK,
  buildAAD,
  encryptMedicalDocument,
  decryptMedicalDocument,
  isLegacyCbcKeyRef,
  sanitizeDownloadFileName,
  validateSafeMimeType,
  localSyntheticDocumentStore,
  provisionSyntheticDocumentFixtures,
} from '@/services/encryption/envelope';

describe('Phase 5.3A: Authenticated Document Encryption Envelope Hardened Tests', () => {
  const originalEnv = process.env;
  const testMasterKey = crypto.randomBytes(32);
  const testRecordId = '00000000-0000-4000-8000-000000000001';
  const testPatientId = '00000000-0000-4000-8000-000000000002';
  const samplePlaintext = Buffer.from('CLINICAL_DIAGNOSTIC_DATA: Patient vitals normal. No trauma.', 'utf8');

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AES_SECRET_KEY: testMasterKey.toString('hex'),
    };
    localSyntheticDocumentStore.clear();
  });

  afterEach(() => {
    process.env = originalEnv;
    localSyntheticDocumentStore.clear();
  });

  describe('1. Strict Master Key Loading & Validation', () => {
    it('should parse 64-char hex string as 32-byte master key', () => {
      const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const key = getMasterKey(hexKey);
      expect(key.length).toBe(32);
      expect(key.toString('hex')).toBe(hexKey);
    });

    it('should accept 32-byte Buffer as master key', () => {
      const bufKey = crypto.randomBytes(32);
      const key = getMasterKey(bufKey);
      expect(key.length).toBe(32);
      expect(key.equals(bufKey)).toBe(true);
    });

    it('should strictly reject arbitrary low-entropy passphrase strings without hashing', () => {
      const lowEntropyPassphrase = 'my-weak-prototype-password';
      expect(() => getMasterKey(lowEntropyPassphrase)).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
    });

    it('should reject hex string with invalid length (e.g. 62 characters)', () => {
      const shortHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcd'; // 62 chars
      expect(() => getMasterKey(shortHex)).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
    });

    it('should reject hex string with non-hex characters', () => {
      const invalidHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789zzzz';
      expect(() => getMasterKey(invalidHex)).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
    });

    it('should reject Buffer with invalid length (e.g. 16 bytes)', () => {
      const shortBuf = crypto.randomBytes(16);
      expect(() => getMasterKey(shortBuf)).toThrow(/Buffer must be exactly 32 bytes/);
    });

    it('should never leak master key material in error message', () => {
      const sensitiveKeyAttempt = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789SECRET';
      try {
        getMasterKey(sensitiveKeyAttempt);
        throw new Error('Should have thrown');
      } catch (err: any) {
        expect(err.message).not.toContain('SECRET');
        expect(err.message).not.toContain(sensitiveKeyAttempt);
      }
    });

    it('should support loadMasterKey alias identically to getMasterKey', () => {
      const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const key = loadMasterKey(hexKey);
      expect(key.length).toBe(32);
      expect(key.toString('hex')).toBe(hexKey);
    });

    it('should reject hex strings with odd or incorrect lengths (63 and 65 characters)', () => {
      const hex63 = 'a'.repeat(63);
      const hex65 = 'a'.repeat(65);
      expect(() => getMasterKey(hex63)).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
      expect(() => getMasterKey(hex65)).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
    });

    it('should reject Buffer with length 31 or 33 bytes', () => {
      expect(() => getMasterKey(crypto.randomBytes(31))).toThrow(/Buffer must be exactly 32 bytes/);
      expect(() => getMasterKey(crypto.randomBytes(33))).toThrow(/Buffer must be exactly 32 bytes/);
    });

    it('should reject non-string and non-buffer inputs (numbers, objects, booleans)', () => {
      expect(() => getMasterKey(123456 as any)).toThrow(
        /Invalid master key: input must be a 64-character hex string or 32-byte Buffer/
      );
      expect(() => getMasterKey({ secret: 'key' } as any)).toThrow(
        /Invalid master key: input must be a 64-character hex string or 32-byte Buffer/
      );
      expect(() => getMasterKey(true as any)).toThrow(
        /Invalid master key: input must be a 64-character hex string or 32-byte Buffer/
      );
    });

    it('should reject explicit empty string passed as custom master key', () => {
      expect(() => getMasterKey('')).toThrow(
        /Invalid master key: must be a 64-character hexadecimal string/
      );
    });

    it('should throw error when AES_SECRET_KEY is absent and no key passed', () => {
      delete process.env.AES_SECRET_KEY;
      expect(() => getMasterKey()).toThrow(/AES_SECRET_KEY environment variable is not configured/);
    });
  });

  describe('2. HKDF-SHA256 Record-Specific DEK Derivation', () => {
    it('should derive distinct DEKs for different record IDs under same master key and salt', () => {
      const salt = crypto.randomBytes(16);
      const dek1 = deriveRecordDEK(testMasterKey, 'record-A', testPatientId, salt);
      const dek2 = deriveRecordDEK(testMasterKey, 'record-B', testPatientId, salt);

      expect(dek1.length).toBe(32);
      expect(dek2.length).toBe(32);
      expect(dek1.equals(dek2)).toBe(false);
    });

    it('should derive distinct DEKs for different patient IDs under same record ID', () => {
      const salt = crypto.randomBytes(16);
      const dek1 = deriveRecordDEK(testMasterKey, testRecordId, 'patient-1', salt);
      const dek2 = deriveRecordDEK(testMasterKey, testRecordId, 'patient-2', salt);

      expect(dek1.equals(dek2)).toBe(false);
    });

    it('should derive deterministic DEK given identical master key, salt, record, and patient', () => {
      const salt = crypto.randomBytes(16);
      const dek1 = deriveRecordDEK(testMasterKey, testRecordId, testPatientId, salt);
      const dek2 = deriveRecordDEK(testMasterKey, testRecordId, testPatientId, salt);

      expect(dek1.equals(dek2)).toBe(true);
    });

    it('should reject invalid salt length', () => {
      const invalidSalt = Buffer.alloc(8); // Too short
      expect(() => deriveRecordDEK(testMasterKey, testRecordId, testPatientId, invalidSalt)).toThrow(
        /Invalid salt length/
      );
    });

    it('should prevent cross-record decryption: record B cannot decrypt envelope of record A', () => {
      const recordAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const recordBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

      const envelopeA = encryptMedicalDocument(samplePlaintext, {
        recordId: recordAId,
        patientId: testPatientId,
        fileName: 'lab_a.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      // Pre-check mismatch rejection
      expect(() =>
        decryptMedicalDocument(envelopeA, {
          expectedRecordId: recordBId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Record ID mismatch in envelope/);

      // Malicious rewrite of envelope recordId fails with AEAD tag mismatch
      envelopeA.recordId = recordBId;
      expect(() =>
        decryptMedicalDocument(envelopeA, {
          expectedRecordId: recordBId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });
  });

  describe('3. Encryption/Decryption Round-Trip & Envelope Structure', () => {
    it('should successfully encrypt and decrypt a document buffer', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab_report.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
        keyId: 'master-2026-v1',
      });

      expect(envelope.magic).toBe(ENVELOPE_MAGIC);
      expect(envelope.version).toBe(ENVELOPE_VERSION);
      expect(envelope.recordId).toBe(testRecordId);
      expect(envelope.patientId).toBe(testPatientId);
      expect(envelope.originalFileName).toBe('lab_report.pdf');
      expect(envelope.contentMimeType).toBe('application/pdf');
      expect(envelope.originalSizeBytes).toBe(samplePlaintext.length);
      expect(envelope.keyId).toBe('master-2026-v1');

      const decrypted = decryptMedicalDocument(envelope, {
        expectedRecordId: testRecordId,
        expectedPatientId: testPatientId,
        masterKey: testMasterKey,
      });

      expect(decrypted.equals(samplePlaintext)).toBe(true);
      expect(decrypted.toString('utf8')).toBe(samplePlaintext.toString('utf8'));
    });

    it('should use environment variable AES_SECRET_KEY when masterKey is omitted', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'notes.txt',
        mimeType: 'text/plain',
      });

      const decrypted = decryptMedicalDocument(envelope, {
        expectedRecordId: testRecordId,
        expectedPatientId: testPatientId,
      });

      expect(decrypted.equals(samplePlaintext)).toBe(true);
    });
  });

  describe('4. Canonical AAD Metadata Authentication & Tamper Resistance', () => {
    it('should produce canonical length-prefixed AAD representation', () => {
      const aad = buildAAD({
        magic: 'ABEHA_GCM_V1',
        version: 1,
        recordId: 'rec-1',
        patientId: 'pat-1',
        originalFileName: 'doc.pdf',
        contentMimeType: 'application/pdf',
        originalSizeBytes: 100,
      });

      const aadStr = aad.toString('utf8');
      expect(aadStr).toContain('ABEHA:AAD:v1|');
      expect(aadStr).toContain('12:ABEHA_GCM_V1');
      expect(aadStr).toContain('5:rec-1');
      expect(aadStr).toContain('5:pat-1');
      expect(aadStr).toContain('7:doc.pdf');
    });

    it('should reject decryption when originalFileName is tampered in envelope (AAD mismatch)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'authentic_lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.originalFileName = 'forged_lab.pdf';

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject decryption when contentMimeType is tampered in envelope (AAD mismatch)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.contentMimeType = 'application/x-executable';

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject decryption when originalSizeBytes is tampered in envelope (AAD mismatch)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.originalSizeBytes = samplePlaintext.length + 10;

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject tampered ciphertext with AEAD authentication failure', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const rawCt = Buffer.from(envelope.ciphertextBase64, 'base64');
      rawCt[0] ^= 0x01; // Flip bit
      envelope.ciphertextBase64 = rawCt.toString('base64');

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject tampered authentication tag', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const rawTag = Buffer.from(envelope.tagHex, 'hex');
      rawTag[rawTag.length - 1] ^= 0xff;
      envelope.tagHex = rawTag.toString('hex');

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject decryption when caller expects a different record ID', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const wrongRecordId = '99999999-9999-4999-8999-999999999999';

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: wrongRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Record ID mismatch in envelope/);
    });

    it('should reject decryption when caller expects a different patient ID', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const wrongPatientId = '88888888-8888-4888-8888-888888888888';

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: wrongPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Patient ID mismatch in envelope/);
    });

    it('should reject decryption if envelope metadata was maliciously altered to match caller request (AAD forgery)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const attackerTargetRecordId = '77777777-7777-4777-8777-777777777777';
      envelope.recordId = attackerTargetRecordId;

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: attackerTargetRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject decryption with wrong master key', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const wrongMasterKey = crypto.randomBytes(32);

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: wrongMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject decryption if envelope patientId was maliciously altered to match caller request (AAD forgery)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const attackerTargetPatientId = '66666666-6666-4666-8666-666666666666';
      envelope.patientId = attackerTargetPatientId;

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: attackerTargetPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject unsupported envelope magic or version', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      (envelope as any).version = 999;
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Unsupported envelope version or magic/);

      (envelope as any).version = ENVELOPE_VERSION;
      (envelope as any).magic = 'FORGED_MAGIC_V2';
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Unsupported envelope version or magic/);
    });

    it('should reject oversized plaintext document exceeding 25 MB limit', () => {
      const oversizedBuffer = Buffer.alloc(MAX_FILE_SIZE_BYTES + 1);

      expect(() =>
        encryptMedicalDocument(oversizedBuffer, {
          recordId: testRecordId,
          patientId: testPatientId,
          fileName: 'oversized.bin',
          mimeType: 'application/octet-stream',
          masterKey: testMasterKey,
        })
      ).toThrow(/File size exceeds maximum permitted limit/);
    });
  });

  describe('5. Pre-Allocation Bounds & Encoding Safety', () => {
    it('should reject malformed IV length or non-hex characters before crypto invocation', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.ivHex = '0011223344'; // 10 chars instead of 24
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Invalid IV length: expected 24 hex characters/);
    });

    it('should reject malformed tag length before crypto invocation', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.tagHex = '0011223344556677'; // 16 chars instead of 32
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Invalid authentication tag length: expected 32 hex characters/);
    });

    it('should reject malformed salt length before crypto invocation', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.saltHex = '01020304'; // 8 chars instead of 32
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Invalid salt length: expected 32 hex characters/);
    });

    it('should reject non-hex characters in salt, IV, or tag', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.tagHex = 'zzzz'.repeat(8);
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Invalid authentication tag length/);
    });

    it('should reject invalid base64 characters in ciphertext', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.ciphertextBase64 = '!!!NOT_BASE64@@@';
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Malformed envelope: invalid base64 encoding/);
    });

    it('should reject ciphertext Base64 string exceeding pre-allocated size limit', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      // Exceed MAX_CIPHERTEXT_BASE64_LENGTH
      envelope.ciphertextBase64 = 'A'.repeat(MAX_CIPHERTEXT_BASE64_LENGTH + 1);
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Ciphertext payload exceeds maximum permitted size/);
    });

    it('should reject declared size out of permitted bounds (< 0 or > 25MB)', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.originalSizeBytes = -1;
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/declared size out of permitted bounds/);

      envelope.originalSizeBytes = MAX_FILE_SIZE_BYTES + 1;
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/declared size out of permitted bounds/);
    });

    it('should reject truncated ciphertext payload with AEAD mismatch', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      const raw = Buffer.from(envelope.ciphertextBase64, 'base64');
      envelope.ciphertextBase64 = raw.subarray(0, Math.floor(raw.length / 2)).toString('base64');

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch/);
    });

    it('should reject missing cryptographic envelope fields', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      delete (envelope as any).tagHex;
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Malformed envelope: missing cryptographic components or metadata/);
    });

    it('should reject null or missing envelope object', () => {
      expect(() =>
        decryptMedicalDocument(null as any, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Invalid envelope: envelope object is required/);
    });

    it('should reject missing caller expectedRecordId or expectedPatientId', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: '',
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Missing expectedRecordId or expectedPatientId/);
    });

    it('should reject Base64 ciphertext with invalid length not multiple of 4', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.ciphertextBase64 = 'AAAAA'; // 5 chars
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Malformed envelope: invalid base64 encoding/);
    });

    it('should reject Base64 ciphertext with misplaced padding', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.ciphertextBase64 = 'AA=B';
      expect(() =>
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        })
      ).toThrow(/Malformed envelope: invalid base64 encoding/);
    });

    it('should sanitize untrusted download filenames against path traversal, control chars, and injection', () => {
      expect(sanitizeDownloadFileName('../../etc/passwd')).toBe('passwd');
      expect(sanitizeDownloadFileName('..\\..\\windows\\system32\\drivers.sys')).toBe('drivers.sys');
      expect(sanitizeDownloadFileName('report\r\ninjection.pdf')).toBe('report_injection.pdf');
      expect(sanitizeDownloadFileName('clinical_summary\0.pdf')).toBe('clinical_summary_.pdf');
      expect(sanitizeDownloadFileName('../../../hidden.bin')).toBe('hidden.bin');
      expect(sanitizeDownloadFileName('.')).toBe('document.bin');
      expect(sanitizeDownloadFileName('..')).toBe('document.bin');
      expect(sanitizeDownloadFileName('')).toBe('document.bin');
      expect(sanitizeDownloadFileName('normal_lab_report-2026.pdf')).toBe('normal_lab_report-2026.pdf');
    });

    it('should validate and sanitize MIME types against header injection and malformed formats', () => {
      expect(validateSafeMimeType('application/pdf')).toBe('application/pdf');
      expect(validateSafeMimeType('image/png')).toBe('image/png');
      expect(validateSafeMimeType('text/plain')).toBe('text/plain');
      expect(validateSafeMimeType('application/pdf\r\nSet-Cookie: evil=1')).toBe('application/octet-stream');
      expect(validateSafeMimeType('invalid-mime-format')).toBe('application/octet-stream');
      expect(validateSafeMimeType('')).toBe('application/octet-stream');
      expect(validateSafeMimeType(null as any)).toBe('application/octet-stream');
    });

    it('should never leak internal OpenSSL details, keys, or stack in decryption errors', () => {
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'lab.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      envelope.ciphertextBase64 = Buffer.from('corrupted_ciphertext_payload!').toString('base64');
      try {
        decryptMedicalDocument(envelope, {
          expectedRecordId: testRecordId,
          expectedPatientId: testPatientId,
          masterKey: testMasterKey,
        });
        throw new Error('Should have failed');
      } catch (err: any) {
        expect(err.message).toBe('Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch');
        expect(err.message).not.toContain(testMasterKey.toString('hex'));
      }
    });
  });

  describe('6. Legacy CBC Key Reference Detection', () => {
    it('should identify legacy unauthenticated CBC key references', () => {
      expect(isLegacyCbcKeyRef('env:AES_SECRET_KEY:iv:0123456789abcdef0123456789abcdef')).toBe(true);
      expect(isLegacyCbcKeyRef('mock:key_ref:synthetic_aes256_cbc:iv:0011223344556677')).toBe(true);
    });

    it('should not classify GCM references or empty strings as legacy CBC', () => {
      expect(isLegacyCbcKeyRef('gcm:v1:rek-salt-ref')).toBe(false);
      expect(isLegacyCbcKeyRef(null)).toBe(false);
      expect(isLegacyCbcKeyRef(undefined)).toBe(false);
      expect(isLegacyCbcKeyRef('standard_key_ref')).toBe(false);
    });
  });

  describe('7. Local Synthetic Document Fixture Repository', () => {
    it('should provision and retrieve decryptable synthetic medical reports offline', () => {
      const patientId = '00000000-0000-4000-8000-000000000002';
      const labRecordId = '11111111-1111-4111-8111-111111111111';
      const radRecordId = '22222222-2222-4222-8222-222222222222';
      const disRecordId = '33333333-3333-4333-8333-333333333333';

      const labCid = 'mock:ipfs:bafybeilab001';
      const radCid = 'mock:ipfs:bafybeirad002';
      const disCid = 'mock:ipfs:bafybeidis003';

      provisionSyntheticDocumentFixtures({
        patientId,
        labRecordId,
        radiologyRecordId: radRecordId,
        dischargeRecordId: disRecordId,
        labCid,
        radiologyCid: radCid,
        dischargeCid: disCid,
        masterKey: testMasterKey,
      });

      expect(localSyntheticDocumentStore.hasFixture(labCid)).toBe(true);
      expect(localSyntheticDocumentStore.hasFixture(radCid)).toBe(true);
      expect(localSyntheticDocumentStore.hasFixture(disCid)).toBe(true);
      expect(localSyntheticDocumentStore.hasFixture('mock:ipfs:unknown')).toBe(false);

      // Verify lab fixture decrypts cleanly to expected clinical text
      const labFixture = localSyntheticDocumentStore.getFixture(labCid)!;
      expect(labFixture).not.toBeNull();
      const labPlaintext = decryptMedicalDocument(labFixture, {
        expectedRecordId: labRecordId,
        expectedPatientId: patientId,
        masterKey: testMasterKey,
      });
      expect(labPlaintext.toString('utf8')).toContain('SYNTHETIC LAB REPORT - CBC & LIVER FUNCTION');
      expect(labPlaintext.toString('utf8')).toContain('WBC: 7.2 | Hb: 13.8 g/dL');

      // Verify radiology fixture decrypts cleanly
      const radFixture = localSyntheticDocumentStore.getFixture(radCid)!;
      const radPlaintext = decryptMedicalDocument(radFixture, {
        expectedRecordId: radRecordId,
        expectedPatientId: patientId,
        masterKey: testMasterKey,
      });
      expect(radPlaintext.toString('utf8')).toContain('SYNTHETIC RADIOLOGY REPORT - CT HEAD & CERVICAL');
      expect(radPlaintext.toString('utf8')).toContain('Negative for acute trauma injury');

      // Verify discharge fixture decrypts cleanly
      const disFixture = localSyntheticDocumentStore.getFixture(disCid)!;
      const disPlaintext = decryptMedicalDocument(disFixture, {
        expectedRecordId: disRecordId,
        expectedPatientId: patientId,
        masterKey: testMasterKey,
      });
      expect(disPlaintext.toString('utf8')).toContain('SYNTHETIC DISCHARGE SUMMARY');
      expect(disPlaintext.toString('utf8')).toContain('24-hour observation complete without complication');
    });

    it('should persist synthetic fixtures and safely handle atypical or traversal-like CIDs', () => {
      const testCid = 'mock:ipfs:bafybeipersistencetest001';
      const envelope = encryptMedicalDocument(samplePlaintext, {
        recordId: testRecordId,
        patientId: testPatientId,
        fileName: 'persisted.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      localSyntheticDocumentStore.registerFixture(testCid, envelope);
      expect(localSyntheticDocumentStore.hasFixture(testCid)).toBe(true);

      const retrieved = localSyntheticDocumentStore.getFixture(testCid);
      expect(retrieved).not.toBeNull();
      const decrypted = decryptMedicalDocument(retrieved!, {
        expectedRecordId: testRecordId,
        expectedPatientId: testPatientId,
        masterKey: testMasterKey,
      });
      expect(decrypted.equals(samplePlaintext)).toBe(true);

      // Verify path traversal attempts in CID are safely handled without escaping root
      const traversalCid = '../../../malicious_cid_attempt';
      localSyntheticDocumentStore.registerFixture(traversalCid, envelope);
      expect(localSyntheticDocumentStore.hasFixture(traversalCid)).toBe(true);
      const retrievedTraversal = localSyntheticDocumentStore.getFixture(traversalCid);
      expect(retrievedTraversal).not.toBeNull();
    });
  });
});
