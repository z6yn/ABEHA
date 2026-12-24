/**
 * IPFS upload/retrieval service via Pinata
 *
 * Runs server-side only. The Pinata JWT is kept in environment variables
 * and never sent to the browser.
 *
 * If Pinata credentials are not configured, the service falls back to
 * a mock mode that returns a synthetic CID — suitable for development.
 */

import axios from 'axios'
import FormData from 'form-data'

const PINATA_API_URL = 'https://api.pinata.cloud'
const IPFS_GATEWAY = 'https://gateway.pinata.cloud/ipfs'

export interface IPFSUploadResult {
  cid: string
  url: string
  size: number
  isMock: boolean
}

export interface IPFSRetrieveResult {
  data: Buffer
  isMock: boolean
}

/**
 * Upload an encrypted buffer to IPFS via Pinata.
 * Returns the CID and gateway URL.
 *
 * Falls back to mock mode if PINATA_JWT is not configured.
 */
export async function uploadToIPFS(
  fileBuffer: Buffer,
  fileName: string,
  metadata?: Record<string, string>
): Promise<IPFSUploadResult> {
  const pinataJwt = process.env.PINATA_JWT

  if (!pinataJwt) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FATAL: PINATA_JWT is required in production environment');
    }
    // Mock mode: return a synthetic CID for development
    console.warn('[IPFS] PINATA_JWT not configured — using mock mode')
    const mockCid = `bafybeimock${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
    return {
      cid: mockCid,
      url: `${IPFS_GATEWAY}/${mockCid}`,
      size: fileBuffer.length,
      isMock: true,
    }
  }

  const formData = new FormData()
  formData.append('file', fileBuffer, {
    filename: 'encrypted_record.bin',
    contentType: 'application/octet-stream',
  })

  // Sanitize keyvalues: NEVER include patient_id, record_id, clinician_id, or PHI
  const safeKeyValues: Record<string, string> = {
    project: 'ABEHA',
    encrypted: 'true',
  };

  const pinataMetadata = JSON.stringify({
    name: 'encrypted_record.bin',
    keyvalues: safeKeyValues,
  })
  formData.append('pinataMetadata', pinataMetadata)

  const pinataOptions = JSON.stringify({
    cidVersion: 1,
  })
  formData.append('pinataOptions', pinataOptions)

  const response = await axios.post(
    `${PINATA_API_URL}/pinning/pinFileToIPFS`,
    formData,
    {
      headers: {
        Authorization: `Bearer ${pinataJwt}`,
        ...formData.getHeaders(),
      },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    }
  )

  const cid: string = response.data.IpfsHash

  return {
    cid,
    url: `${IPFS_GATEWAY}/${cid}`,
    size: fileBuffer.length,
    isMock: false,
  }
}

/**
 * Retrieve an encrypted file from IPFS via the Pinata gateway.
 * Returns the raw buffer (still encrypted).
 */
export async function retrieveFromIPFS(cid: string): Promise<IPFSRetrieveResult> {
  const url = `${IPFS_GATEWAY}/${cid}`

  // Mock CIDs start with 'bafybeimock'
  if (cid.startsWith('bafybeimock')) {
    console.warn('[IPFS] Retrieving mock CID — returning empty buffer')
    return {
      data: Buffer.from('MOCK_ENCRYPTED_CONTENT'),
      isMock: true,
    }
  }

  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 30_000,
  })

  return {
    data: Buffer.from(response.data),
    isMock: false,
  }
}

/**
 * Get the public gateway URL for a CID
 */
export function getCIDUrl(cid: string): string {
  return `${IPFS_GATEWAY}/${cid}`
}

/**
 * Unpin a file from Pinata (admin operation)
 */
export async function unpinFromIPFS(cid: string): Promise<void> {
  const pinataJwt = process.env.PINATA_JWT
  if (!pinataJwt) return

  await axios.delete(`${PINATA_API_URL}/pinning/unpin/${cid}`, {
    headers: {
      Authorization: `Bearer ${pinataJwt}`,
    },
  })
}
