'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog'
import {
  Shield,
  FileText,
  Clock,
  Check,
  X,
  Loader2,
  Calendar,
  AlertCircle,
  Building2,
  Eye,
  Download,
} from 'lucide-react'
import {
  formatDate,
  formatDateTime,
  RECORD_TYPE_LABELS,
  CONSENT_STATUS_LABELS,
  type RecordType,
  type ConsentStatusType,
} from '@/lib/utils'

export interface EnrichedConsentRequest {
  id: string
  record_id: string
  requester_id: string
  patient_id: string
  reason: string | null
  status: ConsentStatusType
  expires_at: string | null
  responded_at: string | null
  created_at: string
  updated_at: string
  access_type?: 'view' | 'download'
  medical_records?: {
    id: string
    title: string
    record_type: RecordType
    record_date: string
    doctor_name?: string | null
  } | null
  patients?: {
    id: string
    full_name: string
    abha_id?: string | null
  } | null
  requester?: {
    user_id: string
    full_name: string
    email: string
    role: string
    hospital_name?: string | null
    specialization?: string | null
  } | null
}

interface ConsentRequestCardProps {
  request: EnrichedConsentRequest
  onApprove?: (id: string) => Promise<void>
  onReject?: (id: string, reason?: string) => Promise<void>
  showActions?: boolean
}

export function ConsentRequestCard({
  request,
  onApprove,
  onReject,
  showActions = true,
}: ConsentRequestCardProps) {
  const [isApproving, setIsApproving] = useState(false)
  const [isRejecting, setIsRejecting] = useState(false)
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [confirmApprove, setConfirmApprove] = useState(false)

  const isPending = request.status === 'pending'
  const isExpired = request.expires_at && new Date(request.expires_at) < new Date()

  // Extract access type and clean description if encoded in reason
  const rawReason = request.reason ?? ''
  const isDownload =
    request.access_type === 'download' || rawReason.includes('[Access: DOWNLOAD]')
  const accessType: 'view' | 'download' = isDownload ? 'download' : 'view'
  const displayReason = rawReason.replace(/^\[Access:\s*(VIEW|DOWNLOAD)\]\s*/i, '').trim()

  const handleApprove = async () => {
    if (!onApprove) return
    setIsApproving(true)
    try {
      await onApprove(request.id)
    } finally {
      setIsApproving(false)
      setConfirmApprove(false)
    }
  }

  const handleReject = async () => {
    if (!onReject) return
    setIsRejecting(true)
    try {
      await onReject(request.id, rejectReason)
      setShowRejectForm(false)
    } finally {
      setIsRejecting(false)
    }
  }

  // Determine badge variant
  const getBadgeVariant = (status: ConsentStatusType) => {
    switch (status) {
      case 'approved':
        return 'success'
      case 'rejected':
        return 'destructive'
      case 'pending':
        return 'warning'
      default:
        return 'secondary'
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-600">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h4 className="text-sm font-semibold text-foreground">
                  {request.requester?.full_name ?? 'Authorized Healthcare Provider'}
                </h4>
                <Badge variant="outline">
                  {request.requester?.role === 'doctor'
                    ? 'Doctor'
                    : request.requester?.role === 'hospital_staff'
                    ? 'Hospital Staff'
                    : 'Provider'}
                </Badge>
              </div>

              {/* Requesting hospital & doctor metadata */}
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {request.requester?.hospital_name && (
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Building2 className="h-3 w-3" aria-hidden />
                    {request.requester.hospital_name}
                  </span>
                )}
                {request.requester?.specialization && (
                  <span>· {request.requester.specialization}</span>
                )}
                {request.requester?.email && (
                  <span className="break-all">{request.requester.email}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={getBadgeVariant(request.status)}>
              {isPending && isExpired ? 'Expired' : CONSENT_STATUS_LABELS[request.status]}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        {/* Record Scope Information */}
        <div className="rounded-md border border-border bg-muted/40 p-3">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            <span>Record requested</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-foreground">
              {request.medical_records?.title ?? 'Medical Record Access'}
            </div>
            {request.medical_records?.record_type && (
              <Badge variant="outline">
                {RECORD_TYPE_LABELS[request.medical_records.record_type] ?? request.medical_records.record_type}
              </Badge>
            )}
          </div>
          {request.medical_records?.record_date && (
            <p className="mt-1 text-xs text-muted-foreground">
              Dated: {formatDate(request.medical_records.record_date)}
            </p>
          )}
        </div>

        {/* Access Type Scope */}
        <div className="flex items-center justify-between gap-2 text-[13px]">
          <div className="flex items-center gap-2 text-muted-foreground">
            {accessType === 'download' ? (
              <Download className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden />
            )}
            <span>Access level</span>
          </div>
          <Badge variant={accessType === 'download' ? 'info' : 'neutral'}>
            {accessType === 'download' ? 'View and download' : 'View only'}
          </Badge>
        </div>

        {/* Clinical Reason / Purpose */}
        {displayReason && (
          <div>
            <span className="text-xs font-medium text-muted-foreground">Reason given by the requester</span>
            <p className="mt-1 border-l-2 border-border-strong pl-3 text-[13px] leading-relaxed text-foreground">
              {displayReason}
            </p>
          </div>
        )}

        {/* Timing and Expiry details */}
        <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 text-xs text-muted-foreground sm:grid-cols-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            <span>Requested: {formatDateTime(request.created_at)}</span>
          </div>
          {request.expires_at && (
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-warning-600" />
              <span>
                {isExpired
                  ? `Expired on: ${formatDate(request.expires_at)}`
                  : `Valid until: ${formatDate(request.expires_at)}`}
              </span>
            </div>
          )}
        </div>

        {/* Decision details for resolved requests */}
        {request.responded_at && request.status !== 'pending' && (
          <p className="text-xs text-muted-foreground">
            Responded on {formatDateTime(request.responded_at)}
          </p>
        )}

        {/* Action Controls for Pending Requests */}
        {showActions && isPending && !isExpired && (
          <div className="border-t border-border pt-3">
            {!showRejectForm ? (
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowRejectForm(true)}
                  disabled={isApproving || isRejecting}
                  >
                  <X aria-hidden />
                  Reject
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setConfirmApprove(true)}
                  disabled={isApproving || isRejecting}
                >
                  {isApproving ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                  {isApproving ? 'Approving…' : 'Approve access'}
                </Button>
              </div>
            ) : (
              <div className="space-y-2 rounded-md border border-emergency-200 bg-emergency-50 p-3">
                <label htmlFor={`reject-reason-${request.id}`} className="flex items-center gap-1.5 text-xs font-medium text-emergency-700">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden />
                  <span>Reason for rejecting (optional)</span>
                </label>
                <Input
                  id={`reject-reason-${request.id}`}
                  type="text"
                  placeholder="e.g. Consultation cancelled"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowRejectForm(false)}
                    disabled={isRejecting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleReject}
                    disabled={isRejecting}
                  >
                    {isRejecting ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />}
                    Reject request
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
      <ConfirmationDialog
        open={confirmApprove}
        onOpenChange={setConfirmApprove}
        title="Approve access to this record?"
        description={`${request.requester?.full_name ?? 'The requester'} will be able to ${accessType === 'download' ? 'view and download' : 'view'} “${request.medical_records?.title ?? 'this record'}”${request.expires_at ? ` until ${formatDate(request.expires_at)}` : ''}. Each time they open it, the access is logged.`}
        confirmText="Approve access"
        isLoading={isApproving}
        onConfirm={handleApprove}
      />
    </Card>
  )
}
