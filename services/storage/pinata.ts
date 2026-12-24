/**
 * ABEHA — Production-Ready Pinata / IPFS Storage Adapter (Phase 5 Checkpoint 5.5A)
 *
 * Implements authenticated server-side upload and retrieval of AES-256-GCM encrypted
 * medical document envelopes via Pinata IPFS API.
 *
 * STRICT SECURITY INVARIANTS:
 * 1. Server-side only: never executes in browser; credentials never sent to client.
 * 2. Uploads ONLY serialized AES-256-GCM encrypted envelopes; never plaintext medical files.
 * 3. Zero PHI leakage: upload filenames and Pinata metadata omit patient IDs, clinician IDs,
 *    record IDs, original file names, and clinical categories.
 * 4. Fails closed if PINATA_JWT or gateway configuration is missing or malformed.
 * 5. Strict size limits (25 MB max) and bounded timeouts (30s default).
 * 6. Validates IPFS CIDs (CIDv0 and CIDv1 format) and rejects directory traversal or URL injection.
 * 7. Never logs authorization headers, JWT tokens, plaintext content, or encryption keys.
 * 8. Never silently falls back to synthetic storage in production.
 */

import crypto from 'crypto';
import axios, { type AxiosRequestConfig } from 'axios';
import FormData from 'form-data';
import {
  type EncryptedDocumentEnvelope,
  toOpaqueEnvelope,
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  MAX_FILE_SIZE_BYTES,
  MAX_CIPHERTEXT_BASE64_LENGTH,
  GCM_IV_LENGTH,
  GCM_TAG_LENGTH,
  HKDF_SALT_LENGTH,
} from '@/services/encryption/envelope';
import {
  type EncryptedStorageAdapter,
  type StorageUploadResult,
  type StorageRetrieveOptions,
  type StorageDeleteResult,
  type PinataStorageConfig,
  type PinataNetworkVisibility,
} from './types';
import { isValidPinataFileId } from './descriptor';

/**
 * Raised when retrieved ciphertext bytes do not match the trusted stored digest.
 */
export class CiphertextIntegrityError extends Error {
  constructor(message = 'Ciphertext integrity check failed: stored digest mismatch') {
    super(message);
    this.name = 'CiphertextIntegrityError';
  }
}

export function sha256Hex(bytes: Buffer): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function digestsMatch(actualHex: string, expectedHex: string): boolean {
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  return a.length === 32 && b.length === 32 && crypto.timingSafeEqual(a, b);
}

// Server-only runtime assertion
if (typeof window !== 'undefined') {
  throw new Error('FATAL: PinataStorageAdapter must never execute in browser context');
}

export const DEFAULT_PINATA_API_URL = 'https://api.pinata.cloud/v3';
export const DEFAULT_PINATA_UPLOADS_URL = 'https://uploads.pinata.cloud/v3';
export const DEFAULT_PINATA_GATEWAY = 'gateway.pinata.cloud';
export const DEFAULT_PINATA_TIMEOUT_MS = 30_000;
export const DEFAULT_PINATA_SIGNED_LINK_EXPIRES_S = 30;
export const DEFAULT_PINATA_NETWORK: PinataNetworkVisibility = 'private';

// CIDv0: Base58 string starting with Qm (46 chars)
const CIDV0_REGEX = /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/;
// CIDv1: Base32 string typically starting with bafy/bafk/bafz (50-100 chars)
const CIDV1_REGEX = /^baf[a-z0-9]{45,100}$/i;

/**
 * Validates IPFS Content Identifier (CIDv0 or CIDv1) format.
 * Strictly rejects path traversal (../), slashes, URL parameters, and illegal characters.
 */
