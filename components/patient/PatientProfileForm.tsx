'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Save, RefreshCw } from 'lucide-react'
import { createClient } from '@/services/supabase/client'
import {
  patientProfileSchema,
  type PatientProfileFormValues,
} from '@/lib/validations/patient'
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
import { BLOOD_TYPES, generateABHAId } from '@/lib/utils'
import type { Patient } from '@/lib/types/database'

interface PatientProfileFormProps {
  initialData?: Patient | null
  patientId?: string
}

export function PatientProfileForm({ initialData, patientId }: PatientProfileFormProps) {
  const router = useRouter()
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<PatientProfileFormValues>({
    resolver: zodResolver(patientProfileSchema),
    defaultValues: {
      date_of_birth: initialData?.date_of_birth ?? '',
      gender: initialData?.gender ?? 'prefer_not_to_say',
      blood_type: initialData?.blood_type ?? undefined,
      phone_number: initialData?.phone_number ?? '',
      address: initialData?.address ?? '',
      city: initialData?.city ?? '',
      state: initialData?.state ?? '',
      pin_code: initialData?.pin_code ?? '',
      allergies: initialData?.allergies ?? '',
      chronic_conditions: initialData?.chronic_conditions ?? '',
      current_medications: initialData?.current_medications ?? '',
      abha_id: initialData?.abha_id ?? '',
    },
  })

  const selectedGender = watch('gender')
  const selectedBloodType = watch('blood_type')

  const onSubmit = async (values: PatientProfileFormValues) => {
    setIsLoading(true)
    setError(null)
    setSuccess(false)

    const supabase = createClient()

    const updateData = {
      date_of_birth: values.date_of_birth,
      gender: values.gender,
      blood_type: values.blood_type || null,
      phone_number: values.phone_number || null,
      address: values.address || null,
      city: values.city || null,
      state: values.state || null,
      pin_code: values.pin_code || null,
      allergies: values.allergies || null,
      chronic_conditions: values.chronic_conditions || null,
      current_medications: values.current_medications || null,
      abha_id: values.abha_id || null,
    }

    let result
    if (patientId) {
      result = await supabase
        .from('patients')
        .update(updateData)
        .eq('id', patientId)
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      result = await supabase
        .from('patients')
        .update(updateData)
        .eq('user_id', user?.id ?? '')
    }

    if (result.error) {
      setError(result.error.message)
    } else {
      setSuccess(true)
      router.refresh()
    }

    setIsLoading(false)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {error && <Alert variant="error" message={error} />}
      {success && (
        <Alert variant="success" message="Profile updated successfully." />
      )}

      <FormSection
        title="Basic Information"
        description="Personal and demographic details"
      >
        <FormGrid>
          <FormField
            label="Date of Birth"
            error={errors.date_of_birth?.message}
            required
          >
            <Input
              id="date_of_birth"
              type="date"
              {...register('date_of_birth')}
            />
          </FormField>

          <FormField label="Gender" error={errors.gender?.message} required>
            <Select
              value={selectedGender}
              onValueChange={(v) =>
                setValue('gender', v as PatientProfileFormValues['gender'])
              }
            >
              <SelectTrigger id="gender">
                <SelectValue placeholder="Select gender" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
                <SelectItem value="other">Other</SelectItem>
                <SelectItem value="prefer_not_to_say">Prefer not to say</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Blood Type" error={errors.blood_type?.message}>
            <Select
              value={selectedBloodType ?? ''}
              onValueChange={(v) => setValue('blood_type', v as PatientProfileFormValues['blood_type'])}
            >
              <SelectTrigger id="blood_type">
                <SelectValue placeholder="Select blood type" />
              </SelectTrigger>
              <SelectContent>
                {BLOOD_TYPES.map((bt) => (
                  <SelectItem key={bt} value={bt}>
                    {bt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Phone Number" error={errors.phone_number?.message}>
            <Input
              id="phone_number"
              type="tel"
              placeholder="+91 98765 43210"
              {...register('phone_number')}
            />
          </FormField>
        </FormGrid>
      </FormSection>

      <FormSection
        title="Address"
        description="Current residential address"
      >
        <FormField label="Street Address" error={errors.address?.message}>
          <Input
            id="address"
            type="text"
            placeholder="123, MG Road"
            {...register('address')}
          />
        </FormField>
        <FormGrid>
          <FormField label="City" error={errors.city?.message}>
            <Input id="city" type="text" placeholder="Bangalore" {...register('city')} />
          </FormField>
          <FormField label="State" error={errors.state?.message}>
            <Input id="state" type="text" placeholder="Karnataka" {...register('state')} />
          </FormField>
          <FormField label="PIN Code" error={errors.pin_code?.message}>
            <Input id="pin_code" type="text" placeholder="560001" {...register('pin_code')} />
          </FormField>
        </FormGrid>
      </FormSection>

      <FormSection
        title="Medical Information"
        description="Medical history — used for emergency risk assessment"
      >
        <FormField
          label="Known Allergies"
          error={errors.allergies?.message}
          description="List allergies (e.g. Penicillin, Sulfa, Latex)"
        >
          <Textarea
            id="allergies"
            placeholder="None known / Penicillin, Sulfa drugs..."
            {...register('allergies')}
          />
        </FormField>

        <FormField
          label="Chronic Conditions"
          error={errors.chronic_conditions?.message}
          description="E.g. Hypertension, Diabetes Type 2, Asthma"
        >
          <Textarea
            id="chronic_conditions"
            placeholder="None / Hypertension, Type 2 Diabetes..."
            {...register('chronic_conditions')}
          />
        </FormField>

        <FormField
          label="Current Medications"
          error={errors.current_medications?.message}
          description="List current medications with dosage if known"
        >
          <Textarea
            id="current_medications"
            placeholder="None / Metformin 500mg, Lisinopril 10mg..."
            {...register('current_medications')}
          />
        </FormField>
      </FormSection>

      <FormSection
        title="ABDM-Inspired Identifier"
        description="Simulated ABHA ID for academic prototype purposes"
      >
        <FormField
          label="Simulated ABHA ID"
          error={errors.abha_id?.message}
          description="ABDM-inspired ID format (academic prototype — not a real ABHA number)"
        >
          <div className="flex gap-2">
            <Input
              id="abha_id"
              type="text"
              placeholder="XX-XXXX-XXXX-XXXX"
              className="font-mono"
              {...register('abha_id')}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              title="Generate simulated ABHA ID"
              onClick={() => setValue('abha_id', generateABHAId())}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </FormField>
      </FormSection>

      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !isDirty}>
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isLoading ? 'Saving...' : 'Save Profile'}
        </Button>
      </div>
    </form>
  )
}
