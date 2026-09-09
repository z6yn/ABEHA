import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { encryptBuffer } from '@/services/encryption/aes'
import { uploadToIPFS } from '@/services/ipfs/pinata'

/**
 * POST /api/records
 * Accepts multipart/form-data with record metadata and optional file.
 *
 * Flow:
 * 1. Authenticate user
 * 2. Parse metadata from FormData
 * 3. If file provided: encrypt → upload to IPFS → get CID
 * 4. Save record metadata + CID to PostgreSQL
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

    let ipfs_cid: string | null = null
    let ipfs_url: string | null = null
    let file_name: string | null = null
    let file_size: number | null = null
    let file_mime_type: string | null = null
    let is_encrypted = false
    let encryption_key_ref: string | null = null
    let isMock = false

    // 3. Handle file: encrypt → IPFS
    if (file && file.size > 0) {
      const fileBuffer = Buffer.from(await file.arrayBuffer())
      file_name = file.name
      file_size = file.size
      file_mime_type = file.type

      // AES-256 encrypt
      const { encryptedData, iv, keyRef } = encryptBuffer(fileBuffer)
      is_encrypted = true
      encryption_key_ref = `${keyRef}:iv:${iv}` // Store IV with key ref for decryption

      // Upload encrypted file to IPFS
      const ipfsResult = await uploadToIPFS(
        encryptedData,
        `encrypted_${file.name}`,
        {
          patient_id,
          record_type,
        }
      )

      ipfs_cid = ipfsResult.cid
      ipfs_url = ipfsResult.url
      isMock = ipfsResult.isMock
    }

    // 4. Save to database (use service client to bypass RLS for inserted record)
    const { data: record, error: dbError } = await supabase
      .from('medical_records')
      .insert({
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
        ipfs_url,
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
      return NextResponse.json(
        { error: `Database error: ${dbError.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      data: {
        ...record,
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
 * GET /api/records
 * Fetch records for the current patient (or all if admin/doctor)
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const patientId = searchParams.get('patient_id')

    let query = supabase
      .from('medical_records')
      .select('*, hospitals(name, city)')
      .eq('is_active', true)
      .order('record_date', { ascending: false })

    if (patientId) {
      query = query.eq('patient_id', patientId)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
