import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { expireEmergencySessionSchema } from '@/lib/validations/emergency';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';
import { generateEmergencyAccessExpiredEventId, getBlockchainHmacSecret } from '@/services/blockchain/privacy';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/emergency/[id]/expire
 * Closes an active emergency break-glass session immediately.
 * Enforces:
 * - Only the session holder, session approver, or administrator can terminate the session.
 * - Atomic RPC execution with optimistic/pessimistic lock preventing access during/after closure.
 * - Staging of EmergencyAccessExpired outbox event in the same transaction.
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

    // 2. Authenticate caller
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 3. Parse optional closure reason
    const body = await request.json().catch(() => ({}));
    const parseResult = expireEmergencySessionSchema.safeParse({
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

    // 4. Generate deterministic audit event ID
    let eventId: string | null = null;
    try {
      const hmacSecret = getBlockchainHmacSecret();
      eventId = generateEmergencyAccessExpiredEventId(hmacSecret, requestId);
    } catch {
      // Fallback handled in RPC
    }

    // 5. Invoke atomic closure RPC
    const { data: rpcResult, error: rpcError } = await supabase.rpc('rpc_close_emergency_session', {
      p_emergency_request_id: requestId,
      p_closure_reason: validated.reason ?? 'Emergency session manually closed by clinician',
      p_event_id: eventId,
      p_actor_user_id: user.id,
    });

    if (rpcError) {
      const msg = rpcError.message || '';
      if (msg.includes('Forbidden') || msg.includes('Only the session holder')) {
        return NextResponse.json({ error: msg }, { status: 403 });
      }
      if (msg.includes('not found')) {
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      if (msg.includes('already')) {
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      return NextResponse.json({ error: `Failed to close emergency session: ${msg}` }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: rpcResult,
    });
  } catch (error) {
    console.error('[API/emergency/expire] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
