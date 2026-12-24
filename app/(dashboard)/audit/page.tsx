import { formatDateTime } from '@/lib/utils'
import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Activity,
  Shield,
  Lock,
  CheckCircle2,
  Database,
  Layers,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Audit Trail' }

export default async function AuditTrailPage() {
  // Admin only: this page reads all patients' logs with the service-role client.
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  // Access logs and consent requests are independent reads, fetched concurrently
  const [{ data: accessLogs }, { data: consentEvents }] = await Promise.all([
    supabase
      .from('access_logs')
      .select('*, patients(full_name, abha_id), medical_records(title, record_type)')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('consent_requests')
      .select('*, patients(full_name), medical_records(title)')
      .order('created_at', { ascending: false })
      .limit(10),
  ])

  return (
    <>
      <Header title="Access log" />

      <DashboardShell>
        <PageHeader
          title="Database access log"
          description="Every authorised record retrieval writes an access-log entry in PostgreSQL. Ledger anchoring of these events is staged separately and is not shown here as confirmed."
        >
          <Badge variant="info">
            <Lock aria-hidden />
            PostgreSQL · not blockchain
          </Badge>
        </PageHeader>

        {/* Audit Metrics */}
        <Grid cols={4}>
          <StatCard
            title="Access events shown"
            value={(accessLogs?.length ?? 0).toString()}
            description="Latest views and downloads (up to 20)"
            icon={<Activity className="h-5 w-5" />}
          />
          <StatCard
            title="Consent requests shown"
            value={(consentEvents?.length ?? 0).toString()}
            description="Latest requests, every status (up to 10)"
            icon={<Shield className="h-5 w-5" />}
          />
          <StatCard
            title="File encryption"
            value="AES-256-GCM"
            description="Server-side, per-record key; ciphertext only on IPFS"
            icon={<CheckCircle2 className="h-5 w-5 text-success-600" />}
          />
          <StatCard
            title="Record storage"
            value="Off-chain"
            description="No medical data is written to the ledger"
            icon={<Database className="h-5 w-5" />}
          />
        </Grid>

        {/* Live Access Event Log */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Record access log</CardTitle>
                <CardDescription>
                  Latest access events recorded in PostgreSQL
                </CardDescription>
              </div>
              <Badge variant="neutral">Read from the database</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {(!accessLogs || accessLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-success-600 mb-2" />
                <h4 className="text-sm font-medium text-foreground">No access logs currently recorded</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Access records will populate automatically when records are decrypted or viewed by authorized clinical staff.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {accessLogs.map((log) => (
                  <div key={log.id} className="py-3 flex flex-col md:flex-row items-start md:items-center justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 shrink-0">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {log.medical_records?.title ?? 'Medical Record'}
                          </span>
                          <Badge variant="outline" className="text-2xs capitalize">
                            {log.access_type}
                          </Badge>
                          
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Patient: {log.patients?.full_name ?? 'Confidential'} · IP: {log.ip_address ?? 'Local Session'}
                        </p>
                      </div>
                    </div>
                    <div className="text-xs tabular text-muted-foreground md:text-right">
                      {formatDateTime(log.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Architecture Notice (Rule 4 Compliance) */}
        <div className="rounded-lg border border-border bg-muted/50 p-4 text-[13px] space-y-2">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Layers className="h-4 w-4 text-brand-500" />
            No health information on the ledger
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Personal Health Information (PHI) such as diagnostic scans, blood reports, and prescriptions are NEVER stored directly on the blockchain.
            Files are encrypted on the server with AES-256-GCM before upload, only ciphertext is pinned to IPFS, and only opaque hashed references are intended for the audit ledger.
          </p>
        </div>
      </DashboardShell>
    </>
  )
}
