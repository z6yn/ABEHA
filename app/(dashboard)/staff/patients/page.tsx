import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Users } from 'lucide-react'
import { formatDate, getInitials, humanize } from '@/lib/utils'

export const metadata: Metadata = { title: 'Patient Admissions' }

export default async function StaffPatientsPage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: patients } = await supabase
    .from('patients')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header title="Patients" />

      <DashboardShell>
        <PageHeader
          title="Patient directory"
          description="Registered synthetic patients and their identity details. Staff cannot open medical records without patient consent."
        />

        <DirectoryList
          noun={{ singular: 'patient', plural: 'patients' }}
          searchPlaceholder="Search by name or simulated ABHA number"
          icon={<Users />}
          empty={{ title: 'No patients registered' }}
          items={(patients ?? []).map((p) => ({
            id: p.id,
            title: p.full_name,
            initials: getInitials(p.full_name),
            identifier: p.abha_id,
            badges: p.blood_type ? [{ label: p.blood_type }] : [],
            meta: [
              p.date_of_birth ? `Born ${formatDate(p.date_of_birth)}` : null,
              p.gender ? humanize(p.gender) : null,
            ],
            trailing: p.created_at ? `Registered ${formatDate(p.created_at)}` : undefined,
          }))}
        />
      </DashboardShell>
    </>
  )
}
