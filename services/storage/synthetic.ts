/**
 * ABEHA — Local Synthetic Encrypted Storage Adapter (Phase 5 Checkpoint 5.3B / 5.5A)
 *
 * Provides isolated local storage retrieval and staging for synthetic encrypted medical documents
 * without contacting remote IPFS or Pinata gateways.
 *
 * SECURITY INVARIANTS:
 * - Local / Offline only: Never transmits synthetic fixtures to public gateways.
 * - Structure and bounds checking: Validates envelope fields and payload sizes.
 * - Fictitious documents only: Used exclusively for synthetic demonstration data.
 * - Zero secret leakage: Never exposes encryption keys or master secret references.
 * - Production prohibited: Synthetic adapter is strictly forbidden in production mode.
 */

import crypto from 'crypto';
import {
  type EncryptedDocumentEnvelope,
  localSyntheticDocumentStore,
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  MAX_CIPHERTEXT_BASE64_LENGTH,
  MAX_FILE_SIZE_BYTES,
  GCM_IV_LENGTH,
  GCM_TAG_LENGTH,
  HKDF_SALT_LENGTH,
  provisionSyntheticDocumentFixtures,
  toOpaqueEnvelope,
} from '@/services/encryption/envelope';
import {
  type EncryptedStorageAdapter,
  type StorageUploadResult,
} from './types';

/**
 * Checks if a given CID represents a local synthetic mock document.
 */
export function isSyntheticCid(cid: string | null | undefined): boolean {
  if (!cid || typeof cid !== 'string') return false;
  return (
    cid.startsWith('mock:ipfs:') ||
    cid.startsWith('bafybeimock') ||
    cid.includes('example0000000000000000000000000000000000')
  );
}

/**
 * Retrieves a synthetic encrypted document envelope from the local store by CID.
 * Pre-validates envelope structure and size bounds before returning to callers.
 */
export async function getSyntheticEncryptedDocument(
  cid: string
): Promise<EncryptedDocumentEnvelope | null> {
  if (!cid || typeof cid !== 'string') {
    return null;
  }

  // Attempt retrieval from local synthetic fixture repository (memory + local dev filesystem)
  let envelope = localSyntheticDocumentStore.getFixture(cid);

  // If not found, attempt auto-provisioning of canonical seeded fixtures
  if (!envelope) {
    try {
      provisionSyntheticDocumentFixtures();
      envelope = localSyntheticDocumentStore.getFixture(cid);
    } catch {
      // Ignore if master key unavailable
    }
  }

  if (!envelope) {
    return null;
  }

  // Validate envelope structure and security invariants
  if (
    envelope.magic !== ENVELOPE_MAGIC ||
    envelope.version !== ENVELOPE_VERSION ||
    !envelope.saltHex ||
    !envelope.ivHex ||
    !envelope.tagHex ||
    typeof envelope.ciphertextBase64 !== 'string'
  ) {
    throw new Error('Malformed synthetic envelope structure');
  }

  // Pre-allocation bounds check
  if (
    envelope.originalSizeBytes !== undefined &&
    (typeof envelope.originalSizeBytes !== 'number' ||
      envelope.originalSizeBytes < 0 ||
      envelope.originalSizeBytes > MAX_FILE_SIZE_BYTES)
  ) {
    throw new Error('Synthetic envelope payload exceeds permitted size limits');
  }

  if (envelope.ciphertextBase64.length > MAX_CIPHERTEXT_BASE64_LENGTH) {
    throw new Error('Synthetic envelope payload exceeds permitted size limits');
  }

  // Strict hex length validations
  if (envelope.saltHex.length !== HKDF_SALT_LENGTH * 2) {
    throw new Error('Invalid salt length in synthetic envelope');
  }
  if (envelope.ivHex.length !== GCM_IV_LENGTH * 2) {
    throw new Error('Invalid IV length in synthetic envelope');
  }
  if (envelope.tagHex.length !== GCM_TAG_LENGTH * 2) {
    throw new Error('Invalid tag length in synthetic envelope');
  }

  return envelope;
}

/**
 * Registers an encrypted envelope into the local synthetic storage store.
 */
export async function storeSyntheticEncryptedDocument(
  cid: string,
  envelope: EncryptedDocumentEnvelope
): Promise<void> {
  if (!cid || !envelope) {
    throw new Error('Invalid parameters: cid and envelope required');
  }
  localSyntheticDocumentStore.registerFixture(cid, envelope);
}

/**
 * Class-based SyntheticStorageAdapter implementing the EncryptedStorageAdapter interface.
 */
export class SyntheticStorageAdapter implements EncryptedStorageAdapter {
  public readonly providerName = 'synthetic' as const;

  public async uploadEnvelope(
    envelope: EncryptedDocumentEnvelope
  ): Promise<StorageUploadResult> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FATAL: SyntheticStorageAdapter is prohibited in production');
    }

    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const cid = `bafybeimock${Date.now().toString(36)}${randomSuffix}`;

    // Store only the opaque envelope, mirroring what a real provider receives
    const opaque = toOpaqueEnvelope(envelope);
    await storeSyntheticEncryptedDocument(cid, opaque as EncryptedDocumentEnvelope);

    const ciphertextSha256 = crypto
      .createHash('sha256')
      .update(Buffer.from(JSON.stringify(opaque), 'utf8'))
      .digest('hex');

    return {
      cid,
      sizeBytes: envelope.originalSizeBytes ?? 0,
      provider: 'synthetic',
      isMock: true,
      ciphertextSha256,
    };
  }

  public async retrieveEnvelope(cid: string): Promise<EncryptedDocumentEnvelope | null> {
    return await getSyntheticEncryptedDocument(cid);
  }
}
