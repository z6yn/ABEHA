import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  ShieldAlert,
  Users,
  Hospital,
  Activity,
  ArrowRight,
  Lock,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Admin Overview | ABEHA' }

export default async function AdminDashboardPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  // Fetch counts across tables
  const { count: usersCount } = await supabase
    .from('users_profile')
    .select('*', { count: 'exact', head: true })

  const { count: hospitalCount } = await supabase
    .from('hospitals')
    .select('*', { count: 'exact', head: true })

  const { count: patientCount } = await supabase
    .from('patients')
    .select('*', { count: 'exact', head: true })

  const { count: recordsCount } = await supabase
    .from('medical_records')
    .select('*', { count: 'exact', head: true })

  return (
    <>
      <Header
        title="ABEHA System Administration"
        subtitle="Platform infrastructure, ABDM sandbox integration status, and security monitors"
      />

      <DashboardShell>
        <PageHeader
          title="System Core Overview"
          description="Global status of decentralized nodes, role memberships, IPFS pinning health, and blockchain telemetry."
        />

        {/* Global metrics */}
        <Grid cols={4}>
          <StatCard
            title="Total Users"
            value={(usersCount ?? 0).toString()}
            description="Across all 5 system roles"
            icon={<Users className="h-5 w-5 text-brand-500" />}
          />
          <StatCard
            title="Registered Hospitals"
            value={(hospitalCount ?? 0).toString()}
            description="Healthcare facilities onboarded"
            icon={<Hospital className="h-5 w-5 text-medical-500" />}
          />
          <StatCard
            title="Patient Profiles"
            value={(patientCount ?? 0).toString()}
            description="With simulated ABHA bindings"
            icon={<ShieldAlert className="h-5 w-5 text-emerald-500" />}
          />
          <StatCard
            title="IPFS Encrypted Records"
            value={(recordsCount ?? 0).toString()}
            description="Off-chain medical files (Rule 4)"
            icon={<Lock className="h-5 w-5 text-brand-600" />}
          />
        </Grid>

        {/* Architecture & Infrastructure Status */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 mb-2">
                <Users className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">User &amp; Role Management</CardTitle>
              <CardDescription>Review system role assignments: Patient, Doctor, Staff, Emergency, Admin</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/admin/users">
                  Manage Users
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-medical-500/10 text-medical-600 mb-2">
                <Hospital className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Hospitals &amp; Facilities</CardTitle>
              <CardDescription>Configure ABDM-simulated institutional endpoints and hospital licenses</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/admin/hospitals">
                  View Facilities
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-500/10 text-success-600 mb-2">
                <Activity className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Cryptographic Audit Trail</CardTitle>
              <CardDescription>Monitor break-glass events and decentralized access logs in real-time</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/admin/audit">
                  View Audit Trail
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardShell>
    </>
  )
}
