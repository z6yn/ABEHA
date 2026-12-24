import { describe, it, expect, beforeEach } from '@jest/globals';
import { BlockchainAuditLedgerService } from '@/services/blockchain/audit-ledger';
import { ethers } from 'ethers';

describe('Blockchain Audit Ledger Service — Unit Tests', () => {
  const dummyContract = '0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840';
  const dummyPrivateKey = '0x' + '1'.repeat(64);
  const dummyHmacSecret = 'test-secret-that-is-at-least-thirty-two-chars-long!';

  let service: BlockchainAuditLedgerService;

  beforeEach(() => {
    process.env.SMART_CONTRACT_ADDRESS = dummyContract;
    process.env.AUDIT_WRITER_PRIVATE_KEY = dummyPrivateKey;
    process.env.BLOCKCHAIN_HMAC_SECRET = dummyHmacSecret;
    process.env.EVM_RPC_URL = 'http://127.0.0.1:8545';
    service = new BlockchainAuditLedgerService();
  });

  describe('1. Receipt Integrity & Event Topic Verification', () => {
    const eventId = '0x' + 'a'.repeat(64);
    const txHash = '0x' + 'b'.repeat(64);
    const consentGrantedTopic = ethers.id('ConsentGranted(bytes32,bytes32,bytes32,bytes32,uint64,uint256)');

    it('rejects receipt if status is 0 (reverted on-chain)', () => {
      const mockReceipt = {
        status: 0,
        to: dummyContract,
        hash: txHash,
        logs: [],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'ConsentGranted', eventId, txHash);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Transaction reverted on-chain/);
    });

    it('rejects receipt if target recipient does not match contract address', () => {
      const mockReceipt = {
        status: 1,
        to: '0x1111111111111111111111111111111111111111',
        hash: txHash,
        logs: [],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'ConsentGranted', eventId, txHash);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Transaction target mismatch/);
    });

    it('rejects receipt if target event log is missing', () => {
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [ethers.id('OtherEvent(bytes32)'), eventId],
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'ConsentGranted', eventId, txHash);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Receipt does not contain expected ConsentGranted log/);
    });

    it('rejects receipt if eventId in topic 1 does not match expected eventId', () => {
      const wrongEventId = '0x' + '9'.repeat(64);
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [consentGrantedTopic, wrongEventId],
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'ConsentGranted', eventId, txHash);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Receipt does not contain expected ConsentGranted log/);
    });

    it('accepts receipt when status, target, event signature, and eventId all match perfectly', () => {
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [consentGrantedTopic, eventId],
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'ConsentGranted', eventId, txHash);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts MedicalRecordAccessed receipt when status, target, event signature, and eventId match', () => {
      const medRecordTopic = ethers.id('MedicalRecordAccessed(bytes32,bytes32,bytes32,bytes32,uint256)');
      const mockReceipt = {
        status: 1,
        to: dummyContract,
        hash: txHash,
        logs: [
          {
            address: dummyContract,
            topics: [medRecordTopic, eventId],
            data: '0x',
          },
        ],
      } as unknown as ethers.TransactionReceipt;

      const result = service.verifyReceiptIntegrity(mockReceipt, 'MedicalRecordAccessed', eventId, txHash);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  describe('2. Pre-Broadcast Transaction Signing', () => {
    it('generates a valid signed raw transaction with deterministic hash and matching nonce', async () => {
      const eventId = '0x' + 'c'.repeat(64);
      const subjectHash = '0x' + 'd'.repeat(64);
      const actorHash = '0x' + 'e'.repeat(64);
      const scopeHash = '0x' + 'f'.repeat(64);

      const prepared = await service.prepareConsentTransaction(
        'ConsentGranted',
        {
          eventId,
          subjectHash,
          actorHash,
          scopeHash,
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
        5 // Explicit nonce
      );

      expect(prepared.nonce).toBe(5);
      expect(prepared.txHash).toMatch(/^0x[a-f0-9]{64}$/);
      expect(prepared.signedRawTx).toMatch(/^0x[a-f0-9]+$/);

      // Verify that txHash exactly matches keccak256 of signedRawTx
      const computedHash = ethers.keccak256(prepared.signedRawTx);
      expect(prepared.txHash).toBe(computedHash);

      // Parse signed tx and verify parameters
      const parsed = ethers.Transaction.from(prepared.signedRawTx);
      expect(Number(parsed.nonce)).toBe(5);
      expect(parsed.to?.toLowerCase()).toBe(dummyContract.toLowerCase());
      expect(Number(parsed.chainId)).toBe(1337);
      expect(parsed.gasPrice).toBe(BigInt(0));
    });

    it('pre-signs ConsentRejected with correct reasonHash encoding', async () => {
      const eventId = '0x' + '1'.repeat(64);
      const subjectHash = '0x' + '2'.repeat(64);
      const actorHash = '0x' + '3'.repeat(64);
      const reasonHash = '0x' + '4'.repeat(64);

      const prepared = await service.prepareConsentTransaction(
        'ConsentRejected',
        {
          eventId,
          subjectHash,
          actorHash,
          reasonHash,
        },
        7
      );

      expect(prepared.nonce).toBe(7);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('pre-signs ConsentRevoked with correct reasonHash encoding', async () => {
      const eventId = '0x' + '5'.repeat(64);
      const subjectHash = '0x' + '6'.repeat(64);
      const actorHash = '0x' + '7'.repeat(64);
      const reasonHash = '0x' + '8'.repeat(64);

      const prepared = await service.prepareConsentTransaction(
        'ConsentRevoked',
        {
          eventId,
          subjectHash,
          actorHash,
          reasonHash,
        },
        8
      );

      expect(prepared.nonce).toBe(8);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('pre-signs MedicalRecordAccessed with correct recordHash encoding', async () => {
      const eventId = '0x' + 'a'.repeat(64);
      const subjectHash = '0x' + 'b'.repeat(64);
      const actorHash = '0x' + 'c'.repeat(64);
      const recordHash = '0x' + 'd'.repeat(64);

      const prepared = await service.prepareAuditTransaction(
        'MedicalRecordAccessed',
        {
          eventId,
          subjectHash,
          actorHash,
          recordHash,
        },
        9
      );

      expect(prepared.nonce).toBe(9);
      expect(prepared.txHash).toBe(ethers.keccak256(prepared.signedRawTx));
    });

    it('throws if recordHash is missing when preparing MedicalRecordAccessed', async () => {
      const eventId = '0x' + 'a'.repeat(64);
      const subjectHash = '0x' + 'b'.repeat(64);
      const actorHash = '0x' + 'c'.repeat(64);

      await expect(
        service.prepareAuditTransaction(
          'MedicalRecordAccessed',
          {
            eventId,
            subjectHash,
            actorHash,
          },
          9
        )
      ).rejects.toThrow(/Missing recordHash for MedicalRecordAccessed/);
    });
  });

  describe('3. Outbox Payload Integrity & Authoritative Hash Derivation', () => {
    it('rejects caller attempts to inject forged but well-formed hashes by deriving from authoritative fields', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const {
        generateSubjectHash,
        generateActorHash,
        generateScopeHash,
        generateConsentGrantedEventId,
      } = await import('@/services/blockchain/privacy');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-1');

      const patientId = 'patient-uuid-123';
      const actorId = 'actor-user-uuid-456';
      const requestId = 'req-1';
      const recordId = 'record-uuid-789';

      const forgedSubjectHash = '0x' + 'b'.repeat(64);
      const forgedActorHash = '0x' + 'c'.repeat(64);
      const forgedScopeHash = '0x' + 'd'.repeat(64);

      const job = {
        id: 'job-1',
        event_id: generateConsentGrantedEventId(dummyHmacSecret, requestId),
        event_type: 'ConsentGranted',
        related_id: requestId,
        patient_id: patientId,
        payload: {
          requestId,
          patientId,
          actorId,
          recordId,
          accessType: 'view',
          expiresAt: 1234567890,
          // Attacker injects forged pre-computed hashes in payload:
          subjectHash: forgedSubjectHash,
          actorHash: forgedActorHash,
          scopeHash: forgedScopeHash,
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);
      const expectedSubject = generateSubjectHash(dummyHmacSecret, patientId);
      const expectedActor = generateActorHash(dummyHmacSecret, actorId);
      const expectedScope = generateScopeHash(dummyHmacSecret, recordId, 'view');

      // The processor MUST ignore forged hashes and derive authentic ones
      expect(resolved.subjectHash).toBe(expectedSubject);
      expect(resolved.subjectHash).not.toBe(forgedSubjectHash);
      expect(resolved.actorHash).toBe(expectedActor);
      expect(resolved.actorHash).not.toBe(forgedActorHash);
      expect(resolved.scopeHash).toBe(expectedScope);
      expect(resolved.scopeHash).not.toBe(forgedScopeHash);
    });

    it('rejects outbox job when event_id in job does not match canonical event ID', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-mismatch');

      const requestId = 'request-mismatch-123';
      const mismatchedEventId = '0x' + '9'.repeat(64);

      const job = {
        id: 'job-mismatch',
        event_id: mismatchedEventId,
        event_type: 'ConsentGranted',
        related_id: requestId,
        patient_id: 'patient-uuid-1',
        payload: {
          requestId,
          patientId: 'patient-uuid-1',
          actorId: 'actor-user-uuid-1',
          recordId: 'record-uuid-1',
        },
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/Event ID mismatch for outbox job/);
    });

    it('derives authoritative HMAC hashes when payload contains relational metadata', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const {
        generateSubjectHash,
        generateActorHash,
        generateScopeHash,
        generateConsentGrantedEventId,
      } = await import('@/services/blockchain/privacy');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-2');

      const patientId = 'patient-uuid-123';
      const actorId = 'actor-user-uuid-456';
      const requestId = 'request-uuid-789';
      const recordId = 'record-uuid-000';

      const job = {
        id: 'job-2',
        event_id: 'pending:grant:' + requestId,
        event_type: 'ConsentGranted',
        related_id: requestId,
        patient_id: patientId,
        payload: {
          requestId,
          patientId,
          actorId,
          recordId,
          accessType: 'view',
          expiresAt: 1800000000,
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);
      const expectedSubjectHash = generateSubjectHash(dummyHmacSecret, patientId);
      const expectedActorHash = generateActorHash(dummyHmacSecret, actorId);
      const expectedScopeHash = generateScopeHash(dummyHmacSecret, recordId, 'view');
      const expectedEventId = generateConsentGrantedEventId(dummyHmacSecret, requestId);

      expect(resolved.subjectHash).toBe(expectedSubjectHash);
      expect(resolved.actorHash).toBe(expectedActorHash);
      expect(resolved.scopeHash).toBe(expectedScopeHash);
      expect(resolved.eventId).toBe(expectedEventId);
      expect(resolved.expiresAt).toBe(1800000000);
    });

    it('derives reasonHash for ConsentRejected from relational payload', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const {
        generateSubjectHash,
        generateActorHash,
        generateReasonHash,
        generateConsentRejectedEventId,
      } = await import('@/services/blockchain/privacy');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-3');

      const patientId = 'patient-uuid-111';
      const actorId = 'actor-user-uuid-222';
      const requestId = 'request-uuid-333';
      const reason = 'Patient declined procedure';

      const job = {
        id: 'job-3',
        event_id: 'pending:reject:' + requestId,
        event_type: 'ConsentRejected',
        related_id: requestId,
        patient_id: patientId,
        payload: {
          requestId,
          patientId,
          actorId,
          reason,
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);
      expect(resolved.subjectHash).toBe(generateSubjectHash(dummyHmacSecret, patientId));
      expect(resolved.actorHash).toBe(generateActorHash(dummyHmacSecret, actorId));
      expect(resolved.reasonHash).toBe(generateReasonHash(dummyHmacSecret, reason));
      expect(resolved.eventId).toBe(generateConsentRejectedEventId(dummyHmacSecret, requestId));
    });

    it('throws error when required relational fields or IDs are missing in payload', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-4');

      const job = {
        id: 'job-invalid',
        event_id: 'pending:grant:123',
        event_type: 'ConsentGranted',
        related_id: '123',
        patient_id: '',
        payload: {
          randomGarbage: 'invalid',
        },
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/missing or invalid patientId/);
    });

    it('explicitly rejects non-object or legacy malformed payloads', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-5');

      const job = {
        id: 'job-legacy-string',
        event_id: 'pending:grant:123',
        event_type: 'ConsentGranted',
        related_id: '123',
        patient_id: 'patient-1',
        payload: 'string-payload' as any,
      } as any;

      expect(() => processor.resolveBlockchainHashPayload(job)).toThrow(/Untrusted outbox payload/);
    });

    it('derives authoritative HMAC hashes for MedicalRecordAccessed and protects privacy boundary', async () => {
      const { BlockchainOutboxProcessor } = await import('@/services/blockchain/outbox');
      const {
        generateSubjectHash,
        generateActorHash,
        generateRecordHash,
        generateMedicalRecordAccessedEventId,
      } = await import('@/services/blockchain/privacy');
      const processor = new BlockchainOutboxProcessor(service, 'test-worker-med-access');

      const patientId = 'patient-uuid-secure-1';
      const actorId = 'doctor-uuid-secure-2';
      const accessLogId = 'access-log-uuid-3';
      const recordId = 'record-uuid-secure-4';
      const ipfsCid = 'mock:ipfs:bafybeicbcpanelexample00000000000000000000000000000000001';

      const job = {
        id: 'job-med-record-1',
        event_id: 'pending:record:access:' + accessLogId,
        event_type: 'MedicalRecordAccessed',
        related_id: accessLogId,
        patient_id: patientId,
        payload: {
          accessLogId,
          recordId,
          patientId,
          actorId,
          consentId: 'consent-uuid-5',
          ipfsCid,
          accessType: 'consent',
        },
      } as any;

      const resolved = processor.resolveBlockchainHashPayload(job);
      const expectedSubjectHash = generateSubjectHash(dummyHmacSecret, patientId);
      const expectedActorHash = generateActorHash(dummyHmacSecret, actorId);
      const expectedRecordHash = generateRecordHash(dummyHmacSecret, recordId, ipfsCid);
      const expectedEventId = generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId);

      expect(resolved.subjectHash).toBe(expectedSubjectHash);
      expect(resolved.actorHash).toBe(expectedActorHash);
      expect(resolved.recordHash).toBe(expectedRecordHash);
      expect(resolved.eventId).toBe(expectedEventId);

      // Verify privacy boundary: resolved hash payload contains NO raw identifiers
      const resolvedJson = JSON.stringify(resolved);
      expect(resolvedJson).not.toContain(patientId);
      expect(resolvedJson).not.toContain(actorId);
      expect(resolvedJson).not.toContain(recordId);
      expect(resolvedJson).not.toContain(ipfsCid);
      expect(resolvedJson).not.toContain('consent-uuid-5');
    });
  });

  describe('4. Standalone Runner & Dry-Run Safety Gates', () => {
    it('executes dry-run without performing database writes or broadcasts', async () => {
      const { runOutboxWorker } = await import('../../scripts/run_outbox_worker');

      const requestId = 'dry-run-req-1';
      const patientId = 'dry-run-patient-1';
      const actorId = 'dry-run-actor-1';
      const recordId = 'dry-run-record-1';

      const syntheticFixtures = [
        {
          id: 'fixture-job-1',
          event_id: 'pending:grant:' + requestId,
          event_type: 'ConsentGranted' as const,
          related_id: requestId,
          patient_id: patientId,
          payload: {
            requestId,
            patientId,
            actorId,
            recordId,
            accessType: 'view',
          },
          status: 'pending' as const,
          nonce: null,
          signed_raw_tx: null,
          tx_hash: null,
          fence_token: null,
          block_number: null,
          locked_at: null,
          locked_by: null,
          attempts: 0,
          max_attempts: 5,
          last_error: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const result = await runOutboxWorker({
        mode: 'dry-run',
        syntheticFixtures,
      });

      expect(result.mode).toBe('dry-run');
      expect(result.processedCount).toBe(1);
      expect(result.report.scanned).toBe(1);
      expect(result.report.results[0].status).toBe('DRY_RUN_VALIDATED');
    });

    it('handles empty queues gracefully in dry-run mode', async () => {
      const { runOutboxWorker } = await import('../../scripts/run_outbox_worker');

      const result = await runOutboxWorker({
        mode: 'dry-run',
        syntheticFixtures: [],
      });

      expect(result.processedCount).toBe(0);
      expect(result.report.scanned).toBe(0);
      expect(result.report.results).toEqual([]);
    });

    it('blocks live execution when CONFIRM_LIVE_EXECUTION is not set', async () => {
      const { runOutboxWorker } = await import('../../scripts/run_outbox_worker');

      delete process.env.CONFIRM_LIVE_EXECUTION;

      const result = await runOutboxWorker({
        mode: 'live',
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/CONFIRM_LIVE_EXECUTION=true/);
      expect(result.processedCount).toBe(0);
    });

    it('identifies malformed jobs during dry-run validation', async () => {
      const { runOutboxWorker } = await import('../../scripts/run_outbox_worker');

      const malformedJob = {
        id: 'malformed-1',
        event_id: 'pending:grant:bad',
        event_type: 'ConsentGranted' as const,
        related_id: 'bad',
        patient_id: '',
        payload: { invalid: true },
        status: 'pending' as const,
        nonce: null,
        signed_raw_tx: null,
        tx_hash: null,
        fence_token: null,
        block_number: null,
        locked_at: null,
        locked_by: null,
        attempts: 0,
        max_attempts: 5,
        last_error: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = await runOutboxWorker({
        mode: 'dry-run',
        syntheticFixtures: [malformedJob],
      });

      expect(result.report.failed).toBe(1);
      expect(result.report.results[0].status).toBe('DRY_RUN_PAYLOAD_INVALID');
      expect(result.report.results[0].error).toMatch(/missing or invalid patientId/);
    });

    it('allows dry-run validation with synthetic fixtures even when blockchain credentials are completely missing', async () => {
      const { runOutboxWorker } = await import('../../scripts/run_outbox_worker');

      const savedContract = process.env.SMART_CONTRACT_ADDRESS;
      const savedKey = process.env.AUDIT_WRITER_PRIVATE_KEY;
      delete process.env.SMART_CONTRACT_ADDRESS;
      delete process.env.AUDIT_WRITER_PRIVATE_KEY;

      try {
        const syntheticFixtures = [
          {
            id: 'no-cred-job-1',
            event_id: 'pending:grant:no-cred-1',
            event_type: 'ConsentGranted' as const,
            related_id: 'no-cred-1',
            patient_id: 'patient-uuid-dry',
            payload: {
              requestId: 'no-cred-1',
              patientId: 'patient-uuid-dry',
              actorId: 'actor-uuid-dry',
              recordId: 'record-uuid-dry',
              accessType: 'view',
            },
            status: 'pending' as const,
            nonce: null,
            signed_raw_tx: null,
            tx_hash: null,
            fence_token: null,
            block_number: null,
            locked_at: null,
            locked_by: null,
            attempts: 0,
            max_attempts: 5,
            last_error: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ];

        const result = await runOutboxWorker({
          mode: 'dry-run',
          syntheticFixtures,
        });

        expect(result.success).toBe(true);
        expect(result.mode).toBe('dry-run');
        expect(result.processedCount).toBe(1);
        expect(result.report.results[0].status).toBe('DRY_RUN_VALIDATED');
      } finally {
        if (savedContract) process.env.SMART_CONTRACT_ADDRESS = savedContract;
        if (savedKey) process.env.AUDIT_WRITER_PRIVATE_KEY = savedKey;
      }
    });
  });
});
