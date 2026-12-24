import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Badge } from '@/components/ui/badge'
import { Building2, Lock } from 'lucide-react'
import { humanize } from '@/lib/utils'

export const metadata: Metadata = { title: 'Registered Hospitals' }

export default async function AdminHospitalsPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  const { data: hospitals } = await supabase
    .from('hospitals')
    .select('*')
    .order('name', { ascending: true })

  return (
    <>
      <Header title="Hospitals" />

      <DashboardShell>
        <PageHeader
          title="Hospitals"
          description="Facilities registered in this prototype. All entries are synthetic; there is no live ABDM registry connection."
        >
          <Badge variant="neutral">
            <Lock aria-hidden />
            Admin only
          </Badge>
        </PageHeader>

        <DirectoryList
          noun={{ singular: 'hospital', plural: 'hospitals' }}
          searchPlaceholder="Search by name, city or registration number"
          icon={<Building2 />}
          filter={{
            label: 'Status',
            options: [
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ],
          }}
          empty={{ title: 'No hospitals registered' }}
          items={(hospitals ?? []).map((h) => ({
            id: h.id,
            title: h.name,
            identifier: h.registration_number,
            filterValue: h.is_active ? 'active' : 'inactive',
            badges: [
              { label: humanize(h.type) },
              h.is_active
                ? { label: 'Active', variant: 'success' as const }
                : { label: 'Inactive', variant: 'neutral' as const },
            ],
            meta: [
              [h.city, h.state].filter(Boolean).join(', '),
              h.bed_count ? `${h.bed_count} beds` : null,
              h.phone,
            ],
          }))}
        />
      </DashboardShell>
    </>
  )
}
