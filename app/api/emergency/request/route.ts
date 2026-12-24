import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { initiateEmergencyAccessSchema } from '@/lib/validations/emergency';
import { isEmergencyWorkflowEnabled, validateEmergencyRequesterRole } from '@/services/emergency/emergency-service';

/**
 * POST /api/emergency/request
 * Initiates an emergency break-glass request.
 * Enforces verified clinician credentials, clinical justification, bounded duration,
 * and invokes atomic PostgreSQL RPC rpc_request_emergency_access to stage pending
 * request and audit outbox event within the same transaction.
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Safety Feature Gate (fail-closed if migration 004 not enabled/applied)
    if (!isEmergencyWorkflowEnabled()) {
      return NextResponse.json(
        { error: 'Emergency access workflow is currently inactive pending database migration 004 application.' },
        { status: 503 }
      );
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

    // 3. Parse and validate request body
    const body = await request.json().catch(() => null);
    const parseResult = initiateEmergencyAccessSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const validatedData = parseResult.data;

    // 4. Verify caller role from users_profile (never trust client-supplied role)
    const { data: userProfile, error: profileError } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (profileError || !userProfile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 });
    }

    const roleValidation = validateEmergencyRequesterRole(userProfile.role);
    if (!roleValidation.allowed) {
      return NextResponse.json({ error: roleValidation.error }, { status: 403 });
    }

    // 5. Independently verify facility affiliation for doctors
    if (userProfile.role === 'doctor') {
      const { data: doctorRecord } = await supabase
        .from('doctors')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (doctorRecord?.hospital_id && doctorRecord.hospital_id !== validatedData.hospital_id) {
        return NextResponse.json(
          { error: 'Forbidden: Requester facility does not match target emergency hospital' },
          { status: 403 }
        );
      }
    }

    // 6. Invoke atomic PostgreSQL RPC
    const { data: rpcResult, error: rpcError } = await supabase.rpc('rpc_request_emergency_access', {
      p_patient_id: validatedData.patient_id,
      p_hospital_id: validatedData.hospital_id,
      p_reason: validatedData.reason,
      p_allowed_record_types: validatedData.allowed_record_types,
      p_duration_hours: validatedData.duration_hours,
      p_actor_user_id: user.id,
    });

    if (rpcError) {
      const msg = rpcError.message || '';
      if (msg.includes('Forbidden') || msg.includes('not authorized')) {
        return NextResponse.json({ error: msg }, { status: 403 });
      }
      if (msg.includes('Invalid justification') || msg.includes('Invalid event_id')) {
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      if (msg.includes('not found') || msg.includes('inactive')) {
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      return NextResponse.json({ error: `Failed to create emergency request: ${msg}` }, { status: 500 });
    }

    return NextResponse.json(
      {
        success: true,
        data: rpcResult,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[API/emergency/request] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
