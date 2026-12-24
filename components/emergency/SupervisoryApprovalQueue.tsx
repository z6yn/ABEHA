'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  ShieldAlert,
  Clock,
  User,
  Building2,
  AlertTriangle,
  CheckCircle,
  FileText,
  Loader2,
  Lock,
  Info,
} from 'lucide-react';
import { RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils';
import { type EmergencySessionDTO, approveEmergencyAccess } from '@/services/emergency/client-api';
import { demoStore } from '@/services/emergency/demo-data';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface SupervisoryApprovalQueueProps {
  pendingRequests: EmergencySessionDTO[];
  currentUserId: string;
  currentUserRole: string;
  userHospitalId?: string | null;
  isFeatureGated?: boolean;
  isDemoMode?: boolean;
  onRequestApproved?: (updatedSession: unknown) => void;
}

export function SupervisoryApprovalQueue({
  pendingRequests,
  currentUserId,
  currentUserRole,
  userHospitalId,
  isFeatureGated = false,
  isDemoMode = false,
  onRequestApproved,
}: SupervisoryApprovalQueueProps) {
  const [selectedRequest, setSelectedRequest] = useState<EmergencySessionDTO | null>(null);
  const [approvalReason, setApprovalReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSupervisorRole = ['doctor', 'hospital_staff', 'admin'].includes(currentUserRole);

  const handleOpenApproval = (req: EmergencySessionDTO) => {
    setSelectedRequest(req);
    setApprovalReason('Level-1 ER supervisory verification confirmed. Severe trauma indication verified.');
    setErrorMsg(null);
  };

  const handleExecuteApproval = async () => {
    if (!selectedRequest) return;
    if (approvalReason.trim().length < 10) {
      setErrorMsg('Approval rationale must be at least 10 characters.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      if (isDemoMode) {
        const approved = demoStore.approveRequest(selectedRequest.id, currentUserId);
        setSelectedRequest(null);
        onRequestApproved?.(approved);
        return;
      }

      const res = await approveEmergencyAccess(selectedRequest.id, approvalReason.trim());
      if (res.success) {
        setSelectedRequest(null);
        onRequestApproved?.(res.data);
      } else {
        setErrorMsg(res.error || 'Failed to authorize emergency request');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed unexpectedly');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (pendingRequests.length === 0) {
    return (
      <Card data-testid="empty-approval-queue" className="border-border">
        <CardContent className="py-8 text-center space-y-2">
          <CheckCircle className="h-8 w-8 text-success-600 mx-auto" />
          <h4 className="text-sm font-semibold text-foreground">No Pending Emergency Approvals</h4>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            All break-glass requests have been processed. New intake requests will appear here for two-person authorization.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div data-testid="supervisory-approval-queue" className="space-y-4">
        <div className="rounded-lg border border-border/70 bg-muted/40 p-3 text-xs text-muted-foreground flex items-center gap-2.5">
          <Info className="h-4 w-4 text-warning-600 shrink-0" />
          <span>
            <strong>Supervisory Notice:</strong> Pending emergency access requests require explicit second-person evaluation. Requests do not automatically activate or expire while pending.
          </span>
        </div>
        {pendingRequests.map((req) => {
          const isSelfRequest = req.requester_id === currentUserId;
          const isFacilityMismatch =
            userHospitalId && req.hospital_id && userHospitalId !== req.hospital_id && currentUserRole !== 'admin';
          const canApprove = isSupervisorRole && !isSelfRequest && !isFacilityMismatch && (!isFeatureGated || isDemoMode);

          return (
            <Card key={req.id} className="border-border/80 hover:border-emergency-500/40 transition-colors">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-warning-200 bg-warning-50 text-warning-600 text-2xs">
                      PENDING AUTHORIZATION
                    </Badge>
                    <span className="text-xs font-mono text-muted-foreground">
                      ID: {req.id.slice(0, 13)}...
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Requested: {new Date(req.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>

                <CardTitle className="text-sm font-semibold mt-2 flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  Target: {req.patients?.full_name ?? req.patient_id}
                </CardTitle>
                <CardDescription className="text-xs flex items-center gap-1.5 mt-0.5">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Hospital: {req.hospitals?.name ?? 'Emergency Ward'}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 text-xs pt-0">
                {/* Justification Quote */}
                <div className="rounded-lg bg-muted/40 p-3 border border-border space-y-1">
                  <span className="text-2xs font-semibold text-foreground flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-warning-600" />
                    Documented Clinical Justification:
                  </span>
                  <p className="text-muted-foreground leading-relaxed italic">
                    &ldquo;{req.reason}&rdquo;
                  </p>
                </div>

                {/* Requested Scope Badges */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-2xs text-muted-foreground font-medium flex items-center gap-1 mr-1">
                    <FileText className="h-3.5 w-3.5" />
                    Requested Scope:
                  </span>
                  {req.allowed_record_types && req.allowed_record_types.length > 0 ? (
                    req.allowed_record_types.map((type: RecordType) => (
                      <Badge key={type} variant="secondary" className="text-2xs font-mono">
                        {RECORD_TYPE_LABELS[type] ?? type}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-2xs text-muted-foreground italic">Full Diagnostic Scope</span>
                  )}
                </div>

                {/* Action Row & Restriction Badges */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                  <div className="text-2xs text-muted-foreground">
                    {isSelfRequest ? (
                      <span className="text-warning-600 font-medium flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5" />
                        Self-approval prohibited (Two-person authorization rule).
                      </span>
                    ) : isFacilityMismatch ? (
                      <span className="text-destructive font-medium flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5" />
                        Supervisor facility does not match target facility.
                      </span>
                    ) : !isSupervisorRole ? (
                      <span className="text-muted-foreground">
                        Requires authorized clinical supervisor or administrator.
                      </span>
                    ) : isFeatureGated && !isDemoMode ? (
                      <span className="text-warning-600">
                        Workflow gated pending database migration 004.
                      </span>
                    ) : (
                      <span className="text-success-600 font-medium flex items-center gap-1">
                        <CheckCircle className="h-3.5 w-3.5" />
                        Eligible for supervisory authorization.
                      </span>
                    )}
                  </div>

                  <Button
                    data-testid={`approve-req-btn-${req.id}`}
                    size="sm"
                    variant="emergency"
                    disabled={!canApprove}
                    onClick={() => handleOpenApproval(req)}
                    className="gap-1.5 text-xs h-8"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Authorize Break-Glass
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Supervisory Authorization Dialog */}
      <Dialog open={Boolean(selectedRequest)} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emergency-600">
              <ShieldAlert className="h-5 w-5" />
              Two-Person Supervisory Authorization
            </DialogTitle>
            <DialogDescription className="text-xs">
              Confirm level-1 clinical trauma indication and grant temporary break-glass access.
              An on-chain EmergencyAccessGranted event and patient notification will be generated.
            </DialogDescription>
          </DialogHeader>

          {errorMsg && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <div className="space-y-3 py-2 text-xs">
            <div className="bg-muted/30 p-2.5 rounded-lg border border-border space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Patient:</span>
                <span className="font-semibold text-foreground">
                  {selectedRequest?.patients?.full_name ?? selectedRequest?.patient_id}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Facility:</span>
                <span className="font-semibold text-foreground">{selectedRequest?.hospitals?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Session Window:</span>
                <span className="font-mono text-foreground">4 Hours (Bounded Expiry)</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                Supervisory Approval Rationale (min 10 characters):
              </label>
              <Textarea
                data-testid="approval-rationale-input"
                value={approvalReason}
                onChange={(e) => setApprovalReason(e.target.value)}
                placeholder="Document clinical verification for two-person authorization..."
                rows={3}
                className="text-xs resize-none"
                maxLength={500}
              />
              <span className="text-2xs text-muted-foreground">
                Recorded permanently in PostgreSQL and hashed on the blockchain audit ledger.
              </span>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setSelectedRequest(null)}
            >
              Cancel
            </Button>
            <Button
              data-testid="confirm-supervisory-approval-btn"
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSubmitting || approvalReason.trim().length < 10}
              onClick={handleExecuteApproval}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Authorizing...
                </>
              ) : (
                'Confirm Supervisory Approval'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
