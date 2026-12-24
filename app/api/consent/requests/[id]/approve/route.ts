import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import {
  generateConsentGrantedEventId,
  generateSubjectHash,
  generateActorHash,
  generateScopeHash,
  getBlockchainHmacSecret,
} from '@/services/blockchain/privacy'
import { parseConsentAccessType } from '@/services/consent/consent-service'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * POST /api/consent/requests/[id]/approve
 * Patient approves a pending consent request.
 * Enforces strict patient ownership check and invokes atomic PostgreSQL RPC
 * to commit consent decision and stage durable audit outbox job.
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

    // 7. Generate deterministic privacy-preserving audit hashes
    const hmacSecret = getBlockchainHmacSecret()
    const eventId = generateConsentGrantedEventId(hmacSecret, requestId)
    const subjectHash = generateSubjectHash(hmacSecret, consentRequest.patient_id)
    const actorHash = generateActorHash(hmacSecret, user.id)
    const { accessType } = parseConsentAccessType(consentRequest.reason)
    const scopeHash = generateScopeHash(hmacSecret, consentRequest.record_id, accessType)

    const expDate = consentExpiresAt
      ? new Date(consentExpiresAt)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    const expiresAtUnix = Math.floor(expDate.getTime() / 1000)

    const auditPayload = {
      eventId,
      subjectHash,
      actorHash,
      scopeHash,
      expiresAt: expiresAtUnix,
    }

    // 8. Atomic PostgreSQL RPC execution
    const rpcClient = isAdmin ? serviceClient : supabase
    const { data: rpcResult, error: rpcError } = await rpcClient.rpc('rpc_approve_consent', {
      p_request_id: requestId,
      p_event_id: eventId,
      p_payload: auditPayload,
      p_expires_at: consentExpiresAt,
      p_actor_user_id: user.id,
    })

    if (rpcError) {
      console.error('[API/consent/approve] Atomic RPC error:', rpcError)
      const msg = rpcError.message || ''
      if (msg.includes('Forbidden') || msg.includes('does not own')) {
        return NextResponse.json(
          { error: 'Forbidden: You can only approve consent requests directed to you' },
          { status: 403 }
        )
      }
      if (msg.includes('not found')) {
        return NextResponse.json({ error: 'Consent request not found' }, { status: 404 })
      }
      if (msg.includes('already') || msg.includes('expired')) {
        return NextResponse.json({ error: msg }, { status: 400 })
      }
      return NextResponse.json(
        { error: `Failed to approve consent: ${msg}` },
        { status: 500 }
      )
    }

    const consentId = rpcResult?.consentId ?? `consent-${requestId}`

    return NextResponse.json({
      success: true,
      data: {
        request: {
          id: requestId,
          patient_id: consentRequest.patient_id,
          requester_id: consentRequest.requester_id,
          record_id: consentRequest.record_id,
          status: 'approved',
          responded_at: respondedAt,
          expires_at: consentExpiresAt,
        },
        consent: {
          id: consentId,
          request_id: requestId,
          patient_id: consentRequest.patient_id,
          requester_id: consentRequest.requester_id,
          record_id: consentRequest.record_id,
          granted_at: respondedAt,
          expires_at: consentExpiresAt,
          is_active: true,
        },
        eventId: rpcResult?.eventId || eventId,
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
