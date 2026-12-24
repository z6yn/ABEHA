'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ShieldAlert,
  Clock,
  Building2,
  User,
  FileText,
  AlertTriangle,
  XCircle,
  Eye,
  Loader2,
} from 'lucide-react';
import { RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils';
import { type EmergencySessionDTO, closeEmergencySession } from '@/services/emergency/client-api';
import { demoStore } from '@/services/emergency/demo-data';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

interface ActiveEmergencySessionBannerProps {
  session: EmergencySessionDTO;
  currentUserId: string;
  currentUserRole?: string;
  isDemoMode?: boolean;
  onSessionClosed?: (sessionId: string) => void;
  onViewRecords?: (session: EmergencySessionDTO) => void;
}

export function ActiveEmergencySessionBanner({
  session,
  currentUserId,
  currentUserRole,
  isDemoMode = false,
  onSessionClosed,
  onViewRecords,
}: ActiveEmergencySessionBannerProps) {
  const [timeLeft, setTimeLeft] = useState<string>('');
  const [isExpiredLocal, setIsExpiredLocal] = useState<boolean>(false);
  const [isClosingOpen, setIsClosingOpen] = useState<boolean>(false);
  const [closureReason, setClosureReason] = useState<string>('Patient stabilized; emergency triage concluded');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Compute countdown timer
  useEffect(() => {
    if (!session.expires_at) return;

    const updateTimer = () => {
      const now = Date.now();
      const expiry = new Date(session.expires_at!).getTime();
      const diff = expiry - now;

      if (diff <= 0) {
        setTimeLeft('00h 00m 00s (Lapsed)');
        setIsExpiredLocal(true);
      } else {
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);

        const pad = (n: number) => n.toString().padStart(2, '0');
        setTimeLeft(`${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`);
        setIsExpiredLocal(false);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [session.expires_at]);

  const canClose =
    currentUserId === session.requester_id ||
    (session.approved_by && currentUserId === session.approved_by) ||
    currentUserRole === 'admin';

  const handleCloseSession = async () => {
    setIsSubmitting(true);
    setActionError(null);

    try {
      if (isDemoMode) {
        demoStore.closeSession(session.id);
        setIsClosingOpen(false);
        onSessionClosed?.(session.id);
      } else {
        const res = await closeEmergencySession(session.id, closureReason);
        if (res.success) {
          setIsClosingOpen(false);
          onSessionClosed?.(session.id);
        } else {
          setActionError(res.error || 'Failed to terminate session');
        }
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Session termination failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Card
        data-testid="active-emergency-session-banner"
        className="relative overflow-hidden border-2 border-emergency-500/80 bg-emergency-950/20 shadow-lg shadow-emergency-950/10 backdrop-blur-sm"
      >
        {/* Glow Header */}
        <div className="bg-emergency-600/15 border-b border-emergency-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emergency-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emergency-500"></span>
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-emergency-500 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              Active Break-Glass Emergency Session
            </span>
            {isDemoMode && (
              <Badge variant="outline" className="text-2xs bg-warning-50 border-warning-200 text-warning-600">
                SYNTHETIC DEMO
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5 font-mono text-emergency-400 bg-emergency-950/60 px-2 py-0.5 rounded border border-emergency-500/20">
              <Clock className="h-3.5 w-3.5 text-emergency-500 animate-pulse" />
              <span data-testid="session-countdown-timer">{timeLeft || 'Calculating...'}</span>
            </div>
            {isExpiredLocal && (
              <Badge variant="destructive" className="text-2xs">
                WINDOW LAPSED
              </Badge>
            )}
          </div>
        </div>

        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {/* Target Patient */}
            <div className="flex items-start gap-2 bg-background/50 p-2.5 rounded-lg border border-border">
              <User className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <span className="text-muted-foreground block text-2xs">Emergency Patient:</span>
                <span className="font-semibold text-foreground">
                  {session.patients?.full_name ?? session.patient_id}
                </span>
              </div>
            </div>

            {/* Hospital Facility */}
            <div className="flex items-start gap-2 bg-background/50 p-2.5 rounded-lg border border-border">
              <Building2 className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <span className="text-muted-foreground block text-2xs">Authorized Hospital:</span>
                <span className="font-semibold text-foreground">
                  {session.hospitals?.name ?? 'Emergency Trauma Ward'}
                </span>
              </div>
            </div>

            {/* Clinical Reason */}
            <div className="flex items-start gap-2 bg-background/50 p-2.5 rounded-lg border border-border">
              <AlertTriangle className="h-4 w-4 text-emergency-500 mt-0.5 shrink-0" />
              <div className="truncate">
                <span className="text-muted-foreground block text-2xs">Clinical Indication:</span>
                <span className="font-medium text-foreground truncate block" title={session.reason}>
                  {session.reason}
                </span>
              </div>
            </div>
          </div>

          {/* Permitted Record Types Scope */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-2xs text-muted-foreground font-medium flex items-center gap-1 mr-1">
              <FileText className="h-3.5 w-3.5" />
              Permitted Scope:
            </span>
            {session.allowed_record_types && session.allowed_record_types.length > 0 ? (
              session.allowed_record_types.map((type: RecordType) => (
                <Badge
                  key={type}
                  variant="secondary"
                  className="text-2xs font-mono bg-muted/80 hover:bg-muted"
                >
                  {RECORD_TYPE_LABELS[type] ?? type}
                </Badge>
              ))
            ) : (
              <span className="text-2xs text-muted-foreground italic">All Emergency Diagnostic Records</span>
            )}
          </div>

          {/* Disclaimer & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/60">
            <p className="text-2xs text-muted-foreground leading-tight max-w-xl">
              Visual countdown is for convenience only. Authoritative access expiration and tamper-proof closure are
              enforced by PostgreSQL row locks and EVM audit outbox.
            </p>

            <div className="flex items-center gap-2 shrink-0">
              {onViewRecords && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs h-8"
                  onClick={() => onViewRecords(session)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  View Scoped Records
                </Button>
              )}

              {canClose && (
                <Button
                  data-testid="terminate-session-btn"
                  size="sm"
                  variant="destructive"
                  className="gap-1.5 text-xs h-8"
                  onClick={() => setIsClosingOpen(true)}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Terminate Session
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Manual Termination Dialog */}
      <Dialog open={isClosingOpen} onOpenChange={setIsClosingOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emergency-600">
              <XCircle className="h-5 w-5" />
              Terminate Emergency Session
            </DialogTitle>
            <DialogDescription className="text-xs">
              Closing this session immediately revokes break-glass record access and permanently stages an
              EmergencyAccessExpired audit event.
            </DialogDescription>
          </DialogHeader>

          {actionError && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
              {actionError}
            </div>
          )}

          <div className="space-y-2 py-2">
            <label className="text-xs font-medium text-foreground">
              Clinical Closure Justification:
            </label>
            <Textarea
              value={closureReason}
              onChange={(e) => setClosureReason(e.target.value)}
              placeholder="e.g. Patient stabilized; transferred to ICU"
              rows={3}
              className="text-xs resize-none"
              maxLength={300}
            />
            <span className="text-2xs text-muted-foreground">
              Required for supervisory compliance review.
            </span>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setIsClosingOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSubmitting || !closureReason.trim()}
              onClick={handleCloseSession}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Terminating...
                </>
              ) : (
                'Confirm Immediate Closure'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
