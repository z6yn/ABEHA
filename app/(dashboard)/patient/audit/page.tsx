import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import { Eye, ShieldCheck } from 'lucide-react'
import { formatDateTime, humanize, CONSENT_STATUS_LABELS, type ConsentStatusType } from '@/lib/utils'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'My Audit Trail' }

const CONSENT_TONE: Record<string, 'success' | 'danger' | 'warning' | 'neutral'> = {
  approved: 'success',
  rejected: 'danger',
  revoked: 'danger',
  pending: 'warning',
  expired: 'neutral',
}
const CONSENT_BADGE: Record<string, 'success' | 'destructive' | 'warning' | 'neutral'> = {
  approved: 'success',
  rejected: 'destructive',
  revoked: 'destructive',
  pending: 'warning',
  expired: 'neutral',
}

export default async function PatientAuditPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('id')
    .eq('user_id', profile.user_id)
    .single()

  // Access logs and consent requests for this patient (both depend only on patient.id)
  const [{ data: accessLogs }, { data: consentLogs }] = await Promise.all([
    supabase
      .from('access_logs')
      .select('*, medical_records(title, record_type)')
      .eq('patient_id', patient?.id ?? '')
      .order('created_at', { ascending: false }),
    supabase
      .from('consent_requests')
      .select('*, medical_records(title)')
      .eq('patient_id', patient?.id ?? '')
      .order('created_at', { ascending: false }),
  ])

  return (
    <>
      <Header title="Audit & Activity" />

      <DashboardShell>
        <PageHeader
          title="Audit and activity"
          description="A read-only history of every time one of your records was opened, and every consent decision on your account."
        >
          <Badge variant="neutral">
            <ShieldCheck aria-hidden />
            Read-only log
          </Badge>
        </PageHeader>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Record access</CardTitle>
              <CardDescription>
                Each view or download of a record, logged in the database at the moment of access.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!accessLogs || accessLogs.length === 0 ? (
                <EmptyState
                  variant="inline"
                  icon={<Eye />}
                  title="No access recorded"
                  description="Nobody has opened your records yet. When someone does, it will be listed here."
                />
              ) : (
                <Timeline aria-label="Record access log">
                  {accessLogs.map((log) => (
                    <TimelineItem
                      key={log.id}
                      title={log.medical_records?.title ?? 'Medical record'}
                      time={formatDateTime(log.created_at)}
                      tone="info"
                      badges={<Badge variant="outline">{humanize(log.access_type)}</Badge>}
                    />
                  ))}
                </Timeline>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Consent decisions</CardTitle>
              <CardDescription>Requests you received and what happened to each one.</CardDescription>
            </CardHeader>
            <CardContent>
              {!consentLogs || consentLogs.length === 0 ? (
                <EmptyState
                  variant="inline"
                  icon={<ShieldCheck />}
                  title="No consent history"
                  description="Requests to access your records will be listed here."
                />
              ) : (
                <Timeline aria-label="Consent decisions">
                  {consentLogs.map((c) => (
                    <TimelineItem
                      key={c.id}
                      title={c.medical_records?.title ?? 'Medical record'}
                      time={formatDateTime(c.created_at)}
                      tone={CONSENT_TONE[c.status] ?? 'neutral'}
                      badges={
                        <Badge variant={CONSENT_BADGE[c.status] ?? 'neutral'}>
                          {CONSENT_STATUS_LABELS[c.status as ConsentStatusType] ?? humanize(c.status)}
                        </Badge>
                      }
                      meta={c.reason ? `Reason: ${c.reason.replace(/^\[Access:\s*(VIEW|DOWNLOAD)\]\s*/i, '')}` : undefined}
                    />
                  ))}
                </Timeline>
              )}
            </CardContent>
          </Card>
        </div>
      </DashboardShell>
    </>
  )
}
