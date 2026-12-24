'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ShieldAlert,
  AlertTriangle,
  Clock,
  Building2,
  User,
  CheckSquare,
  Square,
  Lock,
  Loader2,
  Info,
} from 'lucide-react';
import { RECORD_TYPES, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils';
import { initiateEmergencyAccessSchema } from '@/lib/validations/emergency';
import { requestEmergencyAccess } from '@/services/emergency/client-api';
import { demoStore } from '@/services/emergency/demo-data';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface BreakGlassPatientOption {
  id: string;
  full_name: string;
  abha_id?: string | null;
  blood_type?: string | null;
}

export interface BreakGlassHospitalOption {
  id: string;
  name: string;
  city?: string | null;
}

interface BreakGlassRequestFormProps {
  patients: BreakGlassPatientOption[];
  hospitals: BreakGlassHospitalOption[];
  currentUserId: string;
  currentUserRole: string;
  userHospitalId?: string | null;
  isFeatureGated?: boolean;
  isDemoMode?: boolean;
  onSuccess?: (data: unknown) => void;
  onCancel?: () => void;
}

export function BreakGlassRequestForm({
  patients,
  hospitals,
  currentUserId,
  currentUserRole: _currentUserRole,
  userHospitalId,
  isFeatureGated = false,
  isDemoMode = false,
  onSuccess,
  onCancel,
}: BreakGlassRequestFormProps) {
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? '');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>(
    userHospitalId || (hospitals[0]?.id ?? '')
  );
  const [reason, setReason] = useState<string>('');
  const [durationHours, setDurationHours] = useState<number>(4);
  const [selectedRecordTypes, setSelectedRecordTypes] = useState<RecordType[]>([
    'discharge_summary',
    'lab_report',
    'radiology',
  ]);

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggleRecordType = (type: RecordType) => {
    setSelectedRecordTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const handleSelectAllRecordTypes = () => {
    setSelectedRecordTypes([...RECORD_TYPES]);
  };

  const handleClearRecordTypes = () => {
    setSelectedRecordTypes([]);
  };

  // Pre-validate form
  const validateForm = (): boolean => {
    const parseResult = initiateEmergencyAccessSchema.safeParse({
      patient_id: selectedPatientId,
      hospital_id: selectedHospitalId,
      reason,
      duration_hours: durationHours,
      allowed_record_types: selectedRecordTypes,
    });

    if (!parseResult.success) {
      const fieldErrors: Record<string, string> = {};
      parseResult.error.issues.forEach((err) => {
        const field = err.path[0]?.toString() || 'form';
        fieldErrors[field] = err.message;
      });
      setValidationErrors(fieldErrors);
      return false;
    }

    setValidationErrors({});
    return true;
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (validateForm()) {
      setIsConfirmOpen(true);
    }
  };

  const handleExecuteRequest = async () => {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (isDemoMode) {
        const newSession = demoStore.createRequest({
          patient_id: selectedPatientId,
          hospital_id: selectedHospitalId,
          reason: reason.trim(),
          allowed_record_types: selectedRecordTypes,
          duration_hours: durationHours,
          requester_id: currentUserId,
        });

        setIsConfirmOpen(false);
        onSuccess?.(newSession);
        return;
      }

      const res = await requestEmergencyAccess({
        patient_id: selectedPatientId,
        hospital_id: selectedHospitalId,
        reason: reason.trim(),
        duration_hours: durationHours,
        allowed_record_types: selectedRecordTypes,
      });

      if (res.success) {
        setIsConfirmOpen(false);
        onSuccess?.(res.data);
      } else {
        setSubmitError(res.error || 'Failed to submit break-glass request');
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed due to an unexpected error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedPatient = patients.find((p) => p.id === selectedPatientId);
  const selectedHospital = hospitals.find((h) => h.id === selectedHospitalId);

  return (
    <>
      <Card data-testid="break-glass-request-card" className="border-border shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-emergency-600">
              <ShieldAlert className="h-5 w-5" />
              Break-Glass Access Request
            </CardTitle>
            {isDemoMode ? (
              <Badge variant="outline" className="text-2xs bg-warning-50 border-warning-200 text-warning-600">
                SYNTHETIC DEMO
              </Badge>
            ) : isFeatureGated ? (
              <Badge variant="secondary" className="text-2xs font-mono">
                WORKFLOW GATED
              </Badge>
            ) : (
              <Badge variant="emergency" className="text-2xs">
                PENDING SUPERVISOR REVIEW
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs">
            Initiate clinical emergency override when explicit patient consent cannot be obtained.
            Submissions are queued in a <strong className="text-foreground">pending</strong> state requiring two-person supervisory approval.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleOpenConfirm}>
          <CardContent className="space-y-4">
            {/* Feature Gate Inactive Notice */}
            {isFeatureGated && !isDemoMode && (
              <div
                data-testid="emergency-workflow-unavailable-banner"
                className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-xs text-warning-600 space-y-1"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Emergency Workflow Unavailable
                </div>
                <p className="text-2xs leading-relaxed text-muted-foreground">
                  The backend emergency access workflow is currently inactive pending PostgreSQL migration 004 application.
                  Submissions are disabled to guarantee fail-closed security.
                </p>
              </div>
            )}

            {/* Error Banner */}
            {submitError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Target Patient and Hospital Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  Target Patient:
                </label>
                <Select
                  value={selectedPatientId}
                  onValueChange={setSelectedPatientId}
                  disabled={isFeatureGated && !isDemoMode}
                >
                  <SelectTrigger data-testid="patient-select-trigger" className="text-xs">
                    <SelectValue placeholder="Select emergency patient" />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map((pat) => (
                      <SelectItem key={pat.id} value={pat.id} className="text-xs">
                        {pat.full_name} {pat.blood_type ? `(${pat.blood_type})` : ''} {pat.abha_id ? `· ${pat.abha_id}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {validationErrors.patient_id && (
                  <span className="text-2xs text-destructive mt-1 block">{validationErrors.patient_id}</span>
                )}
              </div>

              <div>
                <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Emergency Hospital Facility:
                </label>
                <Select
                  value={selectedHospitalId}
                  onValueChange={setSelectedHospitalId}
                  disabled={(isFeatureGated && !isDemoMode) || (Boolean(userHospitalId) && !isDemoMode)}
                >
                  <SelectTrigger data-testid="hospital-select-trigger" className="text-xs">
                    <SelectValue placeholder="Select emergency hospital" />
                  </SelectTrigger>
                  <SelectContent>
                    {hospitals.map((hosp) => (
                      <SelectItem key={hosp.id} value={hosp.id} className="text-xs">
                        {hosp.name} {hosp.city ? `(${hosp.city})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {validationErrors.hospital_id && (
                  <span className="text-2xs text-destructive mt-1 block">{validationErrors.hospital_id}</span>
                )}
              </div>
            </div>

            {/* Requested Duration */}
            <div>
              <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                Requested Access Duration (Bounded Window):
              </label>
              <Select
                value={durationHours.toString()}
                onValueChange={(val) => setDurationHours(parseInt(val, 10))}
                disabled={isFeatureGated && !isDemoMode}
              >
                <SelectTrigger data-testid="duration-select-trigger" className="text-xs max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1" className="text-xs">1 Hour (Immediate Trauma Triage)</SelectItem>
                  <SelectItem value="2" className="text-xs">2 Hours (Emergency Stabilization)</SelectItem>
                  <SelectItem value="4" className="text-xs">4 Hours (Standard Institutional Limit)</SelectItem>
                  <SelectItem value="8" className="text-xs">8 Hours (Prolonged Surgical Intervention)</SelectItem>
                  <SelectItem value="12" className="text-xs">12 Hours (Multi-specialty ICU Intake)</SelectItem>
                  <SelectItem value="24" className="text-xs">24 Hours (Maximum Statutory Limit)</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-2xs text-muted-foreground mt-1 block">
                Access automatically terminates upon expiration. Requires renewed authorization if care continues.
              </span>
            </div>

            {/* Permitted Medical Record Types Selection (Nonempty mandatory) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  Permitted Medical Record Types Scope:
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllRecordTypes}
                    disabled={isFeatureGated && !isDemoMode}
                    className="text-2xs text-brand-600 hover:underline disabled:opacity-50"
                  >
                    Select All
                  </button>
                  <span className="text-muted-foreground text-xs">·</span>
                  <button
                    type="button"
                    onClick={handleClearRecordTypes}
                    disabled={isFeatureGated && !isDemoMode}
                    className="text-2xs text-muted-foreground hover:underline disabled:opacity-50"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div
                data-testid="record-types-grid"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2 border border-border rounded-lg p-2.5 bg-muted/20"
              >
                {RECORD_TYPES.map((type) => {
                  const isChecked = selectedRecordTypes.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      disabled={isFeatureGated && !isDemoMode}
                      onClick={() => toggleRecordType(type)}
                      className={`flex items-center gap-2 text-xs p-2 rounded border text-left transition-colors ${
                        isChecked
                          ? 'border-brand-500/50 bg-brand-500/10 text-foreground font-medium'
                          : 'border-border bg-background text-muted-foreground hover:border-muted-foreground/30'
                      } ${isFeatureGated && !isDemoMode ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {isChecked ? (
                        <CheckSquare className="h-4 w-4 text-brand-600 shrink-0" />
                      ) : (
                        <Square className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                      <span className="truncate">{RECORD_TYPE_LABELS[type]}</span>
                    </button>
                  );
                })}
              </div>
              {validationErrors.allowed_record_types && (
                <span className="text-2xs text-destructive block">{validationErrors.allowed_record_types}</span>
              )}
            </div>

            {/* Mandatory Clinical Justification */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-emergency-500" />
                  Clinical Justification &amp; Trauma Indication:
                </label>
                <span
                  data-testid="char-count"
                  className={`text-2xs font-mono ${
                    reason.trim().length < 20
                      ? 'text-destructive font-medium'
                      : reason.trim().length > 500
                      ? 'text-destructive'
                      : 'text-muted-foreground'
                  }`}
                >
                  {reason.trim().length} / 500 (min 20)
                </span>
              </div>

              <Textarea
                data-testid="clinical-justification-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Document detailed trauma indication, unconscious state, Glasgow Coma Scale, or critical clinical necessity requiring emergency record disclosure..."
                rows={3}
                disabled={isFeatureGated && !isDemoMode}
                className="text-xs resize-none"
                maxLength={500}
              />
              {validationErrors.reason && (
                <span className="text-2xs text-destructive block">{validationErrors.reason}</span>
              )}
              <span className="text-2xs text-muted-foreground flex items-center gap-1">
                <Info className="h-3 w-3 shrink-0" />
                This clinical rationale will be hashed and permanently committed to the blockchain audit trail upon supervisory authorization.
              </span>
            </div>

            {/* Legal Notice */}
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-2xs text-muted-foreground leading-relaxed space-y-1">
              <strong className="text-foreground block">Two-Person Supervisory Authorization Notice:</strong>
              Submitting this request does NOT grant immediate record access. An independent supervisory practitioner
              or ER director from the target facility must review and approve this justification. The requesting
              clinician cannot approve their own request.
            </div>
          </CardContent>

          <CardFooter className="flex items-center justify-between border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={onCancel}
            >
              Cancel
            </Button>

            <Button
              data-testid="submit-break-glass-btn"
              type="submit"
              variant="destructive"
              size="sm"
              className="gap-2"
              disabled={
                (isFeatureGated && !isDemoMode) ||
                isSubmitting ||
                reason.trim().length < 20 ||
                selectedRecordTypes.length === 0
              }
            >
              <ShieldAlert className="h-4 w-4" />
              Submit Break-Glass Request
            </Button>
          </CardFooter>
        </form>
      </Card>

      {/* Confirmation Dialog */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emergency-600">
              <ShieldAlert className="h-5 w-5" />
              Confirm Break-Glass Request
            </DialogTitle>
            <DialogDescription className="text-xs">
              Please verify the emergency request parameters. Once submitted, this request will be sent to the supervisory approval queue.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 text-xs py-2 bg-muted/30 p-3 rounded-lg border border-border">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Patient:</span>
              <span className="font-semibold text-foreground">{selectedPatient?.full_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Facility:</span>
              <span className="font-semibold text-foreground">{selectedHospital?.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Duration:</span>
              <span className="font-mono text-foreground">{durationHours} Hours</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Record Scope:</span>
              <span className="font-mono text-foreground">{selectedRecordTypes.length} Categories</span>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setIsConfirmOpen(false)}
            >
              Back to Edit
            </Button>
            <Button
              data-testid="confirm-break-glass-submit-btn"
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSubmitting}
              onClick={handleExecuteRequest}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                'Confirm & Submit'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
