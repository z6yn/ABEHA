import crypto from 'crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/services/supabase/server'
import { encryptMedicalDocument, MAX_FILE_SIZE_BYTES } from '@/services/encryption/envelope'
import {
  getStorageAdapter,
  buildGcmStorageDescriptor,
  DEFAULT_GCM_KEY_ID,
  type EncryptedStorageAdapter,
  type StorageUploadResult,
} from '@/services/storage'

/**
 * POST /api/records
 * Accepts multipart/form-data with record metadata and optional file.
 *
 * Flow (Phase 5.7C):
 * 1. Authenticate user
 * 2. Parse metadata from FormData
 * 3. If file provided: allocate record ID → AES-256-GCM envelope (record DEK + AAD)
 *    → upload opaque ciphertext envelope via storage adapter (Pinata V3 public or synthetic)
 * 4. Save record metadata + CID + server-only gcm:v1 descriptor (file ID, digest) to PostgreSQL
 * 5. On insert failure, delete the just-uploaded object by provider file ID (compensation)
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // 1. Verify authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // 2. Parse form data
    const formData = await request.formData()

    const title = formData.get('title') as string
    const record_type = formData.get('record_type') as string
    const record_date = formData.get('record_date') as string
    const patient_id = formData.get('patient_id') as string
    const description = formData.get('description') as string | null
    const hospital_id = formData.get('hospital_id') as string | null
    const doctor_name = formData.get('doctor_name') as string | null
    const tagsRaw = formData.get('tags') as string | null
    const file = formData.get('file') as File | null

    // Basic validation
    if (!title || !record_type || !record_date || !patient_id) {
      return NextResponse.json(
        { error: 'Missing required fields: title, record_type, record_date, patient_id' },
        { status: 400 }
      )
    }

    // Parse tags
    const tags = tagsRaw
      ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean)
      : null

    // ABEHA record ID is allocated before encryption so upload and download share one AAD identity
    const recordId = crypto.randomUUID()

    let ipfs_cid: string | null = null
    let file_name: string | null = null
    let file_size: number | null = null
    let file_mime_type: string | null = null
    let is_encrypted = false
    let encryption_key_ref: string | null = null
    let isMock = false
    let storage: EncryptedStorageAdapter | null = null
    let receipt: StorageUploadResult | null = null

    // 3. Handle file: encrypt (AES-256-GCM) → upload ciphertext envelope only
    if (file && file.size > 0) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json({ error: 'File exceeds maximum permitted size' }, { status: 413 })
      }
      const fileBuffer = Buffer.from(await file.arrayBuffer())
      file_name = file.name || 'document.bin'
      file_size = fileBuffer.length
      file_mime_type = file.type || 'application/octet-stream'

      try {
        const envelope = encryptMedicalDocument(fileBuffer, {
          recordId,
          patientId: patient_id,
          fileName: file_name,
          mimeType: file_mime_type,
          keyId: DEFAULT_GCM_KEY_ID,
        })

        storage = getStorageAdapter()
        receipt = await storage.uploadEnvelope(envelope)

        if (!receipt.ciphertextSha256) {
          throw new Error('Storage receipt is missing ciphertext digest')
        }

        encryption_key_ref = buildGcmStorageDescriptor({
          keyId: DEFAULT_GCM_KEY_ID,
          provider: receipt.provider,
          network: receipt.provider === 'pinata' ? receipt.network : undefined,
          fileId: receipt.provider === 'pinata' ? receipt.fileId : undefined,
          ciphertextSha256: receipt.ciphertextSha256,
        })
      } catch (storageError) {
        // Compensate a completed upload whose receipt could not be recorded
        await compensateUpload(storage, receipt)
        console.error(
          '[API/records] Encrypted storage failed:',
          storageError instanceof Error ? storageError.message : 'unknown error'
        )
        return NextResponse.json({ error: 'Encrypted document storage failed' }, { status: 502 })
      }

      is_encrypted = true
      ipfs_cid = receipt.cid
      isMock = receipt.isMock
    }

    // 4. Save to database. No gateway URL is persisted; retrieval is server-side by CID.
    const { data: record, error: dbError } = await supabase
      .from('medical_records')
      .insert({
        id: recordId,
        patient_id,
        hospital_id: hospital_id || null,
        uploaded_by: user.id,
        title,
        record_type,
        description: description || null,
        doctor_name: doctor_name || null,
        record_date,
        tags,
        ipfs_cid,
        ipfs_url: null,
        file_name,
        file_size,
        file_mime_type,
        is_encrypted,
        encryption_key_ref,
        is_active: true,
      })
      .select()
      .single()

    if (dbError) {
      await compensateUpload(storage, receipt)
      return NextResponse.json(
        { error: `Database error: ${dbError.message}` },
        { status: 500 }
      )
    }

    // Never return encryption_key_ref (file ID / digest) or gateway URLs in client API responses
    const safeRecord = { ...record }
    delete (safeRecord as Record<string, unknown>).encryption_key_ref
    delete (safeRecord as Record<string, unknown>).ipfs_url

    return NextResponse.json({
      data: {
        ...safeRecord,
        isMock,
      },
    })
  } catch (error) {
    console.error('[API/records] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * Best-effort deletion of an object uploaded in this request, by provider file ID only.
 * Never touches unrelated objects; failures are logged without identifiers.
 */
async function compensateUpload(
  storage: EncryptedStorageAdapter | null,
  receipt: StorageUploadResult | null
): Promise<void> {
  if (!storage?.deleteEnvelope || !receipt?.fileId) return
  try {
    await storage.deleteEnvelope(receipt.fileId, { network: receipt.network })
  } catch {
    console.error('[API/records] Compensating storage deletion failed')
  }
}

/**
 * GET /api/records
 * Fetch records for a verified patient scope.
 * Prevents unauthorized cross-patient enumeration and excludes sensitive encryption references.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()

    // 1. Verify authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 2. Fetch requester profile
    const { data: profile } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    const role = profile?.role ?? 'patient'
    const { searchParams } = new URL(request.url)
    const patientIdParam = searchParams.get('patient_id')

    let targetPatientId = patientIdParam

    // 3. Authorization & Patient Scope Enforcement
    if (role === 'patient') {
      const { data: patient } = await supabase
        .from('patients')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!patient) {
        return NextResponse.json({ error: 'Patient profile not found' }, { status: 404 })
      }

      // If patient provides patient_id, it must match their own
      if (patientIdParam && patientIdParam !== patient.id) {
        return NextResponse.json(
          { error: 'Forbidden: You can only view your own medical records' },
          { status: 403 }
        )
      }

      targetPatientId = patient.id
    } else {
      // Clinicians, staff, and admin MUST specify a patient_id to prevent database enumeration
      if (!targetPatientId) {
        return NextResponse.json(
          { error: 'Missing required patient_id query parameter' },
          { status: 400 }
        )
      }
    }

    // 4. Query safe record fields (Strictly omit encryption_key_ref)
    const { data, error } = await supabase
      .from('medical_records')
      .select(
        'id, patient_id, hospital_id, uploaded_by, title, record_type, description, doctor_name, record_date, tags, file_name, file_size, file_mime_type, is_encrypted, is_active, created_at, updated_at, hospitals(name, city)'
      )
      .eq('is_active', true)
      .eq('patient_id', targetPatientId)
      .order('record_date', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (err: unknown) {
    console.error('[API/records/GET] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
