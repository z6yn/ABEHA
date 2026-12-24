'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FormField } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'
import { Shield, Plus, Loader2 } from 'lucide-react'
import type { AccessType } from '@/lib/utils'

interface PatientOption {
  id: string
  full_name: string
  abha_id?: string | null
}

interface RecordOption {
  id: string
  title: string
  record_type: string
  patient_id: string
}

interface CreateConsentRequestModalProps {
  patients?: PatientOption[]
  records?: RecordOption[]
  defaultPatientId?: string
  defaultRecordId?: string
  onSuccess?: () => void
}

export function CreateConsentRequestModal({
  patients = [],
  records = [],
  defaultPatientId = '',
  defaultRecordId = '',
  onSuccess,
}: CreateConsentRequestModalProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [patientId, setPatientId] = useState(defaultPatientId)
  const [recordId, setRecordId] = useState(defaultRecordId)
  const [reason, setReason] = useState('')
  const [accessType, setAccessType] = useState<AccessType>('view')
  const [expiresInDays, setExpiresInDays] = useState(7)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Filter records by selected patient if available
  const availableRecords = patientId
    ? records.filter((r) => r.patient_id === patientId)
    : records

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!patientId) {
      setError('Please select or specify a patient')
      return
    }
    if (!recordId) {
      setError('Please select or specify a medical record')
      return
    }
    if (!reason.trim()) {
      setError('Please specify the clinical purpose for accessing this record')
      return
    }

    setIsLoading(true)

    try {
      const response = await fetch('/api/consent/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: patientId,
          record_id: recordId,
          reason: reason.trim(),
          access_type: accessType,
          expires_in_days: expiresInDays,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit consent request')
      }

      setOpen(false)
      setReason('')
      if (onSuccess) {
        onSuccess()
      } else {
        router.refresh()
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden />
          <span>New consent request</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" aria-hidden />
            Request access to a record
          </DialogTitle>
          <DialogDescription>
            The patient sees who is asking, which record, and your reason — then approves or rejects.
          </DialogDescription>
        </DialogHeader>

        {error && <Alert variant="error" title="The request was not sent" message={error} />}

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Patient Selection */}
          <FormField label="Patient" htmlFor={patients.length > 0 ? 'patient-select' : 'patient-id'} required>
            {patients.length > 0 ? (
              <Select value={patientId} onValueChange={(val) => { setPatientId(val); setRecordId('') }}>
                <SelectTrigger id="patient-select">
                  <SelectValue placeholder="Select patient" />
                </SelectTrigger>
                <SelectContent>
                  {patients.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name} {p.abha_id ? `(${p.abha_id})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id="patient-id"
                placeholder="Patient ID"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              />
            )}
          </FormField>

          {/* Medical Record Selection */}
          <FormField label="Record" htmlFor={availableRecords.length > 0 ? 'record-select' : 'record-id'} required>
            {availableRecords.length > 0 ? (
              <Select value={recordId} onValueChange={setRecordId}>
                <SelectTrigger id="record-select">
                  <SelectValue placeholder="Select medical record" />
                </SelectTrigger>
                <SelectContent>
                  {availableRecords.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id="record-id"
                placeholder="Record ID"
                value={recordId}
                onChange={(e) => setRecordId(e.target.value)}
              />
            )}
          </FormField>

          {/* Clinical Reason */}
          <FormField
            label="Clinical reason"
            required
            description="Shown to the patient exactly as written."
          >
            <Textarea
              id="request-reason"
              placeholder="e.g. Second-opinion review of earlier ECG reports"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
            />
          </FormField>

          {/* Access Type & Duration */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Access level" htmlFor="access-type">
              <Select value={accessType} onValueChange={(v) => setAccessType(v as AccessType)}>
                <SelectTrigger id="access-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="view">View only</SelectItem>
                  <SelectItem value="download">View and download</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Access lasts for" htmlFor="duration">
              <Select
                value={expiresInDays.toString()}
                onValueChange={(v) => setExpiresInDays(parseInt(v, 10))}
              >
                <SelectTrigger id="duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">24 hours</SelectItem>
                  <SelectItem value="3">3 days</SelectItem>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="14">14 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>

          <DialogFooter className="pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {isLoading ? 'Sending…' : 'Send request'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
