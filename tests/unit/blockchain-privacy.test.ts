import { describe, it, expect, afterEach } from '@jest/globals';
import {
  generateOpaqueHash,
  generateSubjectHash,
  generateActorHash,
  generateScopeHash,
  generateReasonHash,
  generateConsentGrantedEventId,
  generateConsentRejectedEventId,
  generateConsentRevokedEventId,
  isValidBytes32,
} from '@/services/blockchain/privacy';

describe('Blockchain Privacy & HMAC Identifier Generator', () => {
  const validSecret = 'test-super-secret-hmac-key-minimum-32-chars-long!';

  describe('Validation & Invariants', () => {
    it('should throw if secret is less than 32 characters', () => {
      expect(() => generateOpaqueHash('short-key', 'subject:', 'pat-123')).toThrow(
        /HMAC secret must be at least 32 characters/
      );
    });

    it('should throw if domain does not end with a colon', () => {
      expect(() => generateOpaqueHash(validSecret, 'invalid_domain', 'pat-123')).toThrow(
        /Domain separator must be non-empty and end with a colon/
      );
    });

    it('should throw if identifier is empty or whitespace', () => {
      expect(() => generateOpaqueHash(validSecret, 'subject:', '   ')).toThrow(
        /Identifier for domain subject: cannot be empty/
      );
    });

    it('should produce a valid 0x-prefixed 32-byte hex string (66 chars)', () => {
      const hash = generateSubjectHash(validSecret, 'patient-uuid-123');
      expect(isValidBytes32(hash)).toBe(true);
      expect(hash).toMatch(/^0x[a-f0-9]{64}$/);
    });
  });

  describe('Deterministic Identity Hashing', () => {
    it('should produce identical hashes for the same identifier and domain', () => {
      const h1 = generateSubjectHash(validSecret, 'patient-42');
      const h2 = generateSubjectHash(validSecret, 'patient-42');
      expect(h1).toBe(h2);
    });

    it('should produce distinct hashes for different domains with the same ID', () => {
      const subjectHash = generateSubjectHash(validSecret, 'user-common-id');
      const actorHash = generateActorHash(validSecret, 'user-common-id');
      expect(subjectHash).not.toBe(actorHash);
    });

    it('should produce distinct hashes for different secrets', () => {
      const s1 = 'secret-one-at-least-thirty-two-chars-long!';
      const s2 = 'secret-two-at-least-thirty-two-chars-long!';
      const h1 = generateSubjectHash(s1, 'patient-1');
      const h2 = generateSubjectHash(s2, 'patient-1');
      expect(h1).not.toBe(h2);
    });
  });

  describe('Logical Event IDs for Consent Lifecycle', () => {
    it('should produce stable deterministic event ID for consent grant', () => {
      const requestId = 'req-c49f8b47-4f76-4d51-8745-93df9e6d0a7a';
      const eventId1 = generateConsentGrantedEventId(validSecret, requestId);
      const eventId2 = generateConsentGrantedEventId(validSecret, requestId);

      expect(eventId1).toBe(eventId2);
      expect(isValidBytes32(eventId1)).toBe(true);
    });

    it('should produce distinct event IDs for grant vs reject vs revoke on the same ID', () => {
      const id = 'same-underlying-uuid-1234';
      const grantId = generateConsentGrantedEventId(validSecret, id);
      const rejectId = generateConsentRejectedEventId(validSecret, id);
      const revokeId = generateConsentRevokedEventId(validSecret, id);

      expect(grantId).not.toBe(rejectId);
      expect(grantId).not.toBe(revokeId);
      expect(rejectId).not.toBe(revokeId);
    });

    it('should correctly encode scope and reason hashes', () => {
      const scopeHash = generateScopeHash(validSecret, 'record-999', 'download');
      const reasonHash = generateReasonHash(validSecret, 'Emergency trauma intake check');

      expect(isValidBytes32(scopeHash)).toBe(true);
      expect(isValidBytes32(reasonHash)).toBe(true);
    });

    it('never contains plaintext patient identifiers in opaque hash output', () => {
      const rawPatientId = 'patient-john-doe-abha-99-9999-9999';
      const hash = generateSubjectHash(validSecret, rawPatientId);

      expect(hash).not.toContain('john');
      expect(hash).not.toContain('doe');
      expect(hash).not.toContain('abha');
      expect(hash).not.toContain('9999');
    });
  });

  describe('getBlockchainHmacSecret Security & Entropy Rules', () => {
    const originalHmac = process.env.BLOCKCHAIN_HMAC_SECRET;
    const originalAes = process.env.AES_SECRET_KEY;

    afterEach(() => {
      process.env.BLOCKCHAIN_HMAC_SECRET = originalHmac;
      process.env.AES_SECRET_KEY = originalAes;
    });

    it('throws if BLOCKCHAIN_HMAC_SECRET is missing', () => {
      delete process.env.BLOCKCHAIN_HMAC_SECRET;
      delete process.env.AES_SECRET_KEY;
      expect(() => {
        const { getBlockchainHmacSecret } = require('@/services/blockchain/privacy');
        getBlockchainHmacSecret();
      }).toThrow(/Missing BLOCKCHAIN_HMAC_SECRET/);
    });

    it('strictly forbids fallback to AES_SECRET_KEY when BLOCKCHAIN_HMAC_SECRET is missing', () => {
      delete process.env.BLOCKCHAIN_HMAC_SECRET;
      process.env.AES_SECRET_KEY = 'valid-aes-key-with-more-than-thirty-two-chars-long!';

      expect(() => {
        const { getBlockchainHmacSecret } = require('@/services/blockchain/privacy');
        getBlockchainHmacSecret();
      }).toThrow(/Missing BLOCKCHAIN_HMAC_SECRET/);
    });

    it('throws if BLOCKCHAIN_HMAC_SECRET is shorter than 32 characters', () => {
      process.env.BLOCKCHAIN_HMAC_SECRET = 'too-short-hmac-key';
      const { getBlockchainHmacSecret } = require('@/services/blockchain/privacy');
      expect(() => getBlockchainHmacSecret()).toThrow(/at least 32 characters/);
    });

    it('throws if BLOCKCHAIN_HMAC_SECRET has trivial/insufficient entropy', () => {
      process.env.BLOCKCHAIN_HMAC_SECRET = '00000000000000000000000000000000'; // 32 chars, 1 unique char
      const { getBlockchainHmacSecret } = require('@/services/blockchain/privacy');
      expect(() => getBlockchainHmacSecret()).toThrow(/Insufficient character entropy/);
    });

    it('returns trimmed secret when valid with sufficient entropy', () => {
      process.env.BLOCKCHAIN_HMAC_SECRET = '  test-secret-with-high-entropy-and-thirty-two-chars!  ';
      const { getBlockchainHmacSecret } = require('@/services/blockchain/privacy');
      const resolved = getBlockchainHmacSecret();
      expect(resolved).toBe('test-secret-with-high-entropy-and-thirty-two-chars!');
    });
  });

  describe('Actor Hash Semantics', () => {
    it('produces distinct actor hashes for acting patient vs requesting doctor', () => {
      const patientUserId = 'auth-patient-uuid-1111';
      const doctorUserId = 'requesting-doctor-uuid-2222';

      const patientActorHash = generateActorHash(validSecret, patientUserId);
      const doctorActorHash = generateActorHash(validSecret, doctorUserId);

      expect(patientActorHash).not.toBe(doctorActorHash);
      expect(isValidBytes32(patientActorHash)).toBe(true);
      expect(isValidBytes32(doctorActorHash)).toBe(true);
    });
  });
});
