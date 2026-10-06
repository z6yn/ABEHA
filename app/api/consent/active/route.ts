import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/services/supabase/server'
import { verifyActiveConsent } from '@/services/consent/consent-service'

/**
 * GET /api/consent/active?patient_id=UUID&record_id=UUID
 * Checks if the currently authenticated doctor/requester has active consent
 * for a specific medical record.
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

    const { searchParams } = new URL(request.url)
    const patientId = searchParams.get('patient_id')
    const recordId = searchParams.get('record_id')

    if (!patientId || !recordId) {
      return NextResponse.json(
        { error: 'Missing required query parameters: patient_id, record_id' },
        { status: 400 }
      )
    }

    // 2. Check active consent
    const result = await verifyActiveConsent(patientId, recordId, user.id)

    return NextResponse.json(result)
  } catch (error) {
    console.error('[API/consent/active] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
