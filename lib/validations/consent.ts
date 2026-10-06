import { z } from 'zod'
import { ACCESS_TYPES } from '@/lib/utils'

export const createConsentRequestSchema = z.object({
  patient_id: z.string().uuid('Invalid patient identifier'),
  record_id: z.string().uuid('Invalid medical record identifier'),
  reason: z
    .string()
    .min(3, 'Please specify the clinical reason for requesting access')
    .max(500, 'Reason cannot exceed 500 characters'),
  access_type: z.enum(ACCESS_TYPES).default('view'),
  expires_in_days: z
    .number()
    .int('Duration must be a whole number of days')
    .min(1, 'Minimum duration is 1 day')
    .max(90, 'Maximum duration is 90 days')
    .default(7),
})

export type CreateConsentRequestFormValues = z.infer<typeof createConsentRequestSchema>

export const approveConsentSchema = z.object({
  request_id: z.string().uuid('Invalid consent request identifier'),
  expires_in_days: z
    .number()
    .int()
    .min(1)
    .max(90)
    .optional(),
})

export type ApproveConsentFormValues = z.infer<typeof approveConsentSchema>

export const rejectConsentSchema = z.object({
  request_id: z.string().uuid('Invalid consent request identifier'),
  reason: z.string().max(300).optional(),
})

export type RejectConsentFormValues = z.infer<typeof rejectConsentSchema>
