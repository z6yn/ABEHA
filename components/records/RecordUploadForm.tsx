'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Upload, FileText, X, Loader2, CheckCircle2 } from 'lucide-react'
import { medicalRecordSchema, type MedicalRecordFormValues } from '@/lib/validations/records'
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
import { FormField, FormGrid, FormSection } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'
import { RECORD_TYPES, RECORD_TYPE_LABELS, bytesToMB } from '@/lib/utils'
import type { UserRole } from '@/lib/types/database'

const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50 MB
const ACCEPTED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/dicom',
  'application/dicom',
]

interface Hospital {
  id: string
  name: string
  city: string
}

interface RecordUploadFormProps {
  patientId: string | null
  hospitals: Hospital[]
  uploaderRole: UserRole
}

export function RecordUploadForm({
  patientId,
  hospitals,
  uploaderRole,
}: RecordUploadFormProps) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState<
    'idle' | 'uploading' | 'done' | 'error'
  >('idle')
  const [serverError, setServerError] = useState<string | null>(null)
  const [uploadResult, setUploadResult] = useState<{
    cid: string
    isMock: boolean
  } | null>(null)

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
    reset,
  } = useForm<MedicalRecordFormValues>({
    resolver: zodResolver(medicalRecordSchema),
    defaultValues: {
      record_date: new Date().toISOString().split('T')[0],
      record_type: 'lab_report',
    },
  })

  const selectedType = watch('record_type')
  const selectedHospital = watch('hospital_id')

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setFileError(null)

    if (!file) return

    if (file.size > MAX_FILE_SIZE) {
      setFileError(`This file is too large. The maximum size is ${bytesToMB(MAX_FILE_SIZE)}.`)
      return
    }

    setSelectedFile(file)
  }

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    setFileError(null)
    if (!file) return
    if (file.size > MAX_FILE_SIZE) {
      setFileError(`This file is too large. The maximum size is ${bytesToMB(MAX_FILE_SIZE)}.`)
      return
    }
    setSelectedFile(file)
  }

  const removeFile = () => {
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const onSubmit = async (values: MedicalRecordFormValues) => {
    if (!patientId) {
      setServerError('Patient profile not found. Please complete your profile first.')
      return
    }

    setUploadProgress('uploading')
    setServerError(null)

    try {
      const formData = new FormData()

      // Append metadata
      formData.append('title', values.title)
      formData.append('record_type', values.record_type)
      formData.append('record_date', values.record_date)
      formData.append('patient_id', patientId)
      if (values.description) formData.append('description', values.description)
      if (values.hospital_id) formData.append('hospital_id', values.hospital_id)
      if (values.doctor_name) formData.append('doctor_name', values.doctor_name)
      if (values.tags) formData.append('tags', values.tags)

      // Append file if selected
      if (selectedFile) {
        formData.append('file', selectedFile)
      }

      const response = await fetch('/api/records', {
        method: 'POST',
        body: formData,
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error ?? 'Upload failed')
      }

      setUploadProgress('done')
      setUploadResult({
        cid: result.data.ipfs_cid,
        isMock: result.data.isMock,
      })

      setTimeout(() => {
        router.push('/patient/records')
        router.refresh()
      }, 2000)
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Upload failed')
      setUploadProgress('error')
    }
  }

  if (uploadProgress === 'done') {
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-50">
          <CheckCircle2 className="h-6 w-6 text-success-600" aria-hidden />
        </div>
        <div className="max-w-sm">
          <h3 className="text-base font-semibold text-foreground">Record saved</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {selectedFile
              ? 'The file was encrypted and stored. It is now listed in your medical records.'
              : 'The record details were saved. It is now listed in your medical records.'}
          </p>
          {uploadResult?.isMock && (
            <p className="mt-2 text-xs text-warning-700">
              Development storage mode: the file was stored with a synthetic reference, not on the public network.
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Taking you to your records…</p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {serverError && <Alert variant="error" title="The record could not be saved" message={serverError} />}

      <FormSection>
        <FormGrid>
          <FormField label="Title" error={errors.title?.message} required className="sm:col-span-2">
            <Input
              id="record-title"
              type="text"
              placeholder="e.g. Complete blood count report"
              {...register('title')}
            />
          </FormField>

          <FormField label="Record type" htmlFor="record_type" error={errors.record_type?.message} required>
            <Select
              value={selectedType}
              onValueChange={(v) => setValue('record_type', v as MedicalRecordFormValues['record_type'])}
            >
              <SelectTrigger id="record_type">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {RECORD_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {RECORD_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Record date" error={errors.record_date?.message} required>
            <Input id="record_date" type="date" {...register('record_date')} />
          </FormField>
        </FormGrid>

        <FormField label="Description" error={errors.description?.message}>
          <Textarea
            id="description"
            placeholder="What this record contains (optional)"
            {...register('description')}
          />
        </FormField>

        <FormGrid>
          <FormField label="Hospital" htmlFor="hospital_id" error={errors.hospital_id?.message}>
            <Select
              value={selectedHospital ?? ''}
              onValueChange={(v) => setValue('hospital_id', v)}
            >
              <SelectTrigger id="hospital_id">
                <SelectValue placeholder="Select hospital" />
              </SelectTrigger>
              <SelectContent>
                {hospitals.map((h) => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.name} — {h.city}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Doctor name" error={errors.doctor_name?.message}>
            <Input
              id="doctor_name"
              type="text"
              placeholder="Name of the treating doctor"
              {...register('doctor_name')}
            />
          </FormField>
        </FormGrid>

        <FormField
          label="Tags"
          error={errors.tags?.message}
          description="Separate tags with commas. Tags help you find the record later."
        >
          <Input
            id="tags"
            type="text"
            placeholder="cardiology, ECG, 2024"
            {...register('tags')}
          />
        </FormField>
      </FormSection>

      <FormSection
        title="Attach a file"
        description="Optional. The file is encrypted on the server before it is stored."
      >
        {!selectedFile ? (
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose a file to attach. PDF, JPEG, PNG or DICOM, up to 50 MB."
            className="relative flex cursor-pointer flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-muted/30 p-6 text-center transition-colors hover:border-primary hover:bg-brand-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-8"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
          >
            <div aria-hidden className="flex h-10 w-10 items-center justify-center rounded-md bg-card text-muted-foreground shadow-xs">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                <span className="text-primary">Choose a file</span> or drag it here
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                PDF, JPEG, PNG or DICOM · up to 50 MB
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(',')}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={handleFileSelect}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
            <FileText className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {selectedFile.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {bytesToMB(selectedFile.size)} · will be encrypted before storage
              </p>
            </div>
            <button
              type="button"
              onClick={removeFile}
              disabled={uploadProgress === 'uploading'}
              aria-label={`Remove ${selectedFile.name}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}

        {fileError && <p role="alert" className="text-xs font-medium text-destructive">{fileError}</p>}
      </FormSection>

      {uploadProgress === 'uploading' && (
        <div role="status" aria-live="polite" className="rounded-lg border border-border bg-muted/30 p-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-foreground">
              {selectedFile ? 'Encrypting and storing your file…' : 'Saving record…'}
            </span>
            <span className="text-xs text-muted-foreground">Please keep this page open</span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full w-1/3 animate-shimmer rounded-full bg-[linear-gradient(90deg,transparent,hsl(var(--primary)),transparent)] bg-[length:200%_100%]" style={{ width: '100%' }} />
          </div>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={uploadProgress === 'uploading'}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={uploadProgress === 'uploading'}>
          {uploadProgress === 'uploading' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Saving…
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden />
              Save record
            </>
          )}
        </Button>
      </div>
    </form>
  )
}
