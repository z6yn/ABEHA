import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  Shield,
  FileText,
  Clock,
  ArrowRight,
  PlusCircle,
  Stethoscope,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Doctor Dashboard | ABEHA' }

export default async function DoctorDashboardPage() {
  const profile = await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  // Fetch consent requests created by this doctor
  const { data: consentRequests } = await supabase
    .from('consent_requests')
    .select('*, patients(full_name, blood_type, abha_id), medical_records(title, record_type)')
    .eq('requester_id', profile.user_id)
    .order('created_at', { ascending: false })

  const pendingRequests = consentRequests?.filter((r) => r.status === 'pending') ?? []
  const approvedRequests = consentRequests?.filter((r) => r.status === 'approved') ?? []

  // Fetch recent patients for quick consultation
  const { data: patients } = await supabase
    .from('patients')
    .select('id, full_name, date_of_birth, gender, blood_type, abha_id')
    .limit(5)

  return (
    <>
      <Header
        title="Clinical Practitioner Dashboard"
        subtitle={`Welcome Dr. ${profile.full_name} · ABDM Healthcare Provider Portal`}
        actions={
          <Button asChild size="sm">
            <Link href="/doctor/consent" className="gap-2">
              <PlusCircle className="h-4 w-4" />
              New Consent Request
            </Link>
          </Button>
        }
      />

      <DashboardShell>
        <PageHeader
          title="Practitioner Overview"
          description="Manage clinical consent authorizations, review patient diagnostic files, and verify consent states."
        />

        {/* Doctor KPIs */}
        <Grid cols={4}>
          <StatCard
            title="Pending Requests"
            value={pendingRequests.length.toString()}
            description="Awaiting patient authorization"
            icon={<Clock className="h-5 w-5 text-amber-500" />}
          />
          <StatCard
            title="Active Consents"
            value={approvedRequests.length.toString()}
            description="Authorized medical record access"
            icon={<Shield className="h-5 w-5 text-brand-500" />}
          />
          <StatCard
            title="Accessible Records"
            value={approvedRequests.length.toString()}
            description="IPFS encrypted health records"
            icon={<FileText className="h-5 w-5 text-medical-500" />}
          />
          <StatCard
            title="Practitioner Role"
            value="Doctor"
            description="Verified Clinical Staff"
            icon={<Stethoscope className="h-5 w-5 text-success-500" />}
          />
        </Grid>

        {/* Main Grid: Pending Requests & Recent Patients */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Pending Consent Requests */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base">Consent Authorizations</CardTitle>
                <CardDescription>Status of your medical record access requests</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/doctor/consent" className="gap-1 text-xs">
                  View All
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {(!consentRequests || consentRequests.length === 0) ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Shield className="h-8 w-8 text-muted-foreground mb-2" />
                  <h4 className="text-sm font-medium text-foreground">No consent requests</h4>
                  <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                    You have not submitted any medical record consent requests yet.
                  </p>
                  <Button asChild size="sm" className="mt-4">
                    <Link href="/doctor/consent">Create Request</Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {consentRequests.slice(0, 5).map((req) => (
                    <div key={req.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {req.patients?.full_name ?? 'Patient'}
                          </span>
                          <Badge
                            variant={
                              req.status === 'approved'
                                ? 'success'
                                : req.status === 'pending'
                                ? 'warning'
                                : 'destructive'
                            }
                            className="text-[10px] capitalize"
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Record: {req.medical_records?.title ?? 'Requested Record'}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground font-mono">
                        {new Date(req.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick Patient Directory Preview */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base">Registered Patients</CardTitle>
                <CardDescription>Patient profiles under your clinical care</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/doctor/patients" className="gap-1 text-xs">
                  View Directory
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {(!patients || patients.length === 0) ? (
                <div className="text-xs text-muted-foreground text-center py-8">
                  No patient profiles registered in the system.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {patients.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 font-semibold text-xs">
                          {p.full_name?.charAt(0) ?? 'P'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{p.full_name}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {p.blood_type ?? 'Blood N/A'}
                            </Badge>
                          </div>
                          <span className="text-xs text-muted-foreground font-mono">
                            ABHA: {p.abha_id ?? 'Simulated'}
                          </span>
                        </div>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link href="/doctor/consent">Request Access</Link>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </DashboardShell>
    </>
  )
}
