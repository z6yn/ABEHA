/**
 * Phase 5.4B: Synthetic Besu QBFT Live Smoke Test
 *
 * Verifies end-to-end outbox worker processing with:
 * - Real local Hyperledger Besu QBFT network (http://127.0.0.1:8545, chainId: 1337)
 * - Already-deployed contract (0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840)
 * - Dedicated audit writer signer (0x467c1eb2A90b303Cddbb535dA542c4810aC302F2)
 * - Exactly ONE synthetic MedicalRecordAccessed outbox event
 * - Isolated test database harness (ZERO remote Supabase mutation)
 * - Unrelated outbox preservation verification
 * - Replay protection verification
 * - Privacy verification (zero raw PII on-chain)
 */

import fs from 'fs';
import path from 'path';
import { ethers } from 'ethers';

// 1. Preload local environment variables safely
function preloadLocalEnv() {
  const envPaths = [path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), '.env')];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const lines = content.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          if (key && !process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}
preloadLocalEnv();

// Explicitly opt in for live smoke test
process.env.CONFIRM_LIVE_EXECUTION = 'true';

import { getBlockchainConfig } from '../services/blockchain/config';
import {
  getBlockchainHmacSecret,
  generateMedicalRecordAccessedEventId,
  generateSubjectHash,
  generateActorHash,
  generateRecordHash,
} from '../services/blockchain/privacy';
import { BlockchainAuditLedgerService, ABEH_AUDIT_LEDGER_ABI } from '../services/blockchain/audit-ledger';
import { BlockchainOutboxProcessor, OutboxJobRecord } from '../services/blockchain/outbox';

// --- IN-MEMORY ISOLATED DATABASE HARNESS ---
class IsolatedDatabaseHarness {
  public outboxRows: Map<string, OutboxJobRecord> = new Map();
  public txRows: Map<string, any> = new Map();
  public leases: Map<string, any> = new Map();
  public currentFence = 1;

  constructor(initialJobs: OutboxJobRecord[]) {
    for (const job of initialJobs) {
      this.outboxRows.set(job.id, { ...job });
    }
  }

  public getClient() {
    const self = this;

    return {
      rpc: async (func: string, params?: any) => {
        if (func === 'rpc_acquire_worker_lease') {
          self.currentFence += 1;
          self.leases.set('outbox_worker', {
            worker_id: params?.p_worker_id,
            fence_token: self.currentFence,
            expires_at: new Date(Date.now() + 60000).toISOString(),
          });
          return { data: { acquired: true, fenceToken: self.currentFence }, error: null };
        }
        if (func === 'rpc_release_worker_lease') {
          return { data: { released: true }, error: null };
        }
        return { data: null, error: new Error(`Unknown RPC ${func}`) };
      },
      from: (table: string) => {
        if (table === 'blockchain_worker_leases') {
          return {
            select: () => ({
              eq: (col: string, val: any) => ({
                single: async () => {
                  const lease = self.leases.get(val);
                  return { data: lease ?? null, error: null };
                },
              }),
            }),
          };
        }

        if (table === 'blockchain_transactions') {
          return {
            upsert: async (row: any) => {
              self.txRows.set(row.tx_hash, { ...row });
              return { data: row, error: null };
            },
          };
        }

        if (table === 'blockchain_audit_outbox') {
          return {
            select: () => ({
              or: (orFilter: string) => ({
                order: () => ({
                  limit: async (lim: number) => {
                    const jobs = Array.from(self.outboxRows.values()).slice(0, lim);
                    return { data: jobs, error: null };
                  },
                }),
              }),
            }),
            update: (updates: Partial<OutboxJobRecord>) => {
              const filters: Array<{ col: string; val: any }> = [];
              const executeUpdate = () => {
                let target: OutboxJobRecord | undefined;
                for (const job of self.outboxRows.values()) {
                  let match = true;
                  for (const f of filters) {
                    if ((job as any)[f.col] !== f.val) {
                      match = false;
                      break;
                    }
                  }
                  if (match) {
                    target = job;
                    break;
                  }
                }
                if (target) {
                  Object.assign(target, updates);
                  self.outboxRows.set(target.id, target);
                  return { data: { ...target }, error: null };
                }
                return { data: null, error: new Error('Job not found for update') };
              };

              const createBuilder = () => ({
                eq: (col: string, val: any) => {
                  filters.push({ col, val });
                  return createBuilder();
                },
                select: () => ({
                  single: async () => executeUpdate(),
                }),
                then: (resolve: any, reject: any) => {
                  const res = executeUpdate();
                  return Promise.resolve(res).then(resolve, reject);
                },
              });

              return createBuilder();
            },
          };
        }

        throw new Error(`Unsupported table ${table}`);
      },
    };
  }
}

