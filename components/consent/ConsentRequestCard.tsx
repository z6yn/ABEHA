'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
    <Card className="border border-border/80 shadow-sm transition-all hover:border-primary/30">
      <CardHeader className="pb-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-foreground">
                  {request.requester?.full_name ?? 'Authorized Healthcare Provider'}
                </h4>
                <Badge variant="outline" className="text-xs font-normal">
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
                  <span className="flex items-center gap-1 font-medium text-foreground/80">
                    <Building2 className="h-3 w-3 text-primary" />
                    {request.requester.hospital_name}
                  </span>
                )}
                {request.requester?.specialization && (
                  <span>• {request.requester.specialization}</span>
                )}
                {request.requester?.email && (
                  <span className="text-muted-foreground/80">({request.requester.email})</span>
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
        <div className="rounded-md border border-border/60 bg-muted/30 p-3">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <FileText className="h-3.5 w-3.5 text-medical-600" />
            <span>Requested Record Scope</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-foreground">
              {request.medical_records?.title ?? 'Medical Record Access'}
            </div>
            {request.medical_records?.record_type && (
              <Badge variant="secondary" className="text-xs font-normal">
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
        <div className="flex items-center justify-between rounded-md border border-border/50 bg-background/50 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            {accessType === 'download' ? (
              <Download className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-primary" />
            )}
            <span className="font-medium text-foreground">Requested Access Scope:</span>
          </div>
          <Badge variant="outline" className="font-medium">
            {accessType === 'download' ? 'View & Download' : 'View Only'}
          </Badge>
        </div>

        {/* Clinical Reason / Purpose */}
        {displayReason && (
          <div>
            <span className="text-xs font-medium text-muted-foreground">Clinical Purpose & Justification:</span>
            <p className="mt-0.5 rounded border border-border/40 bg-background/50 p-2.5 text-xs text-foreground/90">
              {displayReason}
            </p>
          </div>
        )}

        {/* Timing and Expiry details */}
        <div className="grid grid-cols-1 gap-2 border-t border-border/50 pt-1 text-xs text-muted-foreground sm:grid-cols-2">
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
          <p className="text-xs text-muted-foreground italic">
            Responded on {formatDateTime(request.responded_at)}
          </p>
        )}

        {/* Action Controls for Pending Requests */}
        {showActions && isPending && !isExpired && (
          <div className="pt-2 border-t border-border/60">
            {!showRejectForm ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowRejectForm(true)}
                  disabled={isApproving || isRejecting}
                  className="text-destructive hover:bg-destructive/10"
                >
                  <X className="mr-1 h-3.5 w-3.5" />
                  Reject Request
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleApprove}
                  disabled={isApproving || isRejecting}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {isApproving ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {isApproving ? 'Approving...' : 'Approve Access'}
                </Button>
              </div>
            ) : (
              <div className="space-y-2 rounded-md border border-destructive/20 bg-destructive/5 p-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span>State reason for rejection (optional)</span>
                </div>
                <Input
                  type="text"
                  placeholder="E.g., Consultation cancelled, already provided physically"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="h-8 text-xs bg-background"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowRejectForm(false)}
                    disabled={isRejecting}
                    className="h-7 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleReject}
                    disabled={isRejecting}
                    className="h-7 text-xs"
                  >
                    {isRejecting ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <X className="mr-1 h-3 w-3" />
                    )}
                    Confirm Rejection
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
