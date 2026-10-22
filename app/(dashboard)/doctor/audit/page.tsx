import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Shield, CheckCircle2 } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Clinical Audit | ABEHA' }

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
      <Header
        title="Clinical Audit Trail"
        subtitle="Verification of medical record access transactions performed under your practitioner ID"
      />

      <DashboardShell>
        <PageHeader
          title="Practitioner Access Ledger"
          description="Every record access and consent retrieval initiated by your clinical account is logged for regulatory adherence."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <Shield className="h-3.5 w-3.5 text-brand-500" />
            Clinical Accountability
          </Badge>
        </PageHeader>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Medical Record Accesses</CardTitle>
            <CardDescription>Decryption operations authorized via patient consent or break-glass</CardDescription>
          </CardHeader>
          <CardContent>
            {(!doctorAccessLogs || doctorAccessLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="h-8 w-8 text-muted-foreground mb-2" />
                <h4 className="text-sm font-medium text-foreground">No recent access sessions</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Access operations will appear here when patient records are decrypted for consultations.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {doctorAccessLogs.map((log) => (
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
                        Patient: {log.patients?.full_name ?? 'Confidential'}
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
      </DashboardShell>
    </>
  )
}
