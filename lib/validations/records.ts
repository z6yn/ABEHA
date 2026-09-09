import { z } from 'zod'
import { RECORD_TYPES } from '@/lib/utils'

export const medicalRecordSchema = z.object({
  title: z.string().min(2, 'Title is required'),
  record_type: z.enum(RECORD_TYPES),
  description: z.string().optional().nullable(),
  hospital_id: z.string().uuid().optional().nullable(),
  doctor_name: z.string().optional().nullable(),
  record_date: z.string().min(1, 'Record date is required'),
  tags: z.string().optional().nullable(), // comma-separated
})

export type MedicalRecordFormValues = z.infer<typeof medicalRecordSchema>

export const hospitalSchema = z.object({
  name: z.string().min(2, 'Hospital name is required'),
  registration_number: z.string().min(3, 'Registration number is required'),
  address: z.string().min(5, 'Address is required'),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  pin_code: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),
  phone: z.string().regex(/^\+?[0-9]{10,15}$/, 'Enter a valid phone number'),
  email: z.string().email('Enter a valid email').optional().nullable(),
  type: z.enum(['government', 'private', 'trust', 'other']),
  bed_count: z.coerce.number().min(1).optional().nullable(),
})

export type HospitalFormValues = z.infer<typeof hospitalSchema>
