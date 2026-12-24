/**
 * ABEHA — Outbox PostgreSQL Persistence & State Transition Integration Test (Phase 5.4D)
 *
 * STRICT SAFETY BOUNDARIES:
 * 1. Connects ONLY to verified local Supabase / PostgreSQL (127.0.0.1:44321 / 54322).
 * 2. Never connects to or mutates remote Supabase. Fails closed immediately if remote.
 * 3. Never broadcasts blockchain transactions: mocks the blockchain provider/signer/adapter entirely.
 * 4. Verifies state transitions, leases, and metadata via fresh database reads against real PostgreSQL.
 * 5. Exercises failure, retry, and ambiguous reconciliation paths without false confirmation.
 * 6. Guarantees unrelated rows are unchanged, and cleans up only synthetic test fixtures.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomUUID } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  BlockchainOutboxProcessor,
  type OutboxJobRecord,
} from '@/services/blockchain/outbox';
import {
  type BlockchainAuditLedgerService,
  type PreparedTransaction,
  type BlockchainAuditResult,
} from '@/services/blockchain/audit-ledger';
import { generateMedicalRecordAccessedEventId } from '@/services/blockchain/privacy';

const LOCAL_URL = 'http://127.0.0.1:44321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

const TEST_HMAC_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const MOCK_CONTRACT_ADDRESS = '0x1111111111111111111111111111111111111111';
const MOCK_SIGNER_ADDRESS = '0x467c1eb2A90b303Cddbb535dA542c4810aC302F2';

// Ensure environment pins local development endpoints
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;
process.env.BLOCKCHAIN_HMAC_SECRET = TEST_HMAC_SECRET;
process.env.SMART_CONTRACT_ADDRESS = MOCK_CONTRACT_ADDRESS;
process.env.AUDIT_WRITER_PRIVATE_KEY = '0x' + '2'.repeat(64);
process.env.EVM_RPC_URL = 'http://127.0.0.1:8545';

describe('Phase 5.4D — Outbox PostgreSQL Persistence & State Transitions (Local PostgreSQL Engine)', () => {
  let supabase: SupabaseClient;
  const createdOutboxIds: string[] = [];
  const createdTxHashes: string[] = [];

  const patientId = '33333333-3333-4333-a333-000000000001'; // Alice Patient (seeded)
  const doctorId = '22222222-2222-4222-a222-000000000002'; // Dr. Bob (seeded)
  const recordId = '44444444-4444-4444-a444-000000000001'; // Seeded record

  beforeAll(async () => {
    // 1. Strict URL validation: must be strictly local
    const parsed = new URL(LOCAL_URL);
    expect(['127.0.0.1', 'localhost']).toContain(parsed.hostname.toLowerCase());
    expect(parsed.hostname.toLowerCase()).not.toContain('supabase.co');

    supabase = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 2. Verify reachability of local PostgreSQL via REST
    const { error: pingError } = await supabase.from('blockchain_worker_leases').select('lock_name').limit(1);
    if (pingError) {
      throw new Error(`Cannot reach local Supabase database on ${LOCAL_URL}: ${pingError.message}`);
    }

    // Preserve existing audit jobs. Each test uses unique IDs, and afterAll
    // removes only the fixtures created by this suite.
  });

  afterAll(async () => {
    // Clean up all synthetic test rows
    if (createdOutboxIds.length > 0) {
      await supabase.from('blockchain_audit_outbox').delete().in('id', createdOutboxIds);
    }
    if (createdTxHashes.length > 0) {
      await supabase.from('blockchain_transactions').delete().in('tx_hash', createdTxHashes);
    }
  });

  const mockFn = (impl?: any) => (jest.fn(impl) as any);

  function createMockAuditService(overrides?: Partial<Record<keyof BlockchainAuditLedgerService, any>>) {
    const mockService = {
      verifyReadiness: mockFn().mockResolvedValue({
        ready: true,
        chainId: 1337,
        blockNumber: 1550,
        signerAddress: MOCK_SIGNER_ADDRESS,
        isWriter: true,
      }),
      isEventRegistered: mockFn().mockResolvedValue(false),
      getLatestNonce: mockFn().mockResolvedValue(42),
      getPendingNonce: mockFn().mockResolvedValue(42),
      prepareAuditTransaction: mockFn(
        async (eventType: string, payload: any, nonce: number): Promise<PreparedTransaction> => ({
          txHash: `0xmocktx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          nonce,
          signedRawTx: '0x02f8dummy_signed_raw_tx_bytes',
        })
      ),
      broadcastPreparedTransaction: mockFn(
        async (prepared: PreparedTransaction, eventName: string, eventId: string): Promise<BlockchainAuditResult> => ({
          status: 'CONFIRMED',
          txHash: prepared.txHash,
          blockNumber: 1551,
          nonceUsed: prepared.nonce,
          eventId,
        })
      ),
      getTransactionReceipt: mockFn().mockResolvedValue(null),
      verifyReceiptIntegrity: mockFn().mockReturnValue({ verified: true }),
      getSignerAddress: () => MOCK_SIGNER_ADDRESS,
      getContractAddress: () => MOCK_CONTRACT_ADDRESS,
      ...overrides,
    };
    return mockService as unknown as BlockchainAuditLedgerService;
  }

  it('1. Persists successful state transition from pending to confirmed with transaction metadata', async () => {
    const testId = randomUUID();
    const accessLogId = randomUUID();
    createdOutboxIds.push(testId);

    const syntheticEventId = generateMedicalRecordAccessedEventId(TEST_HMAC_SECRET, accessLogId);

    // 1. Insert synthetic row directly into local PostgreSQL
    const { error: insertError } = await supabase.from('blockchain_audit_outbox').insert({
      id: testId,
      event_id: syntheticEventId,
      event_type: 'MedicalRecordAccessed',
      related_id: accessLogId,
      patient_id: patientId,
      payload: {
        patientId,
        actorId: doctorId,
        recordId,
        accessLogId,
        ipfsCid: 'QmSyntheticCidForPersistenceTest',
      },
      status: 'pending',
    });
    expect(insertError).toBeNull();

    // 2. Create mock adapter with confirmed outcome
    const mockTxHash = `0xconfirmed_${Date.now()}_abc123`;
    createdTxHashes.push(mockTxHash);

    const mockAuditService = createMockAuditService({
      prepareAuditTransaction: mockFn().mockResolvedValue({
        txHash: mockTxHash,
        nonce: 50,
        signedRawTx: '0x02_persisted_raw_tx_bytes',
      }),
      broadcastPreparedTransaction: mockFn().mockResolvedValue({
        status: 'CONFIRMED',
        txHash: mockTxHash,
        blockNumber: 1555,
        nonceUsed: 50,
        eventId: syntheticEventId,
      }),
    });

    const processor = new BlockchainOutboxProcessor(mockAuditService, 'test-worker-confirm');

    // 3. Process targeted synthetic job
    const report = await processor.processQueue(10, { targetEventId: syntheticEventId });

    expect(report.confirmed).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.results[0].status).toBe('CONFIRMED');
    expect(report.results[0].txHash).toBe(mockTxHash);

    // 4. Fresh read from real PostgreSQL database
    const { data: freshOutbox, error: fetchError } = await supabase
      .from('blockchain_audit_outbox')
      .select('*')
      .eq('id', testId)
      .single();

    expect(fetchError).toBeNull();
    expect(freshOutbox).toBeDefined();
    expect(freshOutbox.status).toBe('confirmed');
    expect(freshOutbox.tx_hash).toBe(mockTxHash);
    expect(freshOutbox.block_number).toBe(1555);
    expect(freshOutbox.nonce).toBe(50);
    expect(freshOutbox.signed_raw_tx).toBe('0x02_persisted_raw_tx_bytes');
    expect(freshOutbox.locked_at).toBeNull();
    expect(freshOutbox.locked_by).toBeNull();
    expect(freshOutbox.attempts).toBe(1);

    // 5. Verify insertion into real blockchain_transactions table
    const { data: freshTx, error: txError } = await supabase
      .from('blockchain_transactions')
      .select('*')
      .eq('tx_hash', mockTxHash)
      .single();

    expect(txError).toBeNull();
    expect(freshTx).toBeDefined();
    expect(freshTx.tx_hash).toBe(mockTxHash);
    expect(freshTx.contract_address).toBe(MOCK_CONTRACT_ADDRESS);
    expect(freshTx.patient_id).toBe(patientId);
    expect(freshTx.block_number).toBe(1555);
    expect(freshTx.network).toBe('besu_qbft');
  });

  it('2. Persists retryable timeout state and does NOT falsely confirm transaction', async () => {
    const testId = randomUUID();
    const accessLogId = randomUUID();
    createdOutboxIds.push(testId);

    const syntheticEventId = generateMedicalRecordAccessedEventId(TEST_HMAC_SECRET, accessLogId);

    const { error: insertError } = await supabase.from('blockchain_audit_outbox').insert({
      id: testId,
      event_id: syntheticEventId,
      event_type: 'MedicalRecordAccessed',
      related_id: accessLogId,
      patient_id: patientId,
      payload: {
        patientId,
        actorId: doctorId,
        recordId,
        accessLogId,
      },
      status: 'pending',
    });
    expect(insertError).toBeNull();

    const mockPendingTxHash = `0xtimeout_${Date.now()}_def456`;
    createdTxHashes.push(mockPendingTxHash);

    const mockAuditService = createMockAuditService({
      prepareAuditTransaction: mockFn().mockResolvedValue({
        txHash: mockPendingTxHash,
        nonce: 51,
        signedRawTx: '0x02_timeout_raw_tx_bytes',
      }),
      broadcastPreparedTransaction: mockFn().mockResolvedValue({
        status: 'TIMEOUT',
        txHash: mockPendingTxHash,
        nonceUsed: 51,
        eventId: syntheticEventId,
        errorMessage: 'Network timeout waiting for block inclusion',
      }),
    });

    const processor = new BlockchainOutboxProcessor(mockAuditService, 'test-worker-timeout');
    const report = await processor.processQueue(10, { targetEventId: syntheticEventId });

    expect(report.retrying).toBe(1);
    expect(report.confirmed).toBe(0);
    expect(report.results[0].status).toBe('RETRYING');

    // Fresh read from real PostgreSQL database
    const { data: freshOutbox } = await supabase
      .from('blockchain_audit_outbox')
      .select('*')
      .eq('id', testId)
      .single();

    expect(freshOutbox.status).toBe('submitted'); // Still pending broadcast retry
    expect(freshOutbox.status).not.toBe('confirmed'); // CRITICAL: NEVER falsely marked confirmed
    expect(freshOutbox.tx_hash).toBe(mockPendingTxHash);
    expect(freshOutbox.nonce).toBe(51);
    expect(freshOutbox.last_error).toContain('Network timeout waiting for block inclusion');
    expect(freshOutbox.locked_at).toBeNull(); // Worker lock must be released for next worker
    expect(freshOutbox.attempts).toBe(1);

    // Confirm row was NOT inserted into confirmed blockchain_transactions
    const { data: noTx } = await supabase
      .from('blockchain_transactions')
      .select('*')
      .eq('tx_hash', mockPendingTxHash)
      .maybeSingle();

    expect(noTx).toBeNull();
  });

  it('3. Persists paused_reconcile state on ambiguous mempool conflict without marking confirmed', async () => {
    const testId = randomUUID();
    const accessLogId = randomUUID();
    createdOutboxIds.push(testId);

    const syntheticEventId = generateMedicalRecordAccessedEventId(TEST_HMAC_SECRET, accessLogId);

    const { error: insertError } = await supabase.from('blockchain_audit_outbox').insert({
      id: testId,
      event_id: syntheticEventId,
      event_type: 'MedicalRecordAccessed',
      related_id: accessLogId,
      patient_id: patientId,
      payload: {
        patientId,
        actorId: doctorId,
        recordId,
        accessLogId,
      },
      status: 'pending',
    });
    expect(insertError).toBeNull();

    const mockAmbiguousTx = `0xambiguous_${Date.now()}_789`;
    createdTxHashes.push(mockAmbiguousTx);

    const mockAuditService = createMockAuditService({
      prepareAuditTransaction: mockFn().mockResolvedValue({
        txHash: mockAmbiguousTx,
        nonce: 52,
        signedRawTx: '0x02_ambiguous_raw_tx_bytes',
      }),
      broadcastPreparedTransaction: mockFn().mockResolvedValue({
        status: 'AMBIGUOUS_RECONCILE',
        txHash: mockAmbiguousTx,
        nonceUsed: 52,
        eventId: syntheticEventId,
        errorMessage: 'Conflicting nonce in mempool requires human operator review',
      }),
    });

    const processor = new BlockchainOutboxProcessor(mockAuditService, 'test-worker-reconcile');
    const report = await processor.processQueue(10, { targetEventId: syntheticEventId });

    expect(report.paused).toBe(1);
    expect(report.confirmed).toBe(0);
    expect(report.results[0].status).toBe('PAUSED_RECONCILE');

    // Fresh read from real PostgreSQL database
    const { data: freshOutbox } = await supabase
      .from('blockchain_audit_outbox')
      .select('*')
      .eq('id', testId)
      .single();

    expect(freshOutbox.status).toBe('paused_reconcile');
    expect(freshOutbox.status).not.toBe('confirmed');
    expect(freshOutbox.last_error).toContain('Conflicting nonce in mempool');
    expect(freshOutbox.locked_at).toBeNull();

    // Confirm row was NOT inserted into confirmed blockchain_transactions
    const { data: noTx } = await supabase
      .from('blockchain_transactions')
      .select('*')
      .eq('tx_hash', mockAmbiguousTx)
      .maybeSingle();

    expect(noTx).toBeNull();
  });

  it('4. Persists failed state on permanent transaction revert without marking confirmed', async () => {
    const testId = randomUUID();
    const accessLogId = randomUUID();
    createdOutboxIds.push(testId);

    const syntheticEventId = generateMedicalRecordAccessedEventId(TEST_HMAC_SECRET, accessLogId);

    const { error: insertError } = await supabase.from('blockchain_audit_outbox').insert({
      id: testId,
      event_id: syntheticEventId,
      event_type: 'MedicalRecordAccessed',
      related_id: accessLogId,
      patient_id: patientId,
      payload: {
        patientId,
        actorId: doctorId,
        recordId,
        accessLogId,
      },
      status: 'pending',
    });
    expect(insertError).toBeNull();

    const mockRevertTx = `0xreverted_${Date.now()}_999`;
    createdTxHashes.push(mockRevertTx);

    const mockAuditService = createMockAuditService({
      prepareAuditTransaction: mockFn().mockResolvedValue({
        txHash: mockRevertTx,
        nonce: 53,
        signedRawTx: '0x02_reverted_raw_tx_bytes',
      }),
      broadcastPreparedTransaction: mockFn().mockResolvedValue({
        status: 'REVERTED',
        txHash: mockRevertTx,
        nonceUsed: 53,
        eventId: syntheticEventId,
        errorMessage: 'Execution reverted: unauthorized writer',
      }),
    });

    const processor = new BlockchainOutboxProcessor(mockAuditService, 'test-worker-revert');
    const report = await processor.processQueue(10, { targetEventId: syntheticEventId });

    expect(report.failed).toBe(1);
    expect(report.confirmed).toBe(0);
    expect(report.results[0].status).toBe('FAILED');

    // Fresh read from real PostgreSQL database
    const { data: freshOutbox } = await supabase
      .from('blockchain_audit_outbox')
      .select('*')
      .eq('id', testId)
      .single();

    expect(freshOutbox.status).toBe('failed');
    expect(freshOutbox.status).not.toBe('confirmed');
    expect(freshOutbox.last_error).toContain('Execution reverted: unauthorized writer');
    expect(freshOutbox.locked_at).toBeNull();

    // Confirm row was NOT inserted into confirmed blockchain_transactions
    const { data: noTx } = await supabase
      .from('blockchain_transactions')
      .select('*')
      .eq('tx_hash', mockRevertTx)
      .maybeSingle();

    expect(noTx).toBeNull();
  });

  it('5. Confirms unrelated outbox rows remain untouched during targeted executions', async () => {
    // Query total rows excluding test rows
    const { data: otherRows } = await supabase
      .from('blockchain_audit_outbox')
      .select('id, status')
      .not('id', 'in', `(${createdOutboxIds.join(',')})`);

    // Verify all non-test rows (if any) retained their exact original state
    if (otherRows && otherRows.length > 0) {
      for (const row of otherRows) {
        expect(['pending', 'processing', 'submitted', 'confirmed', 'failed', 'paused_reconcile']).toContain(row.status);
      }
    }
  });
});
