import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Alert } from '@/components/shared/Alert'
import { Users } from 'lucide-react'
import { formatDate, getInitials, humanize } from '@/lib/utils'

export const metadata: Metadata = { title: 'Patients Directory' }

export default async function DoctorPatientsPage() {
  await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  const { data: patients } = await supabase
    .from('patients')
    .select('*')
    .order('full_name', { ascending: true })

  return (
    <>
      <Header title="My Patients" />

      <DashboardShell>
        <PageHeader
          title="Patient directory"
          description="Registered synthetic patients. This directory shows identity details only — to open a record, send the patient a consent request."
        />

        <Alert variant="neutral" title="Directory details are not record access">
          Seeing a patient here does not authorise you to view their medical records.
        </Alert>

        <DirectoryList
          noun={{ singular: 'patient', plural: 'patients' }}
          searchPlaceholder="Search by name or simulated ABHA number"
          icon={<Users />}
          empty={{ title: 'No patients registered' }}
          items={(patients ?? []).map((patient) => ({
            id: patient.id,
            title: patient.full_name,
            initials: getInitials(patient.full_name),
            identifier: patient.abha_id,
            badges: patient.blood_type ? [{ label: patient.blood_type }] : [],
            meta: [
              patient.date_of_birth ? `Born ${formatDate(patient.date_of_birth)}` : null,
              patient.gender ? humanize(patient.gender) : null,
              patient.phone_number,
            ],
            action: { label: 'Request access', href: '/doctor/consent' },
          }))}
        />
      </DashboardShell>
    </>
  )
}
