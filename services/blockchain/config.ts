/**
 * Server-only configuration for ABEHA Blockchain Audit Integration.
 * Strictly guards credentials against client-side exposure.
 */

if (typeof window !== 'undefined') {
  throw new Error('FATAL: services/blockchain/config.ts must NEVER be imported in browser context');
}

export interface BlockchainConfig {
  rpcUrl: string;
  chainId: number;
  contractAddress: string;
  auditWriterPrivateKey: string;
  hmacSecret: string;
}

let cachedConfig: BlockchainConfig | null = null;

/**
 * Validates and returns the server-side blockchain configuration.
 * Throws clear, descriptive errors if any mandatory variable is missing or malformed.
 */
export function getBlockchainConfig(): BlockchainConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const rpcUrl = process.env.EVM_RPC_URL || 'http://127.0.0.1:8545';
  const expectedChainId = 1337;

  const contractAddress = process.env.SMART_CONTRACT_ADDRESS || process.env.NEXT_PUBLIC_SMART_CONTRACT_ADDRESS;
  if (!contractAddress || !/^0x[a-fA-F0-9]{40}$/.test(contractAddress)) {
    throw new Error(
      `Invalid or missing SMART_CONTRACT_ADDRESS: ${contractAddress ? 'Malformed 0x address' : 'Not set in environment'}`
    );
  }

  // Transaction signer private key (must be dedicated AUDIT_WRITER or local deployer in dev)
  const auditWriterPrivateKey =
    process.env.AUDIT_WRITER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY;
  if (!auditWriterPrivateKey || !/^0x[a-fA-F0-9]{64}$/.test(auditWriterPrivateKey)) {
    throw new Error(
      'Invalid or missing AUDIT_WRITER_PRIVATE_KEY / DEPLOYER_PRIVATE_KEY: Must be a 32-byte 0x-prefixed hex string'
    );
  }

  // Dedicated HMAC secret for privacy-preserving identifier generation (minimum 32 bytes/characters)
  const hmacSecret = process.env.BLOCKCHAIN_HMAC_SECRET;
  if (!hmacSecret || hmacSecret.trim().length < 32) {
    throw new Error(
      'Invalid or missing BLOCKCHAIN_HMAC_SECRET: Must be configured with at least 32 characters for domain-separated HMAC identifier generation. Silent fallback is prohibited.'
    );
  }

  cachedConfig = {
    rpcUrl,
    chainId: expectedChainId,
    contractAddress,
    auditWriterPrivateKey,
    hmacSecret: hmacSecret.trim(),
  };

  return cachedConfig;
}

/**
 * Clears cached config for test isolation.
 */
export function resetBlockchainConfigCache(): void {
  cachedConfig = null;
}
