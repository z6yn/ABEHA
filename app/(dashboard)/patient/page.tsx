import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, StatsRow } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import Link from 'next/link'
import {
  FileText,
  Shield,
  Siren,
  Clock,
  ChevronRight,
  Plus,
  Lock,
  HeartPulse,
  Check,
} from 'lucide-react'
import { formatDate, getInitials, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'

export default async function PatientDashboardPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  // 1. Fetch patient demographic and clinical data
  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('user_id', profile.user_id)
    .single()

  // 2–3. Records and consent reads depend only on patient.id, so they run concurrently.
  const [
    { data: recentRecords },
    { count: totalRecordsCount },
    { data: pendingConsents },
    { count: pendingCount },
    { count: activeConsentCount },
  ] = await Promise.all([
    // Total & recent medical records
    supabase
      .from('medical_records')
      .select('*, hospitals(name, city)')
      .eq('patient_id', patient?.id ?? '')
      .eq('is_active', true)
      .order('record_date', { ascending: false })
      .limit(4),
    supabase
      .from('medical_records')
      .select('*', { count: 'exact', head: true })
      .eq('patient_id', patient?.id ?? '')
      .eq('is_active', true),
    // Active & pending consent requests
    supabase
      .from('consent_requests')
      .select('*, requester:users_profile!requester_id(full_name, role)')
      .eq('patient_id', patient?.id ?? '')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(4),
    supabase
      .from('consent_requests')
      .select('*', { count: 'exact', head: true })
      .eq('patient_id', patient?.id ?? '')
      .eq('status', 'pending'),
    supabase
      .from('consent_requests')
      .select('*', { count: 'exact', head: true })
      .eq('patient_id', patient?.id ?? '')
      .eq('status', 'approved'),
  ])

  // Calculate age if DOB exists
  let patientAge: number | null = null
  if (patient?.date_of_birth) {
    const dob = new Date(patient.date_of_birth)
    const diff = Date.now() - dob.getTime()
    patientAge = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25))
  }

  // Greeting
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const profileIncomplete = !patient?.date_of_birth || !patient?.blood_type

  const vitals: { label: string; value: string; emphasis?: boolean }[] = [
    { label: 'Blood group', value: patient?.blood_type || 'Not recorded', emphasis: Boolean(patient?.blood_type) },
    {
      label: 'Age · gender',
      value: `${patientAge ? `${patientAge} yrs` : '—'} · ${patient?.gender?.replace('_', ' ') || '—'}`,
    },
    { label: 'Allergies', value: patient?.allergies || 'None reported' },
    { label: 'Contact number', value: patient?.phone_number || 'Not registered' },
  ]

  return (
    <>
      <Header title="Dashboard" />

      <DashboardShell>
        <PageHeader
          title={`${greeting}, ${profile.full_name}`}
          description="Your records, the people you have given access to, and your emergency information — in one place."
        >
          <Button asChild>
            <Link href="/patient/records/upload">
              <Plus aria-hidden />
              Add record
            </Link>
          </Button>
        </PageHeader>

        {profileIncomplete && (
          <Alert
            variant="warning"
            title="Complete your health profile"
            message="Blood group and date of birth are missing. These details matter most when a clinician needs to help you quickly."
            action={
              <Button asChild size="sm" variant="outline">
                <Link href="/patient/profile">Complete profile</Link>
              </Button>
            }
          />
        )}

        {/* Identity summary */}
        <section aria-label="Your identity summary" className="card-base overflow-hidden">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                aria-hidden
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700"
              >
                {getInitials(profile.full_name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-foreground">{profile.full_name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="abha-pill">{patient?.abha_id || 'DEMO-ABHA-UNASSIGNED'}</span>
                  <span className="text-xs text-muted-foreground">Simulated ABHA number · not a real ABDM identity</span>
                </div>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
              <Link href="/patient/profile">Edit health profile</Link>
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-px border-t border-border bg-border lg:grid-cols-4">
            {vitals.map((v) => (
              <div key={v.label} className="min-w-0 bg-card px-4 py-3 sm:px-5">
                <dt className="text-xs text-muted-foreground">{v.label}</dt>
                <dd
                  className={
                    v.emphasis
                      ? 'mt-0.5 text-base font-semibold text-emergency-600'
                      : 'mt-0.5 truncate text-sm font-medium capitalize text-foreground'
                  }
                  title={v.value}
                >
                  {v.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <StatsRow cols={4}>
          <StatCard label="Medical records" value={totalRecordsCount ?? 0} tone="info" icon={<FileText />} />
          <StatCard label="Active consents" value={activeConsentCount ?? 0} tone="success" icon={<Shield />} />
          <StatCard
            label="Pending requests"
            value={pendingCount ?? 0}
            tone={pendingCount ? 'warning' : 'neutral'}
            icon={<Clock />}
          />
          <StatCard
            label="Emergency access"
            value="Disabled"
            description="Not enabled in this prototype"
            icon={<Siren />}
          />
        </StatsRow>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Health snapshot */}
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2">
                    <HeartPulse className="h-4 w-4 text-primary" aria-hidden />
                    Health snapshot
                  </CardTitle>
                  <CardDescription>What a clinician you have authorised would see first.</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                  <Link href="/patient/profile">
                    Edit
                    <ChevronRight aria-hidden />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">Known allergies</dt>
                    <dd className="mt-0.5 text-sm font-medium text-foreground">
                      {patient?.allergies || 'No known allergies reported'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Chronic conditions</dt>
                    <dd className="mt-0.5 text-sm font-medium text-foreground">
                      {patient?.chronic_conditions || 'No chronic conditions reported'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">Current medications</dt>
                    <dd className="mt-0.5 text-sm font-medium text-foreground">
                      {patient?.current_medications || 'No current medications on file'}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            {/* Recent records */}
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" aria-hidden />
                    Recent medical records
                  </CardTitle>
                  <CardDescription>
                    Files are encrypted before they are stored. Only you and people you approve can open them.
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                  <Link href="/patient/records">
                    View all ({totalRecordsCount ?? 0})
                    <ChevronRight aria-hidden />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {!recentRecords || recentRecords.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    icon={<FileText />}
                    title="No medical records yet"
                    description="Upload a report, prescription or discharge summary and it will appear here."
                    action={
                      <Button asChild size="sm">
                        <Link href="/patient/records/upload">Upload first record</Link>
                      </Button>
                    }
                  />
                ) : (
                  <ul className="-my-1 divide-y divide-border">
                    {recentRecords.map((record) => {
                      const typeLabel =
                        RECORD_TYPE_LABELS[record.record_type as RecordType] ?? record.record_type
                      return (
                        <li key={record.id} className="flex items-center gap-3 py-3">
                          <span
                            aria-hidden
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-medical-50 text-medical-600"
                          >
                            <FileText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">{record.title}</p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {typeLabel} · {formatDate(record.record_date)}
                              {record.hospitals?.name ? ` · ${record.hospitals.name}` : ''}
                            </p>
                          </div>
                          {record.is_encrypted && (
                            <Badge variant="neutral" className="hidden shrink-0 sm:inline-flex">
                              <Lock aria-hidden />
                              Encrypted
                            </Badge>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            {/* Consent overview */}
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-primary" aria-hidden />
                    Access requests
                  </CardTitle>
                  <CardDescription>
                    {pendingCount
                      ? `${pendingCount} request${pendingCount === 1 ? '' : 's'} waiting for your decision`
                      : 'Nothing is waiting for your decision'}
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                  <Link href="/patient/consent">Manage</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {!pendingConsents || pendingConsents.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    className="py-5"
                    icon={<Check />}
                    title="No pending requests"
                    description="You will see a request here when a doctor asks to view one of your records."
                  />
                ) : (
                  <ul className="space-y-2.5">
                    {pendingConsents.map((req) => (
                      <li key={req.id} className="rounded-md border border-border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 truncate text-sm font-medium text-foreground">
                            {req.requester?.full_name || 'Authorised doctor'}
                          </p>
                          <Badge variant="warning" className="shrink-0">Pending</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">Requested {formatDate(req.created_at)}</p>
                        <Button asChild size="sm" variant="outline" className="mt-3 w-full">
                          <Link href="/patient/consent">Review request</Link>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Emergency access — informational, feature is disabled */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Siren className="h-4 w-4 text-muted-foreground" aria-hidden />
                    Emergency access
                  </CardTitle>
                  <Badge variant="neutral">Disabled</Badge>
                </div>
                <CardDescription>
                  Emergency (break-glass) access is designed for situations where you cannot give consent. It is
                  not enabled in this prototype.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs font-medium text-foreground">How it is designed to work</p>
                <ul className="space-y-2 text-[13px] text-muted-foreground">
                  {[
                    'Only authorised emergency clinicians can request it',
                    'Access is time-limited and ends automatically',
                    'Every request and view is written to the audit log',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link href="/patient/emergency">View emergency information</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </DashboardShell>
    </>
  )
}
