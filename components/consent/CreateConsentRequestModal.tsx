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
        <Button size="sm" className="flex items-center gap-1.5">
          <Plus className="h-4 w-4" />
          <span>New Consent Request</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Request Record Access</DialogTitle>
              <DialogDescription>
                Initiate a formal consent request to access a patient&apos;s encrypted records.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {error && <Alert variant="error" message={error} />}

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Patient Selection */}
          <FormField label="Patient" required>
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
                placeholder="Enter Patient UUID"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              />
            )}
          </FormField>

          {/* Medical Record Selection */}
          <FormField label="Medical Record Target" required>
            {availableRecords.length > 0 ? (
              <Select value={recordId} onValueChange={setRecordId}>
                <SelectTrigger id="record-select">
                  <SelectValue placeholder="Select medical record" />
                </SelectTrigger>
                <SelectContent>
                  {availableRecords.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.title} ({r.record_type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id="record-id"
                placeholder="Enter Medical Record UUID"
                value={recordId}
                onChange={(e) => setRecordId(e.target.value)}
              />
            )}
          </FormField>

          {/* Clinical Reason */}
          <FormField
            label="Clinical Purpose & Justification"
            required
            description="Detail the clinical justification for requesting access to this medical record"
          >
            <Textarea
              id="request-reason"
              placeholder="E.g., Second opinion consultation for cardiology symptoms, reviewing prior ECG reports..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
            />
          </FormField>

          {/* Access Type & Duration */}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Access Scope">
              <Select value={accessType} onValueChange={(v) => setAccessType(v as AccessType)}>
                <SelectTrigger id="access-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="view">View Only</SelectItem>
                  <SelectItem value="download">View & Download</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Expiration Window">
              <Select
                value={expiresInDays.toString()}
                onValueChange={(v) => setExpiresInDays(parseInt(v, 10))}
              >
                <SelectTrigger id="duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">24 Hours</SelectItem>
                  <SelectItem value="3">3 Days</SelectItem>
                  <SelectItem value="7">7 Days</SelectItem>
                  <SelectItem value="14">14 Days</SelectItem>
                  <SelectItem value="30">30 Days</SelectItem>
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
              {isLoading && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {isLoading ? 'Submitting...' : 'Send Request'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
