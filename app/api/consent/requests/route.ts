import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { createConsentRequestSchema } from '@/lib/validations/consent'
import { logConsentAuditEvent } from '@/services/consent/audit'
import { enrichConsentRequests } from '@/services/consent/consent-service'

/**
 * POST /api/consent/requests
 * Creates a new consent request from a doctor or hospital staff.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // 1. Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 2. Check role authorization
    const { data: profile, error: profileError } = await supabase
      .from('users_profile')
      .select('role, full_name')
      .eq('user_id', user.id)
      .single()

    if (profileError || !profile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 })
    }

    const allowedRequesterRoles = ['doctor', 'hospital_staff', 'admin']
    if (!allowedRequesterRoles.includes(profile.role)) {
      return NextResponse.json(
        { error: 'Only healthcare providers and hospital staff can request patient consent' },
        { status: 403 }
      )
    }

    // 3. Validate body
    const body = await request.json()
    const validation = createConsentRequestSchema.safeParse(body)
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      )
    }

    const { patient_id, record_id, reason, access_type, expires_in_days } = validation.data

    const serviceClient = await createServiceClient()

    // 4. Verify patient exists
    const { data: patient, error: patientError } = await serviceClient
      .from('patients')
      .select('id, user_id, full_name')
      .eq('id', patient_id)
      .single()

    if (patientError || !patient) {
      return NextResponse.json({ error: 'Specified patient not found' }, { status: 404 })
    }

    // 5. Verify medical record exists and belongs to the patient
    const { data: record, error: recordError } = await serviceClient
      .from('medical_records')
      .select('id, title, record_type, patient_id')
      .eq('id', record_id)
      .single()

    if (recordError || !record) {
      return NextResponse.json({ error: 'Specified medical record not found' }, { status: 404 })
    }

    if (record.patient_id !== patient_id) {
      return NextResponse.json(
        { error: 'Specified medical record does not belong to this patient' },
        { status: 400 }
      )
    }

    // 6. Check for existing pending request
    const { data: existingRequest } = await serviceClient
      .from('consent_requests')
      .select('id')
      .eq('patient_id', patient_id)
      .eq('record_id', record_id)
      .eq('requester_id', user.id)
      .eq('status', 'pending')
      .maybeSingle()

    if (existingRequest) {
      return NextResponse.json(
        { error: 'A pending consent request for this record already exists' },
        { status: 409 }
      )
    }

    // 7. Calculate expiration time limit
    const expiresAt = new Date(Date.now() + expires_in_days * 24 * 60 * 60 * 1000).toISOString()

    // Structure formatted reason with access type
    const formattedReason = `[Access: ${access_type.toUpperCase()}] ${reason}`

    // 8. Insert into consent_requests
    const { data: consentRequest, error: insertError } = await serviceClient
      .from('consent_requests')
      .insert({
        patient_id,
        record_id,
        requester_id: user.id,
        reason: formattedReason,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select()
      .single()

    if (insertError) {
      console.error('[API/consent/requests] Insert error:', insertError)
      return NextResponse.json(
        { error: `Failed to create consent request: ${insertError.message}` },
        { status: 500 }
      )
    }

    // Lookup doctor or hospital staff hospital affiliation
    let hospitalName: string | null = null
    const { data: docData } = await serviceClient
      .from('doctors')
      .select('hospital_id, specialization, hospitals(name)')
      .eq('user_id', user.id)
      .maybeSingle()

    type HospitalRelation = { name: string } | { name: string }[] | null
    if (docData) {
      const hosp = docData.hospitals as HospitalRelation
      hospitalName = Array.isArray(hosp) ? hosp[0]?.name ?? null : hosp?.name ?? null
    } else {
      const { data: stfData } = await serviceClient
        .from('hospital_staff')
        .select('hospital_id, role_title, hospitals(name)')
        .eq('user_id', user.id)
        .maybeSingle()
      if (stfData) {
        const hosp = stfData.hospitals as HospitalRelation
        hospitalName = Array.isArray(hosp) ? hosp[0]?.name ?? null : hosp?.name ?? null
      }
    }

    // 9. Audit event preparation (ready for future blockchain recording)
    await logConsentAuditEvent({
      eventType: 'consent_requested',
      requestId: consentRequest.id,
      patientId: patient_id,
      requesterId: user.id,
      recordId: record_id,
      actionBy: user.id,
      reason: formattedReason,
      metadata: {
        access_type,
        expires_in_days,
        expires_at: expiresAt,
        hospital_name: hospitalName,
      },
    })

    return NextResponse.json({ data: consentRequest }, { status: 201 })
  } catch (error) {
    console.error('[API/consent/requests] Unexpected error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * GET /api/consent/requests
 * Lists consent requests filtered by role, user, and status.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()

    // 1. Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 2. Fetch profile to determine role
    const { data: profile, error: profileError } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (profileError || !profile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const statusFilter = searchParams.get('status') // 'pending' | 'approved' | 'rejected' | 'all'

    const serviceClient = await createServiceClient()

    // Base query joining medical_records and patients
    let query = serviceClient
      .from('consent_requests')
      .select(`
        *,
        medical_records (
          id,
          title,
          record_type,
          record_date,
          doctor_name
        ),
        patients (
          id,
          full_name,
          abha_id
        )
      `)
      .order('created_at', { ascending: false })

    // Role-based filtering
    if (profile.role === 'patient') {
      // Find patient ID for authenticated user
      const { data: patient } = await serviceClient
        .from('patients')
        .select('id')
        .eq('user_id', user.id)
        .single()

      if (!patient) {
        return NextResponse.json({ data: [] })
      }
      query = query.eq('patient_id', patient.id)
    } else if (profile.role === 'doctor' || profile.role === 'hospital_staff') {
      // Show requests initiated by this requester
      query = query.eq('requester_id', user.id)
    }
    // admin sees all

    // Optional status filter
    if (statusFilter && statusFilter !== 'all') {
      query = query.eq('status', statusFilter)
    }

    const { data: requests, error: queryError } = await query

    if (queryError) {
      console.error('[API/consent/requests] Query error:', queryError)
      return NextResponse.json({ error: queryError.message }, { status: 500 })
    }

    const enrichedRequests = await enrichConsentRequests(serviceClient, requests)

    return NextResponse.json({ data: enrichedRequests })
  } catch (error) {
    console.error('[API/consent/requests] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
