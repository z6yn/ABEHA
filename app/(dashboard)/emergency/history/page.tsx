import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Emergency History | ABEHA' }

export default async function EmergencyHistoryPage() {
  await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: emergencyLogs } = await supabase
    .from('emergency_requests')
    .select('*, patients(full_name, blood_type, abha_id), hospitals(name, city)')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="Emergency Access History"
        subtitle="Historical log of emergency break-glass authorizations and expirations"
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/emergency" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to Emergency Hub
            </Link>
          </Button>
        }
      />

      <DashboardShell>
        <PageHeader
          title="Break-Glass Access Log"
          description="Every emergency access override is retained permanently for institutional compliance and clinical auditing."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">All Emergency Overrides</CardTitle>
            <CardDescription>Records with status, timestamp, target patient, and hospital affiliation</CardDescription>
          </CardHeader>
          <CardContent>
            {(!emergencyLogs || emergencyLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-500 mb-2" />
                <h4 className="text-sm font-medium text-foreground">No emergency overrides recorded</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  There are currently no break-glass emergency sessions on file.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {emergencyLogs.map((log) => (
                  <div key={log.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {log.patients?.full_name ?? 'Unknown Patient'}
                        </span>
                        <Badge
                          variant={log.status === 'active' ? 'emergency' : 'secondary'}
                          className="text-[10px] uppercase font-mono"
                        >
                          {log.status}
                        </Badge>
                        {log.blockchain_tx_hash && (
                          <Badge variant="outline" className="text-[10px] font-mono">
                            Tx: {log.blockchain_tx_hash.slice(0, 10)}...
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Hospital: {log.hospitals?.name ?? 'Emergency Ward'} · Reason: {log.reason}
                      </p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground font-mono">
                      <span>Requested: {new Date(log.created_at).toLocaleString()}</span>
                      {log.expires_at && (
                        <div className="text-[11px] text-muted-foreground">
                          Expires: {new Date(log.expires_at).toLocaleString()}
                        </div>
                      )}
                    </div>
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
