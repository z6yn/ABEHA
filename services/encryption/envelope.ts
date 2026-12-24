/**
 * ABEHA — Authenticated Medical Document Encryption Envelope (Phase 5 Checkpoint 5.3A)
 *
 * Implements:
 * 1. AES-256-GCM authenticated encryption with 96-bit (12-byte) IV and 128-bit (16-byte) auth tag.
 * 2. HKDF-SHA256 per-record key derivation (Master Key -> Unique Data Encryption Key per record).
 * 3. Additional Authenticated Data (AAD) binding ciphertext to record ID and patient ID.
 * 4. Versioned binary/JSON envelope format with strict algorithm pinning.
 * 5. Strict file size bounds (25 MB max).
 * 6. Local synthetic document fixture store for offline decryption testing without remote IPFS.
 *
 * SECURITY INVARIANTS:
 * - Server-side only; never expose derived keys or master key to client.
 * - Always authenticate ciphertext before decryption (AEAD).
 * - Fails closed on any tampering or tag mismatch.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const ENVELOPE_VERSION = 1;
export const ENVELOPE_MAGIC = 'ABEHA_GCM_V1';
export const ALGORITHM_GCM = 'aes-256-gcm';
export const GCM_IV_LENGTH = 12; // 96 bits recommended for GCM
export const GCM_TAG_LENGTH = 16; // 128 bits auth tag
export const HKDF_SALT_LENGTH = 16; // 128 bits salt
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB limit for academic prototype
// Maximum allowed Base64 string length for 25 MB payload plus padding and envelope overhead
export const MAX_CIPHERTEXT_BASE64_LENGTH = Math.ceil((MAX_FILE_SIZE_BYTES * 4) / 3) + 64;

export interface EncryptedDocumentEnvelope {
  magic: string;
  version: number;
  saltHex: string;
  ivHex: string;
  tagHex: string;
  ciphertextBase64: string;
  keyId?: string; // Optional identifier for master-key rotation tracking

  // Optional legacy metadata (omitted in privacy-hardened opaque storage envelopes)
  recordId?: string;
  patientId?: string;
  contentMimeType?: string;
  originalFileName?: string;
  originalSizeBytes?: number;
}

export interface OpaqueEncryptedEnvelope {
  magic: string;
  version: number;
  saltHex: string;
  ivHex: string;
  tagHex: string;
  ciphertextBase64: string;
  keyId?: string;
}

/**
 * Strips sensitive plaintext identifiers and filenames from an envelope before external storage.
 * Leaves only opaque cryptographic components.
 */
export function toOpaqueEnvelope(envelope: EncryptedDocumentEnvelope): OpaqueEncryptedEnvelope {
  return {
    magic: envelope.magic,
    version: envelope.version,
    saltHex: envelope.saltHex,
    ivHex: envelope.ivHex,
    tagHex: envelope.tagHex,
    ciphertextBase64: envelope.ciphertextBase64,
    ...(envelope.keyId ? { keyId: envelope.keyId } : {}),
  };
}

export interface EnvelopeMetadataForAAD {
  magic?: string;
  version?: number;
  recordId: string;
  patientId: string;
  originalFileName: string;
  contentMimeType: string;
  originalSizeBytes: number;
}

/**
 * Retrieves and validates the 32-byte master key from environment or parameter.
 * Strictly requires 64-character hexadecimal string or a 32-byte Buffer.
 * Never logs or echoes key material in error messages.
 * Arbitrary low-entropy passphrases are strictly rejected without hashing.
 *
 * CRYPTOGRAPHIC RANDOMNESS NOTICE:
 * While format validation verifies length and encoding (64 hex characters / 256 bits),
 * syntax validation alone CANNOT prove that the key was generated with sufficient cryptographic
 * entropy. In production, master keys MUST be generated using an operating-system CSPRNG
 * (e.g. crypto.randomBytes) or loaded from an authenticated Hardware Security Module / KMS.
 */
