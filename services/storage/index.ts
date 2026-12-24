/**
 * ABEHA — Storage Adapter Factory and Module Registry (Phase 5 Checkpoint 5.5A)
 *
 * Provides factory resolution for encrypted document storage:
 * - In production: strictly enforces PinataStorageAdapter; synthetic storage is prohibited.
 * - In development/test: defaults to SyntheticStorageAdapter for offline stability,
 *   or activates PinataStorageAdapter when STORAGE_PROVIDER=pinata is explicitly configured.
 */

import { type EncryptedStorageAdapter, type StorageProviderType } from './types';
import { PinataStorageAdapter, isValidIpfsCid } from './pinata';
import {
  SyntheticStorageAdapter,
  isSyntheticCid,
  getSyntheticEncryptedDocument,
  storeSyntheticEncryptedDocument,
} from './synthetic';

export * from './types';
export * from './descriptor';
export {
  PinataStorageAdapter,
  isValidIpfsCid,
  SyntheticStorageAdapter,
  isSyntheticCid,
  getSyntheticEncryptedDocument,
  storeSyntheticEncryptedDocument,
};

export interface StorageFactoryOptions {
  provider?: StorageProviderType;
  forcePinata?: boolean;
}

let cachedAdapter: EncryptedStorageAdapter | null = null;

/**
 * Returns the configured storage adapter.
 * Enforces production invariants: fails closed without synthetic fallback in production.
 */
export function getStorageAdapter(options?: StorageFactoryOptions): EncryptedStorageAdapter {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredProvider = options?.provider ?? process.env.STORAGE_PROVIDER;

  // 1. Production Security Invariant: Synthetic or unsupported storage is strictly prohibited
  if (isProduction) {
    if (configuredProvider && configuredProvider !== 'pinata') {
      throw new Error(
        `FATAL: Storage provider "${configuredProvider}" is strictly prohibited in production. Only "pinata" is permitted.`
      );
    }
    // In production, always return PinataStorageAdapter; fails closed if PINATA_JWT or network config is missing
    return new PinataStorageAdapter();
  }

  // 2. Explicit Pinata selection in non-production
  if (options?.forcePinata || configuredProvider === 'pinata') {
    return new PinataStorageAdapter();
  }

  // 3. Default to SyntheticStorageAdapter for development and offline testing
  return new SyntheticStorageAdapter();
}
