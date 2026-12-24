import { type NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/services/supabase/server'
import {
  generateConsentRevokedEventId,
  generateSubjectHash,
  generateActorHash,
  generateReasonHash,
  getBlockchainHmacSecret,
} from '@/services/blockchain/privacy'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * POST /api/consent/[id]/revoke
 * Patient explicitly revokes an active consent prior to its expiration.
 * Enforces strict patient ownership check and invokes atomic PostgreSQL RPC
 * to deactivate consent, update request status, and stage durable audit outbox job.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: consentOrRequestId } = await params

    if (!consentOrRequestId) {
      return NextResponse.json({ error: 'Consent ID is required' }, { status: 400 })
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

    // 2. Fetch consent (lookup by consent id)
    const { data: consent, error: fetchError } = await serviceClient
      .from('consents')
      .select('*, patients!inner(id, user_id, full_name)')
      .eq('id', consentOrRequestId)
      .maybeSingle()

    if (fetchError || !consent) {
      return NextResponse.json({ error: 'Active consent not found' }, { status: 404 })
    }

    // 3. Verify ownership: logged in user must be the patient (or admin)
    const { data: userProfile } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single()

    const isAdmin = userProfile?.role === 'admin'
    const isOwnerPatient = consent.patients?.user_id === user.id

    if (!isOwnerPatient && !isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: You can only revoke consent granted by you' },
        { status: 403 }
      )
    }

    // 4. Validate active status
    if (!consent.is_active) {
      return NextResponse.json(
        { error: 'Consent is already inactive or revoked' },
        { status: 400 }
      )
    }

    // 5. Validate expiration
    const now = new Date()
    if (consent.expires_at && new Date(consent.expires_at) < now) {
      return NextResponse.json(
        { error: 'Consent has already expired and cannot be revoked' },
        { status: 400 }
      )
    }

    // 6. Optional body parsing for revocation reason
    let revocationReason = 'Patient revoked consent'
    try {
      const body = await request.json()
      if (body?.reason && typeof body.reason === 'string') {
        revocationReason = body.reason.trim().slice(0, 300) || revocationReason
      }
    } catch {
      // Body is optional
    }

    // 7. Generate deterministic privacy-preserving audit hashes
    const hmacSecret = getBlockchainHmacSecret()
    const eventId = generateConsentRevokedEventId(hmacSecret, consent.id)
    const subjectHash = generateSubjectHash(hmacSecret, consent.patient_id)
    const actorHash = generateActorHash(hmacSecret, user.id)
    const reasonHash = generateReasonHash(hmacSecret, revocationReason)

    const auditPayload = {
      eventId,
      subjectHash,
      actorHash,
      reasonHash,
    }

    // 8. Atomic PostgreSQL RPC execution
    const rpcClient = isAdmin ? serviceClient : supabase
    const { data: rpcResult, error: rpcError } = await rpcClient.rpc('rpc_revoke_consent', {
      p_consent_id: consent.id,
      p_event_id: eventId,
      p_payload: auditPayload,
      p_reason: revocationReason,
      p_actor_user_id: user.id,
    })

    if (rpcError) {
      console.error('[API/consent/revoke] Atomic RPC error:', rpcError)
      const msg = rpcError.message || ''
      if (msg.includes('Forbidden') || msg.includes('does not own')) {
        return NextResponse.json(
          { error: 'Forbidden: You can only revoke consent granted by you' },
          { status: 403 }
        )
      }
      if (msg.includes('not found')) {
        return NextResponse.json({ error: 'Active consent not found' }, { status: 404 })
      }
      if (msg.includes('already') || msg.includes('inactive') || msg.includes('expired')) {
        return NextResponse.json({ error: msg }, { status: 400 })
      }
      return NextResponse.json(
        { error: `Failed to revoke consent: ${msg}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        consentId: consent.id,
        requestId: consent.request_id,
        status: 'revoked',
        reason: revocationReason,
        eventId: rpcResult?.eventId || eventId,
      },
    })
  } catch (error) {
    console.error('[API/consent/revoke] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
