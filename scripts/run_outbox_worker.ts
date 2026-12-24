/**
 * Standalone manual runner for BlockchainOutboxProcessor.
 * Suitable for local development and dry-run validation.
 *
 * SAFETY RULES:
 * - DEFAULTS TO DRY RUN MODE.
 * - Dry run never acquires live worker leases, mutates database rows, reserves nonces,
 *   signs transactions, or broadcasts to Hyperledger Besu.
 * - Live execution requires explicit opt-in: --mode=live AND CONFIRM_LIVE_EXECUTION=true.
 * - Live execution is blocked until live Supabase migration 002 is applied and approved.
 * - Never prints credentials, private keys, signed raw transactions, or sensitive patient data.
 */

import fs from 'fs';
import path from 'path';

// Safely preload environment variables if present and not already defined. The first file to define
// a key wins, so outside production .env.development.local (local Supabase) takes precedence over
// .env.local, matching how `next dev` resolves the same files.
function preloadLocalEnv() {
  const envFiles = process.env.NODE_ENV === 'production'
    ? ['.env.local', '.env']
    : ['.env.development.local', '.env.local', '.env'];
  const envPaths = envFiles.map((file) => path.resolve(process.cwd(), file));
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

import { getBlockchainConfig } from '../services/blockchain/config';
import { getBlockchainHmacSecret } from '../services/blockchain/privacy';
import { BlockchainAuditLedgerService } from '../services/blockchain/audit-ledger';
import { BlockchainOutboxProcessor, OutboxJobRecord } from '../services/blockchain/outbox';

export interface RunnerOptions {
  mode: 'dry-run' | 'live';
  limit: number;
  targetEventId?: string;
  syntheticFixtures?: OutboxJobRecord[];
  dbClient?: any;
}

export interface RunnerResult {
  success: boolean;
  mode: 'dry-run' | 'live';
  readiness: {
    ready: boolean;
    chainId: number;
    blockNumber: number;
    signerAddress: string;
    isWriter: boolean;
    error?: string;
  };
  configSummary: {
    rpcUrl: string;
    chainId: number;
    contractConfigured: boolean;
    writerConfigured: boolean;
    hmacConfigured: boolean;
  };
  processedCount: number;
  report: {
    scanned: number;
    confirmed: number;
    failed: number;
    retrying: number;
    paused: number;
    results: Array<{
      jobId: string;
      eventId: string;
      status: string;
      error?: string;
    }>;
  };
  error?: string;
}

export async function runOutboxWorker(options?: Partial<RunnerOptions>): Promise<RunnerResult> {
  const mode = options?.mode ?? 'dry-run';
  const limit = options?.limit ?? 10;
  const isDryRun = mode === 'dry-run';

  // 1. Validate HMAC secret (required for all modes to derive and validate privacy hashes)
  let hmacConfigured = false;
  try {
    getBlockchainHmacSecret();
    hmacConfigured = true;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      mode,
      readiness: { ready: false, chainId: 0, blockNumber: 0, signerAddress: 'none', isWriter: false, error: errMsg },
      configSummary: {
        rpcUrl: 'unresolved',
        chainId: 0,
        contractConfigured: false,
        writerConfigured: false,
        hmacConfigured: false,
      },
      processedCount: 0,
      report: { scanned: 0, confirmed: 0, failed: 0, retrying: 0, paused: 0, results: [] },
      error: `HMAC configuration failed: ${errMsg}`,
    };
  }

  // 2. In live mode: strictly validate blockchain credentials and ledger readiness
  let config;
  let readiness: {
    ready: boolean;
    chainId: number;
    blockNumber: number;
    signerAddress: string;
    isWriter: boolean;
    error?: string;
  } = { ready: false, chainId: 0, blockNumber: 0, signerAddress: 'none', isWriter: false };
  let auditService: BlockchainAuditLedgerService | undefined;

  try {
    config = getBlockchainConfig();
    auditService = new BlockchainAuditLedgerService();
    readiness = await auditService.verifyReadiness();
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (!isDryRun) {
      return {
        success: false,
        mode,
        readiness,
        configSummary: {
          rpcUrl: 'unresolved',
          chainId: 0,
          contractConfigured: false,
          writerConfigured: false,
          hmacConfigured: true,
        },
        processedCount: 0,
        report: { scanned: 0, confirmed: 0, failed: 0, retrying: 0, paused: 0, results: [] },
        error: `Blockchain configuration error: ${errMsg}`,
      };
    }
    // In dry-run mode without live credentials, provide mock config summary
    config = {
      rpcUrl: process.env.EVM_RPC_URL || 'http://127.0.0.1:8545',
      chainId: 1337,
      contractAddress: process.env.SMART_CONTRACT_ADDRESS || '0x0000000000000000000000000000000000000000',
      auditWriterPrivateKey: '0x' + '0'.repeat(64),
    };
  }

  const configSummary = {
    rpcUrl: config.rpcUrl,
    chainId: config.chainId,
    contractConfigured: Boolean(config.contractAddress && config.contractAddress.startsWith('0x') && config.contractAddress !== '0x0000000000000000000000000000000000000000'),
    writerConfigured: Boolean(config.auditWriterPrivateKey && config.auditWriterPrivateKey.startsWith('0x') && config.auditWriterPrivateKey !== '0x' + '0'.repeat(64)),
    hmacConfigured,
  };

  // 3. Live mode safety gate: require explicit opt-in confirmation
  if (mode === 'live') {
    if (process.env.CONFIRM_LIVE_EXECUTION !== 'true') {
      return {
        success: false,
        mode: 'live',
        readiness,
        configSummary,
        processedCount: 0,
        report: { scanned: 0, confirmed: 0, failed: 0, retrying: 0, paused: 0, results: [] },
        error: 'BLOCKED: Live processing requires CONFIRM_LIVE_EXECUTION=true environment variable.',
      };
    }
    if (!readiness.ready) {
      return {
        success: false,
        mode: 'live',
        readiness,
        configSummary,
        processedCount: 0,
        report: { scanned: 0, confirmed: 0, failed: 0, retrying: 0, paused: 0, results: [] },
        error: `BLOCKED: Ledger is not ready for live processing (${readiness.error}).`,
      };
    }
  }

  // 4. Instantiate processor
  const workerId = `manual-runner-${Date.now()}`;
  const processor = new BlockchainOutboxProcessor(auditService, workerId, options?.dbClient);

  // 5. Execute processing (dry-run or live)
  const report = await processor.processQueue(limit, {
    dryRun: isDryRun,
    candidateJobs: options?.syntheticFixtures,
    targetEventId: options?.targetEventId,
    dbClient: options?.dbClient,
  });

  return {
    success: true,
    mode,
    readiness,
    configSummary,
    processedCount: report.results.length,
    report: {
      scanned: report.scanned,
      confirmed: report.confirmed,
      failed: report.failed,
      retrying: report.retrying,
      paused: report.paused,
      results: report.results.map((r) => ({
        jobId: r.jobId,
        eventId: r.eventId.slice(0, 18) + '...', // Anonymize full hash in logs
        status: r.status,
        error: r.error,
      })),
    },
  };
}

