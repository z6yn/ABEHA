/**
 * ABEHA — Unit Tests for Local Synthetic Storage Adapter (Phase 5 Checkpoint 5.3B)
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import crypto from 'crypto';
import {
  isSyntheticCid,
  getSyntheticEncryptedDocument,
  storeSyntheticEncryptedDocument,
} from '@/services/storage/synthetic';
import {
  localSyntheticDocumentStore,
  provisionSyntheticDocumentFixtures,
  SEEDED_SYNTHETIC_CIDS,
  SEEDED_SYNTHETIC_RECORD_IDS,
  encryptMedicalDocument,
  decryptMedicalDocument,
} from '@/services/encryption/envelope';

describe('Local Synthetic Encrypted Storage Adapter', () => {
  const originalEnv = process.env;
  const testMasterKey = crypto.randomBytes(32);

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

  describe('1. Synthetic CID Detection', () => {
    it('correctly identifies mock and synthetic CIDs', () => {
      expect(isSyntheticCid('mock:ipfs:bafybeilab001')).toBe(true);
      expect(isSyntheticCid('bafybeimock123456')).toBe(true);
      expect(isSyntheticCid('mock:ipfs:bafybeicbcpanelexample00000000000000000000000000000000001')).toBe(true);
      expect(isSyntheticCid('bafybeicbcpanelexample00000000000000000000000000000000001')).toBe(true);
    });

    it('rejects public production CIDs and invalid inputs', () => {
      expect(isSyntheticCid('QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco')).toBe(false);
      expect(isSyntheticCid('bafybeic567productioncidnotmock')).toBe(false);
      expect(isSyntheticCid(null)).toBe(false);
      expect(isSyntheticCid(undefined)).toBe(false);
      expect(isSyntheticCid('')).toBe(false);
    });
  });

  describe('2. Synthetic Document Retrieval & Provisioning', () => {
    it('auto-provisions and returns seeded synthetic lab report envelope', async () => {
      const envelope = await getSyntheticEncryptedDocument(SEEDED_SYNTHETIC_CIDS.labReport);
      expect(envelope).not.toBeNull();
      expect(envelope?.recordId).toBe(SEEDED_SYNTHETIC_RECORD_IDS.labReport);
      expect(envelope?.patientId).toBe(SEEDED_SYNTHETIC_RECORD_IDS.patientId);

      // Decrypt and verify payload
      const decrypted = decryptMedicalDocument(envelope!, {
        expectedRecordId: SEEDED_SYNTHETIC_RECORD_IDS.labReport,
        expectedPatientId: SEEDED_SYNTHETIC_RECORD_IDS.patientId,
        masterKey: testMasterKey,
      });

      expect(decrypted.toString('utf8')).toContain('SYNTHETIC LAB REPORT');
      expect(decrypted.toString('utf8')).toContain('TRAUMA LAB PANEL');
    });

    it('auto-provisions and returns seeded synthetic radiology report envelope', async () => {
      const envelope = await getSyntheticEncryptedDocument(SEEDED_SYNTHETIC_CIDS.radiology);
      expect(envelope).not.toBeNull();
      expect(envelope?.recordId).toBe(SEEDED_SYNTHETIC_RECORD_IDS.radiology);

      const decrypted = decryptMedicalDocument(envelope!, {
        expectedRecordId: SEEDED_SYNTHETIC_RECORD_IDS.radiology,
        expectedPatientId: SEEDED_SYNTHETIC_RECORD_IDS.patientId,
        masterKey: testMasterKey,
      });

      expect(decrypted.toString('utf8')).toContain('SYNTHETIC RADIOLOGY REPORT');
    });

    it('returns null for unknown synthetic CID', async () => {
      const result = await getSyntheticEncryptedDocument('mock:ipfs:unknown_cid_999');
      expect(result).toBeNull();
    });

    it('allows storing and retrieving custom synthetic envelopes', async () => {
      const customCid = 'mock:ipfs:bafybeicustom001';
      const sampleText = Buffer.from('CUSTOM_SYNTHETIC_CLINICAL_NOTE', 'utf8');
      const customEnvelope = encryptMedicalDocument(sampleText, {
        recordId: '11111111-2222-3333-4444-555555555555',
        patientId: '99999999-8888-7777-6666-555555555555',
        fileName: 'custom_note.pdf',
        mimeType: 'application/pdf',
        masterKey: testMasterKey,
      });

      await storeSyntheticEncryptedDocument(customCid, customEnvelope);

      const retrieved = await getSyntheticEncryptedDocument(customCid);
      expect(retrieved).not.toBeNull();
      expect(retrieved?.originalFileName).toBe('custom_note.pdf');

      const decrypted = decryptMedicalDocument(retrieved!, {
        expectedRecordId: '11111111-2222-3333-4444-555555555555',
        expectedPatientId: '99999999-8888-7777-6666-555555555555',
        masterKey: testMasterKey,
      });
      expect(decrypted.toString('utf8')).toBe('CUSTOM_SYNTHETIC_CLINICAL_NOTE');
    });
  });
});
