import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import Link from 'next/link'
import { ArrowRight, Clock, KeyRound, Lock, ScanSearch, ShieldAlert, ShieldCheck, Siren } from 'lucide-react'
import { formatDateTime, humanize } from '@/lib/utils'

const STEPS = [
  {
    step: 1,
    title: 'Identify the patient',
    icon: ScanSearch,
    href: '/emergency/identify',
    action: 'Open identification',
    text: 'Rank synthetic candidates by similarity. The result is a suggestion; a person confirms who the patient is.',
  },
  {
    step: 2,
    title: 'Request emergency access',
    icon: ShieldAlert,
    href: '/emergency/dashboard',
    action: 'Open emergency dashboard',
    text: 'Give a documented reason and scope. Authorisation is a separate decision made by the server-side policy.',
  },
  {
    step: 3,
    title: 'Work within the session',
    icon: KeyRound,
    href: '/emergency/access',
    action: 'Open emergency access',
    text: 'An approved session is time-limited, restricted to the allowed record types and can be closed early.',
  },
]

/** Hub for the real (currently disabled) emergency-access system. Shown wherever the synthetic demo is off. */
export async function EmergencyHub() {
  await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Fetch real emergency requests count if any
  const { data: emergencyRequests } = await supabase
    .from('emergency_requests')
    .select('*, patients(full_name, blood_type, abha_id), hospitals(name, city)')
    .order('created_at', { ascending: false })
    .limit(10)

  const activeOverrides = emergencyRequests?.filter((r) => r.status === 'active') ?? []
  const workflowEnabled = isEmergencyWorkflowEnabled()

  return (
    <>
      <Header title="Emergency Hub" />

      <DashboardShell>
        <PageHeader
          title="Emergency hub"
          description="Where emergency access starts: identify the patient, request access with a reason, and work inside a time-limited, audited session."
        >
          <Badge variant={workflowEnabled ? 'warning' : 'neutral'}>
            <Lock aria-hidden />
            {workflowEnabled ? 'Emergency workflow enabled' : 'Emergency access disabled'}
          </Badge>
        </PageHeader>

        {!workflowEnabled && (
          <Alert variant="neutral" title="Emergency access is disabled in this deployment">
            You can explore the workflow, but no real record is unlocked. Requests made here do not open patient
            documents.
          </Alert>
        )}

        {activeOverrides.length > 0 && (
          <Alert
            variant="error"
            role="status"
            icon={Siren}
            title={`${activeOverrides.length} emergency session${activeOverrides.length > 1 ? 's are' : ' is'} open`}
            message="Open sessions are time-limited and end automatically. Close a session as soon as it is no longer needed."
            action={
              <Button asChild size="sm" variant="outline">
                <Link href="/emergency/access">
                  Manage sessions
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            }
          />
        )}

        <Grid cols={2}>
          <StatCard
            title="Open sessions"
            value={activeOverrides.length}
            description="Among the 10 most recent requests"
            tone={activeOverrides.length ? 'danger' : 'neutral'}
            icon={<ShieldAlert />}
          />
          <StatCard
            title="Recent requests"
            value={emergencyRequests?.length ?? 0}
            description="Latest 10 emergency requests on record"
            icon={<Clock />}
          />
        </Grid>

        <Card>
          <CardHeader>
            <CardTitle>Emergency access workflow</CardTitle>
            <CardDescription>
              Three separate steps. Identification never authorises access, and every request is recorded whether
              it is granted or denied.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-3">
              {STEPS.map(({ step, title, icon: Icon, href, action, text }) => (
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Recent emergency requests</CardTitle>
              <CardDescription>The 10 most recent requests recorded in the database.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href="/emergency/history">Full history</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!emergencyRequests || emergencyRequests.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={<ShieldCheck />}
                title="No emergency requests on record"
                description="Record access is currently governed by patient consent only."
              />
            ) : (
              <Timeline aria-label="Recent emergency requests">
                {emergencyRequests.map((req) => (
                  <TimelineItem
                    key={req.id}
                    title={req.patients?.full_name ?? 'Unknown patient'}
                    time={formatDateTime(req.created_at)}
                    tone={req.status === 'active' ? 'danger' : 'neutral'}
                    badges={
                      <>
                        <Badge variant={req.status === 'active' ? 'emergency' : 'neutral'}>{humanize(req.status)}</Badge>
                        {req.patients?.blood_type && <Badge variant="outline">{req.patients.blood_type}</Badge>}
                      </>
                    }
                    meta={`${req.hospitals?.name ?? 'Hospital not recorded'} · Reason: ${req.reason}`}
                  />
                ))}
              </Timeline>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
