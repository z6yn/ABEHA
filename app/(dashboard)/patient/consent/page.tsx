import { requireRole } from '@/services/auth/session'
import { createClient, createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { ConsentList } from '@/components/consent/ConsentList'
import type { Metadata } from 'next'
import type { EnrichedConsentRequest } from '@/components/consent/ConsentRequestCard'

export const metadata: Metadata = { title: 'Consent & Access Management | ABEHA' }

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
      // 3. Batch enrich with requester user profiles
      const requesterIds = Array.from(
        new Set(rawRequests.map((r) => r.requester_id).filter(Boolean))
      )

      const { data: profiles } = await serviceClient
        .from('users_profile')
        .select('user_id, full_name, email, role')
        .in('user_id', requesterIds)

      const profileMap = new Map((profiles ?? []).map((p) => [p.user_id, p]))

      consentRequests = rawRequests.map((req) => ({
        ...req,
        requester: profileMap.get(req.requester_id) ?? null,
      })) as EnrichedConsentRequest[]
    }
  }

  return (
    <>
      <Header
        title="Consent & Access Management"
        subtitle="Review and manage authorizations granted to doctors and hospitals"
      />
      <DashboardShell>
        <PageHeader
          title="Medical Data Consent"
          description="Under the ABDM-inspired privacy architecture, you retain absolute authority over who can access your encrypted health records."
        />

        <ConsentList initialRequests={consentRequests} isPatient={true} />
      </DashboardShell>
    </>
  )
}
