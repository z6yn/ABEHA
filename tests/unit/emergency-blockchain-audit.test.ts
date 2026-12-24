import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import {
  BlockchainAuditLedgerService,
  EVENT_TOPICS,
} from '@/services/blockchain/audit-ledger';
import {
  generateEmergencyAccessRequestedEventId,
  generateEmergencyAccessGrantedEventId,
  generateEmergencyAccessExpiredEventId,
  generateMedicalRecordAccessedEventId,
  generateRecordHash,
  generateSubjectHash,
  generateActorHash,
  generateReasonHash,
  isValidBytes32,
} from '@/services/blockchain/privacy';
import { BlockchainOutboxProcessor } from '@/services/blockchain/outbox';
import { ethers } from 'ethers';

const mockCreateServiceClient = jest.fn() as any;

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'mock-service-role-key';

jest.mock('@/services/supabase/server', () => ({
  createServiceClient: mockCreateServiceClient,
  createClient: jest.fn(),
}));

describe('Phase 4 Emergency Blockchain Audit & Privacy — Unit Tests', () => {
  const dummyContract = '0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840';
  const dummyPrivateKey = '0x' + '1'.repeat(64);
  const dummyHmacSecret = 'test-secret-that-is-at-least-thirty-two-chars-long!';

  let service: BlockchainAuditLedgerService;

  beforeEach(() => {
    mockCreateServiceClient.mockResolvedValue({
      from: (jest.fn() as any).mockReturnValue({
        update: (jest.fn() as any).mockReturnThis(),
        eq: (jest.fn() as any).mockResolvedValue({ error: null }),
        select: (jest.fn() as any).mockReturnThis(),
        single: (jest.fn() as any).mockResolvedValue({ data: null, error: null }),
      }),
      rpc: (jest.fn() as any).mockResolvedValue({ data: null, error: null }),
    });
    process.env.SMART_CONTRACT_ADDRESS = dummyContract;
    process.env.AUDIT_WRITER_PRIVATE_KEY = dummyPrivateKey;
    process.env.BLOCKCHAIN_HMAC_SECRET = dummyHmacSecret;
    process.env.EVM_RPC_URL = 'http://127.0.0.1:8545';
    service = new BlockchainAuditLedgerService();
  });

  describe('1. Emergency Privacy & Deterministic Event IDs', () => {
    const emergencyRequestId = 'em-req-b40b1716-1234-4567-89ab-cdef01234567';
    const accessLogId1 = 'acc-log-11111111-2222-3333-4444-555555555555';
    const accessLogId2 = 'acc-log-99999999-8888-7777-6666-555555555555';
    const recordId = 'rec-77777777-8888-9999-0000-111111111111';
    const ipfsCid = 'QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco';

    it('generates valid 0x-prefixed 32-byte hex string for all emergency event IDs', () => {
      const reqId = generateEmergencyAccessRequestedEventId(dummyHmacSecret, emergencyRequestId);
      const grantId = generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId);
      const expireId = generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId);
      const recordAccessId = generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId1);
      const recordHash = generateRecordHash(dummyHmacSecret, recordId, ipfsCid);

      expect(isValidBytes32(reqId)).toBe(true);
      expect(isValidBytes32(grantId)).toBe(true);
      expect(isValidBytes32(expireId)).toBe(true);
      expect(isValidBytes32(recordAccessId)).toBe(true);
      expect(isValidBytes32(recordHash)).toBe(true);
    });

    it('produces distinct, domain-separated event IDs for request vs grant vs expire on identical emergency request ID', () => {
      const reqId = generateEmergencyAccessRequestedEventId(dummyHmacSecret, emergencyRequestId);
      const grantId = generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId);
      const expireId = generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId);

      expect(reqId).not.toBe(grantId);
      expect(reqId).not.toBe(expireId);
      expect(grantId).not.toBe(expireId);
    });

    it('generates stable idempotent event IDs across repeated invocations (worker retry safety)', () => {
      const grantId1 = generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId);
      const grantId2 = generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId);
      expect(grantId1).toBe(grantId2);

      const expireId1 = generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId);
      const expireId2 = generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId);
      expect(expireId1).toBe(expireId2);
    });

    it('uniquely identifies individual record access occurrences by accessLogId to prevent incorrect deduplication', () => {
      // Accessing the SAME record twice creates two distinct access logs
      const event1 = generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId1);
      const event2 = generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId2);

      expect(event1).not.toBe(event2);
    });

    it('generates deterministic record hash without leaking plaintext identifiers', () => {
      const hashWithCid = generateRecordHash(dummyHmacSecret, recordId, ipfsCid);
      const hashWithoutCid = generateRecordHash(dummyHmacSecret, recordId);

      expect(isValidBytes32(hashWithCid)).toBe(true);
      expect(isValidBytes32(hashWithoutCid)).toBe(true);
      expect(hashWithCid).not.toBe(hashWithoutCid);

      expect(hashWithCid).not.toContain(recordId);
      expect(hashWithCid).not.toContain(ipfsCid);
    });

    it('throws error when recordId is empty in generateRecordHash', () => {
      expect(() => generateRecordHash(dummyHmacSecret, '')).toThrow(/cannot be empty/);
      expect(() => generateRecordHash(dummyHmacSecret, '   ')).toThrow(/cannot be empty/);
    });
  });

  describe('2. Emergency Pre-Broadcast Transaction Signing & Encoding', () => {
    const eventId = '0x' + '1'.repeat(64);
    const subjectHash = '0x' + '2'.repeat(64);
    const actorHash = '0x' + '3'.repeat(64);
    const reasonHash = '0x' + '4'.repeat(64);
    const recordHash = '0x' + '5'.repeat(64);

    it('pre-signs EmergencyAccessRequested with exact parameters and zero gasPrice', async () => {
      const prepared = await service.prepareAuditTransaction(
        'EmergencyAccessRequested',
        {
          eventId,
          subjectHash,
          actorHash,
          reasonHash,
        },
        10
      );

      expect(prepared.nonce).toBe(10);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));

      const parsed = ethers.Transaction.from(prepared.signedRawTx);
      expect(Number(parsed.nonce)).toBe(10);
      expect(parsed.to?.toLowerCase()).toBe(dummyContract.toLowerCase());
      expect(parsed.gasPrice).toBe(BigInt(0));
    });

    it('throws when reasonHash is missing for EmergencyAccessRequested', async () => {
      await expect(
        service.prepareAuditTransaction(
          'EmergencyAccessRequested',
          {
            eventId,
            subjectHash,
            actorHash,
          },
          1
        )
      ).rejects.toThrow(/Missing reasonHash for EmergencyAccessRequested/);
    });

    it('pre-signs EmergencyAccessGranted with reasonHash and expiresAt timestamp', async () => {
      const expiresAt = Math.floor(Date.now() / 1000) + 14400; // 4 hours
      const prepared = await service.prepareAuditTransaction(
        'EmergencyAccessGranted',
        {
          eventId,
          subjectHash,
          actorHash,
          reasonHash,
          expiresAt,
        },
        11
      );

      expect(prepared.nonce).toBe(11);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('throws when expiresAt or reasonHash is missing for EmergencyAccessGranted', async () => {
      await expect(
        service.prepareAuditTransaction(
          'EmergencyAccessGranted',
          {
            eventId,
            subjectHash,
            actorHash,
            reasonHash,
          },
          1
        )
      ).rejects.toThrow(/Missing reasonHash or expiresAt for EmergencyAccessGranted/);

      await expect(
        service.prepareAuditTransaction(
          'EmergencyAccessGranted',
          {
            eventId,
            subjectHash,
            actorHash,
            expiresAt: 12345678,
          },
          1
        )
      ).rejects.toThrow(/Missing reasonHash or expiresAt for EmergencyAccessGranted/);
    });

    it('pre-signs EmergencyAccessExpired with subject and actor hashes', async () => {
      const prepared = await service.prepareAuditTransaction(
        'EmergencyAccessExpired',
        {
          eventId,
          subjectHash,
          actorHash,
        },
        12
      );

      expect(prepared.nonce).toBe(12);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('pre-signs MedicalRecordAccessed with recordHash', async () => {
      const prepared = await service.prepareAuditTransaction(
        'MedicalRecordAccessed',
        {
          eventId,
          subjectHash,
          actorHash,
          recordHash,
        },
        13
      );

      expect(prepared.nonce).toBe(13);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('throws when recordHash is missing for MedicalRecordAccessed', async () => {
      await expect(
        service.prepareAuditTransaction(
          'MedicalRecordAccessed',
          {
            eventId,
            subjectHash,
            actorHash,
          },
          1
        )
      ).rejects.toThrow(/Missing recordHash for MedicalRecordAccessed/);
    });
  });

  describe('3. Receipt Integrity & Event Log Verification for Emergency Events', () => {
    const eventId = '0x' + 'a'.repeat(64);
    const txHash = '0x' + 'b'.repeat(64);

    it.each([
      ['EmergencyAccessRequested', EVENT_TOPICS.EmergencyAccessRequested],
      ['EmergencyAccessGranted', EVENT_TOPICS.EmergencyAccessGranted],
      ['EmergencyAccessExpired', EVENT_TOPICS.EmergencyAccessExpired],
      ['MedicalRecordAccessed', EVENT_TOPICS.MedicalRecordAccessed],
    ] as const)('accepts valid mined receipt for %s', (eventName, topic) => {
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [topic, eventId],
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, eventName, eventId, txHash);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('rejects receipt if emergency event topic mismatches', () => {
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [EVENT_TOPICS.ConsentGranted, eventId], // Wrong topic!
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(
        mockReceipt,
        'EmergencyAccessGranted',
        eventId,
        txHash
      );
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Receipt does not contain expected EmergencyAccessGranted log/);
    });
  });

  describe('4. Outbox Payload Integrity & Authoritative Hash Derivation', () => {
    let processor: BlockchainOutboxProcessor;

    beforeEach(() => {
      processor = new BlockchainOutboxProcessor(service, 'test-emergency-worker');
    });

    it('derives authoritative reasonHash and eventId for EmergencyAccessRequested', () => {
      const emergencyRequestId = 'em-req-101';
      const patientId = 'pat-uuid-202';
      const doctorId = 'doc-user-303';
      const reason = 'Acute traumatic head injury, unconscious patient admission';

      const job = {
        id: 'job-em-1',
        event_id: generateEmergencyAccessRequestedEventId(dummyHmacSecret, emergencyRequestId),
        event_type: 'EmergencyAccessRequested' as const,
        related_id: emergencyRequestId,
        patient_id: patientId,
        payload: {
          emergencyRequestId,
          patientId,
          actorId: doctorId,
          reason,
          // Attacker injects forged hashes in payload:
          subjectHash: '0x' + 'f'.repeat(64),
          reasonHash: '0x' + 'e'.repeat(64),
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);

      expect(resolved.eventId).toBe(generateEmergencyAccessRequestedEventId(dummyHmacSecret, emergencyRequestId));
      expect(resolved.subjectHash).toBe(generateSubjectHash(dummyHmacSecret, patientId));
      expect(resolved.actorHash).toBe(generateActorHash(dummyHmacSecret, doctorId));
      expect(resolved.reasonHash).toBe(generateReasonHash(dummyHmacSecret, reason));

      // Forged hashes must be completely ignored
      expect(resolved.subjectHash).not.toBe('0x' + 'f'.repeat(64));
      expect(resolved.reasonHash).not.toBe('0x' + 'e'.repeat(64));
    });

    it('derives authoritative reasonHash, expiresAt, and eventId for EmergencyAccessGranted', () => {
      const emergencyRequestId = 'em-req-202';
      const patientId = 'pat-uuid-303';
      const doctorId = 'doc-user-404';
      const reason = 'Emergency break-glass authorized by ER consultant';
      const expiresAt = Math.floor(Date.now() / 1000) + 14400;

      const job = {
        id: 'job-em-2',
        event_id: generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId),
        event_type: 'EmergencyAccessGranted' as const,
        related_id: emergencyRequestId,
        patient_id: patientId,
        payload: {
          emergencyRequestId,
          patientId,
          actorId: doctorId,
          reason,
          expiresAt,
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);

      expect(resolved.eventId).toBe(generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId));
      expect(resolved.subjectHash).toBe(generateSubjectHash(dummyHmacSecret, patientId));
      expect(resolved.actorHash).toBe(generateActorHash(dummyHmacSecret, doctorId));
      expect(resolved.reasonHash).toBe(generateReasonHash(dummyHmacSecret, reason));
      expect(resolved.expiresAt).toBe(expiresAt);
    });

    it('derives authoritative eventId for EmergencyAccessExpired', () => {
      const emergencyRequestId = 'em-req-303';
      const patientId = 'pat-uuid-404';
      const actorId = 'closer-user-505';

      const job = {
        id: 'job-em-3',
        event_id: generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId),
        event_type: 'EmergencyAccessExpired' as const,
        related_id: emergencyRequestId,
        patient_id: patientId,
        payload: {
          emergencyRequestId,
          patientId,
          actorId,
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);

      expect(resolved.eventId).toBe(generateEmergencyAccessExpiredEventId(dummyHmacSecret, emergencyRequestId));
      expect(resolved.subjectHash).toBe(generateSubjectHash(dummyHmacSecret, patientId));
      expect(resolved.actorHash).toBe(generateActorHash(dummyHmacSecret, actorId));
    });

    it('derives authoritative recordHash and individual accessLog eventId for MedicalRecordAccessed', () => {
      const accessLogId = 'log-uuid-555';
      const patientId = 'pat-uuid-666';
      const actorId = 'doc-user-777';
      const recordId = 'rec-uuid-888';
      const ipfsCid = 'QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco';

      const job = {
        id: 'job-em-4',
        event_id: generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId),
        event_type: 'MedicalRecordAccessed' as const,
        related_id: accessLogId,
        patient_id: patientId,
        payload: {
          accessLogId,
          patientId,
          actorId,
          recordId,
          ipfsCid,
          // Attacker forged record hash:
          recordHash: '0x' + '9'.repeat(64),
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);

      expect(resolved.eventId).toBe(generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId));
      expect(resolved.subjectHash).toBe(generateSubjectHash(dummyHmacSecret, patientId));
      expect(resolved.actorHash).toBe(generateActorHash(dummyHmacSecret, actorId));
      expect(resolved.recordHash).toBe(generateRecordHash(dummyHmacSecret, recordId, ipfsCid));
      expect(resolved.recordHash).not.toBe('0x' + '9'.repeat(64));
    });

    it('rejects emergency job if event_id does not match authoritative canonical event ID', () => {
      const emergencyRequestId = 'em-req-tampered';
      const job = {
        id: 'job-tampered',
        event_id: '0x' + '9'.repeat(64), // Mismatched event ID!
        event_type: 'EmergencyAccessRequested' as const,
        related_id: emergencyRequestId,
        patient_id: 'pat-1',
        payload: {
          emergencyRequestId,
          patientId: 'pat-1',
          actorId: 'doc-1',
          reason: 'Severe trauma',
        },
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/Event ID mismatch for outbox job/);
    });

    it('throws error when reason is missing for emergency access request or grant', () => {
      const job = {
        id: 'job-missing-reason',
        event_id: 'pending-id',
        event_type: 'EmergencyAccessRequested' as const,
        related_id: 'em-req-empty-reason',
        patient_id: 'pat-1',
        payload: {
          patientId: 'pat-1',
          actorId: 'doc-1',
          reason: '   ',
        },
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/missing clinical reason/);
    });

    it('throws error when recordId is missing for MedicalRecordAccessed job', () => {
      const job = {
        id: 'job-missing-record',
        event_id: 'pending-id',
        event_type: 'MedicalRecordAccessed' as const,
        related_id: 'acc-log-1',
        patient_id: 'pat-1',
        payload: {
          accessLogId: 'acc-log-1',
          patientId: 'pat-1',
          actorId: 'doc-1',
        },
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/missing recordId for MedicalRecordAccessed/);
    });
  });

  describe('5. On-Chain Replay Prevention & Dry-Run Processing', () => {
    it('detects already registered emergency event on-chain and avoids redundant broadcast', async () => {
      const emergencyRequestId = 'em-req-replay';
      const canonicalEventId = generateEmergencyAccessGrantedEventId(dummyHmacSecret, emergencyRequestId);

      // Mock isEventRegistered on service
      jest.spyOn(service, 'isEventRegistered').mockResolvedValue(true);

      const processor = new BlockchainOutboxProcessor(service, 'test-replay-worker');
      const job = {
        id: 'job-replay-1',
        event_id: canonicalEventId,
        event_type: 'EmergencyAccessGranted' as const,
        related_id: emergencyRequestId,
        patient_id: 'pat-uuid-replay',
        payload: {
          emergencyRequestId,
          patientId: 'pat-uuid-replay',
          actorId: 'doc-user-replay',
          reason: 'Emergency repeat check',
          expiresAt: Math.floor(Date.now() / 1000) + 14400,
        },
        status: 'pending' as const,
      } as any;

      // Access private processSingleJob via casting
      const result = await (processor as any).processSingleJob(job, dummyContract);

      expect(result.status).toBe('ALREADY_RECORDED');
      expect(result.eventId).toBe(canonicalEventId);
    });
  });
});
