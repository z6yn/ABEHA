import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, SectionLabel } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  FileText,
  Shield,
  User,
  AlertCircle,
  Clock,
  ChevronRight,
} from 'lucide-react'
import { formatDate } from '@/lib/utils'

export default async function PatientDashboardPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  // Fetch patient data
  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('user_id', profile.user_id)
    .single()

  // Fetch recent records
  const { data: recentRecords } = await supabase
    .from('medical_records')
    .select('*')
    .eq('patient_id', patient?.id ?? '')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(3)

  // Fetch pending consent requests
  const { data: pendingConsents } = await supabase
    .from('consent_requests')
    .select('*, users_profile!requester_id(*)')
    .eq('patient_id', patient?.id ?? '')
    .eq('status', 'pending')
    .limit(5)

  const totalRecords = recentRecords?.length ?? 0
  const pendingCount = pendingConsents?.length ?? 0

  return (
    <>
      <Header
        title="Patient Dashboard"
        subtitle={`Welcome back, ${profile.full_name}`}
        actions={
          <Button asChild size="sm">
            <Link href="/patient/records/upload">
              <FileText className="h-4 w-4" />
              Add Record
            </Link>
          </Button>
        }
      />
      <DashboardShell>
        {/* Profile incomplete banner */}
        {!patient?.date_of_birth && (
          <div className="mb-6 rounded-lg border border-warning-500/40 bg-warning-50 px-4 py-3">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-4 w-4 shrink-0 text-warning-600" />
              <div className="flex-1">
                <p className="text-sm font-medium text-warning-600">
                  Complete your health profile
                </p>
                <p className="text-xs text-warning-600/80">
                  Add your medical history for better emergency care
                </p>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/patient/profile">Complete Profile</Link>
              </Button>
            </div>
          </div>
        )}

        {/* Stats row */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-medical-50">
                  <FileText className="h-5 w-5 text-medical-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{totalRecords}</p>
                  <p className="text-xs text-muted-foreground">Medical Records</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning-50">
                  <Shield className="h-5 w-5 text-warning-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{pendingCount}</p>
                  <p className="text-xs text-muted-foreground">Pending Consents</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-50">
                  <User className="h-5 w-5 text-success-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">
                    {patient?.blood_type ?? '—'}
                  </p>
                  <p className="text-xs text-muted-foreground">Blood Type</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Recent Records */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Recent Records</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/patient/records" className="flex items-center gap-1">
                    View all <ChevronRight className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!recentRecords || recentRecords.length === 0 ? (
                <div className="py-8 text-center">
                  <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No records yet</p>
                  <Button asChild size="sm" className="mt-3">
                    <Link href="/patient/records/upload">Upload first record</Link>
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {recentRecords.map((record) => (
                    <li key={record.id} className="flex items-center gap-3 py-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-medical-50">
                        <FileText className="h-4 w-4 text-medical-600" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {record.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(record.record_date)}
                        </p>
                      </div>
                      {record.ipfs_cid && (
                        <Badge variant="success" className="shrink-0">
                          IPFS
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Pending Consent Requests */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Consent Requests</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/patient/consent" className="flex items-center gap-1">
                    View all <ChevronRight className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!pendingConsents || pendingConsents.length === 0 ? (
                <div className="py-8 text-center">
                  <Shield className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No pending requests</p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {pendingConsents.map((request) => (
                    <li key={request.id} className="flex items-center gap-3 py-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-50">
                        <Clock className="h-4 w-4 text-warning-600" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          Access request
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(request.created_at)}
                        </p>
                      </div>
                      <Badge variant="warning">Pending</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ABHA ID section */}
        {patient?.abha_id && (
          <Card className="mt-6">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-medical-50">
                  <User className="h-5 w-5 text-medical-600" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Simulated ABHA ID (Academic Prototype)</p>
                  <p className="font-mono text-sm font-semibold text-foreground">
                    {patient.abha_id}
                  </p>
                </div>
                <Badge variant="outline" className="ml-auto">
                  ABDM-Inspired
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}
      </DashboardShell>
    </>
  )
}
