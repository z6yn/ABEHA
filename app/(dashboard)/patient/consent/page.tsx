import { requireRole } from '@/services/auth/session'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { enrichConsentRequests } from '@/services/consent/consent-service'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { ConsentList } from '@/components/consent/ConsentList'
import type { Metadata } from 'next'
import type { EnrichedConsentRequest } from '@/components/consent/ConsentRequestCard'

export const metadata: Metadata = { title: 'Consent & Access Management' }

export default async function PatientConsentPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()
  const serviceClient = await createServiceClient()

  // 1. Fetch current patient
  const { data: patient } = await supabase
    .from('patients')
    .select('id, full_name, abha_id')
    .eq('user_id', profile.user_id)
    .single()

  let consentRequests: EnrichedConsentRequest[] = []

  if (patient) {
    // 2. Fetch all consent requests for this patient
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
      .eq('patient_id', patient.id)
      .order('created_at', { ascending: false })

    if (!error && rawRequests && rawRequests.length > 0) {
      consentRequests = (await enrichConsentRequests(
        serviceClient,
        rawRequests
      )) as unknown as EnrichedConsentRequest[]
    }
  }

  return (
    <>
      <Header title="Consent Management" />
      <DashboardShell>
        <PageHeader
          title="Consent management"
          description="You decide who can open each record. Review each request, see what is currently shared, and check past decisions."
        />

        <ConsentList initialRequests={consentRequests} isPatient={true} />
      </DashboardShell>
    </>
  )
}
