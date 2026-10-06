import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { ConsentList } from '@/components/consent/ConsentList'
import { CreateConsentRequestModal } from '@/components/consent/CreateConsentRequestModal'
import type { Metadata } from 'next'
import type { EnrichedConsentRequest } from '@/components/consent/ConsentRequestCard'

export const metadata: Metadata = { title: 'Consent Requests | ABEHA' }

export default async function DoctorConsentPage() {
  const profile = await requireRole(['doctor', 'hospital_staff', 'admin'])
  const serviceClient = await createServiceClient()

  // 1. Fetch requests submitted by this doctor/staff
  const { data: rawRequests, error } = await serviceClient
    .from('consent_requests')
    .select(`
      *,
      medical_records (
        id,
        title,
        record_type,
        record_date,
        doctor_name
      ),
      patients (
        id,
        full_name,
        abha_id
      )
    `)
    .eq('requester_id', profile.user_id)
    .order('created_at', { ascending: false })

  let consentRequests: EnrichedConsentRequest[] = []

  if (!error && rawRequests && rawRequests.length > 0) {
    // Add current requester details
    consentRequests = rawRequests.map((req) => ({
      ...req,
      requester: {
        user_id: profile.user_id,
        full_name: profile.full_name,
        email: profile.email,
        role: profile.role,
      },
    })) as EnrichedConsentRequest[]
  }

  // 2. Fetch patients and active records for modal dropdowns
  const { data: patients } = await serviceClient
    .from('patients')
    .select('id, full_name, abha_id')
    .limit(50)

  const { data: records } = await serviceClient
    .from('medical_records')
    .select('id, title, record_type, patient_id')
    .eq('is_active', true)
    .limit(100)

  return (
    <>
      <Header
        title="Consent Requests"
        subtitle="Manage and track your patient medical record access authorizations"
        actions={
          <CreateConsentRequestModal
            patients={patients ?? []}
            records={records ?? []}
          />
        }
      />
      <DashboardShell>
        <PageHeader
          title="Access Authorizations"
          description="Track consent requests sent to patients for accessing encrypted diagnostic records and consultation histories."
        />

        <ConsentList initialRequests={consentRequests} isPatient={false} />
      </DashboardShell>
    </>
  )
}
