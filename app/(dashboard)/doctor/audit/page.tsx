import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import { Eye, ShieldCheck } from 'lucide-react'
import { formatDateTime, humanize } from '@/lib/utils'

export const metadata: Metadata = { title: 'Clinical Audit' }

export default async function DoctorAuditPage() {
  const profile = await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  // Fetch access logs by this doctor/requester
  const { data: doctorAccessLogs } = await supabase
    .from('access_logs')
    .select('*, patients(full_name), medical_records(title, record_type)')
    .eq('accessor_id', profile.user_id)
    .order('created_at', { ascending: false })

  return (
    <>
      <Header title="Clinical Audit" />

      <DashboardShell>
        <PageHeader
          title="Clinical audit"
          description="A read-only log of every record you have opened. The same entries are visible to the patient and to administrators."
        >
          <Badge variant="neutral">
            <ShieldCheck aria-hidden />
            Read-only log
          </Badge>
        </PageHeader>

        <Card>
          <CardHeader>
            <CardTitle>Your record access</CardTitle>
            <CardDescription>Logged in the database at the moment of each view or download.</CardDescription>
          </CardHeader>
          <CardContent>
            {!doctorAccessLogs || doctorAccessLogs.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={<Eye />}
                title="No access recorded"
                description="When you open a consented record, the access is listed here."
              />
            ) : (
              <Timeline aria-label="Your record access log">
                {doctorAccessLogs.map((log) => (
                  <TimelineItem
                    key={log.id}
                    title={log.medical_records?.title ?? 'Medical record'}
                    time={formatDateTime(log.created_at)}
                    tone="info"
                    badges={<Badge variant="outline">{humanize(log.access_type)}</Badge>}
                    meta={`Patient: ${log.patients?.full_name ?? 'Confidential'}`}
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
