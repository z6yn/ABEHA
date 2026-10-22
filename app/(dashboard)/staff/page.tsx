import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  Hospital,
  Users,
  FileText,
  Shield,
  ArrowRight,
  Building2,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Hospital Staff Dashboard | ABEHA' }

export default async function StaffDashboardPage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Fetch registered hospital info
  const { data: hospital } = await supabase.from('hospitals').select('*').limit(1).single()

  // Fetch patient count and records count
  const { count: patientCount } = await supabase
    .from('patients')
    .select('*', { count: 'exact', head: true })

  const { count: recordsCount } = await supabase
    .from('medical_records')
    .select('*', { count: 'exact', head: true })

  const { count: consentCount } = await supabase
    .from('consent_requests')
    .select('*', { count: 'exact', head: true })

  return (
    <>
      <Header
        title="Hospital Administration Hub"
        subtitle={`Facility Operations · ${hospital?.name ?? 'Registered Healthcare Provider'}`}
      />

      <DashboardShell>
        <PageHeader
          title="Facility Overview"
          description="Manage admissions, verify patient ABHA identifiers, and coordinate record digitization with IPFS storage."
        />

        {/* Staff KPIs */}
        <Grid cols={4}>
          <StatCard
            title="Registered Patients"
            value={(patientCount ?? 0).toString()}
            description="Active patient records on file"
            icon={<Users className="h-5 w-5 text-brand-500" />}
          />
          <StatCard
            title="Digitized Records"
            value={(recordsCount ?? 0).toString()}
            description="Encrypted medical files stored on IPFS"
            icon={<FileText className="h-5 w-5 text-medical-500" />}
          />
          <StatCard
            title="Consent Operations"
            value={(consentCount ?? 0).toString()}
            description="Institutional access requests"
            icon={<Shield className="h-5 w-5 text-success-500" />}
          />
          <StatCard
            title="Facility Status"
            value="ABDM Ready"
            description={hospital?.city ? `${hospital.city} Campus` : 'Active Node'}
            icon={<Hospital className="h-5 w-5 text-brand-600" />}
          />
        </Grid>

        {/* Navigation Quick Links */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="hover:border-border transition-colors">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 mb-2">
                <Building2 className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Hospital Profile</CardTitle>
              <CardDescription>View institutional registration credentials, licenses, and bed capacity</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/staff/hospital">
                  View Hospital Profile
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="hover:border-border transition-colors">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-medical-500/10 text-medical-600 mb-2">
                <Users className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Patient Directory</CardTitle>
              <CardDescription>Lookup admitted patients, check ABHA ID bindings, and update emergency contacts</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/staff/patients">
                  Browse Patients
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="hover:border-border transition-colors">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-500/10 text-success-600 mb-2">
                <FileText className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Medical Record Archives</CardTitle>
              <CardDescription>Review encrypted diagnostics uploaded across clinical departments</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/staff/records">
                  Manage Records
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
