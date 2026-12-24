'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  FileText,
  Calendar,
  User,
  ShieldAlert,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileCheck,
} from 'lucide-react';
import { RECORD_TYPE_LABELS } from '@/lib/utils';
import {
  type MedicalRecordSafeDTO,
  type EmergencySessionDTO,
  getEmergencySessionRecords,
  accessEmergencyRecord,
} from '@/services/emergency/client-api';
import { DEMO_RECORDS } from '@/services/emergency/demo-data';

interface EmergencyRecordsViewerProps {
  session: EmergencySessionDTO;
  isDemoMode?: boolean;
}

export function EmergencyRecordsViewer({
  session,
  isDemoMode = false,
}: EmergencyRecordsViewerProps) {
  const [records, setRecords] = useState<MedicalRecordSafeDTO[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessedLogs, setAccessedLogs] = useState<Record<string, string>>({});
  const [accessingRecordId, setAccessingRecordId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadRecords() {
      setIsLoading(true);
      setErrorMsg(null);

      if (isDemoMode) {
        // Filter demo records matching allowed_record_types
        const scoped = DEMO_RECORDS.filter(
          (r) =>
            !session.allowed_record_types ||
            session.allowed_record_types.length === 0 ||
            session.allowed_record_types.includes(r.record_type)
        );
        if (isMounted) {
          setRecords(scoped);
          setIsLoading(false);
        }
        return;
      }

      try {
        const res = await getEmergencySessionRecords(session.id);
        if (isMounted) {
          if (res.success && res.data) {
            setRecords(res.data);
          } else {
            setErrorMsg(res.error || 'Failed to retrieve scoped medical records');
          }
          setIsLoading(false);
        }
      } catch (err: unknown) {
        if (isMounted) {
          setErrorMsg(err instanceof Error ? err.message : 'Record retrieval error');
          setIsLoading(false);
        }
      }
    }

    loadRecords();
    return () => {
      isMounted = false;
    };
  }, [session.id, session.allowed_record_types, isDemoMode]);

  const handleAccessRecord = async (record: MedicalRecordSafeDTO) => {
    setAccessingRecordId(record.id);

    try {
      if (isDemoMode) {
        // Simulate atomic access log and outbox event creation
        const syntheticLogId = `demo-log-${Date.now().toString(36)}`;
        setAccessedLogs((prev) => ({ ...prev, [record.id]: syntheticLogId }));
        return;
      }

      const res = await accessEmergencyRecord(session.id, record.id);
      if (res.success && res.data) {
        const logId = res.data.accessLogId;
        setAccessedLogs((prev) => ({ ...prev, [record.id]: logId }));
      } else {
        alert(res.error || 'Failed to record medical access event');
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error logging record access');
    } finally {
      setAccessingRecordId(null);
    }
  };

  if (isLoading) {
    return (
      <Card className="border-border">
        <CardContent className="py-10 text-center flex flex-col items-center justify-center space-y-2">
          <Loader2 className="h-6 w-6 animate-spin text-emergency-500" />
          <span className="text-xs text-muted-foreground font-mono">
            Retrieving scoped records from PostgreSQL database...
          </span>
        </CardContent>
      </Card>
    );
  }

  if (errorMsg) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-6 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <span className="font-semibold text-destructive block">Access Error:</span>
            <p className="text-muted-foreground">{errorMsg}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="emergency-records-viewer" className="border-border">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FileCheck className="h-4 w-4 text-success-600" />
              Scoped Emergency Medical Records ({records.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Records unlocked under emergency session {session.id.slice(0, 8)}... Raw storage identifiers and keys are strictly omitted.
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-2xs font-mono">
            ZERO STORAGE EXPOSURE
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        {records.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground space-y-1">
            <CheckCircle2 className="h-6 w-6 text-muted-foreground mx-auto mb-1" />
            <p>No historical medical records match the permitted record types for this emergency session.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {records.map((rec) => {
              const accessLogId = accessedLogs[rec.id];
              const isAccessing = accessingRecordId === rec.id;

              return (
                <div key={rec.id} className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 first:pt-0 last:pb-0">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-xs font-semibold text-foreground">{rec.title}</span>
                      <Badge variant="secondary" className="text-2xs">
                        {RECORD_TYPE_LABELS[rec.record_type] ?? rec.record_type}
                      </Badge>
                      {rec.is_encrypted && (
                        <Badge variant="outline" className="text-2xs gap-1 font-mono text-muted-foreground">
                          <Lock className="h-2.5 w-2.5" />
                          Encrypted
                        </Badge>
                      )}
                    </div>

                    {rec.description && (
                      <p className="text-2xs text-muted-foreground line-clamp-1 pl-6">
                        {rec.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-2xs text-muted-foreground font-mono pl-6">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {rec.record_date}
                      </span>
                      {rec.doctor_name && (
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {rec.doctor_name}
                        </span>
                      )}
                      <span>File: {rec.file_name}</span>
                    </div>

                    {accessLogId && (
                      <div className="pl-6 pt-1">
                        <span className="text-2xs font-mono text-success-600 bg-success-50 px-2 py-0.5 rounded border border-success-200 inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Access Logged (Audit ID: {accessLogId.slice(0, 12)}...)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 self-end sm:self-center">
                    <Button
                      data-testid={`inspect-record-btn-${rec.id}`}
                      size="sm"
                      variant={accessLogId ? 'outline' : 'destructive'}
                      className="gap-1.5 text-xs h-7"
                      disabled={isAccessing}
                      onClick={() => handleAccessRecord(rec)}
                    >
                      {isAccessing ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      {accessLogId ? 'Re-verify Access' : 'Log Audit & Inspect'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
