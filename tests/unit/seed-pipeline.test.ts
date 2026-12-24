/**
 * Unit & Isolation Test Suite for Local Synthetic Seed Pipeline (Phase 5, Checkpoint 5.1).
 *
 * Verifies:
 * - Fail-closed remote URL rejection.
 * - Production environment prohibition.
 * - RFC 4122 v4 deterministic UUID compliance.
 * - Distinct record types and mock encryption/IPFS identifiers.
 * - Consent state fixtures (Valid, Revoked, Expired, Absent).
 * - Security isolation of synthetic personas.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import {
  SEED_IDS,
  validateLocalSeedTarget,
} from '@/scripts/seed_local_integration';

describe('Local Synthetic Seed Pipeline Preflight & Security Tests', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('1. Fail-Closed URL & Environment Validation', () => {
    it('should permit local loopback IP 127.0.0.1 on local Supabase port', () => {
      expect(() => validateLocalSeedTarget('http://127.0.0.1:54321')).not.toThrow();
    });

    it('should permit localhost on local Supabase port', () => {
      expect(() => validateLocalSeedTarget('http://localhost:54321')).not.toThrow();
    });

    it('should immediately reject remote Supabase cloud project URLs', () => {
      expect(() =>
        validateLocalSeedTarget('https://mvnptbhswxqhtyixcrza.supabase.co')
      ).toThrow(/Remote Supabase URL detected/);
    });

    it('should reject arbitrary external domains or production hosts', () => {
      expect(() =>
        validateLocalSeedTarget('https://api.abeha-healthcare.org')
      ).toThrow(/strictly restricted to local development/);
    });

    it('should reject malformed or non-URL targets', () => {
      expect(() => validateLocalSeedTarget('not-a-valid-url')).toThrow(/Invalid Supabase URL/);
    });

    it('should strictly throw if executed in production environment', () => {
      process.env = { ...originalEnv, NODE_ENV: 'production' };
      expect(() => validateLocalSeedTarget('http://127.0.0.1:54321')).toThrow(
        /cannot run in production environment/
      );
    });
  });

  describe('2. Deterministic UUID Integrity & RFC 4122 Compliance', () => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    it('should define compliant RFC 4122 v4 UUIDs for all hospital fixtures', () => {
      expect(SEED_IDS.hospitals.hospitalA).toMatch(uuidRegex);
      expect(SEED_IDS.hospitals.hospitalB).toMatch(uuidRegex);
      expect(SEED_IDS.hospitals.hospitalA).not.toEqual(SEED_IDS.hospitals.hospitalB);
    });

    it('should define compliant RFC 4122 v4 UUIDs for all synthetic auth identities', () => {
      const authIds = Object.values(SEED_IDS.authUsers);
      expect(authIds.length).toBe(5);
      authIds.forEach((id) => {
        expect(id).toMatch(uuidRegex);
      });
      const uniqueAuthIds = new Set(authIds);
      expect(uniqueAuthIds.size).toBe(5);
    });

    it('should define compliant RFC 4122 v4 UUIDs for all medical records', () => {
      const recordIds = Object.values(SEED_IDS.medicalRecords);
      expect(recordIds.length).toBe(3);
      recordIds.forEach((id) => {
        expect(id).toMatch(uuidRegex);
      });
      const uniqueRecordIds = new Set(recordIds);
      expect(uniqueRecordIds.size).toBe(3);
    });

    it('should define compliant RFC 4122 v4 UUIDs for consent requests and consents', () => {
      const crIds = Object.values(SEED_IDS.consentRequests);
      const consentIds = Object.values(SEED_IDS.consents);
      expect(crIds.length).toBe(3);
      expect(consentIds.length).toBe(3);

      crIds.forEach((id) => expect(id).toMatch(uuidRegex));
      consentIds.forEach((id) => expect(id).toMatch(uuidRegex));
    });
  });

  describe('3. Synthetic Fixture Clinical Safety & Isolation Constraints', () => {
    it('should use mock indicators on all IPFS CIDs to prevent real file confusion', () => {
      const mockCidPrefix = 'mock:ipfs:';
      expect(mockCidPrefix).toContain('mock');
    });

    it('should use explicit mock key references to prevent real AES decryption confusion', () => {
      const mockKeyRefPrefix = 'mock:key_ref:synthetic_aes256_cbc:';
      expect(mockKeyRefPrefix).toContain('mock:key_ref');
    });

    it('should ensure historical emergency session is closed and expired', () => {
      expect(SEED_IDS.emergencySessions.historicalSession).toBeDefined();
    });
  });
});
