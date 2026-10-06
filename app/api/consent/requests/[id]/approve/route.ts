import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { logConsentAuditEvent } from '@/services/consent/audit'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * POST /api/consent/requests/[id]/approve
 * Patient approves a pending consent request.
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
        { error: 'Forbidden: You can only approve consent requests directed to you' },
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

    // 5. Check if request has expired
    const now = new Date()
    if (consentRequest.expires_at && new Date(consentRequest.expires_at) < now) {
      // Auto-update to expired
      await serviceClient
        .from('consent_requests')
        .update({ status: 'expired', responded_at: now.toISOString() })
        .eq('id', requestId)

      return NextResponse.json(
        { error: 'This consent request has expired and cannot be approved' },
        { status: 400 }
      )
    }

    // 6. Optional body parsing for custom duration override
    let consentExpiresAt = consentRequest.expires_at
    try {
      const body = await request.json()
      if (body?.expires_in_days && typeof body.expires_in_days === 'number') {
        const days = Math.max(1, Math.min(90, Math.floor(body.expires_in_days)))
        consentExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
      }
    } catch {
      // Body is optional on approve
    }

    const respondedAt = now.toISOString()

    // 7. Update consent_requests status to 'approved'
    const { data: updatedRequest, error: updateError } = await serviceClient
      .from('consent_requests')
      .update({
        status: 'approved',
        responded_at: respondedAt,
        expires_at: consentExpiresAt,
      })
      .eq('id', requestId)
      .select()
      .single()

    if (updateError) {
      console.error('[API/consent/approve] Update error:', updateError)
      return NextResponse.json(
        { error: `Failed to update request: ${updateError.message}` },
        { status: 500 }
      )
    }

    // 8. Insert into consents table
    const { data: consentRecord, error: consentError } = await serviceClient
      .from('consents')
      .insert({
        request_id: requestId,
        patient_id: consentRequest.patient_id,
        requester_id: consentRequest.requester_id,
        record_id: consentRequest.record_id,
        granted_at: respondedAt,
        expires_at: consentExpiresAt,
        is_active: true,
      })
      .select()
      .single()

    if (consentError) {
      console.error('[API/consent/approve] Consents insert error:', consentError)
      return NextResponse.json(
        { error: `Failed to grant active consent: ${consentError.message}` },
        { status: 500 }
      )
    }

    // 9. Audit event recording (ready for future blockchain ledger integration)
    await logConsentAuditEvent({
      eventType: 'consent_granted',
      requestId: consentRequest.id,
      patientId: consentRequest.patient_id,
      requesterId: consentRequest.requester_id,
      recordId: consentRequest.record_id,
      actionBy: user.id,
      reason: 'Patient approved access request',
      metadata: {
        consentId: consentRecord.id,
        grantedAt: respondedAt,
        expiresAt: consentExpiresAt,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        request: updatedRequest,
        consent: consentRecord,
      },
    })
  } catch (error) {
    console.error('[API/consent/approve] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