export function isValidIpfsCid(cid: string | null | undefined): boolean {
  if (!cid || typeof cid !== 'string') return false;
  const trimmed = cid.trim();
  if (trimmed.length < 46 || trimmed.length > 120) return false;

  // Reject path traversal remnants or URL control characters
  if (/[/\\?#%&:]/.test(trimmed)) return false;

  return CIDV0_REGEX.test(trimmed) || CIDV1_REGEX.test(trimmed);
}

// Approved Pinata dedicated gateway subdomain regex:
// Must be 1-63 alphanumeric/hyphen characters ending in .mypinata.cloud
export const PINATA_DEDICATED_GATEWAY_REGEX = /^[a-z0-9][a-z0-9-_]{0,62}\.mypinata\.cloud$/i;

// IP address patterns (IPv4, IPv6) to reject immediately (anti-SSRF)
const IP_ADDRESS_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$|^\[?[a-fA-F0-9:]+\]?$/;

/**
 * Validates whether a given hostname is an approved Pinata gateway.
 * Enforces a strict, narrow allowlist:
 * 1. Matches the configured gateway hostname (case-insensitive).
 * 2. Matches the official dedicated Pinata gateway domain pattern (*.mypinata.cloud).
 * 3. Matches the default public Pinata gateway (gateway.pinata.cloud).
 * Strictly rejects IP addresses, localhost, internal network domains, and untrusted hosts.
 */
export function isApprovedPinataGatewayHost(
  hostname: string,
  configuredGateway?: string
): boolean {
  if (!hostname || typeof hostname !== 'string') return false;
  const normalized = hostname.trim().toLowerCase();

  // Anti-SSRF: Reject IP addresses (IPv4 / IPv6)
  if (IP_ADDRESS_REGEX.test(normalized)) return false;

  // Anti-SSRF: Reject localhost and internal network suffixes
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.corp')
  ) {
    return false;
  }

  // Reject invalid hostname characters (spaces, slashes, control characters)
  if (!/^[a-z0-9.-]+$/.test(normalized)) return false;

  // 1. Matches explicitly configured gateway host
  if (configuredGateway) {
    const normConfigured = configuredGateway.trim().toLowerCase();
    if (normalized === normConfigured) return true;
  }

  // 2. Matches official dedicated Pinata gateway pattern (*.mypinata.cloud)
  if (PINATA_DEDICATED_GATEWAY_REGEX.test(normalized)) return true;

  // 3. Matches official default public gateway
  if (normalized === DEFAULT_PINATA_GATEWAY.toLowerCase()) return true;

  return false;
}

/**
 * Validates target gateway file URL before sending to private download_link generation API.
 */
export function validateRequestedGatewayUrl(
  urlStr: string,
  configuredGateway: string,
  expectedCid: string
): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Pinata security error: Malformed target gateway file URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Pinata security error: Target gateway URL must use HTTPS');
  }

  if (parsed.port && parsed.port !== '443') {
    throw new Error(`Pinata security error: Target gateway URL contains unsupported port "${parsed.port}"`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('Pinata security error: Target gateway URL must not contain embedded user credentials');
  }

  if (!isApprovedPinataGatewayHost(parsed.hostname, configuredGateway)) {
    throw new Error(
      `Pinata security error: Target gateway hostname "${parsed.hostname}" is not an approved Pinata gateway`
    );
  }

  if (parsed.pathname !== `/files/${expectedCid}`) {
    throw new Error('Pinata security error: Target gateway URL path does not match expected /files/{cid}');
  }

  return parsed;
}

/**
 * Independently validates the signed gateway URL returned by the Pinata v3 private download_link API.
 * Enforces HTTPS, non-default ports rejection, userinfo rejection, SSRF checks, approved host verification,
 * and expected path structure.
 */
export function validateSignedGatewayUrl(
  urlStr: string,
  expectedCid: string,
  configuredGateway: string
): URL {
  if (!urlStr || typeof urlStr !== 'string') {
    throw new Error('Pinata private retrieval error: Signed download link is empty or invalid');
  }

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Pinata security error: Malformed signed download URL received');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Pinata security error: Signed download link must use HTTPS');
  }

  if (parsed.port && parsed.port !== '443') {
    throw new Error(`Pinata security error: Signed URL contains unsupported port "${parsed.port}"`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('Pinata security error: Signed URL must not contain embedded user credentials');
  }

  if (!isApprovedPinataGatewayHost(parsed.hostname, configuredGateway)) {
    throw new Error(
      `Pinata security error: Signed URL host "${parsed.hostname}" is not an approved Pinata gateway`
    );
  }

  if (parsed.pathname !== `/files/${expectedCid}`) {
    throw new Error('Pinata security error: Signed URL path does not match expected /files/{cid}');
  }

  if (!parsed.search || parsed.search.length <= 1) {
    throw new Error('Pinata security error: Signed URL missing required signature query parameters');
  }

  return parsed;
}

/**
 * Sanitizes gateway hostname: strips scheme, trailing slashes, and port numbers.
 */
