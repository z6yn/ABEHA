import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'
import Link from 'next/link'
import {
  Shield,
  FileText,
  Clock,
  ArrowRight,
  Plus,
  ScanSearch,
  ListOrdered,
  History,
  PhoneCall,
  Send,
  Users,
} from 'lucide-react'
import { formatDate, getInitials, CONSENT_STATUS_LABELS, type ConsentStatusType } from '@/lib/utils'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Doctor Dashboard' }

const STATUS_BADGE: Record<string, 'success' | 'warning' | 'destructive' | 'neutral'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'destructive',
  revoked: 'destructive',
  expired: 'neutral',
}

const WORKFLOW = [
  {
    step: 1,
    title: 'Prioritise arrivals',
    icon: ListOrdered,
    href: '/doctor/queue',
    action: 'Open queue',
    text: 'An experimental synthetic score suggests an order. You review it and can override with a reason.',
  },
  {
    step: 2,
    title: 'Identify the patient',
    icon: ScanSearch,
    href: '/emergency/identify',
    action: 'Identify patient',
    text: 'Candidates are ranked by similarity, then assessed separately. A clinician confirms identity.',
  },
  {
    step: 3,
    title: 'Review history',
    icon: History,
    href: '/doctor/history',
    action: 'View highlights',
    text: 'Source-linked findings from past synthetic records. Historical only — you verify.',
  },
  {
    step: 4,
    title: 'Verify contact',
    icon: PhoneCall,
    href: '/doctor/emergency-verification',
    action: 'Verify contact',
    text: 'A simulated code check with the registered emergency contact. Real emergency access stays disabled.',
  },
  {
    step: 5,
    title: 'Open consented records',
    icon: FileText,
    href: '/doctor/records',
    action: 'View records',
    text: 'Records open only with active patient consent, and every access is logged.',
  },
]

export default async function DoctorDashboardPage() {
  const profile = await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  // Consent requests created by this doctor and recent patients (independent reads)
  const [{ data: consentRequests }, { data: patients }] = await Promise.all([
    supabase
      .from('consent_requests')
      .select('*, patients(full_name, blood_type, abha_id), medical_records(title, record_type)')
      .eq('requester_id', profile.user_id)
      .order('created_at', { ascending: false }),
    // Recent patients for quick consultation
    supabase
      .from('patients')
      .select('id, full_name, date_of_birth, gender, blood_type, abha_id')
      .limit(5),
  ])

  const pendingRequests = consentRequests?.filter((r) => r.status === 'pending') ?? []
  const approvedRequests = consentRequests?.filter((r) => r.status === 'approved') ?? []

  return (
    <>
      <Header title="Dashboard" />

      <DashboardShell>
        <PageHeader
          title={`Welcome, ${profile.full_name}`}
          description="Work through the emergency steps, request patient consent, and open only the records you are authorised to view. All data here is synthetic."
        >
          <Button asChild>
            <Link href="/doctor/consent">
              <Plus aria-hidden />
              New consent request
            </Link>
          </Button>
        </PageHeader>

        <Grid cols={3}>
          <StatCard
            title="Awaiting patient decision"
            value={pendingRequests.length}
            description="Consent requests you have sent"
            tone={pendingRequests.length ? 'warning' : 'neutral'}
            icon={<Clock />}
          />
          <StatCard
            title="Active consents"
            value={approvedRequests.length}
            description="Records you can currently open"
            tone="success"
            icon={<Shield />}
          />
          <StatCard
            title="Requests sent"
            value={consentRequests?.length ?? 0}
            description="All statuses, all time"
            icon={<Send />}
          />
        </Grid>

        {/* Emergency workflow: each step is separate and each decision is the clinician's */}
        <Card>
          <CardHeader>
            <CardTitle>Emergency clinical workflow</CardTitle>
            <CardDescription>
              Five separate steps. System output is a suggestion; you make each decision, and record access always
              depends on patient consent.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2 xl:grid-cols-5">
              {WORKFLOW.map(({ step, title, icon: Icon, href, action, text }) => (
                <li key={step} className="flex flex-col gap-2 bg-card p-4">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-2xs font-semibold tabular text-brand-700"
                    >
                      {step}
                    </span>
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    <span className="sr-only">Step {step}: </span>
                    {title}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
                  <Link
                    href={href}
                    className="mt-auto inline-flex min-h-8 items-center gap-1 self-start rounded-sm pt-1 text-[13px] font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {action}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ol>
            <ul className="flex flex-wrap gap-2" aria-label="Safety principles">
              <li><Badge variant="neutral">Similarity score is not verified identity</Badge></li>
              <li><Badge variant="neutral">Synthetic risk score is not a diagnosis</Badge></li>
              <li><Badge variant="neutral">Only patient consent authorises record access</Badge></li>
            </ul>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Your consent requests</CardTitle>
                <CardDescription>Latest requests and where each one stands.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                <Link href="/doctor/consent">
                  View all
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {!consentRequests || consentRequests.length === 0 ? (
                <EmptyState
                  variant="inline"
                  icon={<Shield />}
                  title="No consent requests yet"
                  description="Ask a patient for access to a specific record. They approve or reject it from their account."
                  action={
                    <Button asChild size="sm">
                      <Link href="/doctor/consent">Create request</Link>
                    </Button>
                  }
                />
              ) : (
                <ul className="-my-1 divide-y divide-border">
                  {consentRequests.slice(0, 5).map((req) => (
                    <li key={req.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {req.patients?.full_name ?? 'Patient'}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {req.medical_records?.title ?? 'Requested record'} · {formatDate(req.created_at)}
                        </p>
                      </div>
                      <Badge variant={STATUS_BADGE[req.status] ?? 'neutral'} className="shrink-0">
                        {CONSENT_STATUS_LABELS[req.status as ConsentStatusType] ?? req.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Patient directory</CardTitle>
                <CardDescription>Registered synthetic patients. Opening a record requires their consent.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                <Link href="/doctor/patients">
                  View all
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {!patients || patients.length === 0 ? (
                <EmptyState variant="inline" icon={<Users />} title="No patients registered" />
              ) : (
                <ul className="-my-1 divide-y divide-border">
                  {patients.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-3">
                      <span
                        aria-hidden
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-2xs font-semibold text-brand-700"
                      >
                        {getInitials(p.full_name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{p.full_name}</p>
                        <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                          {p.abha_id ?? 'No simulated ABHA'}
                        </p>
                      </div>
                      {p.blood_type && (
                        <Badge variant="outline" className="shrink-0">
                          {p.blood_type}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </DashboardShell>
    </>
  )
}
