import { z } from 'zod';
import { RECORD_TYPES } from '@/lib/utils';

/**
 * Validation schema for initiating break-glass emergency access.
 * Enforces authenticated medical personnel, hospital binding,
 * mandatory clinical justification, and strict bounded durations.
 */
export const initiateEmergencyAccessSchema = z.object({
  patient_id: z.string().uuid('Invalid patient identifier'),
  hospital_id: z.string().uuid('Invalid hospital identifier'),
  reason: z
    .string()
    .trim()
    .min(20, 'Clinical justification must be at least 20 characters explaining the trauma or unconscious state')
    .max(500, 'Clinical justification cannot exceed 500 characters'),
  duration_hours: z
    .number()
    .int('Duration must be a whole number of hours')
    .min(1, 'Minimum emergency session duration is 1 hour')
    .max(24, 'Maximum emergency session duration is 24 hours')
    .default(4),
  allowed_record_types: z.array(z.enum(RECORD_TYPES)).min(1, 'Explicit nonempty permitted record types required').default([...RECORD_TYPES]),
});

export type InitiateEmergencyAccessFormValues = z.infer<typeof initiateEmergencyAccessSchema>;

/**
 * Validation schema for authorizing a pending emergency access request.
 */
export const authorizeEmergencyAccessSchema = z.object({
  emergency_request_id: z.string().uuid('Invalid emergency request identifier').optional(),
  approval_reason: z
    .string()
    .trim()
    .min(10, 'Approval rationale must be at least 10 characters')
    .max(500, 'Approval rationale cannot exceed 500 characters'),
  duration_hours: z.number().int().min(1).max(24).optional(),
});

export type AuthorizeEmergencyAccessFormValues = z.infer<typeof authorizeEmergencyAccessSchema>;

/**
 * Validation schema for manually closing or terminating an emergency session.
 */
export const expireEmergencySessionSchema = z.object({
  emergency_request_id: z.string().uuid('Invalid emergency request identifier').optional(),
  reason: z.string().trim().max(300, 'Closure reason cannot exceed 300 characters').optional(),
});

export type ExpireEmergencySessionFormValues = z.infer<typeof expireEmergencySessionSchema>;

/**
 * Validation schema for retrieving records under an active emergency session.
 */
export const emergencyRecordAccessQuerySchema = z.object({
  emergency_request_id: z.string().uuid('Invalid emergency request identifier').optional(),
  record_id: z.string().uuid('Invalid medical record identifier').optional(),
});

export type EmergencyRecordAccessQueryValues = z.infer<typeof emergencyRecordAccessQuerySchema>;

/**
 * Validation schema for accessing an individual record under an active emergency session.
 */
export const accessEmergencyRecordSchema = z.object({
  record_id: z.string().uuid('Invalid medical record identifier'),
});

export type AccessEmergencyRecordValues = z.infer<typeof accessEmergencyRecordSchema>;
