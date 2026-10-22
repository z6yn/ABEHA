import { describe, it, expect } from '@jest/globals'
import {
  createConsentRequestSchema,
  approveConsentSchema,
  rejectConsentSchema,
} from '@/lib/validations/consent'
import { isConsentExpired, parseConsentAccessType } from '@/services/consent/consent-service'

describe('Consent Validation Schemas', () => {
  const validPatientId = 'c7e84f7b-9bf8-466d-88b9-4704b449b291'
  const validRecordId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

  describe('createConsentRequestSchema', () => {
    it('accepts valid consent request inputs with defaults', () => {
      const input = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'Follow-up cardiology consultation to review prior ECG reports',
      }

      const result = createConsentRequestSchema.safeParse(input)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.access_type).toBe('view')
        expect(result.data.expires_in_days).toBe(7)
      }
    })

    it('accepts custom access_type and expiration duration', () => {
      const input = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'Oncology tumor board review',
        access_type: 'download',
        expires_in_days: 14,
      }

      const result = createConsentRequestSchema.safeParse(input)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.access_type).toBe('download')
        expect(result.data.expires_in_days).toBe(14)
      }
    })

    it('rejects invalid UUID for patient_id', () => {
      const input = {
        patient_id: 'not-a-valid-uuid',
        record_id: validRecordId,
        reason: 'Clinical examination',
      }

      const result = createConsentRequestSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.patient_id).toBeDefined()
      }
    })

    it('rejects invalid UUID for record_id', () => {
      const input = {
        patient_id: validPatientId,
        record_id: '123-abc',
        reason: 'Clinical examination',
      }

      const result = createConsentRequestSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.record_id).toBeDefined()
      }
    })

    it('rejects missing or too short clinical reason', () => {
      const input = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'ab', // < 3 chars
      }

      const result = createConsentRequestSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.reason).toBeDefined()
      }
    })

    it('rejects unauthorized access type values', () => {
      const input = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'Routine checkup',
        access_type: 'full_admin_override',
      }

      const result = createConsentRequestSchema.safeParse(input as any)
      expect(result.success).toBe(false)
    })

    it('rejects expiration durations out of bounds', () => {
      const tooShort = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'Checkup',
        expires_in_days: 0,
      }
      expect(createConsentRequestSchema.safeParse(tooShort).success).toBe(false)

      const tooLong = {
        patient_id: validPatientId,
        record_id: validRecordId,
        reason: 'Checkup',
        expires_in_days: 120, // max 90
      }
      expect(createConsentRequestSchema.safeParse(tooLong).success).toBe(false)
    })
  })

  describe('approveConsentSchema', () => {
    it('accepts valid request ID', () => {
      const result = approveConsentSchema.safeParse({ request_id: validRecordId })
      expect(result.success).toBe(true)
    })

    it('rejects invalid request ID', () => {
      const result = approveConsentSchema.safeParse({ request_id: 'bad-id' })
      expect(result.success).toBe(false)
    })
  })

  describe('rejectConsentSchema', () => {
    it('accepts valid rejection with optional reason', () => {
      const result = rejectConsentSchema.safeParse({
        request_id: validRecordId,
        reason: 'Consultation cancelled with this provider',
      })
      expect(result.success).toBe(true)
    })
  })

  describe('isConsentExpired helper', () => {
    it('returns false for null expiration (indefinite)', () => {
      expect(isConsentExpired(null)).toBe(false)
    })

    it('returns false for future expiration date', () => {
      const future = new Date(Date.now() + 86400000).toISOString()
      expect(isConsentExpired(future)).toBe(false)
    })

    it('returns true for past expiration date', () => {
      const past = new Date(Date.now() - 86400000).toISOString()
      expect(isConsentExpired(past)).toBe(true)
    })
  })

  describe('parseConsentAccessType helper', () => {
    it('correctly extracts download access and clean reason', () => {
      const parsed = parseConsentAccessType('[Access: DOWNLOAD] Second opinion on MRI')
      expect(parsed.accessType).toBe('download')
      expect(parsed.cleanReason).toBe('Second opinion on MRI')
    })

    it('correctly extracts view access and clean reason', () => {
      const parsed = parseConsentAccessType('[Access: VIEW] Routine consultation')
      expect(parsed.accessType).toBe('view')
      expect(parsed.cleanReason).toBe('Routine consultation')
    })

    it('defaults to view when no tag is present', () => {
      const parsed = parseConsentAccessType('Standard checkup review')
      expect(parsed.accessType).toBe('view')
      expect(parsed.cleanReason).toBe('Standard checkup review')
    })

    it('handles null reason gracefully', () => {
      const parsed = parseConsentAccessType(null)
      expect(parsed.accessType).toBe('view')
      expect(parsed.cleanReason).toBeNull()
    })
  })
})