export function getMasterKey(customKey?: string | Buffer): Buffer {
  const keyInput = customKey !== undefined ? customKey : process.env.AES_SECRET_KEY;
  if (keyInput === undefined || keyInput === null) {
    throw new Error('AES_SECRET_KEY environment variable is not configured');
  }

  if (Buffer.isBuffer(keyInput)) {
    if (keyInput.length !== 32) {
      throw new Error('Invalid master key: Buffer must be exactly 32 bytes (256 bits)');
    }
    return keyInput;
  }

  if (typeof keyInput === 'string') {
    if (keyInput.length === 0) {
      if (customKey !== undefined) {
        throw new Error(
          'Invalid master key: must be a 64-character hexadecimal string representing a 256-bit key'
        );
      }
      throw new Error('AES_SECRET_KEY environment variable is not configured');
    }

    if (!/^[0-9a-fA-F]{64}$/.test(keyInput)) {
      throw new Error(
        'Invalid master key: must be a 64-character hexadecimal string representing a 256-bit key'
      );
    }
    return Buffer.from(keyInput, 'hex');
  }

  throw new Error('Invalid master key: input must be a 64-character hex string or 32-byte Buffer');
}

/**
 * Explicit alias for getMasterKey to fulfill strict master-key loading contract.
 */
export const loadMasterKey = getMasterKey;

/**
 * Derives a unique 256-bit Data Encryption Key (DEK) per record using HKDF-SHA256.
 *
 * IKM: Master Secret Key (32 bytes)
 * Salt: Unique 16-byte cryptographic random salt per record
 * Info: 'ABEHA:RECORD:DEK:' + recordId + ':' + patientId
 */
