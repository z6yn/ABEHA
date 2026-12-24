import { requireRole } from '@/services/auth/session';
import { createServiceClient } from '@/services/supabase/server';
import { Header } from '@/components/layout/Header';
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { CheckCircle2, ShieldAlert, Clock, AlertTriangle, FileText } from 'lucide-react';
import type { Metadata } from 'next';
import { RECORD_TYPE_LABELS, type RecordType, formatDateTime, humanize } from '@/lib/utils';
import { demoStore, isSyntheticDemoAllowed } from '@/services/emergency/demo-data';
import { type EmergencySessionDTO } from '@/services/emergency/client-api';

export const metadata: Metadata = { title: 'Emergency History' };

export default async function EmergencyHistoryPage() {
  await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin']);
  const supabase = await createServiceClient();

  const { data: realLogs } = await supabase
    .from('emergency_requests')
    .select('*, patients(full_name, blood_type, abha_id), hospitals(name, city)')
    .order('created_at', { ascending: false });

  // Use synthetic logs in development mode if database table has no rows
  const allowDemo = isSyntheticDemoAllowed();
  const emergencyLogs = realLogs && realLogs.length > 0 ? realLogs : (allowDemo ? demoStore.getSessions() : []);

  return (
    <>
      <Header title="Access History" />

      <DashboardShell>
        <PageHeader
          title="Emergency access history"
          description="Every emergency request with its reason, permitted scope and lifecycle. This log is read-only."
        >
          {allowDemo && (!realLogs || realLogs.length === 0) && (
            <Badge variant="warning">Synthetic demo entries</Badge>
          )}
        </PageHeader>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden />
              All emergency requests
            </CardTitle>
            <CardDescription>
              Newest first. Status shows where each request ended: pending, active, expired or closed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(!emergencyLogs || emergencyLogs.length === 0) ? (
              <EmptyState
                variant="inline"
                icon={<CheckCircle2 />}
                title="No emergency requests recorded"
                description="When an emergency request is made, it is listed here with its outcome."
              />
            ) : (
              <div className="divide-y divide-border">
                {(emergencyLogs as unknown as EmergencySessionDTO[]).map((log: EmergencySessionDTO) => {
                  const isPending = log.status === 'pending';
                  const isActive = log.status === 'active' || log.status === 'approved';
                  const isExpired = log.status === 'expired';

                  return (
                    <div key={log.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 first:pt-0 last:pb-0">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {log.patients?.full_name ?? log.patient_id}
                          </span>
                          <Badge variant={isActive ? 'emergency' : isPending ? 'warning' : 'neutral'}>
                            {humanize(log.status)}
                          </Badge>
                        </div>

                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{log.hospitals?.name ?? 'Hospital not recorded'}</span> · Reason: {log.reason}
                        </p>

                        {/* Allowed record types */}
                        {log.allowed_record_types && log.allowed_record_types.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-2xs text-muted-foreground flex items-center gap-1 mr-1">
                              <FileText className="h-3 w-3" />
                              Scope:
                            </span>
                            {log.allowed_record_types.map((type: RecordType) => (
                              <Badge key={type} variant="outline">
                                {RECORD_TYPE_LABELS[type] ?? type}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {log.closure_reason && (
                          <p className="flex items-center gap-1 text-xs text-muted-foreground">
                            <AlertTriangle className="h-3 w-3 text-muted-foreground shrink-0" />
                            Closed because: {log.closure_reason}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 space-y-0.5 text-xs tabular text-muted-foreground md:text-right">
                        <div className="flex items-center gap-1 md:justify-end">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Requested {formatDateTime(log.created_at)}</span>
                        </div>
                        {log.expires_at && (
                          <div>
                            {isExpired ? 'Expired ' : 'Expires '}
                            {formatDateTime(log.expires_at)}
                          </div>
                        )}
                        {log.closed_at && (
                          <div>
                            Closed {formatDateTime(log.closed_at)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  );
}
