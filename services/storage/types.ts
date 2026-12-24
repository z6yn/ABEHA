/**
 * ABEHA — Storage Abstraction Interfaces and Configuration (Phase 5 Checkpoint 5.5A)
 *
 * Defines the unified storage contract for encrypted medical document envelopes.
 * Implemented by:
 * - SyntheticStorageAdapter (Local development & isolated offline testing)
 * - PinataStorageAdapter (Production-ready Pinata IPFS pinning and gateway retrieval)
 */

import { type EncryptedDocumentEnvelope } from '@/services/encryption/envelope';

export type StorageProviderType = 'pinata' | 'synthetic';
export type PinataNetworkVisibility = 'public' | 'private';

export interface StorageUploadResult {
  cid: string;
  sizeBytes: number;
  provider: StorageProviderType;
  isMock: boolean;
  network?: PinataNetworkVisibility;
  /** Provider-issued file ID (Pinata deletion/management reference); distinct from the CID. */
  fileId?: string;
  /** SHA-256 (hex) of the exact ciphertext-envelope bytes stored with the provider. */
  ciphertextSha256?: string;
}

export interface StorageRetrieveOptions {
  /** Network recorded at upload time; overrides the adapter's configured network. */
  network?: PinataNetworkVisibility;
  /** Trusted digest from application metadata; retrieval fails closed on mismatch. */
  expectedSha256?: string;
}

export interface StorageDeleteResult {
  deleted: boolean;
  notFound: boolean;
}

export interface EncryptedStorageAdapter {
  readonly providerName: StorageProviderType;

  /**
   * Uploads an AES-256-GCM encrypted document envelope.
   * NEVER accepts or transmits unencrypted plaintext medical records.
   */
  uploadEnvelope(envelope: EncryptedDocumentEnvelope): Promise<StorageUploadResult>;

  /**
   * Retrieves an encrypted document envelope by CID server-side.
   * Returns null if not found (HTTP 404).
   * Validates envelope structure and size limits before returning.
   */
  retrieveEnvelope(
    cid: string,
    options?: StorageRetrieveOptions
  ): Promise<EncryptedDocumentEnvelope | null>;

  /**
   * Deletes a stored object by provider file ID (never by CID or ABEHA record ID).
   * Optional: synthetic storage has no provider file IDs.
   */
  deleteEnvelope?(
    fileId: string,
    options?: { network?: PinataNetworkVisibility }
  ): Promise<StorageDeleteResult>;
}

export interface PinataStorageConfig {
  jwt: string;
  gatewayHost: string;
  gatewayToken?: string;
  apiUrl: string;
  uploadsUrl: string;
  timeoutMs: number;
  network: PinataNetworkVisibility;
  signedLinkExpiresS?: number;
}