export function deriveRecordDEK(
  masterKey: Buffer,
  recordId: string,
  patientId: string,
  salt: Buffer
): Buffer {
  if (salt.length !== HKDF_SALT_LENGTH) {
    throw new Error(`Invalid salt length: expected ${HKDF_SALT_LENGTH} bytes`);
  }

  const info = Buffer.from(`ABEHA:RECORD:DEK:${recordId}:${patientId}`, 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', masterKey, salt, info, 32));
}

/**
 * Builds canonical, unambiguous Additional Authenticated Data (AAD) buffer.
 * Binds ciphertext cryptographically to record ID, patient ID, filename, MIME type,
 * declared size, algorithm magic, and version.
 *
 * Uses unambiguous length-prefixed canonical encoding to prevent field concatenation collisions.
 */
export function buildAAD(metadata: EnvelopeMetadataForAAD): Buffer {
  const m = metadata.magic || ENVELOPE_MAGIC;
  const v = metadata.version ?? ENVELOPE_VERSION;
  const parts = [
    m,
    String(v),
    metadata.recordId,
    metadata.patientId,
    metadata.originalFileName,
    metadata.contentMimeType,
    String(metadata.originalSizeBytes),
  ];
  const canonical = parts.map((p) => `${p.length}:${p}`).join('|');
  return Buffer.from(`ABEHA:AAD:v1|${canonical}`, 'utf8');
}

/**
 * Encrypts a plaintext document buffer using AES-256-GCM and HKDF key derivation.
 */
export function encryptMedicalDocument(
  plainBuffer: Buffer,
  options: {
    recordId: string;
    patientId: string;
    fileName: string;
    mimeType: string;
    masterKey?: Buffer | string;
    keyId?: string;
  }
): EncryptedDocumentEnvelope {
  if (!plainBuffer || !Buffer.isBuffer(plainBuffer)) {
    throw new Error('Invalid input: plainBuffer must be a Buffer');
  }
  if (!options?.recordId || !options?.patientId) {
    throw new Error('Missing recordId or patientId for authenticated encryption');
  }
  if (!options.fileName || !options.mimeType) {
    throw new Error('Missing fileName or mimeType for authenticated encryption');
  }
  if (plainBuffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File size exceeds maximum permitted limit (${plainBuffer.length} bytes > ${MAX_FILE_SIZE_BYTES} bytes)`
    );
  }

  const master = options.masterKey ? getMasterKey(options.masterKey) : getMasterKey();
  const salt = crypto.randomBytes(HKDF_SALT_LENGTH);
  const iv = crypto.randomBytes(GCM_IV_LENGTH);

  const dek = deriveRecordDEK(master, options.recordId, options.patientId, salt);
  const aad = buildAAD({
    magic: ENVELOPE_MAGIC,
    version: ENVELOPE_VERSION,
    recordId: options.recordId,
    patientId: options.patientId,
    originalFileName: options.fileName,
    contentMimeType: options.mimeType,
    originalSizeBytes: plainBuffer.length,
  });

  const cipher = crypto.createCipheriv(ALGORITHM_GCM, dek, iv, {
    authTagLength: GCM_TAG_LENGTH,
  });
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    magic: ENVELOPE_MAGIC,
    version: ENVELOPE_VERSION,
    recordId: options.recordId,
    patientId: options.patientId,
    saltHex: salt.toString('hex'),
    ivHex: iv.toString('hex'),
    tagHex: authTag.toString('hex'),
    ciphertextBase64: ciphertext.toString('base64'),
    contentMimeType: options.mimeType,
    originalFileName: options.fileName,
    originalSizeBytes: plainBuffer.length,
    keyId: options.keyId,
  };
}

/**
 * Decrypts and authenticates an encrypted document envelope using AES-256-GCM.
 * Pre-validates lengths, encoding, and size bounds before allocation.
 * Throws error if ciphertext, tag, record ID, patient ID, or metadata has been tampered with.
 */
export interface DecryptMedicalDocumentOptions {
  expectedRecordId: string;
  expectedPatientId: string;
  expectedFileName?: string;
  expectedMimeType?: string;
  expectedSizeBytes?: number;
  masterKey?: Buffer | string;
}

export function decryptMedicalDocument(
  envelope: EncryptedDocumentEnvelope,
  options: DecryptMedicalDocumentOptions
): Buffer {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Invalid envelope: envelope object is required');
  }
  if (envelope.magic !== ENVELOPE_MAGIC || envelope.version !== ENVELOPE_VERSION) {
    throw new Error(
      `Unsupported envelope version or magic: expected ${ENVELOPE_MAGIC} v${ENVELOPE_VERSION}, got ${envelope.magic} v${envelope.version}`
    );
  }
  if (
    !envelope.saltHex ||
    !envelope.ivHex ||
    !envelope.tagHex ||
    envelope.ciphertextBase64 === undefined
  ) {
    throw new Error('Malformed envelope: missing cryptographic components or metadata');
  }
  if (!options?.expectedRecordId || !options?.expectedPatientId) {
    throw new Error('Missing expectedRecordId or expectedPatientId for authenticated decryption');
  }

  // Identity verification: if envelope contains legacy identifiers, verify they match trusted caller context
  if (envelope.recordId && envelope.recordId !== options.expectedRecordId) {
    throw new Error(
      `Record ID mismatch in envelope: expected ${options.expectedRecordId}, found ${envelope.recordId}`
    );
  }
  if (envelope.patientId && envelope.patientId !== options.expectedPatientId) {
    throw new Error(
      `Patient ID mismatch in envelope: expected ${options.expectedPatientId}, found ${envelope.patientId}`
    );
  }

  // Resolve metadata: prefer envelope if present (legacy compatibility) or trusted database options
  const targetFileName = envelope.originalFileName ?? options.expectedFileName ?? 'document.bin';
  const targetMimeType = envelope.contentMimeType ?? options.expectedMimeType ?? 'application/octet-stream';
  const targetSizeBytes = envelope.originalSizeBytes ?? options.expectedSizeBytes;

  // Pre-allocation bounds check on declared size
  if (
    targetSizeBytes !== undefined &&
    (typeof targetSizeBytes !== 'number' || targetSizeBytes < 0 || targetSizeBytes > MAX_FILE_SIZE_BYTES)
  ) {
    throw new Error(
      `Invalid envelope: declared size out of permitted bounds (0 - ${MAX_FILE_SIZE_BYTES} bytes)`
    );
  }

  // Pre-allocation bounds check on Base64 ciphertext length
  if (envelope.ciphertextBase64.length > MAX_CIPHERTEXT_BASE64_LENGTH) {
    throw new Error('Ciphertext payload exceeds maximum permitted size');
  }

  // Strict encoding & length pre-checks (reject malformed hex/base64 before crypto invocation)
  if (!/^[0-9a-fA-F]{32}$/.test(envelope.saltHex)) {
    throw new Error(`Invalid salt length: expected 32 hex characters (${HKDF_SALT_LENGTH} bytes)`);
  }
  if (!/^[0-9a-fA-F]{24}$/.test(envelope.ivHex)) {
    throw new Error(`Invalid IV length: expected 24 hex characters (${GCM_IV_LENGTH} bytes)`);
  }
  if (!/^[0-9a-fA-F]{32}$/.test(envelope.tagHex)) {
    throw new Error(`Invalid authentication tag length: expected 32 hex characters (${GCM_TAG_LENGTH} bytes)`);
  }
  if (
    envelope.ciphertextBase64.length > 0 &&
    (envelope.ciphertextBase64.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$/.test(
        envelope.ciphertextBase64
      ))
  ) {
    throw new Error('Malformed envelope: invalid base64 encoding');
  }

  const master = options.masterKey ? getMasterKey(options.masterKey) : getMasterKey();
  const salt = Buffer.from(envelope.saltHex, 'hex');
  const iv = Buffer.from(envelope.ivHex, 'hex');
  const tag = Buffer.from(envelope.tagHex, 'hex');
  const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');

  const dek = deriveRecordDEK(master, options.expectedRecordId, options.expectedPatientId, salt);
  const aad = buildAAD({
    magic: envelope.magic,
    version: envelope.version,
    recordId: options.expectedRecordId,
    patientId: options.expectedPatientId,
    originalFileName: targetFileName,
    contentMimeType: targetMimeType,
    originalSizeBytes: targetSizeBytes ?? 0,
  });

  const decipher = crypto.createDecipheriv(ALGORITHM_GCM, dek, iv, {
    authTagLength: GCM_TAG_LENGTH,
  });
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);

  let decrypted: Buffer;
  try {
    decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    // Sanitize error: never leak OpenSSL internals, memory addresses, or ciphertext fragments
    throw new Error('Decryption failed: ciphertext tampering, metadata alteration, or tag mismatch');
  }

  if (targetSizeBytes !== undefined && decrypted.length !== targetSizeBytes) {
    throw new Error(
      `Decryption failed: decrypted byte length (${decrypted.length}) does not match declared size (${targetSizeBytes})`
    );
  }

  return decrypted;
}

/**
 * Sanitizes untrusted envelope filenames before use in HTTP headers (Content-Disposition)
 * or local filesystem paths.
 * - Strips directory traversal sequences (../, ..\)
 * - Strips directory path components (retains only basename)
 * - Strips non-printable ASCII and control characters (CRLF injection prevention)
 * - Restricts to safe alphanumeric and common punctuation characters
 * - Falls back to safe default if filename is empty or malicious
 */
export function sanitizeDownloadFileName(untrustedFileName: string): string {
  if (!untrustedFileName || typeof untrustedFileName !== 'string') {
    return 'document.bin';
  }

  // Strip path separators and extract basename
  const basename = untrustedFileName.replace(/^.*[/\\]/, '');

  // Strip control chars, CRLF, and null bytes (prevent HTTP header injection)
  const cleaned = basename
    .replace(/[\r\n\0]/g, '_')
    .replace(/[^\w.\- ]/g, '_')
    .replace(/_+/g, '_')
    .trim();

  // Prevent path traversal remnants or hidden file execution
  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.startsWith('.')) {
    return 'document.bin';
  }

  return cleaned.slice(0, 128);
}

/**
 * Validates Content-Type MIME type to prevent header injection or execution.
 * Ensures format complies with RFC 6838 (type/subtype) without CRLF or control characters.
 */
export function validateSafeMimeType(mimeType: string): string {
  if (!mimeType || typeof mimeType !== 'string') {
    return 'application/octet-stream';
  }

  const trimmed = mimeType.trim().toLowerCase();
  if (!/^[a-z0-9]+[a-z0-9!#$&^_.+-]*\/[a-z0-9!#$&^_.+-]+$/.test(trimmed)) {
    return 'application/octet-stream';
  }

  return trimmed;
}

/**
 * Checks if a stored encryption key reference represents a legacy unauthenticated CBC format.
 */
export function isLegacyCbcKeyRef(keyRef: string | null | undefined): boolean {
  if (!keyRef) return false;
  return keyRef.includes(':iv:') && !keyRef.startsWith('gcm:');
}

// ==============================================================================
// LOCAL SYNTHETIC DOCUMENT FIXTURE REPOSITORY (OFFLINE SIMULATION)
// ==============================================================================

/**
 * Directory for local development synthetic document fixtures.
 * Explicitly development-only; never used in production.
 */
const SYNTHETIC_FIXTURES_DIR = path.join(process.cwd(), '.temp', 'synthetic_fixtures');

/**
 * Registry mapping synthetic IPFS CIDs to decryptable encrypted envelopes.
 * Uses an in-memory Map backed by a local development-only JSON fixture directory
 * to ensure reproducibility across Next.js dev server restarts without hitting remote IPFS.
 * Hardened with strict CID path-traversal validation.
 */
class LocalSyntheticDocumentStore {
  private store = new Map<string, EncryptedDocumentEnvelope>();

  constructor() {
    this.ensureDirectory();
  }

  private ensureDirectory(): void {
    if (process.env.NODE_ENV !== 'production') {
      try {
        if (!fs.existsSync(SYNTHETIC_FIXTURES_DIR)) {
          fs.mkdirSync(SYNTHETIC_FIXTURES_DIR, { recursive: true });
        }
      } catch {
        // Fallback to in-memory store
      }
    }
  }

  private getSafeFilePath(cid: string): string | null {
    if (!cid || typeof cid !== 'string') return null;
    const cidHash = crypto.createHash('sha256').update(cid, 'utf8').digest('hex').slice(0, 16);
    const safeCid = cid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const resolvedRoot = path.resolve(SYNTHETIC_FIXTURES_DIR);
    const targetPath = path.resolve(resolvedRoot, `${safeCid}_${cidHash}.envelope.json`);

    // Verify target path is strictly within the resolved fixture root (anti-path-traversal)
    const relative = path.relative(resolvedRoot, targetPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return null;
    }
    return targetPath;
  }

  public registerFixture(cid: string, envelope: EncryptedDocumentEnvelope): void {
    this.store.set(cid, envelope);

    if (process.env.NODE_ENV !== 'production') {
      try {
        const filePath = this.getSafeFilePath(cid);
        if (filePath) {
          fs.writeFileSync(filePath, JSON.stringify(envelope, null, 2), 'utf8');
        }
      } catch {
        // Fallback to in-memory store
      }
    }
  }

  public getFixture(cid: string): EncryptedDocumentEnvelope | null {
    if (this.store.has(cid)) {
      return this.store.get(cid) || null;
    }

    if (process.env.NODE_ENV !== 'production') {
      try {
        const filePath = this.getSafeFilePath(cid);
        if (filePath && fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf8');
          const parsed = JSON.parse(raw) as EncryptedDocumentEnvelope;
          this.store.set(cid, parsed);
          return parsed;
        }
      } catch {
        // Fallback to in-memory store
      }
    }

    // Lazy self-provisioning for canonical seeded fixtures if not already in store
    if (Object.values(SEEDED_SYNTHETIC_CIDS).includes(cid)) {
      try {
        provisionSyntheticDocumentFixtures();
        return this.store.get(cid) || null;
      } catch {
        // Ignore if master key not yet set
      }
    }

    return null;
  }

  public hasFixture(cid: string): boolean {
    if (this.store.has(cid)) return true;
    if (process.env.NODE_ENV !== 'production') {
      const filePath = this.getSafeFilePath(cid);
      if (filePath && fs.existsSync(filePath)) return true;
    }
    if (Object.values(SEEDED_SYNTHETIC_CIDS).includes(cid)) {
      return true;
    }
    return false;
  }

  public clear(): void {
    this.store.clear();
    if (process.env.NODE_ENV !== 'production') {
      try {
        if (fs.existsSync(SYNTHETIC_FIXTURES_DIR)) {
          const files = fs.readdirSync(SYNTHETIC_FIXTURES_DIR);
          for (const f of files) {
            fs.unlinkSync(path.join(SYNTHETIC_FIXTURES_DIR, f));
          }
        }
      } catch {
        // Fallback
      }
    }
  }
}

export const localSyntheticDocumentStore = new LocalSyntheticDocumentStore();

export const SEEDED_SYNTHETIC_CIDS = {
  labReport: 'mock:ipfs:bafybeicbcpanelexample00000000000000000000000000000000001',
  radiology: 'mock:ipfs:bafybeictheadexample000000000000000000000000000000000002',
  dischargeSummary: 'mock:ipfs:bafybeidischargeexample00000000000000000000000000000000003',
};

export const SEEDED_SYNTHETIC_RECORD_IDS = {
  patientId: '33333333-3333-4333-a333-000000000001',
  labReport: '44444444-4444-4444-a444-000000000001',
  radiology: '44444444-4444-4444-a444-000000000002',
  dischargeSummary: '44444444-4444-4444-a444-000000000003',
};

export interface SyntheticProvisionOptions {
  patientId: string;
  labRecordId: string;
  radiologyRecordId: string;
  dischargeRecordId: string;
  labCid: string;
  radiologyCid: string;
  dischargeCid: string;
  masterKey?: Buffer;
}

/**
 * Provisions standard offline test document fixtures into local store.
 * Defaults to the canonical integration seed identifiers if options are omitted.
 */
export function provisionSyntheticDocumentFixtures(options?: Partial<SyntheticProvisionOptions>): void {
  const patientId = options?.patientId || SEEDED_SYNTHETIC_RECORD_IDS.patientId;
  const labRecordId = options?.labRecordId || SEEDED_SYNTHETIC_RECORD_IDS.labReport;
  const radiologyRecordId = options?.radiologyRecordId || SEEDED_SYNTHETIC_RECORD_IDS.radiology;
  const dischargeRecordId = options?.dischargeRecordId || SEEDED_SYNTHETIC_RECORD_IDS.dischargeSummary;
  const labCid = options?.labCid || SEEDED_SYNTHETIC_CIDS.labReport;
  const radiologyCid = options?.radiologyCid || SEEDED_SYNTHETIC_CIDS.radiology;
  const dischargeCid = options?.dischargeCid || SEEDED_SYNTHETIC_CIDS.dischargeSummary;

  const master = options?.masterKey || getMasterKey();

  // 1. Synthetic Lab Report Plaintext
  const labContent = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Title (SYNTHETIC LAB REPORT - CBC & LIVER FUNCTION) /Patient (Alice Patient) >>\nendobj\nTRAUMA LAB PANEL: WBC: 7.2 | Hb: 13.8 g/dL | Platelets: 240,000/mcL | AST: 28 U/L | ALT: 32 U/L | Status: Normal Triage Baseline\n%%EOF',
    'utf8'
  );
  const labEnvelope = encryptMedicalDocument(labContent, {
    recordId: labRecordId,
    patientId: patientId,
    fileName: 'synthetic_cbc_panel_alice.pdf',
    mimeType: 'application/pdf',
    masterKey: master,
  });
  localSyntheticDocumentStore.registerFixture(labCid, labEnvelope);

  // 2. Synthetic Radiology Report Plaintext
  const radContent = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Title (SYNTHETIC RADIOLOGY REPORT - CT HEAD & CERVICAL) /Patient (Alice Patient) >>\nendobj\nCT SCAN FINDINGS: No acute intracranial hemorrhage or mass effect. Ventricles and sulci normal. Cervical alignment intact. Impression: Negative for acute trauma injury.\n%%EOF',
    'utf8'
  );
  const radEnvelope = encryptMedicalDocument(radContent, {
    recordId: radiologyRecordId,
    patientId: patientId,
    fileName: 'synthetic_ct_head_alice.pdf',
    mimeType: 'application/pdf',
    masterKey: master,
  });
  localSyntheticDocumentStore.registerFixture(radiologyCid, radEnvelope);

  // 3. Synthetic Discharge Summary Plaintext
  const disContent = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Title (SYNTHETIC DISCHARGE SUMMARY) /Patient (Alice Patient) >>\nendobj\nDISCHARGE DIRECTIVE: 24-hour observation complete without complication. Vitals stable. Discharge medications: Paracetamol 500mg SOS. Follow-up: 7 days OPD.\n%%EOF',
    'utf8'
  );
  const disEnvelope = encryptMedicalDocument(disContent, {
    recordId: dischargeRecordId,
    patientId: patientId,
    fileName: 'synthetic_discharge_summary_alice.pdf',
    mimeType: 'application/pdf',
    masterKey: master,
  });
  localSyntheticDocumentStore.registerFixture(dischargeCid, disEnvelope);
}
