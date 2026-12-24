/**
 * ABEHA — Record Ciphertext Retrieval Resolver (Phase 5.7C)
 *
 * Shared by the authenticated download routes. MUST only be called after the
 * caller has been authenticated and the database RPC has authorized and audited
 * access. Resolves which retrieval contract applies to a stored record:
 *
 * - Synthetic CID               -> local synthetic fixture store (unchanged)
 * - gcm:v1 descriptor (pinata)  -> server-side gateway fetch on the recorded network,
 *                                  verified against the stored ciphertext digest
 * - Legacy AES-CBC key ref      -> fail closed; never reinterpreted as GCM
 * - No / unversioned key ref    -> previous forced-Pinata GCM retrieval (unchanged)
 *
 * Returned values carry only the envelope; gateway URLs and provider IDs never leave the server.
 */

import { type EncryptedDocumentEnvelope } from '@/services/encryption/envelope';
import { getStorageAdapter } from './index';
import { getSyntheticEncryptedDocument, isSyntheticCid } from './synthetic';
import { classifyEncryptionKeyRef, parseGcmStorageDescriptor } from './descriptor';
import { CiphertextIntegrityError } from './pinata';

export type RecordEnvelopeResult =
  | { status: 'ok'; envelope: EncryptedDocumentEnvelope }
  | { status: 'not_found' }
  | { status: 'legacy_cbc_unsupported' }
  | { status: 'invalid_descriptor' }
  | { status: 'integrity_error' }
  | { status: 'storage_error' };

export interface StoredRecordReference {
  ipfs_cid: string;
  encryption_key_ref?: string | null;
}

export async function retrieveRecordEnvelope(
  record: StoredRecordReference
): Promise<RecordEnvelopeResult> {
  const cid = record.ipfs_cid;
  const kind = classifyEncryptionKeyRef(record.encryption_key_ref);

  if (isSyntheticCid(cid)) {
    // Seeded synthetic fixtures carry placeholder key refs; their envelopes are GCM fixtures.
    const envelope = await getSyntheticEncryptedDocument(cid);
    return envelope ? { status: 'ok', envelope } : { status: 'not_found' };
  }

  if (kind === 'legacy-cbc') {
    return { status: 'legacy_cbc_unsupported' };
  }

  let retrieveOptions: { network?: 'public' | 'private'; expectedSha256?: string } | undefined;
  if (kind === 'gcm-v1') {
    try {
      const descriptor = parseGcmStorageDescriptor(record.encryption_key_ref as string);
      if (descriptor.provider !== 'pinata') {
        return { status: 'invalid_descriptor' };
      }
      retrieveOptions = {
        network: descriptor.network,
        expectedSha256: descriptor.ciphertextSha256,
      };
    } catch {
      return { status: 'invalid_descriptor' };
    }
  }

  try {
    const storage = getStorageAdapter({ forcePinata: true });
    const envelope = await storage.retrieveEnvelope(cid, retrieveOptions);
    return envelope ? { status: 'ok', envelope } : { status: 'not_found' };
  } catch (err: unknown) {
    if (err instanceof CiphertextIntegrityError) {
      return { status: 'integrity_error' };
    }
    return { status: 'storage_error' };
  }
}
