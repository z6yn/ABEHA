import { assertServerOnly } from './server-guard';

assertServerOnly('services/blockchain/audit-ledger.ts');

import { ethers } from 'ethers';
import { getBlockchainConfig } from './config';

// Canonical ABI for ABEHAuditLedger contract operations (Consent + Emergency Access + Medical Record Access)
export const ABEH_AUDIT_LEDGER_ABI = [
  'function isAuditWriter(address account) external view returns (bool)',
  'function isEventRegistered(bytes32 eventId) external view returns (bool)',
  'function totalEventsRecorded() external view returns (uint256)',
  'function recordConsentGranted(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 scopeHash, uint64 expiresAt) external',
  'function recordConsentRejected(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 reasonHash) external',
  'function recordConsentRevoked(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 reasonHash) external',
  'function recordEmergencyAccessRequested(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 reasonHash) external',
  'function recordEmergencyAccessGranted(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 reasonHash, uint64 expiresAt) external',
  'function recordEmergencyAccessExpired(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash) external',
  'function recordMedicalRecordAccessed(bytes32 eventId, bytes32 subjectHash, bytes32 actorHash, bytes32 recordHash) external',
  'event ConsentGranted(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 scopeHash, uint64 expiresAt, uint256 timestamp)',
  'event ConsentRejected(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 reasonHash, uint256 timestamp)',
  'event ConsentRevoked(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 reasonHash, uint256 timestamp)',
  'event EmergencyAccessRequested(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 reasonHash, uint256 timestamp)',
  'event EmergencyAccessGranted(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 reasonHash, uint64 expiresAt, uint256 timestamp)',
  'event EmergencyAccessExpired(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, uint256 timestamp)',
  'event MedicalRecordAccessed(bytes32 indexed eventId, bytes32 indexed subjectHash, bytes32 indexed actorHash, bytes32 recordHash, uint256 timestamp)',
] as const;

// Precomputed keccak256 event signature topics
export const EVENT_TOPICS = {
  ConsentGranted: ethers.id('ConsentGranted(bytes32,bytes32,bytes32,bytes32,uint64,uint256)'),
  ConsentRejected: ethers.id('ConsentRejected(bytes32,bytes32,bytes32,bytes32,uint256)'),
  ConsentRevoked: ethers.id('ConsentRevoked(bytes32,bytes32,bytes32,bytes32,uint256)'),
  EmergencyAccessRequested: ethers.id('EmergencyAccessRequested(bytes32,bytes32,bytes32,bytes32,uint256)'),
  EmergencyAccessGranted: ethers.id('EmergencyAccessGranted(bytes32,bytes32,bytes32,bytes32,uint64,uint256)'),
  EmergencyAccessExpired: ethers.id('EmergencyAccessExpired(bytes32,bytes32,bytes32,uint256)'),
  MedicalRecordAccessed: ethers.id('MedicalRecordAccessed(bytes32,bytes32,bytes32,bytes32,uint256)'),
} as const;

export type BlockchainAuditEventName = keyof typeof EVENT_TOPICS;

export type BlockchainAuditStatus =
  | 'CONFIRMED'
  | 'ALREADY_RECORDED'
  | 'SUBMITTED_PENDING'
  | 'REVERTED'
  | 'RPC_ERROR'
  | 'TIMEOUT'
  | 'AMBIGUOUS_RECONCILE';

export interface BlockchainAuditResult {
  status: BlockchainAuditStatus;
  txHash?: string;
  blockNumber?: number;
  nonceUsed?: number;
  eventId: string;
  errorMessage?: string;
}

export interface BlockchainHashPayload {
  eventId: string;
  subjectHash: string;
  actorHash: string;
  scopeHash?: string;
  reasonHash?: string;
  recordHash?: string;
  expiresAt?: number;
}

export interface PreparedTransaction {
  txHash: string;
  nonce: number;
  signedRawTx: string;
}

export class BlockchainAuditLedgerService {
  private provider: ethers.JsonRpcProvider;
  private signer: ethers.Wallet;
  private contract: ethers.Contract;
  private contractAddress: string;
  private expectedChainId: number;

  constructor() {
    const config = getBlockchainConfig();
    this.provider = new ethers.JsonRpcProvider(config.rpcUrl, undefined, {
      staticNetwork: ethers.Network.from(config.chainId),
    });
    this.signer = new ethers.Wallet(config.auditWriterPrivateKey, this.provider);
    this.contractAddress = ethers.getAddress(config.contractAddress);
    this.expectedChainId = config.chainId;
    this.contract = new ethers.Contract(this.contractAddress, ABEH_AUDIT_LEDGER_ABI, this.signer);
  }

