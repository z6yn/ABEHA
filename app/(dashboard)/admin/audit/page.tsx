import { formatDateTime } from '@/lib/utils'
import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Activity, Database, Inbox, Link2, Lock } from 'lucide-react'
import type { Metadata } from 'next'
import { listDemoEvents } from '@/services/emergency/demo-audit'
import { listAudit } from '@/services/emergency/break-glass'
import type { SupabaseClient } from '@supabase/supabase-js'

export const metadata: Metadata = { title: 'System Audit' }

// Outbox statuses before a relay has confirmed the event on Besu.
const STAGED_STATUSES = ['pending', 'processing', 'submitted', 'paused_reconcile'] as const
const OUTBOX_LABELS: Record<string, string> = {
  pending: 'Staged · not on chain',
  processing: 'Relay processing',
  submitted: 'Submitted · awaiting confirmation',
  paused_reconcile: 'Paused for reconciliation',
  confirmed: 'Confirmed by relay',
  failed: 'Relay failed',
}

export default async function AdminAuditPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()
  const [
    demoEvents,
    emergencyAudit,
    [{ data: allLogs, count: logCount }, { data: outbox }, { count: stagedCount }, { data: onChain, count: onChainCount }],
  ] = await Promise.all([
    listDemoEvents(supabase as unknown as SupabaseClient, 25),
    listAudit(supabase as unknown as SupabaseClient, 25),
    Promise.all([
      supabase
        .from('access_logs')
        .select('*, patients(full_name), medical_records(title)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .limit(25),
      supabase
        .from('blockchain_audit_outbox')
        .select('id, event_type, status, created_at')
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('blockchain_audit_outbox')
        .select('id', { count: 'exact', head: true })
        .in('status', [...STAGED_STATUSES]),
      supabase
        .from('blockchain_transactions')
        .select('id, event_type, tx_hash, block_number, network, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .limit(10),
    ]),
  ])

  return (
    <>
      <Header title="Audit Trail" />

      <DashboardShell>
        <PageHeader
          title="Audit trail"
          description="Three different things, kept apart: the database access log (authoritative), audit events staged for the ledger, and transactions the relay has confirmed on-chain. A staged event is not a blockchain transaction."
        >
          <Badge variant="neutral">
            <Lock aria-hidden />
            Admin only
          </Badge>
        </PageHeader>

        <Grid cols={3}>
          <StatCard
            tone="info"
            title="Database access log"
            value={(logCount ?? allLogs?.length ?? 0).toString()}
            description="Entries in PostgreSQL — the authoritative record"
            icon={<Database className="h-5 w-5" />}
          />
          <StatCard
            tone="warning"
            title="Staged for the ledger"
            value={(stagedCount ?? 0).toString()}
            description="Waiting in the outbox — not on the blockchain"
            icon={<Inbox className="h-5 w-5" />}
          />
          <StatCard
            tone="success"
            title="Confirmed on-chain"
            value={(onChainCount ?? 0).toString()}
            description="Besu transactions confirmed by the relay"
            icon={<Link2 className="h-5 w-5" />}
          />
        </Grid>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2"><CardTitle>1 · Database access log</CardTitle><Badge variant="info">PostgreSQL · authoritative</Badge></div>
            <CardDescription>Latest 25 record accesses, written atomically by the consent-check RPC</CardDescription>
          </CardHeader>
          <CardContent>
            {(!allLogs || allLogs.length === 0) ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No record access has been logged yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {allLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {log.medical_records?.title ?? 'Medical record'}
                        </span>
                        <Badge variant="outline" className="capitalize">{log.access_type}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Patient: {log.patients?.full_name ?? 'Confidential'}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs tabular text-muted-foreground">
                      {formatDateTime(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Grid cols={2}>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2"><CardTitle>2 · Ledger outbox</CardTitle><Badge variant="warning">Staged · not on-chain</Badge></div>
              <CardDescription>Opaque audit events waiting in PostgreSQL for the Besu relay. Nothing here is a blockchain transaction yet.</CardDescription>
            </CardHeader>
            <CardContent>
              {(!outbox || outbox.length === 0) ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No audit events staged.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {outbox.map((event) => (
                    <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{event.event_type}</p>
                        <p className="text-xs tabular text-muted-foreground">{formatDateTime(event.created_at)}</p>
                      </div>
                      <Badge variant={event.status === 'failed' ? 'destructive' : event.status === 'confirmed' ? 'success' : 'warning'} className="shrink-0">
                        {OUTBOX_LABELS[event.status] ?? event.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2"><CardTitle>3 · Confirmed on-chain</CardTitle><Badge variant="success">Relay-confirmed</Badge></div>
              <CardDescription>Transactions the ABEHA relay recorded after Besu confirmation</CardDescription>
            </CardHeader>
            <CardContent>
              {(!onChain || onChain.length === 0) ? (
                <div className="space-y-1 py-6 text-center">
                  <p className="text-sm font-medium text-foreground">No relay-confirmed events yet</p>
                  <p className="text-xs text-muted-foreground">
                    The outbox-to-Besu relay has not been run end to end in this prototype, so staged events are not shown as on-chain.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {onChain.map((tx) => (
                    <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{tx.event_type}</p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {tx.tx_hash.slice(0, 18)}… · block {tx.block_number ?? '—'} · {tx.network}
                        </p>
                      </div>
                      <Activity className="h-4 w-4 shrink-0 text-success-600" aria-hidden />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Card className="border-dashed">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>4 · Synthetic emergency simulation events</CardTitle>
              <Badge variant="neutral">Demo · not audit records</Badge>
            </div>
            <CardDescription>
              Demonstration events about synthetic fixtures (queue decisions, simulated contact verification and simulated emergency
              preview), kept in the separate append-only synthetic_demo_events table. Not access logs, not outbox events, not Besu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {demoEvents.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No synthetic simulation events in this server session.</p>
            ) : (
              <ul className="divide-y divide-border">
                {demoEvents.map((event) => (
                  <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{event.type.replace(/_/g, ' ')} · {event.subject}</p>
                      <p className="truncate text-xs text-muted-foreground">{event.detail} · {event.actor}</p>
                    </div>
                    <span className="shrink-0 text-xs tabular text-muted-foreground">{formatDateTime(event.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>5 · Emergency access workflow audit</CardTitle>
              <Badge variant="info">PostgreSQL · not blockchain</Badge>
            </div>
            <CardDescription>
              Real break-glass (v1 and v2 policy) requests, contact-verification checks, authorization decisions, record access, revocation and expiry
              (append-only emergency_access_audit). Denied attempts are recorded. On-chain status appears only in section 3.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {emergencyAudit.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No emergency workflow audit records.</p>
            ) : (
              <ul className="divide-y divide-border">
                {emergencyAudit.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{row.event_type.replace(/_/g, ' ')}</p>
                      <p className="truncate text-xs text-muted-foreground">{row.detail}{row.reason_code ? ` · ${row.reason_code}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={row.outcome === 'denied' ? 'destructive' : 'outline'} className="capitalize">{row.outcome}</Badge>
                      <span className="hidden text-xs tabular text-muted-foreground sm:inline">{formatDateTime(row.created_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