// CLI entry point
if (require.main === module) {
  const args = process.argv.slice(2);

  let mode: 'dry-run' | 'live' = 'dry-run';
  let limit = 10;
  let targetEventId: string | undefined;

  for (const arg of args) {
    if (arg === '--dry-run' || arg === '--mode=dry-run') {
      mode = 'dry-run';
    } else if (arg === '--live' || arg === '--mode=live') {
      mode = 'live';
    } else if (arg.startsWith('--limit=')) {
      const parsedLimit = parseInt(arg.split('=')[1], 10);
      if (isNaN(parsedLimit) || parsedLimit <= 0) {
        console.error(`[OutboxRunner] Error: Invalid --limit value: "${arg.split('=')[1]}". Must be a positive integer.`);
        process.exit(1);
      }
      limit = parsedLimit;
    } else if (arg.startsWith('--target-event-id=')) {
      targetEventId = arg.split('=')[1].trim();
    } else {
      console.error(`[OutboxRunner] Error: Unknown CLI argument: "${arg}".`);
      console.error(`Allowed arguments: --dry-run, --mode=dry-run, --live, --mode=live, --limit=<number>, --target-event-id=<id>`);
      process.exit(1);
    }
  }

  console.log(`[OutboxRunner] Starting manual runner in ${mode === 'live' ? 'LIVE' : 'DRY-RUN'} mode...`);

  runOutboxWorker({
    mode,
    limit,
    targetEventId,
  })
    .then((result) => {
      console.log(`[OutboxRunner] Execution completed: success=${result.success}, mode=${result.mode}`);
      console.log(`[OutboxRunner] Network readiness: chainId=${result.readiness.chainId}, ready=${result.readiness.ready}`);
      console.log(`[OutboxRunner] Jobs scanned: ${result.report.scanned}, processed: ${result.processedCount}`);
      if (result.error) {
        console.error(`[OutboxRunner] Error: ${result.error}`);
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error(`[OutboxRunner] Fatal error:`, err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
