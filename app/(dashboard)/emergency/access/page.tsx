import { requireRole } from '@/services/auth/session';
import { createServiceClient } from '@/services/supabase/server';
import { Header } from '@/components/layout/Header';
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell';
import { Badge } from '@/components/ui/badge';
import { ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service';
import { EmergencyAccessClient } from '@/components/emergency/EmergencyAccessClient';
import { DEMO_PATIENTS, DEMO_HOSPITALS } from '@/services/emergency/demo-data';
import { type EmergencySessionDTO } from '@/services/emergency/client-api';

export const metadata: Metadata = { title: 'Break-Glass Emergency Access' };

export default async function EmergencyAccessPage() {
  const profile = await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin']);
  const supabase = await createServiceClient();

  // Fetch user's registered hospital affiliation if doctor or staff
  const loadUserHospitalId = async (): Promise<string | null> => {
    if (profile.role === 'doctor') {
      const { data: doc } = await supabase
        .from('doctors')
        .select('hospital_id')
        .eq('user_id', profile.user_id)
        .maybeSingle();
      return doc?.hospital_id ?? null;
    }
    if (profile.role === 'hospital_staff') {
      const { data: staff } = await supabase
        .from('hospital_staff')
        .select('hospital_id')
        .eq('user_id', profile.user_id)
        .maybeSingle();
      return staff?.hospital_id ?? null;
    }
    return null;
  };

  // These reads are independent of each other, so they run concurrently.
  const [
    { data: realHospitals },
    { data: realPatients },
    userHospitalId,
    { data: recentRequests },
  ] = await Promise.all([
    // Registered hospitals and sample patients for dropdown reference
    supabase.from('hospitals').select('id, name, city').limit(10),
    supabase.from('patients').select('id, full_name, abha_id, blood_type').limit(10),
    loadUserHospitalId(),
    // Recent emergency requests for the dashboard
    supabase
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
    .order('created_at', { ascending: false })
    .limit(20),
  ]);

  const isBackendFeatureGated = !isEmergencyWorkflowEnabled();

  const patients = realPatients && realPatients.length > 0 ? realPatients : DEMO_PATIENTS;
  const hospitals = realHospitals && realHospitals.length > 0 ? realHospitals : DEMO_HOSPITALS;

  return (
    <>
      <Header title="Emergency Access" />

      <DashboardShell>
        <PageHeader
          title="Emergency access"
          description="Request temporary, role-restricted access when a patient cannot give consent. Each request needs a documented reason and is audited whether it is granted or denied."
        >
          <Badge variant={isBackendFeatureGated ? 'neutral' : 'warning'}>
            <ShieldAlert aria-hidden />
            {isBackendFeatureGated ? 'Emergency access disabled' : 'Emergency workflow enabled'}
          </Badge>
        </PageHeader>

        <EmergencyAccessClient
          initialSessions={(recentRequests as unknown as EmergencySessionDTO[]) ?? []}
          patients={patients}
          hospitals={hospitals}
          currentUserId={profile.user_id}
          currentUserRole={profile.role}
          userHospitalId={userHospitalId}
          isBackendFeatureGated={isBackendFeatureGated}
        />
      </DashboardShell>
    </>
  );
}
