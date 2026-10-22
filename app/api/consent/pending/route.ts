import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { enrichConsentRequests } from '@/services/consent/consent-service'

/**
 * GET /api/consent/pending
 * Lists all active pending consent requests for the currently authenticated patient.
 */
export async function GET(_request: NextRequest) {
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

    const serviceClient = await createServiceClient()

    // 2. Identify patient record for current user
    const { data: patient, error: patientError } = await serviceClient
      .from('patients')
      .select('id')
      .eq('user_id', user.id)
      .single()

    if (patientError || !patient) {
      return NextResponse.json({ data: [] })
    }

    // 3. Fetch pending requests that have not expired
    const now = new Date().toISOString()
    const { data: rawRequests, error: queryError } = await serviceClient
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
      .eq('patient_id', patient.id)
      .eq('status', 'pending')
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .order('created_at', { ascending: false })

    if (queryError) {
      console.error('[API/consent/pending] Query error:', queryError)
      return NextResponse.json({ error: queryError.message }, { status: 500 })
    }

    const enrichedRequests = await enrichConsentRequests(serviceClient, rawRequests ?? [])

    return NextResponse.json({ data: enrichedRequests })
  } catch (error) {
    console.error('[API/consent/pending] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
