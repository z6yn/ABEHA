import { NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';

/**
 * GET /api/emergency/pending
 * Lists pending emergency requests awaiting two-person supervisory authorization.
 * Scoped strictly to clinical supervisors (doctor, emergency_personnel, hospital_staff, admin).
 * Facility personnel only see pending requests within their affiliated hospital.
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

    // Only clinical supervisors and administrators may access the pending queue
    if (!['doctor', 'emergency_personnel', 'hospital_staff', 'admin'].includes(userProfile.role)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions for supervisory queue' }, { status: 403 });
    }

    let facilityFilter: string | null = null;
    if (userProfile.role === 'doctor') {
      const { data: docRecord } = await supabase
        .from('doctors')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (docRecord?.hospital_id) {
        facilityFilter = docRecord.hospital_id;
      }
    } else if (userProfile.role === 'hospital_staff') {
      const { data: staffRecord } = await supabase
        .from('hospital_staff')
        .select('hospital_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (staffRecord?.hospital_id) {
        facilityFilter = staffRecord.hospital_id;
      }
    }

    // Clinicians and staff without an affiliated facility see no pending requests
    if (userProfile.role !== 'admin' && !facilityFilter) {
      return NextResponse.json({
        success: true,
        data: [],
      });
    }


    // 4. Query pending emergency requests
    let query = supabase
      .from('emergency_requests')
      .select(`
        id,
        patient_id,
        hospital_id,
        requester_id,
        reason,
        status,
        access_type,
        allowed_record_types,
        created_at,
        hospitals(name),
        patients(full_name)
      `)
      .eq('status', 'pending')
      .is('closed_at', null);

    if (facilityFilter && userProfile.role !== 'admin') {
      query = query.eq('hospital_id', facilityFilter);
    }

    query = query.order('created_at', { ascending: true });

    const { data: pendingRequests, error: queryError } = await query;

    if (queryError) {
      console.error('[API/emergency/pending] Query error:', queryError);
      return NextResponse.json({ error: 'Failed to retrieve pending emergency requests' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: pendingRequests ?? [],
    });
  } catch (error) {
    console.error('[API/emergency/pending] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
