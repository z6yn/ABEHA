import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { logConsentAuditEvent } from '@/services/consent/audit'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * POST /api/consent/requests/[id]/reject
 * Patient rejects a pending consent request.
 * Enforces strict patient ownership check.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: requestId } = await params

    if (!requestId) {
      return NextResponse.json({ error: 'Consent request ID is required' }, { status: 400 })
    }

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

    // 2. Fetch consent request
    const { data: consentRequest, error: fetchError } = await serviceClient
      .from('consent_requests')
      .select('*, patients!inner(id, user_id, full_name)')
      .eq('id', requestId)
      .single()

    if (fetchError || !consentRequest) {
      return NextResponse.json({ error: 'Consent request not found' }, { status: 404 })
    }

    // 3. Verify ownership: logged in user must be the patient (or admin)
    const { data: userProfile } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    const isAdmin = userProfile?.role === 'admin'
    const isOwnerPatient = consentRequest.patients.user_id === user.id

    if (!isOwnerPatient && !isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: You can only reject consent requests directed to you' },
        { status: 403 }
      )
    }

    // 4. Validate current status
    if (consentRequest.status !== 'pending') {
      return NextResponse.json(
        { error: `This request is already ${consentRequest.status}` },
        { status: 400 }
      )
    }

    // 5. Optional body parsing for rejection reason
    let rejectionReason: string | null = null
    try {
      const body = await request.json()
      if (body?.reason && typeof body.reason === 'string') {
        rejectionReason = body.reason.trim().slice(0, 300)
      }
    } catch {
      // Body is optional
    }

    const respondedAt = new Date().toISOString()

    // 6. Update consent_requests status to 'rejected'
    const { data: updatedRequest, error: updateError } = await serviceClient
      .from('consent_requests')
      .update({
        status: 'rejected',
        responded_at: respondedAt,
      })
      .eq('id', requestId)
      .select()
      .single()

    if (updateError) {
      console.error('[API/consent/reject] Update error:', updateError)
      return NextResponse.json(
        { error: `Failed to reject request: ${updateError.message}` },
        { status: 500 }
      )
    }

    // 7. Audit event recording
    await logConsentAuditEvent({
      eventType: 'consent_rejected',
      requestId: consentRequest.id,
      patientId: consentRequest.patient_id,
      requesterId: consentRequest.requester_id,
      recordId: consentRequest.record_id,
      actionBy: user.id,
      reason: rejectionReason ?? 'Patient rejected access request',
      metadata: {
        respondedAt,
      },
    })

    return NextResponse.json({
      success: true,
      data: updatedRequest,
    })
  } catch (error) {
    console.error('[API/consent/reject] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