async function runSmokeTest() {
  console.log('===============================================================');
  console.log('ABEHA Phase 5.4B — Secure Worker & Synthetic Besu Smoke Test');
  console.log('===============================================================');

  // STEP 1: Preflight Verification
  console.log('\n--- Step 1: Preflight Verification ---');
  const config = getBlockchainConfig();
  const hmacSecret = getBlockchainHmacSecret();
  console.log('RPC Endpoint:           ', config.rpcUrl);
  console.log('Chain ID:               ', config.chainId);
  console.log('Contract Address:       ', config.contractAddress);
  console.log('HMAC Secret Configured: ', true);

  if (config.rpcUrl !== 'http://127.0.0.1:8545') {
    throw new Error(`BLOCKED: EVM_RPC_URL must be local http://127.0.0.1:8545, got ${config.rpcUrl}`);
  }
  if (config.chainId !== 1337) {
    throw new Error(`BLOCKED: chainId must be 1337, got ${config.chainId}`);
  }

  const provider = new ethers.JsonRpcProvider(config.rpcUrl);
  const net = await provider.getNetwork();
  if (Number(net.chainId) !== 1337) {
    throw new Error(`BLOCKED: Live network chainId is ${net.chainId}, expected 1337`);
  }

  // Verify Bytecode
  const onChainBytecode = await provider.getCode(config.contractAddress);
  if (!onChainBytecode || onChainBytecode === '0x') {
    throw new Error(`BLOCKED: No contract bytecode found at ${config.contractAddress}`);
  }
  console.log('Contract Bytecode Size: ', onChainBytecode.length, 'characters (Verified)');

  // Verify Signer and AUDIT_WRITER_ROLE
  const auditService = new BlockchainAuditLedgerService();
  const readiness = await auditService.verifyReadiness();
  console.log('Signer Public Address:  ', readiness.signerAddress);
  console.log('Signer is AUDIT_WRITER: ', readiness.isWriter);
  console.log('Ledger Ready:           ', readiness.ready);

  if (!readiness.ready || !readiness.isWriter) {
    throw new Error(`BLOCKED: Signer ${readiness.signerAddress} does not have AUDIT_WRITER_ROLE on contract`);
  }

  const contract = new ethers.Contract(config.contractAddress, ABEH_AUDIT_LEDGER_ABI, provider);
  const initialTotalEvents = await contract.totalEventsRecorded();
  console.log('Initial Total Events:   ', initialTotalEvents.toString());

  // STEP 2: Create Isolated Synthetic Event
  console.log('\n--- Step 2: Prepare Isolated Synthetic Event ---');
  const timestamp = Date.now();
  const synthAccessLogId = `synth-access-log-${timestamp}`;
  const synthPatientId = `synth-patient-${timestamp}`;
  const synthDoctorId = `synth-doctor-${timestamp}`;
  const synthRecordId = `synth-record-${timestamp}`;
  const synthIpfsCid = `mock:ipfs:bafybeih6m...synthetic-${timestamp}`;

  const canonicalEventId = generateMedicalRecordAccessedEventId(hmacSecret, synthAccessLogId);
  const expectedSubjectHash = generateSubjectHash(hmacSecret, synthPatientId);
  const expectedActorHash = generateActorHash(hmacSecret, synthDoctorId);
  const expectedRecordHash = generateRecordHash(hmacSecret, synthRecordId, synthIpfsCid);

  console.log('Synthetic Access Log ID:', synthAccessLogId);
  console.log('Deterministic Event ID: ', canonicalEventId);
  console.log('Derived Subject Hash:   ', expectedSubjectHash);
  console.log('Derived Actor Hash:     ', expectedActorHash);
  console.log('Derived Record Hash:    ', expectedRecordHash);

  // Check event not previously registered
  const alreadyOnChain = await auditService.isEventRegistered(canonicalEventId);
  if (alreadyOnChain) {
    throw new Error(`BLOCKED: Synthetic event ${canonicalEventId} is already registered on chain!`);
  }

  const syntheticJob: OutboxJobRecord = {
    id: `smoke-job-${timestamp}`,
    event_id: canonicalEventId,
    event_type: 'MedicalRecordAccessed',
    related_id: synthAccessLogId,
    patient_id: synthPatientId,
    payload: {
      accessLogId: synthAccessLogId,
      patientId: synthPatientId,
      actorId: synthDoctorId,
      recordId: synthRecordId,
      ipfsCid: synthIpfsCid,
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
    max_attempts: 5,
    last_error: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const unrelatedJob: OutboxJobRecord = {
    id: `unrelated-job-${timestamp}`,
    event_id: `pending:unrelated:${timestamp}`,
    event_type: 'ConsentGranted',
    related_id: `unrelated-req-${timestamp}`,
    patient_id: `unrelated-pat-${timestamp}`,
    payload: {
      requestId: `unrelated-req-${timestamp}`,
      patientId: `unrelated-pat-${timestamp}`,
      actorId: `unrelated-doc-${timestamp}`,
      recordId: `unrelated-rec-${timestamp}`,
      accessType: 'view',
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
    max_attempts: 5,
    last_error: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const dbHarness = new IsolatedDatabaseHarness([syntheticJob, unrelatedJob]);
  const mockDbClient = dbHarness.getClient();

  // STEP 3: Execute Outbox Worker for Synthetic Event Only
  console.log('\n--- Step 3: Execute Worker for Synthetic Event Only ---');
  const workerId = `smoke-worker-${timestamp}`;
  const processor = new BlockchainOutboxProcessor(auditService, workerId, mockDbClient);

  const report = await processor.processQueue(1, {
    dryRun: false,
    candidateJobs: [syntheticJob, unrelatedJob],
    targetEventId: canonicalEventId,
    dbClient: mockDbClient,
  });

  console.log('Worker Execution Report:', JSON.stringify(report, null, 2));

  if (report.confirmed !== 1) {
    throw new Error(`Smoke test failed: expected 1 confirmed job, got ${report.confirmed}`);
  }

  const confirmedJobResult = report.results[0];
  const txHash = confirmedJobResult.txHash;
  if (!txHash) {
    throw new Error('Smoke test failed: missing transaction hash');
  }

  // STEP 4: Verify Live Besu Transaction Receipt & Event Emitted
  console.log('\n--- Step 4: Verify Transaction Receipt & On-Chain Event ---');
  console.log('Confirmed Tx Hash:      ', txHash);
  const receipt = await provider.getTransactionReceipt(txHash);
  if (!receipt) {
    throw new Error(`Transaction receipt for ${txHash} not found on Besu network`);
  }

  console.log('Receipt Status:         ', receipt.status === 1 ? '1 (SUCCESS)' : '0 (REVERTED)');
  console.log('Mined in Block:         ', receipt.blockNumber);
  console.log('Gas Used:               ', receipt.gasUsed.toString());

  if (receipt.status !== 1) {
    throw new Error(`Transaction ${txHash} reverted on chain`);
  }

  // Verify Event Log in Receipt
  const contractInterface = contract.interface;
  const eventFragment = contractInterface.getEvent('MedicalRecordAccessed');
  if (!eventFragment) {
    throw new Error('Event fragment MedicalRecordAccessed not found on interface');
  }
  const expectedTopic0 = eventFragment.topicHash;

  const matchingLog = receipt.logs.find(
    (log) => log.topics[0].toLowerCase() === expectedTopic0.toLowerCase()
  );
  if (!matchingLog) {
    throw new Error('Receipt does not contain MedicalRecordAccessed event topic');
  }

  const parsedLog = contractInterface.parseLog({
    topics: matchingLog.topics as string[],
    data: matchingLog.data,
  });

  if (!parsedLog) {
    throw new Error('Failed to parse event log from receipt');
  }

  console.log('Event Name:             ', parsedLog.name);
  console.log('Event Log eventId:      ', parsedLog.args.eventId);
  console.log('Event Log subjectHash:  ', parsedLog.args.subjectHash);
  console.log('Event Log actorHash:    ', parsedLog.args.actorHash);
  console.log('Event Log recordHash:   ', parsedLog.args.recordHash);

  if (parsedLog.args.eventId.toLowerCase() !== canonicalEventId.toLowerCase()) {
    throw new Error(`Event ID mismatch in log: expected ${canonicalEventId}, got ${parsedLog.args.eventId}`);
  }
  if (parsedLog.args.subjectHash.toLowerCase() !== expectedSubjectHash.toLowerCase()) {
    throw new Error('Subject hash mismatch in on-chain event log');
  }
  if (parsedLog.args.actorHash.toLowerCase() !== expectedActorHash.toLowerCase()) {
    throw new Error('Actor hash mismatch in on-chain event log');
  }
  if (parsedLog.args.recordHash.toLowerCase() !== expectedRecordHash.toLowerCase()) {
    throw new Error('Record hash mismatch in on-chain event log');
  }

  // STEP 5: Verify Contract Replay Protection
  console.log('\n--- Step 5: Verify On-Chain Replay Protection ---');
  const isRegisteredAfter = await auditService.isEventRegistered(canonicalEventId);
  console.log('isEventRegistered(canonicalEventId):', isRegisteredAfter);
  if (!isRegisteredAfter) {
    throw new Error('Contract did not register event in isEventRecorded mapping');
  }

  const newTotalEvents = await contract.totalEventsRecorded();
  console.log('New Total Events:       ', newTotalEvents.toString());
  if (newTotalEvents !== initialTotalEvents + BigInt(1)) {
    throw new Error(`totalEventsRecorded did not increment by 1 (was ${initialTotalEvents}, now ${newTotalEvents})`);
  }

  // Test Idempotent Worker Re-Run (Replay Prevention)
  console.log('Testing replay worker invocation on already-confirmed event...');
  const replayReport = await processor.processQueue(1, {
    dryRun: false,
    candidateJobs: [dbHarness.outboxRows.get(syntheticJob.id)!],
    targetEventId: canonicalEventId,
    dbClient: mockDbClient,
  });
  console.log('Replay Worker Report Status:', replayReport.results[0]?.status);
  if (replayReport.results[0]?.status !== 'CONFIRMED') {
    throw new Error('Replay worker failed to reconcile confirmed status safely');
  }

  // STEP 6: Verify Database Status Transitions & Isolation
  console.log('\n--- Step 6: Verify Database Row State & Row Isolation ---');
  const finalSyntheticRow = dbHarness.outboxRows.get(syntheticJob.id)!;
  console.log('Synthetic Row Final Status:', finalSyntheticRow.status);
  console.log('Synthetic Row Tx Hash:     ', finalSyntheticRow.tx_hash);
  console.log('Synthetic Row Block Number:', finalSyntheticRow.block_number);

  if (finalSyntheticRow.status !== 'confirmed') {
    throw new Error(`Database row failed to transition to confirmed (status: ${finalSyntheticRow.status})`);
  }
  if (finalSyntheticRow.tx_hash !== txHash) {
    throw new Error(`Database row tx_hash mismatch: expected ${txHash}, got ${finalSyntheticRow.tx_hash}`);
  }
  if (finalSyntheticRow.block_number !== receipt.blockNumber) {
    throw new Error(`Database row block_number mismatch: expected ${receipt.blockNumber}, got ${finalSyntheticRow.block_number}`);
  }

  // Verify Unrelated Row Unprocessed
  const finalUnrelatedRow = dbHarness.outboxRows.get(unrelatedJob.id)!;
  console.log('Unrelated Row Final Status:', finalUnrelatedRow.status);
  console.log('Unrelated Row Locked By:   ', finalUnrelatedRow.locked_by);
  console.log('Unrelated Row Attempts:    ', finalUnrelatedRow.attempts);

  if (finalUnrelatedRow.status !== 'pending' || finalUnrelatedRow.attempts !== 0) {
    throw new Error('SAFETY VIOLATION: Unrelated outbox job was modified or processed!');
  }

  // STEP 7: Privacy Verification (Zero Raw Identifiers)
  console.log('\n--- Step 7: Privacy Boundary Verification ---');
  const tx = await provider.getTransaction(txHash);
  if (!tx) {
    throw new Error('Could not retrieve transaction object');
  }
  const rawTxData = tx.data;
  const decodedTx = contractInterface.parseTransaction({ data: rawTxData });

  console.log('Called Function:        ', decodedTx?.name);
  console.log('Raw Patient ID in tx:   ', rawTxData.includes(Buffer.from(synthPatientId).toString('hex')));
  console.log('Raw Doctor ID in tx:    ', rawTxData.includes(Buffer.from(synthDoctorId).toString('hex')));
  console.log('Raw Record ID in tx:    ', rawTxData.includes(Buffer.from(synthRecordId).toString('hex')));
  console.log('Raw CID in tx:          ', rawTxData.includes(Buffer.from(synthIpfsCid).toString('hex')));

  if (
    rawTxData.includes(Buffer.from(synthPatientId).toString('hex')) ||
    rawTxData.includes(Buffer.from(synthDoctorId).toString('hex')) ||
    rawTxData.includes(Buffer.from(synthRecordId).toString('hex')) ||
    rawTxData.includes(Buffer.from(synthIpfsCid).toString('hex'))
  ) {
    throw new Error('PRIVACY VIOLATION: Raw identifier detected in transaction calldata');
  }

  console.log('\n===============================================================');
  console.log('PHASE 5.4B SYNTHETIC BESU SMOKE TEST: ALL CHECKS PASSED');
  console.log(`- Transaction Hash: ${txHash}`);
  console.log(`- Block Number:     ${receipt.blockNumber}`);
  console.log(`- Event Type:       MedicalRecordAccessed`);
  console.log(`- Receipt Status:   SUCCESS (1)`);
  console.log(`- Database Status:  CONFIRMED`);
  console.log(`- Total Events:     ${newTotalEvents.toString()}`);
  console.log('===============================================================');
}

runSmokeTest().catch((err) => {
  console.error('\nSMOKE TEST FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
