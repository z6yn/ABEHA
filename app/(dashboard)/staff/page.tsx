import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader, StatCard, Grid, NavTile, SectionHeader } from '@/components/layout/DashboardShell'
import { Alert } from '@/components/shared/Alert'
import { Building2, ClipboardCheck, FileText, Shield, Users } from 'lucide-react'

export const metadata: Metadata = { title: 'Hospital Staff Dashboard' }

export default async function StaffDashboardPage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Registered hospital info plus patient, record and consent counts (independent reads)
  const [
    { data: hospital },
    { count: patientCount },
    { count: recordsCount },
    { count: consentCount },
  ] = await Promise.all([
    supabase.from('hospitals').select('*').limit(1).single(),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
    supabase.from('medical_records').select('*', { count: 'exact', head: true }),
    supabase.from('consent_requests').select('*', { count: 'exact', head: true }),
  ])

  return (
    <>
      <Header title="Dashboard" />

      <DashboardShell>
        <PageHeader
          title={hospital?.name ?? 'Facility overview'}
          eyebrow="Hospital staff"
          description="Facility profile, patient directory and record metadata for your hospital. All data is synthetic."
        />

        <Alert variant="neutral" title="Staff see metadata, not record contents">
          Opening a medical document requires the patient&apos;s consent. Without it, downloads are refused.
        </Alert>

        <Grid cols={3}>
          <StatCard
            title="Registered patients"
            value={patientCount ?? 0}
            description="Patient profiles on file"
            tone="brand"
            icon={<Users />}
          />
          <StatCard
            title="Medical records"
            value={recordsCount ?? 0}
            description="Encrypted records, counted from metadata"
            tone="info"
            icon={<FileText />}
          />
          <StatCard
            title="Consent requests"
            value={consentCount ?? 0}
            description="All requests, every status"
            icon={<Shield />}
          />
        </Grid>

        <section className="space-y-3">
          <SectionHeader title="Go to" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4">
            <NavTile
              href="/staff/hospital"
              title="Hospital profile"
              description="Registration details, address, contact and bed capacity."
              icon={<Building2 />}
            />
            <NavTile
              href="/staff/patients"
              title="Patient directory"
              description="Look up registered patients and their identity details."
              icon={<Users />}
            />
            <NavTile
              href="/staff/records"
              title="Record metadata"
              description="What records exist for your facility — titles, types and dates."
              icon={<FileText />}
            />
            <NavTile
              href="/staff/emergency-reviews"
              title="Emergency reviews"
              description="Review completed and denied emergency requests at your hospital."
              icon={<ClipboardCheck />}
            />
          </div>
        </section>
      </DashboardShell>
    </>
  )
}