export function sanitizeGatewayHost(host: string): string {
  if (!host || typeof host !== 'string') return DEFAULT_PINATA_GATEWAY;
  const stripped = host.replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').trim();
  if (!/^[a-zA-Z0-9.\-_]+$/.test(stripped)) {
    throw new Error('Invalid gateway hostname configuration');
  }
  return stripped;
}

export class PinataStorageAdapter implements EncryptedStorageAdapter {
  public readonly providerName = 'pinata' as const;
  private readonly config: PinataStorageConfig;

  constructor(customConfig?: Partial<PinataStorageConfig>) {
    const jwt = customConfig?.jwt ?? process.env.PINATA_JWT;
    if (!jwt || typeof jwt !== 'string' || jwt.trim().length === 0) {
      throw new Error(
        'Pinata configuration error: Missing PINATA_JWT environment variable. ' +
        'Server-side authentication token is required.'
      );
    }

    const gatewayHost = sanitizeGatewayHost(
      customConfig?.gatewayHost ?? process.env.PINATA_GATEWAY ?? DEFAULT_PINATA_GATEWAY
    );

    const envNetwork = process.env.PINATA_NETWORK?.trim().toLowerCase();
    const networkInput = customConfig?.network ?? (envNetwork as PinataNetworkVisibility | undefined);

    if (process.env.NODE_ENV === 'production') {
      if (!networkInput) {
        throw new Error(
          'Pinata configuration error: PINATA_NETWORK must be explicitly set ("private" or "public") in production environment'
        );
      }
    }

    if (networkInput && networkInput !== 'public' && networkInput !== 'private') {
      throw new Error(
        `Pinata configuration error: Invalid PINATA_NETWORK "${networkInput}". Must be "public" or "private"`
      );
    }

    const network: PinataNetworkVisibility = networkInput ?? DEFAULT_PINATA_NETWORK;
    const gatewayToken = customConfig?.gatewayToken ?? process.env.PINATA_GATEWAY_TOKEN;

    if (process.env.NODE_ENV === 'production' && network === 'private') {
      const explicitGateway = customConfig?.gatewayHost ?? process.env.PINATA_GATEWAY;
      if (!explicitGateway || explicitGateway.trim().length === 0) {
        throw new Error(
          'Pinata configuration error: PINATA_GATEWAY dedicated gateway host must be explicitly configured for private storage in production'
        );
      }
    }

    const rawApiUrl = (customConfig?.apiUrl ?? process.env.PINATA_API_URL ?? DEFAULT_PINATA_API_URL).replace(/\/+$/, '');
    const rawUploadsUrl = (customConfig?.uploadsUrl ?? process.env.PINATA_UPLOADS_URL ?? DEFAULT_PINATA_UPLOADS_URL).replace(/\/+$/, '');

    this.config = {
      jwt: jwt.trim(),
      gatewayHost,
      gatewayToken: gatewayToken ? gatewayToken.trim() : undefined,
      apiUrl: rawApiUrl,
      uploadsUrl: rawUploadsUrl,
      timeoutMs: customConfig?.timeoutMs ?? DEFAULT_PINATA_TIMEOUT_MS,
      network,
      signedLinkExpiresS: customConfig?.signedLinkExpiresS ?? DEFAULT_PINATA_SIGNED_LINK_EXPIRES_S,
    };
  }

  /**
   * Uploads an AES-256-GCM encrypted document envelope using Pinata v3 Files API.
   * Target endpoint: POST https://uploads.pinata.cloud/v3/files
   * Strips identifying metadata and serializes the envelope as opaque JSON;
   * NEVER uploads unencrypted medical records or plaintext metadata.
   */
  public async uploadEnvelope(
    envelope: EncryptedDocumentEnvelope
  ): Promise<StorageUploadResult> {
    // 1. Validate envelope integrity before attempting transmission
    this.validateEnvelopeIntegrity(envelope);

    // 2. PRIVACY HARDENING: Strip sensitive plaintext identifiers/filenames before external serialization
    const opaqueEnvelope = toOpaqueEnvelope(envelope);

    // 3. Serialize opaque encrypted envelope to JSON buffer
    const envelopeJson = JSON.stringify(opaqueEnvelope);
    const envelopeBuffer = Buffer.from(envelopeJson, 'utf8');

    // 4. Strict size limit check
    if (envelopeBuffer.length > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `Payload size (${envelopeBuffer.length} bytes) exceeds maximum permitted limit (${MAX_FILE_SIZE_BYTES} bytes)`
      );
    }

