import { z } from 'zod'
import { BLOOD_TYPES } from '@/lib/utils'

export const patientProfileSchema = z.object({
  date_of_birth: z.string().min(1, 'Date of birth is required'),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  blood_type: z.enum(BLOOD_TYPES).optional().nullable(),
  phone_number: z
    .string()
    .regex(/^\+?[0-9]{10,15}$/, 'Enter a valid phone number')
    .optional()
    .nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pin_code: z.string().optional().nullable(),
  allergies: z.string().optional().nullable(),
  chronic_conditions: z.string().optional().nullable(),
  current_medications: z.string().optional().nullable(),
  abha_id: z.string().optional().nullable(),
})

export const emergencyContactSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  relationship: z.string().min(2, 'Relationship is required'),
  phone: z
    .string()
    .regex(/^\+?[0-9]{10,15}$/, 'Enter a valid phone number'),
  email: z.string().email('Enter a valid email').optional().nullable(),
  is_primary: z.boolean().default(false),
})

export type PatientProfileFormValues = z.infer<typeof patientProfileSchema>
export type EmergencyContactFormValues = z.infer<typeof emergencyContactSchema>
