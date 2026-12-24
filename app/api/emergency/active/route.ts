import { NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';

/**
 * GET /api/emergency/active
 * Lists active, unexpired emergency access sessions.
 * Scoped strictly by authenticated role and affiliation:
 * - Patients see emergency sessions active on their own identity.
 * - Clinicians see sessions they hold or active within their facility.
 * - Administrators see sessions for audit oversight.
 */
export async function GET() {
  try {
    // 1. Feature Gate check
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

    // 3. Retrieve user profile
    const { data: userProfile, error: profileError } = await supabase
      .from('users_profile')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (profileError || !userProfile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 });
    }

    let patientIdFilter: string | null = null;
    let doctorHospitalIdFilter: string | null = null;

    // 4. Role-based scoping lookup
    if (userProfile.role === 'patient') {
      const { data: patientRecord } = await supabase
        .from('patients')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!patientRecord) {
        return NextResponse.json({ success: true, data: [] });
      }

      patientIdFilter = patientRecord.id;
    } else if (userProfile.role === 'doctor') {
      const { data: doctorRecord } = await supabase
        .from('doctors')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (doctorRecord?.hospital_id) {
        doctorHospitalIdFilter = doctorRecord.hospital_id;
      }
    } else if (userProfile.role !== 'emergency_personnel' && userProfile.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    // 5. Query active emergency requests
    const nowIso = new Date().toISOString();
    let query = supabase
      .from('emergency_requests')
      .select(`
        id,
        patient_id,
        hospital_id,
        requester_id,
        approved_by,
        reason,
        status,
        access_type,
        allowed_record_types,
        created_at,
        approved_at,
        expires_at,
        closed_at,
        hospitals(name),
        patients(full_name)
      `)
      .in('status', ['approved', 'active'])
      .is('closed_at', null)
      .gt('expires_at', nowIso)
      .order('expires_at', { ascending: true });

    if (patientIdFilter) {
      query = query.eq('patient_id', patientIdFilter);
    } else if (userProfile.role === 'doctor') {
      if (doctorHospitalIdFilter) {
        query = query.or(`requester_id.eq.${user.id},hospital_id.eq.${doctorHospitalIdFilter}`);
      } else {
        query = query.eq('requester_id', user.id);
      }
    } else if (userProfile.role === 'emergency_personnel') {
      query = query.eq('requester_id', user.id);
    }

    const { data: sessions, error: queryError } = await query;

    if (queryError) {
      console.error('[API/emergency/active] Query error:', queryError);
      return NextResponse.json({ error: 'Failed to retrieve active emergency sessions' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: sessions ?? [],
    });
  } catch (error) {
    console.error('[API/emergency/active] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