    // 5. Construct FormData conforming to Pinata v3 Files API
    // Official Pinata v3 Files API fields:
    // - file (File / Buffer, required)
    // - network (string, required by ABEHA: "public" | "private")
    // - name (string, optional custom filename)
    // - keyvalues (metadata key-value pairs)
    // CRITICAL: NEVER include patient_id, record_id, clinician_id, original file name, or PHI!
    const formData = new FormData();
    formData.append('file', envelopeBuffer, {
      filename: 'abeha-envelope.json',
      contentType: 'application/json',
    });
    formData.append('network', this.config.network);
    formData.append('name', 'abeha-envelope.json');

    const keyvalues = JSON.stringify({
      project: 'ABEHA',
      schema: 'ABEHA_GCM_V1',
      encrypted: 'true',
    });
    formData.append('keyvalues', keyvalues);

    // 6. Execute authenticated HTTP POST to Pinata v3 Files API (https://uploads.pinata.cloud/v3/files)
    const targetUrl = `${this.config.uploadsUrl}/files`;
    const requestConfig: AxiosRequestConfig = {
      headers: {
        Authorization: `Bearer ${this.config.jwt}`,
        ...formData.getHeaders(),
      },
      timeout: this.config.timeoutMs,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    };

    let response: any;
    try {
      response = await axios.post(targetUrl, formData, requestConfig);
    } catch (err: unknown) {
      this.handleHttpError(err, 'Pinata v3 upload failed');
    }

    // 7. Validate documented v3 response shape: { data: { id, cid, ... } }.
    // Legacy pinFileToIPFS `IpfsHash` / unwrapped bodies are not accepted as a complete receipt.
    const v3Data = response?.data?.data;
    const cid = v3Data?.cid;
    const fileId = v3Data?.id;

    if (!cid || typeof cid !== 'string' || !isValidIpfsCid(cid)) {
      throw new Error('Pinata response error: Invalid or missing CID in v3 files upload response');
    }
    // The file ID is required for later targeted deletion; never accept a CID-only receipt.
    if (!isValidPinataFileId(fileId)) {
      throw new Error('Pinata response error: Invalid or missing file ID in v3 files upload response');
    }

