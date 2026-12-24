import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Building2 } from 'lucide-react'
import { humanize } from '@/lib/utils'

export const metadata: Metadata = { title: 'Hospital Profile' }

export default async function StaffHospitalProfilePage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: hospital } = await supabase.from('hospitals').select('*').limit(1).single()

  const details: { label: string; value: string | null }[] = hospital
    ? [
        { label: 'Registration number', value: hospital.registration_number },
        { label: 'Facility type', value: hospital.type ? humanize(hospital.type) : null },
        { label: 'Address', value: hospital.address },
        {
          label: 'City and state',
          value: [hospital.city, hospital.state].filter(Boolean).join(', ') || null,
        },
        { label: 'PIN code', value: hospital.pin_code },
        { label: 'Phone', value: hospital.phone },
        { label: 'Email', value: hospital.email },
        { label: 'Bed capacity', value: hospital.bed_count ? `${hospital.bed_count} beds` : null },
      ]
    : []

  return (
    <>
      <Header title="Hospital Profile" />

      <DashboardShell width="narrow">
        <PageHeader
          title="Hospital profile"
          description="The facility record held in this prototype. Entries are synthetic and are not linked to a live ABDM registry."
        >
          {hospital && (
            <Badge variant={hospital.is_active ? 'success' : 'neutral'}>
              {hospital.is_active ? 'Active' : 'Inactive'}
            </Badge>
          )}
        </PageHeader>

        {!hospital ? (
          <EmptyState
            icon={<Building2 />}
            title="No hospital record found"
            description="There is no facility registered in the database yet."
          />
        ) : (
          <section className="card-base overflow-hidden" aria-label="Facility details">
            <div className="flex items-center gap-3 border-b border-border p-4 sm:p-5">
              <span
                aria-hidden
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-600"
              >
                <Building2 className="h-5 w-5" />
              </span>
              <h2 className="min-w-0 break-words text-base font-semibold text-foreground">{hospital.name}</h2>
            </div>
            <dl className="divide-y divide-border">
              {details.map((d) => (
                <div key={d.label} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-[13px] text-muted-foreground">{d.label}</dt>
                  <dd className="break-words text-sm font-medium text-foreground sm:col-span-2">
                    {d.value ?? <span className="font-normal text-muted-foreground">Not recorded</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </DashboardShell>
    </>
  )
}
