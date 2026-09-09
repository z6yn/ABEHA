/**
 * AES-256-CBC encryption/decryption service
 * Runs server-side only — never expose the secret key to the client.
 *
 * Medical files are encrypted before upload to IPFS.
 * The AES_SECRET_KEY environment variable is a 32-byte hex string.
 */

import crypto from 'crypto'

const ALGORITHM = 'aes-256-cbc'
const KEY_LENGTH = 32 // 256 bits
const IV_LENGTH = 16  // 128 bits

/**
 * Derive a 32-byte key from the environment variable.
 * Accepts either a 64-character hex string or a plain string (hashed with SHA-256).
 */
function getKey(): Buffer {
  const keyStr = process.env.AES_SECRET_KEY
  if (!keyStr) {
    throw new Error('AES_SECRET_KEY environment variable is not set')
  }

  if (/^[0-9a-fA-F]{64}$/.test(keyStr)) {
    return Buffer.from(keyStr, 'hex')
  }

  // Hash any other string to get a stable 32-byte key
  return crypto.createHash('sha256').update(keyStr).digest()
}

export interface EncryptResult {
  encryptedData: Buffer
  iv: string        // hex-encoded IV, stored with metadata (NOT in blockchain)
  keyRef: string    // opaque reference — for future key management
}

/**
 * Encrypt a file buffer with AES-256-CBC.
 * Returns the encrypted buffer and the hex-encoded IV.
 */
export function encryptBuffer(plainBuffer: Buffer): EncryptResult {
  const key = getKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()])

  return {
    encryptedData: encrypted,
    iv: iv.toString('hex'),
    keyRef: 'env:AES_SECRET_KEY', // In production: use a KMS reference
  }
}

/**
 * Decrypt a buffer encrypted with AES-256-CBC.
 * @param encryptedBuffer - The encrypted file buffer
 * @param ivHex           - The hex-encoded IV stored during encryption
 */
export function decryptBuffer(encryptedBuffer: Buffer, ivHex: string): Buffer {
  const key = getKey()
  const iv = Buffer.from(ivHex, 'hex')
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)

  return Buffer.concat([decipher.update(encryptedBuffer), decipher.final()])
}

/**
 * Encrypt a string value (for metadata fields if needed)
 */
export function encryptString(plainText: string): { encrypted: string; iv: string } {
  const key = getKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(plainText, 'utf8')),
    cipher.final(),
  ])

  return {
    encrypted: encrypted.toString('base64'),
    iv: iv.toString('hex'),
  }
}

/**
 * Decrypt a string value
 */
export function decryptString(encryptedBase64: string, ivHex: string): string {
  const key = getKey()
  const iv = Buffer.from(ivHex, 'hex')
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedBase64, 'base64')),
    decipher.final(),
  ])

  return decrypted.toString('utf8')
}

export const KEY_BYTE_LENGTH = KEY_LENGTH
