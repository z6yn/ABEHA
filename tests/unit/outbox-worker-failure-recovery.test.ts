import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import {
  generateMedicalRecordAccessedEventId,
  generateSubjectHash,
  generateActorHash,
  generateRecordHash,
} from '@/services/blockchain/privacy';
import { BlockchainOutboxProcessor, OutboxJobRecord } from '@/services/blockchain/outbox';
import { BlockchainAuditLedgerService } from '@/services/blockchain/audit-ledger';

describe('Phase 5.4B — Outbox Worker Failure, Retry, and Crash Recovery Unit Tests', () => {
  const dummyHmacSecret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const dummyContract = '0x' + '1'.repeat(40);

  let service: BlockchainAuditLedgerService;
  let mockDbClient: any;
  let outboxStore: Map<string, OutboxJobRecord>;

  beforeEach(() => {
    process.env.BLOCKCHAIN_HMAC_SECRET = dummyHmacSecret;
    process.env.SMART_CONTRACT_ADDRESS = dummyContract;
    process.env.AUDIT_WRITER_PRIVATE_KEY = '0x' + '2'.repeat(64);
    process.env.EVM_RPC_URL = 'http://127.0.0.1:8545';

    outboxStore = new Map();

    mockDbClient = {
      rpc: jest.fn().mockImplementation(async (func: unknown) => {
        if (func === 'rpc_acquire_worker_lease') {
          return { data: { acquired: true, fenceToken: 42 }, error: null };
        }
        if (func === 'rpc_release_worker_lease') {
          return { data: { released: true }, error: null };
        }
        return { data: null, error: null };
      }),
      from: jest.fn().mockImplementation((table: unknown) => {
        if (table === 'blockchain_worker_leases') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: { worker_id: 'test-worker', fence_token: 42, expires_at: new Date(Date.now() + 60000).toISOString() },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'blockchain_transactions') {
          return {
            upsert: jest.fn().mockImplementation(() => Promise.resolve({ data: {}, error: null })),
          };
        }
        if (table === 'blockchain_audit_outbox') {
          return {
            update: (updates: any) => ({
              eq: (col: string, val: any) => ({
                eq: () => ({
                  select: () => ({
                    single: async () => {
                      const job = outboxStore.get(val);
                      if (job) {
                        Object.assign(job, updates);
                        return { data: { ...job }, error: null };
                      }
                      return { data: null, error: new Error('Not found') };
                    },
                  }),
                }),
                select: () => ({
                  single: async () => {
                    const job = outboxStore.get(val);
                    if (job) {
                      Object.assign(job, updates);
                      return { data: { ...job }, error: null };
                    }
                    return { data: null, error: new Error('Not found') };
                  },
                }),
                then: (resolve: any) => {
                  const job = outboxStore.get(val);
                  if (job) {
                    Object.assign(job, updates);
                  }
                  resolve({ data: job, error: null });
                },
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };

    service = new BlockchainAuditLedgerService();
    jest.spyOn(service, 'verifyReadiness').mockResolvedValue({
      ready: true,
      chainId: 1337,
      blockNumber: 100,
      signerAddress: '0x' + '3'.repeat(40),
      isWriter: true,
    });
  });

  const createSyntheticJob = (accessLogId = 'test-log-1'): OutboxJobRecord => {
    const canonicalEventId = generateMedicalRecordAccessedEventId(dummyHmacSecret, accessLogId);
    const job: OutboxJobRecord = {
      id: `job-${accessLogId}`,
      event_id: canonicalEventId,
      event_type: 'MedicalRecordAccessed',
      related_id: accessLogId,
      patient_id: 'patient-uuid-1',
      payload: {
        accessLogId,
        patientId: 'patient-uuid-1',
        actorId: 'doctor-uuid-2',
        recordId: 'record-uuid-3',
      },
      status: 'pending',
      nonce: null,
      signed_raw_tx: null,
      tx_hash: null,
      fence_token: null,
      block_number: null,
      locked_at: null,
      locked_by: null,
      attempts: 0,
      max_attempts: 3,
      last_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    outboxStore.set(job.id, job);
    return job;
  };

  it('does NOT mark job confirmed on RPC broadcast error, marks as retryable', async () => {
    const job = createSyntheticJob('fail-rpc-1');
    jest.spyOn(service, 'isEventRegistered').mockResolvedValue(false);
    jest.spyOn(service, 'getLatestNonce').mockResolvedValue(5);
    jest.spyOn(service, 'prepareAuditTransaction').mockResolvedValue({
      txHash: '0x' + 'a'.repeat(64),
      nonce: 5,
      signedRawTx: '0x' + 'b'.repeat(128),
    });
    jest.spyOn(service, 'broadcastPreparedTransaction').mockResolvedValue({
      status: 'RPC_ERROR',
      eventId: job.event_id,
      txHash: '0x' + 'a'.repeat(64),
      nonceUsed: 5,
      errorMessage: 'ECONNRESET RPC connection dropped',
    });

    const processor = new BlockchainOutboxProcessor(service, 'test-worker', mockDbClient);
    const report = await processor.processQueue(1, {
      candidateJobs: [job],
      dbClient: mockDbClient,
    });

    expect(report.confirmed).toBe(0);
    expect(report.retrying).toBe(1);
    expect(report.results[0].status).toBe('RETRYING');

    const updatedJob = outboxStore.get(job.id)!;
    expect(updatedJob.status).toBe('submitted'); // Tx hash was recorded before broadcast
    expect(updatedJob.last_error).toContain('ECONNRESET');
    expect(updatedJob.status).not.toBe('confirmed');
  });

  it('does NOT mark job confirmed on receipt timeout, marks as retryable', async () => {
    const job = createSyntheticJob('fail-timeout-1');
    jest.spyOn(service, 'isEventRegistered').mockResolvedValue(false);
    jest.spyOn(service, 'getLatestNonce').mockResolvedValue(6);
    jest.spyOn(service, 'prepareAuditTransaction').mockResolvedValue({
      txHash: '0x' + 'c'.repeat(64),
      nonce: 6,
      signedRawTx: '0x' + 'd'.repeat(128),
    });
    jest.spyOn(service, 'broadcastPreparedTransaction').mockResolvedValue({
      status: 'TIMEOUT',
      eventId: job.event_id,
      txHash: '0x' + 'c'.repeat(64),
      nonceUsed: 6,
      errorMessage: 'Receipt confirmation timed out after 20000ms',
    });

    const processor = new BlockchainOutboxProcessor(service, 'test-worker', mockDbClient);
    const report = await processor.processQueue(1, {
      candidateJobs: [job],
      dbClient: mockDbClient,
    });

    expect(report.confirmed).toBe(0);
    expect(report.retrying).toBe(1);
    expect(report.results[0].status).toBe('RETRYING');

    const updatedJob = outboxStore.get(job.id)!;
    expect(updatedJob.status).toBe('submitted');
    expect(updatedJob.last_error).toContain('timed out');
    expect(updatedJob.status).not.toBe('confirmed');
  });

  it('does NOT mark job confirmed on transaction revert, marks as failed', async () => {
    const job = createSyntheticJob('fail-revert-1');
    jest.spyOn(service, 'isEventRegistered').mockResolvedValue(false);
    jest.spyOn(service, 'getLatestNonce').mockResolvedValue(7);
    jest.spyOn(service, 'prepareAuditTransaction').mockResolvedValue({
      txHash: '0x' + 'e'.repeat(64),
      nonce: 7,
      signedRawTx: '0x' + 'f'.repeat(128),
    });
    jest.spyOn(service, 'broadcastPreparedTransaction').mockResolvedValue({
      status: 'REVERTED',
      eventId: job.event_id,
      txHash: '0x' + 'e'.repeat(64),
      blockNumber: 101,
      errorMessage: 'Execution reverted: AccessControlUnauthorizedAccount',
    });

    const processor = new BlockchainOutboxProcessor(service, 'test-worker', mockDbClient);
    const report = await processor.processQueue(1, {
      candidateJobs: [job],
      dbClient: mockDbClient,
    });

    expect(report.confirmed).toBe(0);
    expect(report.failed).toBe(1);
    expect(report.results[0].status).toBe('FAILED');

    const updatedJob = outboxStore.get(job.id)!;
    expect(updatedJob.status).toBe('failed');
    expect(updatedJob.last_error).toContain('AccessControlUnauthorizedAccount');
    expect(updatedJob.status).not.toBe('confirmed');
  });

  describe('Crash Recovery & Replay Protection', () => {
    it('reconciles previously broadcast transaction on worker restart without duplicate submission', async () => {
      const job = createSyntheticJob('crash-recovery-1');
      // Simulate crash after broadcast: outbox has submitted state with tx_hash, signed_raw_tx, nonce
      job.status = 'submitted';
      job.tx_hash = '0x' + '8'.repeat(64);
      job.signed_raw_tx = '0x' + '9'.repeat(128);
      job.nonce = 10;
      job.attempts = 1;
      outboxStore.set(job.id, job);

      jest.spyOn(service, 'isEventRegistered').mockResolvedValue(false);
      // Mock mined receipt found on-chain
      jest.spyOn(service, 'getTransactionReceipt').mockResolvedValue({
        status: 1,
        blockNumber: 1450,
        hash: job.tx_hash,
      } as any);
      jest.spyOn(service, 'verifyReceiptIntegrity').mockReturnValue({ valid: true });

      const broadcastSpy = jest.spyOn(service, 'broadcastPreparedTransaction');

      const processor = new BlockchainOutboxProcessor(service, 'recovery-worker', mockDbClient);
      const report = await processor.processQueue(1, {
        candidateJobs: [job],
        dbClient: mockDbClient,
      });

      expect(report.confirmed).toBe(1);
      expect(report.results[0].status).toBe('CONFIRMED');
      expect(report.results[0].txHash).toBe(job.tx_hash);

      // Crucial: no duplicate transaction broadcast occurred!
      expect(broadcastSpy).not.toHaveBeenCalled();

      const updatedJob = outboxStore.get(job.id)!;
      expect(updatedJob.status).toBe('confirmed');
      expect(updatedJob.block_number).toBe(1450);
    });

    it('detects on-chain event registration and marks ALREADY_RECORDED without duplicate tx', async () => {
      const job = createSyntheticJob('already-recorded-1');
      job.tx_hash = '0x' + '7'.repeat(64);

      // Event is already registered on contract
      jest.spyOn(service, 'isEventRegistered').mockResolvedValue(true);
      const broadcastSpy = jest.spyOn(service, 'broadcastPreparedTransaction');

      const processor = new BlockchainOutboxProcessor(service, 'replay-worker', mockDbClient);
      const report = await processor.processQueue(1, {
        candidateJobs: [job],
        dbClient: mockDbClient,
      });

      expect(report.confirmed).toBe(1);
      expect(report.results[0].status).toBe('CONFIRMED');
      expect(broadcastSpy).not.toHaveBeenCalled();

      const updatedJob = outboxStore.get(job.id)!;
      expect(updatedJob.status).toBe('confirmed');
    });

    it('fails closed when targetEventId cannot be found in queue', async () => {
      const job = createSyntheticJob('existing-job-1');
      const processor = new BlockchainOutboxProcessor(service, 'target-worker', mockDbClient);

      const report = await processor.processQueue(1, {
        candidateJobs: [job],
        targetEventId: '0x' + '9'.repeat(64), // Non-existent target
        dbClient: mockDbClient,
      });

      expect(report.scanned).toBe(0);
      expect(report.confirmed).toBe(0);
      expect(report.results[0].status).toBe('TARGET_NOT_FOUND');
    });

    it('fails closed when targetEventId matches multiple candidate jobs (ambiguous/not unique)', async () => {
      const job1 = createSyntheticJob('duplicate-1');
      const job2 = { ...createSyntheticJob('duplicate-2'), event_id: job1.event_id };
      const processor = new BlockchainOutboxProcessor(service, 'target-worker', mockDbClient);

      const report = await processor.processQueue(10, {
        candidateJobs: [job1, job2],
        targetEventId: job1.event_id,
        dbClient: mockDbClient,
      });

      expect(report.confirmed).toBe(0);
      expect(report.results[0].status).toBe('TARGET_NOT_UNIQUE');
      expect(report.results[0].error).toContain('is ambiguous');
    });

    it('forbids database client injection when NODE_ENV is production', async () => {
      const originalEnv = process.env.NODE_ENV;
      try {
        (process.env as any).NODE_ENV = 'production';
        const processor = new BlockchainOutboxProcessor(service, 'prod-worker', mockDbClient);
        await expect(processor.processQueue(1, { dbClient: mockDbClient })).rejects.toThrow(
          /Database client injection is strictly forbidden in production/
        );
      } finally {
        (process.env as any).NODE_ENV = originalEnv;
      }
    });
  });
});