  public getSignerAddress(): string {
    return this.signer.address;
  }

  public getContractAddress(): string {
    return this.contractAddress;
  }

  /**
   * Validates RPC connectivity, network chain ID, contract code, and AUDIT_WRITER_ROLE.
   */
  public async verifyReadiness(): Promise<{
    ready: boolean;
    chainId: number;
    blockNumber: number;
    signerAddress: string;
    isWriter: boolean;
    error?: string;
  }> {
    try {
      const network = await this.provider.getNetwork();
      const currentChainId = Number(network.chainId);
      if (currentChainId !== this.expectedChainId) {
        return {
          ready: false,
          chainId: currentChainId,
          blockNumber: 0,
          signerAddress: this.signer.address,
          isWriter: false,
          error: `Chain ID mismatch: expected ${this.expectedChainId}, got ${currentChainId}`,
        };
      }

      const blockNumber = await this.provider.getBlockNumber();
      const code = await this.provider.getCode(this.contractAddress);
      if (!code || code === '0x') {
        return {
          ready: false,
          chainId: currentChainId,
          blockNumber,
          signerAddress: this.signer.address,
          isWriter: false,
          error: `No contract bytecode found at ${this.contractAddress}`,
        };
      }

      const isWriter = await this.contract.isAuditWriter(this.signer.address);
      if (!isWriter) {
        return {
          ready: false,
          chainId: currentChainId,
          blockNumber,
          signerAddress: this.signer.address,
          isWriter: false,
          error: `Signer ${this.signer.address} does not have AUDIT_WRITER_ROLE on contract`,
        };
      }

      return {
        ready: true,
        chainId: currentChainId,
        blockNumber,
        signerAddress: this.signer.address,
        isWriter: true,
      };
    } catch (err) {
      return {
        ready: false,
        chainId: 0,
        blockNumber: 0,
        signerAddress: this.signer.address,
        isWriter: false,
        error: `RPC connection error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * Checks whether an event ID is already registered on-chain (replay check).
   */
  public async isEventRegistered(eventId: string): Promise<boolean> {
    try {
      return await this.contract.isEventRegistered(eventId);
    } catch (err) {
      console.warn(`[AuditLedger] Failed to check event registration for ${eventId}:`, err);
      return false;
    }
  }

  /**
   * Gets current mined nonce for the audit writer account.
   */
  public async getLatestNonce(): Promise<number> {
    return await this.provider.getTransactionCount(this.signer.address, 'latest');
  }

  /**
   * Gets current pending nonce (including mempool) for the audit writer account.
   */
  public async getPendingNonce(): Promise<number> {
    return await this.provider.getTransactionCount(this.signer.address, 'pending');
  }

  /**
   * Pre-populates and signs an audit transaction BEFORE broadcast.
   * Supports all 7 ABEHA lifecycle events (Consent, Emergency Access, Medical Record Access).
   * Persisting signedRawTx and txHash prior to sending eliminates the unknown broadcast critical window.
   */
  public async prepareAuditTransaction(
    eventType: BlockchainAuditEventName,
    payload: BlockchainHashPayload,
    explicitNonce?: number
  ): Promise<PreparedTransaction> {
    const nonce = explicitNonce ?? (await this.getLatestNonce());

    let populated: ethers.ContractTransaction;
    if (eventType === 'ConsentGranted') {
      if (!payload.scopeHash || !payload.expiresAt) {
        throw new Error('Missing scopeHash or expiresAt for ConsentGranted');
      }
      populated = await this.contract.recordConsentGranted.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.scopeHash,
        BigInt(payload.expiresAt),
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'ConsentRejected') {
      if (!payload.reasonHash) {
        throw new Error('Missing reasonHash for ConsentRejected');
      }
      populated = await this.contract.recordConsentRejected.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.reasonHash,
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'ConsentRevoked') {
      if (!payload.reasonHash) {
        throw new Error('Missing reasonHash for ConsentRevoked');
      }
      populated = await this.contract.recordConsentRevoked.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.reasonHash,
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'EmergencyAccessRequested') {
      if (!payload.reasonHash) {
        throw new Error('Missing reasonHash for EmergencyAccessRequested');
      }
      populated = await this.contract.recordEmergencyAccessRequested.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.reasonHash,
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'EmergencyAccessGranted') {
      if (!payload.reasonHash || !payload.expiresAt) {
        throw new Error('Missing reasonHash or expiresAt for EmergencyAccessGranted');
      }
      populated = await this.contract.recordEmergencyAccessGranted.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.reasonHash,
        BigInt(payload.expiresAt),
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'EmergencyAccessExpired') {
      populated = await this.contract.recordEmergencyAccessExpired.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        { gasPrice: 0, nonce }
      );
    } else if (eventType === 'MedicalRecordAccessed') {
      if (!payload.recordHash) {
        throw new Error('Missing recordHash for MedicalRecordAccessed');
      }
      populated = await this.contract.recordMedicalRecordAccessed.populateTransaction(
        payload.eventId,
        payload.subjectHash,
        payload.actorHash,
        payload.recordHash,
        { gasPrice: 0, nonce }
      );
    } else {
      throw new Error(`Unsupported event type: ${eventType}`);
    }

    populated.chainId = BigInt(this.expectedChainId);
    populated.nonce = nonce;
    populated.gasPrice = BigInt(0);

    // Estimate gas or set safe default for QBFT audit ledger
    if (!populated.gasLimit) {
      try {
        populated.gasLimit = await this.provider.estimateGas(populated);
      } catch {
        populated.gasLimit = BigInt(300000);
      }
    }

    const signedRawTx = await this.signer.signTransaction(populated);
    const txHash = ethers.keccak256(signedRawTx);

    return {
      txHash,
      nonce,
      signedRawTx,
    };
  }

  /**
   * Backwards-compatible alias for existing consent callers.
   */
  public async prepareConsentTransaction(
    eventType: 'ConsentGranted' | 'ConsentRejected' | 'ConsentRevoked',
    payload: BlockchainHashPayload,
    explicitNonce?: number
  ): Promise<PreparedTransaction> {
    return this.prepareAuditTransaction(eventType, payload, explicitNonce);
  }

  /**
   * Broadcasts a previously signed raw transaction and awaits verified receipt.
   */
  public async broadcastPreparedTransaction(
    prepared: PreparedTransaction,
    expectedEventName: BlockchainAuditEventName,
    eventId: string
  ): Promise<BlockchainAuditResult> {
    try {
      // 1. Replay check before broadcast
      if (await this.isEventRegistered(eventId)) {
        return {
          status: 'ALREADY_RECORDED',
          eventId,
          txHash: prepared.txHash,
          nonceUsed: prepared.nonce,
        };
      }

      // 2. Broadcast raw transaction
      let txResponse: ethers.TransactionResponse;
      try {
        txResponse = await this.provider.broadcastTransaction(prepared.signedRawTx);
      } catch (broadcastError: unknown) {
        const errorMsg = broadcastError instanceof Error ? broadcastError.message : String(broadcastError);

        // Check if already in chain or mempool
        if (errorMsg.includes('DuplicateEventId') || (await this.isEventRegistered(eventId))) {
          return {
            status: 'ALREADY_RECORDED',
            eventId,
            txHash: prepared.txHash,
            nonceUsed: prepared.nonce,
          };
        }

        if (errorMsg.includes('already known') || errorMsg.includes('known transaction')) {
          // Transaction was already received by Besu mempool; wait for receipt
          txResponse = (await this.provider.getTransaction(prepared.txHash)) as ethers.TransactionResponse;
        } else if (errorMsg.includes('revert') || errorMsg.includes('execution reverted')) {
          return {
            status: 'REVERTED',
            eventId,
            txHash: prepared.txHash,
            nonceUsed: prepared.nonce,
            errorMessage: errorMsg,
          };
        } else {
          return {
            status: 'RPC_ERROR',
            eventId,
            txHash: prepared.txHash,
            nonceUsed: prepared.nonce,
            errorMessage: errorMsg,
          };
        }
      }

      // 3. Await receipt with timeout (20s)
      let receipt: ethers.TransactionReceipt | null = null;
      try {
        if (txResponse && typeof txResponse.wait === 'function') {
          receipt = await txResponse.wait(1, 20000);
        } else {
          receipt = await this.provider.waitForTransaction(prepared.txHash, 1, 20000);
        }
      } catch (waitError: unknown) {
        const errorMsg = waitError instanceof Error ? waitError.message : String(waitError);

        if (await this.isEventRegistered(eventId)) {
          return {
            status: 'CONFIRMED',
            txHash: prepared.txHash,
            nonceUsed: prepared.nonce,
            eventId,
          };
        }

        return {
          status: 'TIMEOUT',
          txHash: prepared.txHash,
          nonceUsed: prepared.nonce,
          eventId,
          errorMessage: `Receipt confirmation timed out: ${errorMsg}`,
        };
      }

      if (!receipt) {
        return {
          status: 'TIMEOUT',
          txHash: prepared.txHash,
          nonceUsed: prepared.nonce,
          eventId,
          errorMessage: 'No receipt returned by RPC provider',
        };
      }

      // 4. Verify receipt status, target address, and event emission
      const verification = this.verifyReceiptIntegrity(receipt, expectedEventName, eventId, prepared.txHash);
      if (!verification.valid) {
        return {
          status: 'REVERTED',
          txHash: prepared.txHash,
          blockNumber: receipt.blockNumber,
          nonceUsed: prepared.nonce,
          eventId,
          errorMessage: verification.error,
        };
      }

      return {
        status: 'CONFIRMED',
        txHash: prepared.txHash,
        blockNumber: receipt.blockNumber,
        nonceUsed: prepared.nonce,
        eventId,
      };
    } catch (unexpectedError: unknown) {
      return {
        status: 'RPC_ERROR',
        eventId,
        txHash: prepared.txHash,
        nonceUsed: prepared.nonce,
        errorMessage: unexpectedError instanceof Error ? unexpectedError.message : String(unexpectedError),
      };
    }
  }

  /**
   * Verifies receipt status, contract address, event topic, and indexed eventId.
   */
  public verifyReceiptIntegrity(
    receipt: ethers.TransactionReceipt,
    expectedEventName: BlockchainAuditEventName,
    expectedEventId: string,
    expectedTxHash?: string
  ): { valid: boolean; error?: string } {
    if (receipt.status !== 1) {
      return { valid: false, error: 'Transaction reverted on-chain (status 0)' };
    }

    if (!receipt.to || receipt.to.toLowerCase() !== this.contractAddress.toLowerCase()) {
      return {
        valid: false,
        error: `Transaction target mismatch: expected ${this.contractAddress}, got ${receipt.to}`,
      };
    }

    if (expectedTxHash && receipt.hash.toLowerCase() !== expectedTxHash.toLowerCase()) {
      return {
        valid: false,
        error: `Transaction hash mismatch: expected ${expectedTxHash}, got ${receipt.hash}`,
      };
    }

    // Verify event emission in logs
    const expectedTopic = EVENT_TOPICS[expectedEventName];
    const normalizedEventId = expectedEventId.toLowerCase();

    const matchingLog = receipt.logs.find((log) => {
      if (log.address.toLowerCase() !== this.contractAddress.toLowerCase()) {
        return false;
      }
      if (!log.topics || log.topics.length < 2) {
        return false;
      }
      const topic0 = log.topics[0].toLowerCase();
      const topic1 = log.topics[1].toLowerCase();
      return topic0 === expectedTopic.toLowerCase() && topic1 === normalizedEventId;
    });

    if (!matchingLog) {
      return {
        valid: false,
        error: `Receipt does not contain expected ${expectedEventName} log with eventId ${expectedEventId}`,
      };
    }

    return { valid: true };
  }

  /**
   * Queries transaction status by hash for reconciliation.
   */
  public async getTransactionReceipt(txHash: string): Promise<ethers.TransactionReceipt | null> {
    try {
      return await this.provider.getTransactionReceipt(txHash);
    } catch {
      return null;
    }
  }

  /**
   * Queries raw transaction from mempool or chain.
   */
  public async getTransaction(txHash: string): Promise<ethers.TransactionResponse | null> {
    try {
      return await this.provider.getTransaction(txHash);
    } catch {
      return null;
    }
  }
}

// Singleton server-side instance
let auditLedgerInstance: BlockchainAuditLedgerService | null = null;

export function getBlockchainAuditLedger(): BlockchainAuditLedgerService {
  if (!auditLedgerInstance) {
    auditLedgerInstance = new BlockchainAuditLedgerService();
  }
  return auditLedgerInstance;
}

export function resetBlockchainAuditLedger(): void {
  auditLedgerInstance = null;
}
