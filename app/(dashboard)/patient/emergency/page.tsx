import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import Link from 'next/link'
import { Phone, Heart, AlertTriangle, ShieldCheck, Lock, Siren } from 'lucide-react'
import { formatDateTime, humanize } from '@/lib/utils'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Emergency Settings' }

export default async function PatientEmergencyPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('id, full_name, blood_type, allergies, chronic_conditions')
    .eq('user_id', profile.user_id)
    .single()

  // Both reads depend only on patient.id, so they run concurrently
  const [{ data: emergencyContacts }, { data: emergencyEvents }] = await Promise.all([
    supabase
      .from('emergency_contacts')
      .select('*')
      .eq('patient_id', patient?.id ?? ''),
    supabase
      .from('emergency_requests')
      .select('*, hospitals(name, city)')
      .eq('patient_id', patient?.id ?? '')
      .order('created_at', { ascending: false }),
  ])

  const hasOpenSession = emergencyEvents?.some(
    (ev) => (ev.status === 'active' || ev.status === 'approved') && !ev.closed_at
  )

  return (
    <>
      <Header title="Emergency Access" />

      <DashboardShell>
        <PageHeader
          title="Emergency access"
          description="What an emergency team would rely on if you could not give consent yourself, and a record of any emergency access to your data."
        >
          <Badge variant="neutral">
            <Lock aria-hidden />
            Emergency access disabled
          </Badge>
        </PageHeader>

        <Alert variant="neutral" role="note" title="Emergency access is not enabled in this prototype">
          The workflow is designed to be role-restricted, time-limited and fully audited. No SMS or email alerts are
          sent to your contacts.
        </Alert>

        {hasOpenSession && (
          <Alert variant="error" icon={Siren} title="An emergency access session is open">
            An authorised emergency team currently holds temporary access to your critical records. Each record they
            open is written to the access log, and access ends automatically when the session expires.
          </Alert>
        )}

        <Grid cols={3}>
          <StatCard
            title="Blood group"
            value={patient?.blood_type ?? 'Not set'}
            description="Shown first to an emergency clinician"
            tone={patient?.blood_type ? 'danger' : 'neutral'}
            icon={<Heart />}
          />
          <StatCard
            title="Known allergies"
            value={patient?.allergies ? 'Recorded' : 'None recorded'}
            description={patient?.allergies ?? 'No allergies on your profile'}
            tone={patient?.allergies ? 'warning' : 'neutral'}
            icon={<AlertTriangle />}
          />
          <StatCard
            title="Emergency contacts"
            value={emergencyContacts?.length ?? 0}
            description="Registered on your profile"
            tone="brand"
            icon={<Phone />}
          />
        </Grid>

        {/* Contacts */}
        <Card>
          <CardHeader className="flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <CardTitle>Registered emergency contacts</CardTitle>
              <CardDescription>
                People a treating clinician may check with. In this prototype the check is a simulated code — no
                message is sent.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline" className="shrink-0 self-start">
              <Link href="/patient/profile">Update in profile</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!emergencyContacts || emergencyContacts.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={<Phone />}
                title="No emergency contacts registered"
                description="Add a family member or guardian so a clinician knows who to reach."
                action={
                  <Button asChild size="sm">
                    <Link href="/patient/profile">Add contact</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {emergencyContacts.map((contact) => (
                  <li key={contact.id} className="flex items-start gap-3 rounded-md border border-border p-4">
                    <span
                      aria-hidden
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600"
                    >
                      <Phone className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">{contact.name}</span>
                        {contact.is_primary && <Badge variant="secondary">Primary</Badge>}
                      </div>
                      <dl className="mt-1 space-y-0.5 text-[13px] text-muted-foreground">
                        <div className="flex gap-1.5">
                          <dt>Relationship:</dt>
                          <dd className="text-foreground">{contact.relationship}</dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt>Phone:</dt>
                          <dd className="tabular text-foreground">{contact.phone}</dd>
                        </div>
                        {contact.email && (
                          <div className="flex gap-1.5">
                            <dt>Email:</dt>
                            <dd className="break-all text-foreground">{contact.email}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* History */}
        <Card>
          <CardHeader>
            <CardTitle>Emergency access history</CardTitle>
            <CardDescription>Every emergency request that involved your records, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {!emergencyEvents || emergencyEvents.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={<ShieldCheck />}
                title="No emergency access on record"
                description="Your records have not been opened through an emergency request."
              />
            ) : (
              <Timeline aria-label="Emergency access history">
                {emergencyEvents.map((ev) => (
                  <TimelineItem
                    key={ev.id}
                    title={ev.hospitals?.name ?? 'Emergency department'}
                    time={formatDateTime(ev.created_at)}
                    tone={ev.status === 'active' || ev.status === 'approved' ? 'danger' : 'neutral'}
                    badges={
                      <Badge variant={ev.status === 'active' || ev.status === 'approved' ? 'emergency' : 'neutral'}>
                        {humanize(ev.status)}
                      </Badge>
                    }
                    meta={`Reason given: ${ev.reason}`}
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
