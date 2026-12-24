import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader, StatCard, Grid, NavTile, SectionHeader } from '@/components/layout/DashboardShell'
import { Badge } from '@/components/ui/badge'
import { Building2, ClipboardCheck, FileText, Lock, ScrollText, ShieldAlert, UserRound, Users } from 'lucide-react'

export const metadata: Metadata = { title: 'Admin Overview' }

export default async function AdminDashboardPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  // Fetch counts across tables (independent, so they run concurrently)
  const [
    { count: usersCount },
    { count: hospitalCount },
    { count: patientCount },
    { count: recordsCount },
  ] = await Promise.all([
    supabase.from('users_profile').select('*', { count: 'exact', head: true }),
    supabase.from('hospitals').select('*', { count: 'exact', head: true }),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
    supabase.from('medical_records').select('*', { count: 'exact', head: true }),
  ])

  return (
    <>
      <Header title="Dashboard" />

      <DashboardShell>
        <PageHeader
          title="Administration"
          description="Accounts, facilities and oversight for this prototype. Counts are read live from the local database; there is no live ABDM integration."
        >
          <Badge variant="neutral">
            <Lock aria-hidden />
            Admin only
          </Badge>
        </PageHeader>

        <Grid cols={4}>
          <StatCard title="Users" value={usersCount ?? 0} description="Across all five roles" tone="brand" icon={<UserRound />} />
          <StatCard title="Hospitals" value={hospitalCount ?? 0} description="Registered facilities" icon={<Building2 />} />
          <StatCard title="Patient profiles" value={patientCount ?? 0} description="With simulated ABHA IDs" icon={<Users />} />
          <StatCard title="Medical records" value={recordsCount ?? 0} description="Encrypted, stored off-chain" tone="info" icon={<FileText />} />
        </Grid>

        <section className="space-y-3">
          <SectionHeader title="Directory" description="Read-only views of who and what is registered." />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            <NavTile href="/admin/users" title="Users" description="Every account and the role it holds." icon={<UserRound />} />
            <NavTile href="/admin/hospitals" title="Hospitals" description="Registered facilities and their status." icon={<Building2 />} />
            <NavTile
              href="/admin/emergency-personnel"
              title="Emergency personnel"
              description="Grant or revoke emergency permissions, per hospital, with a reason."
              icon={<ShieldAlert />}
            />
          </div>
        </section>

        <section className="space-y-3">
          <SectionHeader title="Oversight" description="Review what happened and who accessed what." />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4">
            <NavTile
              href="/admin/audit"
              title="Audit trail"
              description="Database access logs, staged ledger events and confirmed transactions — shown separately."
              icon={<ScrollText />}
            />
            <NavTile
              href="/admin/emergency-reviews"
              title="Emergency reviews"
              description="Completed and denied emergency requests with their audit timelines."
              icon={<ClipboardCheck />}
            />
          </div>
        </section>
      </DashboardShell>
    </>
  )
}