    return {
      cid,
      sizeBytes: envelopeBuffer.length,
      provider: 'pinata',
      isMock: false,
      network: this.config.network,
      fileId,
      ciphertextSha256: sha256Hex(envelopeBuffer),
    };
  }

  /**
   * Deletes a stored ciphertext envelope by Pinata file ID.
   * Target endpoint: DELETE https://api.pinata.cloud/v3/files/{network}/{fileId}
   * Uses the provider file ID only — never the CID or ABEHA record ID.
   * Unpinning cannot guarantee erasure of copies already fetched from public IPFS.
   */
  public async deleteEnvelope(
    fileId: string,
    options?: { network?: PinataNetworkVisibility }
  ): Promise<StorageDeleteResult> {
    if (!isValidPinataFileId(fileId)) {
      throw new Error('Invalid Pinata file ID format');
    }
    const network = options?.network ?? this.config.network;
    if (network !== 'public' && network !== 'private') {
      throw new Error('Invalid Pinata network for deletion');
    }

    const targetUrl = `${this.config.apiUrl}/files/${network}/${encodeURIComponent(fileId)}`;
    let response: any;
    try {
      response = await axios.delete(targetUrl, {
        headers: { Authorization: `Bearer ${this.config.jwt}` },
        timeout: this.config.timeoutMs,
        maxRedirects: 0,
        validateStatus: (status) => (status >= 200 && status < 300) || status === 404,
      });
    } catch (err: unknown) {
      this.handleHttpError(err, 'Pinata v3 file deletion failed');
    }

    if (response?.status === 404) {
      return { deleted: false, notFound: true };
    }
    return { deleted: true, notFound: false };
  }

  /**
   * Retrieves an encrypted document envelope server-side.
   * - For private network: Requests a short-lived signed download link via POST /v3/files/private/download_link,
   *   validates gateway hostname to prevent SSRF, and fetches content server-side.
   * - For public network: Fetches directly from public gateway /ipfs/{cid}.
   * Returns null if the CID does not exist (HTTP 404).
   * Validates envelope structure and size bounds before returning.
   */
  public async retrieveEnvelope(
    cid: string,
    options?: StorageRetrieveOptions
  ): Promise<EncryptedDocumentEnvelope | null> {
    if (!isValidIpfsCid(cid)) {
      throw new Error('Invalid IPFS CID format');
    }

    const network = options?.network ?? this.config.network;
    if (network !== 'public' && network !== 'private') {
      throw new Error('Invalid Pinata network for retrieval');
    }
    const expectedSha256 = options?.expectedSha256;
    if (expectedSha256 !== undefined && !/^[0-9a-f]{64}$/.test(expectedSha256)) {
      throw new Error('Invalid expected ciphertext digest format');
    }

    let downloadUrl: string;

    if (network === 'private') {
      // 1. PINATA V3 PRIVATE RETRIEVAL:
      // Validate requested URL before sending to private download_link generation API
      const targetGatewayFileUrl = `https://${this.config.gatewayHost}/files/${cid}`;
      validateRequestedGatewayUrl(targetGatewayFileUrl, this.config.gatewayHost, cid);

      // Request short-lived signed download link: POST https://api.pinata.cloud/v3/files/private/download_link
      const linkEndpoint = `${this.config.apiUrl}/files/private/download_link`;
      const linkRequestBody = {
        url: targetGatewayFileUrl,
        expires: this.config.signedLinkExpiresS ?? DEFAULT_PINATA_SIGNED_LINK_EXPIRES_S,
        date: Math.floor(Date.now() / 1000),
        method: 'GET',
      };

      let linkResponse: any;
      try {
        linkResponse = await axios.post(linkEndpoint, linkRequestBody, {
          headers: {
            Authorization: `Bearer ${this.config.jwt}`,
            'Content-Type': 'application/json',
          },
          timeout: this.config.timeoutMs,
        });
      } catch (err: unknown) {
        this.handleHttpError(err, 'Pinata private download link generation failed');
      }

      const rawSignedUrl =
        linkResponse?.data?.data ?? linkResponse?.data?.url ?? (typeof linkResponse?.data === 'string' ? linkResponse.data : null);

      if (!rawSignedUrl || typeof rawSignedUrl !== 'string') {
        throw new Error('Pinata private retrieval error: Failed to obtain signed download link');
      }

      // 2. Strict, independent validation of returned signed URL (SSRF & Host Guard)
      const parsedSignedUrl = validateSignedGatewayUrl(rawSignedUrl, cid, this.config.gatewayHost);
      downloadUrl = parsedSignedUrl.toString();
    } else {
      // PINATA PUBLIC IPFS RETRIEVAL
      if (!isApprovedPinataGatewayHost(this.config.gatewayHost)) {
        throw new Error(
          `Pinata security error: Configured gateway hostname "${this.config.gatewayHost}" is not an approved Pinata gateway`
        );
      }
      downloadUrl = `https://${this.config.gatewayHost}/ipfs/${cid}`;
    }

    // 3. Server-side fetch (Never expose signed URL or token to client)
    const requestConfig: AxiosRequestConfig = {
      headers: {
        Accept: 'application/json, application/octet-stream',
      },
      timeout: this.config.timeoutMs,
      maxContentLength: MAX_CIPHERTEXT_BASE64_LENGTH + 8192,
      // Raw bytes so the exact stored ciphertext envelope can be digest-verified before parsing
      responseType: 'arraybuffer',
      maxRedirects: 0, // Strict SSRF prevention: reject automatic external redirects
      validateStatus: (status) => (status >= 200 && status < 300) || status === 404,
    };

    if (this.config.gatewayToken) {
      requestConfig.headers = {
        ...requestConfig.headers,
        'x-pinata-gateway-token': this.config.gatewayToken,
      };
    }

    let response: any;
    try {
      response = await axios.get(downloadUrl, requestConfig);
    } catch (err: unknown) {
      this.handleHttpError(err, 'Pinata gateway retrieval failed');
    }

    if (response.status === 404) {
      return null;
    }

    if (response.status !== 200) {
      throw new Error(`Pinata gateway returned unexpected status code: ${response.status}`);
    }

    const rawData = response.data;
    let rawBytes: Buffer | null = null;
    if (Buffer.isBuffer(rawData)) {
      rawBytes = rawData;
    } else if (rawData instanceof ArrayBuffer || ArrayBuffer.isView(rawData)) {
      rawBytes = Buffer.from(rawData as ArrayBuffer);
    } else if (typeof rawData === 'string') {
      rawBytes = Buffer.from(rawData, 'utf8');
    }

    if (expectedSha256 !== undefined) {
      if (!rawBytes) {
        throw new CiphertextIntegrityError('Ciphertext integrity check failed: raw bytes unavailable');
      }
      if (!digestsMatch(sha256Hex(rawBytes), expectedSha256)) {
        throw new CiphertextIntegrityError();
      }
    }

    let envelope: any = rawData;
    if (rawBytes) {
      try {
        envelope = JSON.parse(rawBytes.toString('utf8'));
      } catch {
        throw new Error('Pinata gateway returned non-JSON payload');
      }
    }

    if (!envelope || typeof envelope !== 'object') {
      throw new Error('Malformed envelope: Response body is not a valid object');
    }

    // Validate retrieved envelope integrity and security constraints
    this.validateEnvelopeIntegrity(envelope as EncryptedDocumentEnvelope);

    return envelope as EncryptedDocumentEnvelope;
  }

  /**
   * Validates internal structure, magic headers, and cryptographic lengths of an envelope.
   * Supports both legacy envelopes with metadata and privacy-hardened opaque envelopes.
   */
  private validateEnvelopeIntegrity(envelope: EncryptedDocumentEnvelope): void {
    if (!envelope || typeof envelope !== 'object') {
      throw new Error('Malformed envelope: object is required');
    }
    if (envelope.magic !== ENVELOPE_MAGIC || envelope.version !== ENVELOPE_VERSION) {
      throw new Error(
        `Unsupported envelope: expected ${ENVELOPE_MAGIC} v${ENVELOPE_VERSION}, got ${envelope.magic} v${envelope.version}`
      );
    }
    if (
      !envelope.saltHex ||
      !envelope.ivHex ||
      !envelope.tagHex ||
      typeof envelope.ciphertextBase64 !== 'string'
    ) {
      throw new Error('Malformed envelope: missing cryptographic components');
    }

    if (envelope.saltHex.length !== HKDF_SALT_LENGTH * 2) {
      throw new Error(`Invalid salt length: expected ${HKDF_SALT_LENGTH * 2} hex chars`);
    }
    if (envelope.ivHex.length !== GCM_IV_LENGTH * 2) {
      throw new Error(`Invalid IV length: expected ${GCM_IV_LENGTH * 2} hex chars`);
    }
    if (envelope.tagHex.length !== GCM_TAG_LENGTH * 2) {
      throw new Error(`Invalid tag length: expected ${GCM_TAG_LENGTH * 2} hex chars`);
    }

    if (envelope.originalSizeBytes !== undefined) {
      if (
        typeof envelope.originalSizeBytes !== 'number' ||
        envelope.originalSizeBytes < 0 ||
        envelope.originalSizeBytes > MAX_FILE_SIZE_BYTES
      ) {
        throw new Error(`Envelope declared size (${envelope.originalSizeBytes} bytes) exceeds limit`);
      }
    }

    if (envelope.ciphertextBase64.length > MAX_CIPHERTEXT_BASE64_LENGTH) {
      throw new Error('Envelope ciphertext length exceeds maximum permitted limit');
    }
  }

  /**
   * Formats sanitized, bounded error messages without leaking tokens or raw payload bytes.
   */
  private handleHttpError(err: unknown, contextMsg: string): never {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      if (status === 401 || status === 403) {
        throw new Error(`${contextMsg} (${status}): Invalid or unauthorized PINATA_JWT`);
      }
      if (status === 413) {
        throw new Error(`${contextMsg} (413): Payload exceeds upload size limit`);
      }
      if (status === 429) {
        throw new Error(`${contextMsg} (429): Rate limit exceeded`);
      }
      const errMsg = typeof err.message === 'string' ? err.message.toLowerCase() : '';
      if (err.code === 'ECONNABORTED' || errMsg.includes('timeout')) {
        throw new Error(`${contextMsg}: Request timed out after ${this.config.timeoutMs}ms`);
      }
      if (status && status >= 500) {
        throw new Error(`${contextMsg} (${status}): Pinata server error`);
      }
      throw new Error(`${contextMsg}: HTTP error ${status ?? err.code ?? 'unknown'}`);
    }

    let message = err instanceof Error ? err.message : String(err);
    // Sanitize query parameters, signatures, and tokens from error messages
    message = message.replace(/([?&][\w-]+)=[^&\s]+/g, '$1=[REDACTED]');
    if (this.config.jwt) {
      message = message.split(this.config.jwt).join('[REDACTED]');
    }
    throw new Error(`${contextMsg}: ${message}`);
  }
}
