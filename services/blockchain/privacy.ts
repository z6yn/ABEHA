import { createHmac } from 'crypto';
import { assertServerOnly } from './server-guard';

assertServerOnly('services/blockchain/privacy.ts');

/**
 * Generates an opaque, domain-separated bytes32 hex string using HMAC-SHA256.
 * Guarantees cryptographic one-way opacity while preserving deterministic reconciliation.
 */
export function generateOpaqueHash(secret: string, domain: string, identifier: string): string {
  if (!secret || secret.trim().length < 32) {
    throw new Error('HMAC secret must be at least 32 characters long');
  }
  if (!domain || !domain.endsWith(':')) {
    throw new Error(`Domain separator must be non-empty and end with a colon (e.g., 'subject:'), got: ${domain}`);
  }
  if (!identifier || identifier.trim().length === 0) {
    throw new Error(`Identifier for domain ${domain} cannot be empty`);
  }

  const hmac = createHmac('sha256', secret);
  hmac.update(`${domain}${identifier.trim()}`);
  return `0x${hmac.digest('hex')}`;
}

/**
 * Deterministic Subject Hash (Patient identity reference)
 */
export function generateSubjectHash(secret: string, patientId: string): string {
  return generateOpaqueHash(secret, 'subject:', patientId);
}

/**
 * Deterministic Actor Hash (Authorized actor performing the action: patient, doctor, or proxy)
 */
export function generateActorHash(secret: string, actorId: string): string {
  return generateOpaqueHash(secret, 'actor:', actorId);
}

/**
 * Deterministic Scope Hash (Category or Record scope reference)
 */
export function generateScopeHash(secret: string, recordId: string, accessType: string = 'view'): string {
  return generateOpaqueHash(secret, 'scope:', `${recordId}:${accessType.toLowerCase()}`);
}

/**
 * Deterministic Reason Hash (Clinical reason reference)
 */
export function generateReasonHash(secret: string, reason: string): string {
  const normalized = reason.trim().slice(0, 300);
  return generateOpaqueHash(secret, 'reason:', normalized);
}

/**
 * Deterministic Event ID for Consent Approval.
 * Tied to the immutable consent request ID so retries/reconciliation always produce
 * the identical event ID on-chain and trigger contract replay protection if re-submitted.
 */
export function generateConsentGrantedEventId(secret: string, requestId: string): string {
  return generateOpaqueHash(secret, 'event:grant:', requestId);
}

/**
 * Deterministic Event ID for Consent Rejection.
 */
export function generateConsentRejectedEventId(secret: string, requestId: string): string {
  return generateOpaqueHash(secret, 'event:reject:', requestId);
}

/**
 * Deterministic Event ID for Consent Revocation.
 */
export function generateConsentRevokedEventId(secret: string, consentId: string): string {
  return generateOpaqueHash(secret, 'event:revoke:', consentId);
}

/**
 * Deterministic Record Hash (Medical record reference with optional IPFS CID)
 */
export function generateRecordHash(secret: string, recordId: string, ipfsCid?: string): string {
  if (!recordId || recordId.trim().length === 0) {
    throw new Error('Record ID for domain record: cannot be empty');
  }
  const normalizedCid = ipfsCid?.trim();
  const identifier = normalizedCid ? `${recordId.trim()}:${normalizedCid}` : recordId.trim();
  return generateOpaqueHash(secret, 'record:', identifier);
}

/**
 * Deterministic Event ID for Emergency Access Request intake.
 * Bound to the immutable emergency request ID.
 */
export function generateEmergencyAccessRequestedEventId(secret: string, emergencyRequestId: string): string {
  return generateOpaqueHash(secret, 'event:emergency:request:', emergencyRequestId);
}

/**
 * Deterministic Event ID for Emergency Access Grant authorization.
 * Bound to the immutable emergency request ID.
 */
export function generateEmergencyAccessGrantedEventId(secret: string, emergencyRequestId: string): string {
  return generateOpaqueHash(secret, 'event:emergency:grant:', emergencyRequestId);
}

/**
 * Deterministic Event ID for Emergency Access Expiration or Closure.
 * Bound to the immutable emergency request ID.
 * Stable across worker retries and explicit session closure.
 */
export function generateEmergencyAccessExpiredEventId(secret: string, emergencyRequestId: string): string {
  return generateOpaqueHash(secret, 'event:emergency:expire:', emergencyRequestId);
}

/**
 * Deterministic Event ID for Individual Medical Record Access.
 * Tied to the access log entry ID (accessLogId), ensuring legitimate repeated
 * access events for the same record are NOT deduplicated on-chain, while maintaining
 * idempotent retry safety for the specific access occurrence.
 */
export function generateMedicalRecordAccessedEventId(secret: string, accessLogId: string): string {
  return generateOpaqueHash(secret, 'event:record:access:', accessLogId);
}

/**
 * Validates whether a value is a valid 32-byte hexadecimal string with 0x prefix.
 */
export function isValidBytes32(val: string): boolean {
  return typeof val === 'string' && /^0x[a-fA-F0-9]{64}$/.test(val);
}

/**
 * Safely resolves HMAC secret for privacy hashing.
 * Strictly requires dedicated BLOCKCHAIN_HMAC_SECRET with minimum 32 characters and sufficient entropy.
 * Fallback to unrelated keys (e.g. AES_SECRET_KEY) is prohibited to prevent cross-domain key reuse.
 * Never logs or prints the secret value.
 */
export function getBlockchainHmacSecret(): string {
  const secret = process.env.BLOCKCHAIN_HMAC_SECRET;
  if (!secret || typeof secret !== 'string') {
    throw new Error(
      'Missing BLOCKCHAIN_HMAC_SECRET: Dedicated environment variable must be configured for domain-separated HMAC privacy hashing.'
    );
  }

  const trimmed = secret.trim();
  if (trimmed.length < 32) {
    throw new Error(
      `Invalid BLOCKCHAIN_HMAC_SECRET: Must have at least 32 characters for domain-separated privacy hashing (received ${trimmed.length} chars).`
    );
  }

  // Enforce minimal character entropy (at least 8 distinct characters) to reject trivial secrets
  const uniqueChars = new Set(trimmed);
  if (uniqueChars.size < 8) {
    throw new Error(
      'Invalid BLOCKCHAIN_HMAC_SECRET: Insufficient character entropy for privacy hashing.'
    );
  }

  return trimmed;
}
