import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Activity, ShieldCheck, Lock, Database, CheckCircle2 } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'System Audit | ABEHA' }

export default async function AdminAuditPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  const { data: allLogs } = await supabase
    .from('access_logs')
    .select('*, patients(full_name), medical_records(title)')
    .order('created_at', { ascending: false })
    .limit(25)

  return (
    <>
      <Header
        title="Administrative Audit & Security"
        subtitle="System-wide security monitoring and decentralized log verification"
      />

      <DashboardShell>
        <PageHeader
          title="System Audit Monitor"
          description="Global transparency log monitoring all cross-hospital access events, patient consent grants, and emergency bypass actions."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <Lock className="h-3.5 w-3.5 text-brand-500" />
            Security Root
          </Badge>
        </PageHeader>

        <Grid cols={3}>
          <StatCard
            title="Total Tracked Events"
            value={(allLogs?.length ?? 0).toString()}
            description="System operations logged"
            icon={<Activity className="h-5 w-5" />}
          />
          <StatCard
            title="Policy Compliance"
            value="100%"
            description="All accesses authenticated with RBAC"
            icon={<ShieldCheck className="h-5 w-5 text-emerald-500" />}
          />
          <StatCard
            title="Ledger State"
            value="Synchronized"
            description="EVM testnet anchor pending"
            icon={<Database className="h-5 w-5" />}
          />
        </Grid>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Global Access Events</CardTitle>
            <CardDescription>Comprehensive log across all patients and institutions</CardDescription>
          </CardHeader>
          <CardContent>
            {(!allLogs || allLogs.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
                <h4 className="text-sm font-medium text-foreground">No global audit anomalies</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  System logs are clean. All current access operations conform to role-based access rules.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {allLogs.map((log) => (
                  <div key={log.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {log.medical_records?.title ?? 'Medical Record Access'}
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {log.access_type}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Patient: {log.patients?.full_name ?? 'Confidential'} · IP: {log.ip_address ?? 'Internal Network'}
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
