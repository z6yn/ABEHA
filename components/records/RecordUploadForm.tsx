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
      setFileError(`File too large. Maximum size is ${bytesToMB(MAX_FILE_SIZE)} MB.`)
      return
    }

    setSelectedFile(file)
  }

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) {
      setSelectedFile(file)
    }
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
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-50">
          <CheckCircle2 className="h-8 w-8 text-success-600" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">Record uploaded successfully</h3>
          {uploadResult && (
            <div className="mt-2">
              <p className="text-xs text-muted-foreground">IPFS CID:</p>
              <p className="font-mono text-xs text-foreground">{uploadResult.cid}</p>
              {uploadResult.isMock && (
                <p className="mt-1 text-xs text-warning-600">
                  (Mock CID — configure Pinata for real IPFS upload)
                </p>
              )}
            </div>
          )}
          <p className="mt-2 text-sm text-muted-foreground">Redirecting to records...</p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {serverError && <Alert variant="error" message={serverError} />}

      <FormSection title="Record Details">
        <FormGrid>
          <FormField label="Title" error={errors.title?.message} required className="sm:col-span-2">
            <Input
              id="record-title"
              type="text"
              placeholder="e.g. CBC Report - Apollo Hospital"
              {...register('title')}
            />
          </FormField>

          <FormField label="Record Type" error={errors.record_type?.message} required>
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

          <FormField label="Record Date" error={errors.record_date?.message} required>
            <Input id="record_date" type="date" {...register('record_date')} />
          </FormField>
        </FormGrid>

        <FormField label="Description" error={errors.description?.message}>
          <Textarea
            id="description"
            placeholder="Brief description of the record..."
            {...register('description')}
          />
        </FormField>

        <FormGrid>
          <FormField label="Hospital" error={errors.hospital_id?.message}>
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

          <FormField label="Doctor Name" error={errors.doctor_name?.message}>
            <Input
              id="doctor_name"
              type="text"
              placeholder="Dr. Priya Sharma"
              {...register('doctor_name')}
            />
          </FormField>
        </FormGrid>

        <FormField
          label="Tags"
          error={errors.tags?.message}
          description="Comma-separated tags (e.g. cardiology, 2024, ECG)"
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
        title="Medical File"
        description="Optional — file will be AES-256 encrypted before upload to IPFS"
      >
        {!selectedFile ? (
          <div
            className="relative flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Upload className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Drop file here or click to upload
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, JPEG, PNG, DICOM · Max 50 MB
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(',')}
              className="sr-only"
              onChange={handleFileSelect}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
            <FileText className="h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {selectedFile.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {bytesToMB(selectedFile.size)} MB · Will be AES-256 encrypted
              </p>
            </div>
            <button
              type="button"
              onClick={removeFile}
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {fileError && <p className="text-xs text-destructive">{fileError}</p>}
      </FormSection>

      <div className="flex justify-end gap-3 border-t border-border pt-4">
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
              <Loader2 className="h-4 w-4 animate-spin" />
              Encrypting & uploading...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Upload Record
            </>
          )}
        </Button>
      </div>
    </form>
  )
}
