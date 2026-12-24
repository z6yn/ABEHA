import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { authorizeEmergencyAccessSchema } from '@/lib/validations/emergency';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';
import { generateEmergencyAccessGrantedEventId, getBlockchainHmacSecret } from '@/services/blockchain/privacy';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/emergency/[id]/approve
 * Supervisory two-person authorization of an emergency break-glass request.
 * Enforces:
 * - Approver cannot be the requester (Two-person authorization rule).
 * - Approver must be clinical or administrative staff (doctor, hospital_staff, admin).
 * - Approver facility matching requester hospital.
 * - Minimum approval rationale length.
 * - Atomic RPC execution with deterministic outbox event generation.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    // 1. Feature Gate check
    if (!isEmergencyWorkflowEnabled()) {
      return NextResponse.json(
        { error: 'Emergency access workflow is currently inactive pending database migration 004 application.' },
        { status: 503 }
      );
    }

    const { id: requestId } = await params;
    if (!requestId) {
      return NextResponse.json({ error: 'Emergency request ID is required' }, { status: 400 });
    }

    const supabase = await createClient();

    // 2. Authenticate approver
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 3. Parse and validate body
    const body = await request.json().catch(() => ({}));
    const parseResult = authorizeEmergencyAccessSchema.safeParse({
      ...body,
      emergency_request_id: requestId,
    });

    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const validated = parseResult.data;

    // 4. Verify approver role from users_profile
    const { data: approverProfile, error: profileError } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (profileError || !approverProfile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 });
    }

    const allowedApproverRoles = ['doctor', 'hospital_staff', 'admin'];
    if (!allowedApproverRoles.includes(approverProfile.role)) {
      return NextResponse.json(
        { error: `Forbidden: Role '${approverProfile.role}' is not authorized to approve emergency access` },
        { status: 403 }
      );
    }

    // 5. Query emergency request to enforce two-person rule & facility affiliation at API layer
    const { data: emergencyRequest, error: reqError } = await supabase
      .from('emergency_requests')
      .select('id, requester_id, hospital_id, status')
      .eq('id', requestId)
      .single();

    if (reqError || !emergencyRequest) {
      return NextResponse.json({ error: 'Emergency request not found' }, { status: 404 });
    }

    if (emergencyRequest.status !== 'pending') {
      return NextResponse.json(
        { error: `Emergency request is already ${emergencyRequest.status} and cannot be authorized` },
        { status: 400 }
      );
    }

    if (emergencyRequest.requester_id === user.id) {
      return NextResponse.json(
        { error: 'Forbidden: Two-person authorization required. Requester cannot approve own emergency request' },
        { status: 403 }
      );
    }

    // Independently verify facility affiliation
    if (approverProfile.role === 'doctor') {
      const { data: doctorRecord } = await supabase
        .from('doctors')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!doctorRecord?.hospital_id || doctorRecord.hospital_id !== emergencyRequest.hospital_id) {
        return NextResponse.json(
          { error: 'Forbidden: Approving clinician facility does not match emergency request facility' },
          { status: 403 }
        );
      }
    } else if (approverProfile.role === 'hospital_staff') {
      const { data: staffRecord } = await supabase
        .from('hospital_staff')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!staffRecord?.hospital_id || staffRecord.hospital_id !== emergencyRequest.hospital_id) {
        return NextResponse.json(
          { error: 'Forbidden: Approving staff facility does not match emergency request facility' },
          { status: 403 }
        );
      }
    }

    // 6. Generate deterministic audit event ID
    let eventId: string | null = null;
    try {
      const hmacSecret = getBlockchainHmacSecret();
      eventId = generateEmergencyAccessGrantedEventId(hmacSecret, requestId);
    } catch {
      // If secret not configured in dev/testing, RPC will fallback to pending:emergency:grant:<id>
    }

    // 6. Invoke atomic PostgreSQL RPC
    const { data: rpcResult, error: rpcError } = await supabase.rpc('rpc_authorize_emergency_access', {
      p_emergency_request_id: requestId,
      p_approval_reason: validated.approval_reason,
      p_duration_hours: validated.duration_hours ?? null,
      p_event_id: eventId,
      p_actor_user_id: user.id,
    });

    if (rpcError) {
      const msg = rpcError.message || '';
      if (msg.includes('Forbidden') || msg.includes('Two-person') || msg.includes('Requester cannot approve')) {
        return NextResponse.json({ error: msg }, { status: 403 });
      }
      if (msg.includes('not found')) {
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      if (msg.includes('already') || msg.includes('Invalid')) {
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      return NextResponse.json({ error: `Failed to authorize emergency access: ${msg}` }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: rpcResult,
    });
  } catch (error) {
    console.error('[API/emergency/approve] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
