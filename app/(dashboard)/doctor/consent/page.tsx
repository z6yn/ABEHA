import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { enrichConsentRequests } from '@/services/consent/consent-service'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { ConsentList } from '@/components/consent/ConsentList'
import { CreateConsentRequestModal } from '@/components/consent/CreateConsentRequestModal'
import type { Metadata } from 'next'
import type { EnrichedConsentRequest } from '@/components/consent/ConsentRequestCard'

export const metadata: Metadata = { title: 'Consent Requests' }

export default async function DoctorConsentPage() {
  const profile = await requireRole(['doctor', 'hospital_staff', 'admin'])
  const serviceClient = await createServiceClient()

  // 2. Patients and active records for modal dropdowns do not depend on the requests,
  // so start them now and await them alongside the request chain below.
  const dropdownsPromise = Promise.all([
    serviceClient
      .from('patients')
      .select('id, full_name, abha_id')
      .limit(50),
    serviceClient
      .from('medical_records')
      .select('id, title, record_type, patient_id')
      .eq('is_active', true)
      .limit(100),
  ])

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
    consentRequests = (await enrichConsentRequests(
      serviceClient,
      rawRequests
    )) as unknown as EnrichedConsentRequest[]
  }

  const [{ data: patients }, { data: records }] = await dropdownsPromise

  return (
    <>
      <Header title="Consent Requests" />
      <DashboardShell>
        <PageHeader
          title="Consent requests"
          description="Ask a patient for access to a specific record and follow each request. Only the patient can approve or reject it."
        >
          <CreateConsentRequestModal patients={patients ?? []} records={records ?? []} />
        </PageHeader>

        <ConsentList initialRequests={consentRequests} isPatient={false} />
      </DashboardShell>
    </>
  )
}
