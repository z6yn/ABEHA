import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import {
  generateConsentRejectedEventId,
  generateSubjectHash,
  generateActorHash,
  generateReasonHash,
  getBlockchainHmacSecret,
} from '@/services/blockchain/privacy'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * POST /api/consent/requests/[id]/reject
 * Patient rejects a pending consent request.
 * Enforces strict patient ownership check and invokes atomic PostgreSQL RPC
 * to commit rejection decision and stage durable audit outbox job.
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

    // 6. Generate deterministic privacy-preserving audit hashes
    const hmacSecret = getBlockchainHmacSecret()
    const eventId = generateConsentRejectedEventId(hmacSecret, requestId)
    const subjectHash = generateSubjectHash(hmacSecret, consentRequest.patient_id)
    const actorHash = generateActorHash(hmacSecret, user.id)
    const effectiveReason = rejectionReason ?? 'Patient rejected access request'
    const reasonHash = generateReasonHash(hmacSecret, effectiveReason)

    const auditPayload = {
      eventId,
      subjectHash,
      actorHash,
      reasonHash,
    }

    // 7. Atomic PostgreSQL RPC execution
    const rpcClient = isAdmin ? serviceClient : supabase
    const { data: rpcResult, error: rpcError } = await rpcClient.rpc('rpc_reject_consent', {
      p_request_id: requestId,
      p_event_id: eventId,
      p_payload: auditPayload,
      p_reason: rejectionReason,
      p_actor_user_id: user.id,
    })

    if (rpcError) {
      console.error('[API/consent/reject] Atomic RPC error:', rpcError)
      const msg = rpcError.message || ''
      if (msg.includes('Forbidden') || msg.includes('does not own')) {
        return NextResponse.json(
          { error: 'Forbidden: You can only reject consent requests directed to you' },
          { status: 403 }
        )
      }
      if (msg.includes('not found')) {
        return NextResponse.json({ error: 'Consent request not found' }, { status: 404 })
      }
      if (msg.includes('already')) {
        return NextResponse.json({ error: msg }, { status: 400 })
      }
      return NextResponse.json(
        { error: `Failed to reject consent: ${msg}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        id: requestId,
        patient_id: consentRequest.patient_id,
        requester_id: consentRequest.requester_id,
        record_id: consentRequest.record_id,
        status: 'rejected',
        reason: rejectionReason,
        responded_at: respondedAt,
        eventId: rpcResult?.eventId || eventId,
      },
    })
  } catch (error) {
    console.error('[API/consent/reject] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
