/**
 * ABEHA — Versioned GCM Storage Descriptor (Phase 5.7C)
 *
 * New AES-256-GCM records persist a strict, versioned descriptor in the existing
 * server-only `medical_records.encryption_key_ref` column (already returned by
 * rpc_access_consent_record and stripped from every client response):
 *
 *   gcm:v1;kid=<keyId>;prov=<pinata|synthetic>[;net=<public|private>][;fid=<fileId>];sha256=<hex>
 *
 * Identifier separation:
 * - ABEHA record ID   -> medical_records.id (DEK derivation + AAD), never in the descriptor
 * - IPFS CID          -> medical_records.ipfs_cid, never in the descriptor
 * - Provider file ID  -> fid (Pinata management/deletion reference only)
 * - Key reference     -> kid (master-key reference, never key material)
 * - sha256            -> digest of the exact uploaded ciphertext-envelope bytes
 *
 * Legacy AES-CBC refs (`<keyRef>:iv:<hex>`) never parse as GCM descriptors.
 */

import { isLegacyCbcKeyRef } from '@/services/encryption/envelope';
import { type PinataNetworkVisibility, type StorageProviderType } from './types';

export const GCM_DESCRIPTOR_PREFIX = 'gcm:v1';
export const DEFAULT_GCM_KEY_ID = 'env:AES_SECRET_KEY';

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const KEY_ID_REGEX = /^[A-Za-z0-9:._-]{1,128}$/;
// Pinata file IDs are opaque UUID-style strings; never allow path or query characters.
export const PINATA_FILE_ID_REGEX = /^[A-Za-z0-9-]{1,128}$/;

export interface GcmStorageDescriptor {
  version: 1;
  keyId: string;
  provider: StorageProviderType;
  network?: PinataNetworkVisibility;
  fileId?: string;
  ciphertextSha256: string;
}

export type EncryptionKeyRefKind = 'gcm-v1' | 'legacy-cbc' | 'unversioned' | 'none';

export function isValidPinataFileId(fileId: string | null | undefined): fileId is string {
  return typeof fileId === 'string' && PINATA_FILE_ID_REGEX.test(fileId);
}

/**
 * Classifies a stored key reference without interpreting legacy metadata as GCM metadata.
 */
export function classifyEncryptionKeyRef(keyRef: string | null | undefined): EncryptionKeyRefKind {
  if (!keyRef) return 'none';
  if (keyRef === GCM_DESCRIPTOR_PREFIX || keyRef.startsWith(`${GCM_DESCRIPTOR_PREFIX};`)) {
    return 'gcm-v1';
  }
  if (isLegacyCbcKeyRef(keyRef)) return 'legacy-cbc';
  return 'unversioned';
}

function assertDescriptor(d: GcmStorageDescriptor): void {
  if (!KEY_ID_REGEX.test(d.keyId)) {
    throw new Error('Invalid storage descriptor: malformed key reference');
  }
  if (d.provider !== 'pinata' && d.provider !== 'synthetic') {
    throw new Error('Invalid storage descriptor: unsupported provider');
  }
  if (!SHA256_HEX_REGEX.test(d.ciphertextSha256)) {
    throw new Error('Invalid storage descriptor: malformed ciphertext digest');
  }
  if (d.provider === 'pinata') {
    if (d.network !== 'public' && d.network !== 'private') {
      throw new Error('Invalid storage descriptor: Pinata network is required');
    }
    if (!isValidPinataFileId(d.fileId)) {
      throw new Error('Invalid storage descriptor: Pinata file ID is required');
    }
  } else if (d.network !== undefined || d.fileId !== undefined) {
    throw new Error('Invalid storage descriptor: synthetic storage has no network or file ID');
  }
}

export function buildGcmStorageDescriptor(d: Omit<GcmStorageDescriptor, 'version'>): string {
  const descriptor: GcmStorageDescriptor = { version: 1, ...d };
  assertDescriptor(descriptor);

  const parts = [GCM_DESCRIPTOR_PREFIX, `kid=${descriptor.keyId}`, `prov=${descriptor.provider}`];
  if (descriptor.network) parts.push(`net=${descriptor.network}`);
  if (descriptor.fileId) parts.push(`fid=${descriptor.fileId}`);
  parts.push(`sha256=${descriptor.ciphertextSha256}`);
  return parts.join(';');
}

/**
 * Strictly parses a gcm:v1 descriptor. Throws on unknown, duplicate or malformed fields.
 */
export function parseGcmStorageDescriptor(keyRef: string): GcmStorageDescriptor {
  if (classifyEncryptionKeyRef(keyRef) !== 'gcm-v1') {
    throw new Error('Invalid storage descriptor: not a gcm:v1 descriptor');
  }

  const fields = new Map<string, string>();
  for (const segment of keyRef.split(';').slice(1)) {
    const eq = segment.indexOf('=');
    if (eq <= 0) throw new Error('Invalid storage descriptor: malformed field');
    const key = segment.slice(0, eq);
    if (!['kid', 'prov', 'net', 'fid', 'sha256'].includes(key) || fields.has(key)) {
      throw new Error('Invalid storage descriptor: unknown or duplicate field');
    }
    fields.set(key, segment.slice(eq + 1));
  }

  const descriptor: GcmStorageDescriptor = {
    version: 1,
    keyId: fields.get('kid') ?? '',
    provider: (fields.get('prov') ?? '') as StorageProviderType,
    network: fields.get('net') as PinataNetworkVisibility | undefined,
    fileId: fields.get('fid'),
    ciphertextSha256: fields.get('sha256') ?? '',
  };
  assertDescriptor(descriptor);
  return descriptor;
}
