import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { getBlockchainConfig, resetBlockchainConfigCache } from '@/services/blockchain/config';

describe('Blockchain Configuration Service', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    resetBlockchainConfigCache();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should throw if SMART_CONTRACT_ADDRESS is missing', () => {
    delete process.env.SMART_CONTRACT_ADDRESS;
    delete process.env.NEXT_PUBLIC_SMART_CONTRACT_ADDRESS;
    expect(() => getBlockchainConfig()).toThrow(/Invalid or missing SMART_CONTRACT_ADDRESS/);
  });

  it('should throw if SMART_CONTRACT_ADDRESS is malformed', () => {
    process.env.SMART_CONTRACT_ADDRESS = '0xinvalid';
    expect(() => getBlockchainConfig()).toThrow(/Invalid or missing SMART_CONTRACT_ADDRESS/);
  });

  it('should throw if AUDIT_WRITER_PRIVATE_KEY is missing', () => {
    process.env.SMART_CONTRACT_ADDRESS = '0x1234567890123456789012345678901234567890';
    delete process.env.AUDIT_WRITER_PRIVATE_KEY;
    delete process.env.DEPLOYER_PRIVATE_KEY;
    expect(() => getBlockchainConfig()).toThrow(/Invalid or missing AUDIT_WRITER_PRIVATE_KEY/);
  });

  it('should throw if BLOCKCHAIN_HMAC_SECRET is missing or less than 32 chars', () => {
    process.env.SMART_CONTRACT_ADDRESS = '0x1234567890123456789012345678901234567890';
    process.env.AUDIT_WRITER_PRIVATE_KEY = '0x' + 'a'.repeat(64);
    process.env.BLOCKCHAIN_HMAC_SECRET = 'short-secret';
    expect(() => getBlockchainConfig()).toThrow(/Invalid or missing BLOCKCHAIN_HMAC_SECRET/);
  });

  it('should successfully load valid configuration', () => {
    process.env.SMART_CONTRACT_ADDRESS = '0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840';
    process.env.AUDIT_WRITER_PRIVATE_KEY = '0x' + '1'.repeat(64);
    process.env.BLOCKCHAIN_HMAC_SECRET = 'super-secret-hmac-key-at-least-thirty-two-chars!';
    process.env.EVM_RPC_URL = 'http://127.0.0.1:8545';

    const config = getBlockchainConfig();
    expect(config.chainId).toBe(1337);
    expect(config.rpcUrl).toBe('http://127.0.0.1:8545');
    expect(config.contractAddress).toBe('0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840');
    expect(config.auditWriterPrivateKey).toBe('0x' + '1'.repeat(64));
    expect(config.hmacSecret).toBe('super-secret-hmac-key-at-least-thirty-two-chars!');
  });
});
