import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, StatCard, StatsRow } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  FileText,
  Shield,
  AlertCircle,
  Clock,
  ChevronRight,
  Plus,
  Lock,
  HeartPulse,
} from 'lucide-react'
import { formatDate, truncateCID, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'

export default async function PatientDashboardPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  // 1. Fetch patient demographic and clinical data
  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('user_id', profile.user_id)
    .single()

  // 2. Fetch total & recent medical records
  const { data: recentRecords } = await supabase
    .from('medical_records')
    .select('*, hospitals(name, city)')
    .eq('patient_id', patient?.id ?? '')
    .eq('is_active', true)
    .order('record_date', { ascending: false })
    .limit(4)

  const { count: totalRecordsCount } = await supabase
    .from('medical_records')
    .select('*', { count: 'exact', head: true })
    .eq('patient_id', patient?.id ?? '')
    .eq('is_active', true)

  // 3. Fetch active & pending consent requests
  const { data: pendingConsents } = await supabase
    .from('consent_requests')
    .select('*, requester:users_profile!requester_id(full_name, role)')
    .eq('patient_id', patient?.id ?? '')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(4)

  const { count: pendingCount } = await supabase
    .from('consent_requests')
    .select('*', { count: 'exact', head: true })
    .eq('patient_id', patient?.id ?? '')
    .eq('status', 'pending')

  const { count: activeConsentCount } = await supabase
    .from('consent_requests')
    .select('*', { count: 'exact', head: true })
    .eq('patient_id', patient?.id ?? '')
    .eq('status', 'approved')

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

  return (
    <>
      <Header
        title={`${greeting}, ${profile.full_name}`}
        subtitle="Manage your encrypted records, active consents, and emergency healthcare preferences."
        actions={
          <Button asChild size="sm" className="shadow-xs">
            <Link href="/patient/records/upload">
              <Plus className="mr-1.5 h-4 w-4" />
              Add Record
            </Link>
          </Button>
        }
      />

      <DashboardShell>
        {/* Profile incomplete warning */}
        {(!patient?.date_of_birth || !patient?.blood_type) && (
          <div className="mb-6 rounded-xl border border-warning-500/30 bg-warning-50/50 p-4 dark:bg-warning-950/20">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning-500/10 text-warning-600">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Complete your clinical health profile
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Critical clinical fields like blood group and allergies are required for emergency ER care.
                  </p>
                </div>
              </div>
              <Button asChild size="sm" variant="outline" className="shrink-0">
                <Link href="/patient/profile">Complete Profile</Link>
              </Button>
            </div>
          </div>
        )}

        {/* ── Patient Identity Card ───────────────────────────── */}
        <div className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-base font-bold text-primary ring-2 ring-primary/20">
                {profile.full_name
                  .split(' ')
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join('')
                  .toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-foreground">{profile.full_name}</h2>
                  <Badge variant="secondary" className="text-[10px]">
                    Patient
                  </Badge>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-mono text-xs text-muted-foreground">
                    {patient?.abha_id || 'DEMO-ABHA-UNASSIGNED'}
                  </span>
                  <Badge variant="outline" className="text-[9px] font-mono py-0">
                    ABDM-SIMULATED
                  </Badge>
                </div>
              </div>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link href="/patient/profile">
                Edit Health Profile
              </Link>
            </Button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-muted-foreground text-[11px] font-medium">Blood Group</p>
              <p className="text-sm font-bold text-emergency-600 mt-0.5">
                {patient?.blood_type || 'Not recorded'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-muted-foreground text-[11px] font-medium">Age & Gender</p>
              <p className="text-sm font-semibold text-foreground mt-0.5 capitalize">
                {patientAge ? `${patientAge} yrs` : '—'} · {patient?.gender?.replace('_', ' ') || '—'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-muted-foreground text-[11px] font-medium">Allergies</p>
              <p className="text-xs font-semibold text-foreground mt-0.5 truncate">
                {patient?.allergies || 'None reported'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-muted-foreground text-[11px] font-medium">Emergency Contact</p>
              <p className="text-xs font-semibold text-foreground mt-0.5 truncate">
                {patient?.phone_number ? `Tel: ${patient.phone_number}` : 'Not registered'}
              </p>
            </div>
          </div>
        </div>

        {/* ── Top Statistics Row ──────────────────────────────── */}
        <StatsRow cols={4}>
          <StatCard
            label="Medical Records"
            value={totalRecordsCount ?? 0}
            icon={<FileText className="h-5 w-5" />}
            iconBg="bg-medical-50 dark:bg-medical-950/40"
            iconColor="text-medical-600"
          />
          <StatCard
            label="Active Consents"
            value={activeConsentCount ?? 0}
            icon={<Shield className="h-5 w-5" />}
            iconBg="bg-success-50 dark:bg-success-950/40"
            iconColor="text-success-600"
          />
          <StatCard
            label="Pending Requests"
            value={pendingCount ?? 0}
            icon={<Clock className="h-5 w-5" />}
            iconBg="bg-warning-50 dark:bg-warning-950/40"
            iconColor="text-warning-600"
          />
          <StatCard
            label="Emergency Status"
            value="Standby"
            icon={<AlertCircle className="h-5 w-5" />}
            iconBg="bg-emergency-50 dark:bg-emergency-950/40"
            iconColor="text-emergency-600"
          />
        </StatsRow>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ── Column 1 & 2: Health Snapshot & Recent Records ── */}
          <div className="space-y-6 lg:col-span-2">
            {/* A. Health Snapshot */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <HeartPulse className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold">Health Snapshot</CardTitle>
                  </div>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link href="/patient/profile">View full history</Link>
                  </Button>
                </div>
                <CardDescription className="text-xs">
                  Critical medical data accessible to authorized physicians and ER personnel.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-border p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Known Allergies</span>
                    <p className="mt-1 font-semibold text-foreground">
                      {patient?.allergies || 'No known allergies reported.'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Chronic Conditions</span>
                    <p className="mt-1 font-semibold text-foreground">
                      {patient?.chronic_conditions || 'No chronic conditions reported.'}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-border p-3 text-xs">
                  <span className="text-[11px] font-medium text-muted-foreground">Current Medications</span>
                  <p className="mt-1 font-medium text-foreground">
                    {patient?.current_medications || 'No current medications on file.'}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* B. Recent Medical Records */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold">Recent Medical Records</CardTitle>
                  </div>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link href="/patient/records" className="flex items-center gap-1">
                      View all ({totalRecordsCount ?? 0}) <ChevronRight className="h-3 w-3" />
                    </Link>
                  </Button>
                </div>
                <CardDescription className="text-xs">
                  Encrypted files pinned to IPFS with content-addressable CIDs.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                {!recentRecords || recentRecords.length === 0 ? (
                  <div className="py-8 text-center">
                    <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground/30" />
                    <p className="text-sm font-medium text-foreground">No medical records yet</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Your secure medical documents will appear here after they are uploaded.
                    </p>
                    <Button asChild size="sm" className="mt-4">
                      <Link href="/patient/records/upload">Upload First Record</Link>
                    </Button>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {recentRecords.map((record) => {
                      const typeLabel =
                        RECORD_TYPE_LABELS[record.record_type as RecordType] ?? record.record_type
                      return (
                        <li key={record.id} className="flex items-center justify-between gap-3 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-medical-50 dark:bg-medical-950/40 text-medical-600">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {record.title}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                                <span>{typeLabel}</span>
                                <span>·</span>
                                <span>{formatDate(record.record_date)}</span>
                                {record.hospitals?.name && (
                                  <>
                                    <span>·</span>
                                    <span className="truncate">{record.hospitals.name}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {record.ipfs_cid && (
                              <Badge variant="outline" className="font-mono text-[10px] hidden sm:inline-flex">
                                <Lock className="mr-1 h-2.5 w-2.5 text-primary" />
                                {truncateCID(record.ipfs_cid)}
                              </Badge>
                            )}
                            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                              <Link href="/patient/records">View</Link>
                            </Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Column 3: Consent Overview & Emergency Info ── */}
          <div className="space-y-6">
            {/* C. Consent Overview */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold">Consent Overview</CardTitle>
                  </div>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link href="/patient/consent">Manage</Link>
                  </Button>
                </div>
                <CardDescription className="text-xs">
                  {pendingCount ? `${pendingCount} pending request(s) awaiting review` : 'No pending requests'}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                {!pendingConsents || pendingConsents.length === 0 ? (
                  <div className="py-6 text-center">
                    <Shield className="mx-auto mb-2 h-7 w-7 text-muted-foreground/30" />
                    <p className="text-xs font-medium text-foreground">All clear</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      No doctors are currently requesting record access.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pendingConsents.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-lg border border-border p-3 text-xs bg-muted/20"
                      >
                        <div className="flex items-center justify-between">
                          <p className="font-semibold text-foreground truncate">
                            {req.requester?.full_name || 'Authorized Doctor'}
                          </p>
                          <Badge variant="warning" className="text-[10px]">
                            Pending
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">
                          Requested: {formatDate(req.created_at)}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <Button asChild size="sm" className="h-7 text-xs flex-1">
                            <Link href="/patient/consent">Review Request</Link>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* E. Emergency Access Panel */}
            <Card className="border-emergency-500/30 bg-emergency-50/20 dark:bg-emergency-950/10">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-emergency-600" />
                  <CardTitle className="text-sm font-semibold text-emergency-600">
                    Emergency Access Controls
                  </CardTitle>
                </div>
                <Badge variant="outline" className="w-fit text-[10px] text-emergency-600 border-emergency-500/30">
                  Planned Implementation
                </Badge>
              </CardHeader>
              <CardContent className="pt-0 space-y-3 text-xs">
                <p className="text-muted-foreground leading-relaxed">
                  Restricted emergency break-glass is designed to provide time-limited access to critical medical history when normal consent cannot be obtained.
                </p>

                <div className="rounded-lg border border-border bg-card p-2.5 space-y-1.5 font-mono text-[11px]">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-emergency-500" />
                    <span>Role-restricted ER doctor authorization</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-emergency-500" />
                    <span>Time-limited automatic revocation</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-emergency-500" />
                    <span>Tamper-evident blockchain audit log</span>
                  </div>
                </div>

                <p className="text-[10px] text-muted-foreground italic">
                  Emergency access controls — Coming in next implementation phase
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </DashboardShell>
    </>
  )
}
