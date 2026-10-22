import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ShieldCheck, CheckCircle2 } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'My Audit Trail | ABEHA' }

export default async function PatientAuditPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('id')
    .eq('user_id', profile.user_id)
    .single()

  // Fetch access logs for this patient
  const { data: accessLogs } = await supabase
    .from('access_logs')
    .select('*, medical_records(title, record_type)')
    .eq('patient_id', patient?.id ?? '')
    .order('created_at', { ascending: false })

  // Fetch consent requests for this patient
  const { data: consentLogs } = await supabase
    .from('consent_requests')
    .select('*, medical_records(title)')
    .eq('patient_id', patient?.id ?? '')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="My Access & Activity Trail"
        subtitle="Transparent history of who viewed your medical records and when"
      />

      <DashboardShell>
        <PageHeader
          title="Account Transparency & Access Logs"
          description="Every doctor, hospital staff member, or emergency unit that views your records is logged here permanently."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Patient Controlled
          </Badge>
        </PageHeader>

        {/* Record Access Events */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Record Views &amp; Decryptions</CardTitle>
            <CardDescription>
              Chronological log of clinical record accesses authorized by your consent or emergency policies
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(!accessLogs || accessLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
                <h4 className="text-sm font-medium text-foreground">No third-party accesses</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  None of your encrypted medical records have been accessed by external practitioners yet.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {accessLogs.map((log) => (
                  <div key={log.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {log.medical_records?.title ?? 'Medical Record'}
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {log.access_type}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Record ID: {log.record_id ? log.record_id.slice(0, 8) + '...' : 'General'}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Consent Decision History */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Consent Decisions</CardTitle>
            <CardDescription>Log of consent requests received and actions taken</CardDescription>
          </CardHeader>
          <CardContent>
            {(!consentLogs || consentLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted-foreground">
                No consent history available.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {consentLogs.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {c.medical_records?.title ?? 'Medical Record'}
                        </span>
                        <Badge
                          variant={
                            c.status === 'approved'
                              ? 'success'
                              : c.status === 'rejected'
                              ? 'destructive'
                              : 'secondary'
                          }
                          className="text-[10px] capitalize"
                        >
                          {c.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Reason: {c.reason ?? 'Clinical review'}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {new Date(c.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
