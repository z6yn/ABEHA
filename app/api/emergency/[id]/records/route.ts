import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { accessEmergencyRecordSchema } from '@/lib/validations/emergency';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/emergency/[id]/records
 * Lists medical records accessible under an active emergency session.
 * Enforces:
 * - Session must be active, unclosed, and unexpired.
 * - Caller must be the authorized clinician holding the session.
 * - Records filtered strictly to target patient and permitted record types.
 * - Sensitive raw encryption keys (encryption_key_ref) are strictly excluded.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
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
      return NextResponse.json({ error: 'Emergency session ID is required' }, { status: 400 });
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

    // 3. Fetch emergency session
    const { data: session, error: sessionError } = await supabase
      .from('emergency_requests')
      .select('id, requester_id, patient_id, hospital_id, status, allowed_record_types, expires_at, closed_at')
      .eq('id', requestId)
      .single();

    if (sessionError || !session) {
      return NextResponse.json({ error: 'Emergency session not found' }, { status: 404 });
    }

    // 4. Verify caller identity binding (prevent session theft)
    if (session.requester_id !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden: You are not the authorized clinician holding this emergency session' },
        { status: 403 }
      );
    }

    // 5. Verify session active state & bounded expiration
    const nowIso = new Date().toISOString();
    if (
      session.closed_at !== null ||
      !['approved', 'active'].includes(session.status) ||
      !session.expires_at ||
      session.expires_at <= nowIso
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Emergency session has expired, been closed, or is not active' },
        { status: 403 }
      );
    }

    // 6. Query scoped medical records for the target patient
    let recordsQuery = supabase
      .from('medical_records')
      .select(`
        id,
        patient_id,
        hospital_id,
        title,
        record_type,
        description,
        doctor_name,
        record_date,
        tags,
        file_name,
        file_size,
        file_mime_type,
        is_encrypted,
        created_at
      `)
      .eq('patient_id', session.patient_id)
      .eq('is_active', true)
      .order('record_date', { ascending: false });

    if (session.allowed_record_types && session.allowed_record_types.length > 0) {
      recordsQuery = recordsQuery.in('record_type', session.allowed_record_types);
    }

    const { data: records, error: recordsError } = await recordsQuery;

    if (recordsError) {
      console.error('[API/emergency/records] Query error:', recordsError);
      return NextResponse.json({ error: 'Failed to retrieve medical records' }, { status: 500 });
    }

    // Sanitize storage identifiers and raw encryption key references
    const sanitizedRecords = (records ?? []).map((r: Record<string, unknown>) => {
      const copy = { ...r };
      delete copy.encryption_key_ref;
      delete copy.ipfs_cid;
      return copy;
    });

    return NextResponse.json({
      success: true,
      data: sanitizedRecords,
    });
  } catch (error) {
    console.error('[API/emergency/records:GET] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/emergency/[id]/records
 * Accesses an individual medical record under an active emergency session.
 * Invokes atomic PostgreSQL RPC rpc_access_emergency_record which:
 * - Locks session and record rows to prevent concurrent closure race condition.
 * - Verifies caller binding, active status, unexpired deadline, patient match, and record type scope.
 * - Logs individual access in access_logs.
 * - Stages MedicalRecordAccessed audit outbox row deterministically.
 * - Returns sanitized record metadata.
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
      return NextResponse.json({ error: 'Emergency session ID is required' }, { status: 400 });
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

    // 3. Parse and validate body
    const body = await request.json().catch(() => null);
    const parseResult = accessEmergencyRecordSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const { record_id: recordId } = parseResult.data;

    // 4. Invoke atomic PostgreSQL RPC
    const { data: rpcResult, error: rpcError } = await supabase.rpc('rpc_access_emergency_record', {
      p_emergency_request_id: requestId,
      p_record_id: recordId,
      p_actor_user_id: user.id,
    });

    if (rpcError) {
      const msg = rpcError.message || '';
      if (msg.includes('Forbidden') || msg.includes('no longer active') || msg.includes('not permitted')) {
        return NextResponse.json({ error: msg }, { status: 403 });
      }
      if (msg.includes('not found') || msg.includes('inactive')) {
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      return NextResponse.json({ error: `Failed to access emergency record: ${msg}` }, { status: 500 });
    }

    // 5. Explicitly ensure encryption_key_ref and ipfs_cid are stripped from response
    if (rpcResult?.record) {
      delete (rpcResult.record as Record<string, unknown>).encryption_key_ref;
      delete (rpcResult.record as Record<string, unknown>).ipfs_cid;
    }

    return NextResponse.json({
      success: true,
      data: rpcResult,
    });
  } catch (error) {
    console.error('[API/emergency/records:POST] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
