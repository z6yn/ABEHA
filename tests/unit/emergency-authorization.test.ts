import { describe, it, expect } from '@jest/globals';
import {
  validateEmergencyRequesterRole,
  validateEmergencyJustification,
  calculateEmergencyExpiry,
  isEmergencySessionActive,
  evaluateEmergencyRecordAccess,
  DEFAULT_EMERGENCY_DURATION_HOURS,
  MIN_EMERGENCY_DURATION_HOURS,
  MAX_EMERGENCY_DURATION_HOURS,
  EmergencySessionRecord,
} from '@/services/emergency/emergency-service';
import {
  initiateEmergencyAccessSchema,
  expireEmergencySessionSchema,
  emergencyRecordAccessQuerySchema,
} from '@/lib/validations/emergency';

describe('Phase 4 Emergency Authorization Policy & Access Security — Unit Tests', () => {
  const doctorUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const emergencyPersonnelUserId = 'b5962058-2780-4929-9941-863a186b8c4c';
  const patientUserId = 'c49f8b47-4f76-4d51-8745-93df9e6d0a7a';
  const staffUserId = 'd3b07384-d113-4674-8d4a-3843a0e69888';
  const hospitalId = 'e2a865b4-8422-4217-a16f-40e94ff9c4b7';
  const patientRecordId = 'f1a94158-7c8c-4de0-9a5d-4f738b555e32';

  describe('1. Role Authorization Rules (validateEmergencyRequesterRole)', () => {
    it('allows doctor role', () => {
      const res = validateEmergencyRequesterRole('doctor');
      expect(res.allowed).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('allows emergency_personnel role', () => {
      const res = validateEmergencyRequesterRole('emergency_personnel');
      expect(res.allowed).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('allows admin role', () => {
      const res = validateEmergencyRequesterRole('admin');
      expect(res.allowed).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('forbids patient role with explicit error', () => {
      const res = validateEmergencyRequesterRole('patient');
      expect(res.allowed).toBe(false);
      expect(res.error).toMatch(/Patients cannot initiate emergency break-glass overrides/);
    });

    it('forbids hospital_staff administrative role with explicit error', () => {
      const res = validateEmergencyRequesterRole('hospital_staff');
      expect(res.allowed).toBe(false);
      expect(res.error).toMatch(/Hospital administrative staff are not licensed for clinical break-glass access/);
    });

    it('forbids null, undefined, empty, or unknown roles', () => {
      expect(validateEmergencyRequesterRole(null).allowed).toBe(false);
      expect(validateEmergencyRequesterRole(undefined).allowed).toBe(false);
      expect(validateEmergencyRequesterRole('').allowed).toBe(false);
      expect(validateEmergencyRequesterRole('guest').allowed).toBe(false);
    });
  });

  describe('2. Clinical Justification Validation (validateEmergencyJustification)', () => {
    it('accepts valid descriptive clinical justification (>= 20 chars)', () => {
      const validReason = 'Patient arrived unconscious following high-speed motor collision with severe cranial trauma.';
      const res = validateEmergencyJustification(validReason);
      expect(res.valid).toBe(true);
      expect(res.normalizedReason).toBe(validReason);
    });

    it('rejects empty, null, or whitespace-only justification', () => {
      expect(validateEmergencyJustification(null).valid).toBe(false);
      expect(validateEmergencyJustification('').valid).toBe(false);
      expect(validateEmergencyJustification('   ').valid).toBe(false);
    });

    it('rejects justification shorter than 20 characters', () => {
      const shortReason = 'Patient is hurt';
      const res = validateEmergencyJustification(shortReason);
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/at least 20 characters/);
    });

    it('rejects justification exceeding 500 characters', () => {
      const longReason = 'A'.repeat(501);
      const res = validateEmergencyJustification(longReason);
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/cannot exceed 500 characters/);
    });

    it('rejects repetitive low-entropy evasion strings', () => {
      const repetitive = 'aaaaaaaaaaaaaaaaaaaaa'; // 21 chars, 1 unique char
      const res = validateEmergencyJustification(repetitive);
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/Insufficient descriptive information/);
    });
  });

  describe('3. Duration & Expiry Boundaries (calculateEmergencyExpiry)', () => {
    const baseTime = new Date('2026-10-26T12:00:00.000Z');

    it('defaults to 4 hours when duration is omitted', () => {
      const expiry = calculateEmergencyExpiry(undefined, baseTime);
      expect(expiry.toISOString()).toBe('2026-10-26T16:00:00.000Z');
    });

    it('clamps duration below 1 hour up to 1 hour minimum', () => {
      const expiry = calculateEmergencyExpiry(0.2, baseTime);
      expect(expiry.toISOString()).toBe('2026-10-26T13:00:00.000Z');
    });

    it('clamps duration above 24 hours down to 24 hours maximum', () => {
      const expiry = calculateEmergencyExpiry(48, baseTime);
      expect(expiry.toISOString()).toBe('2026-10-27T12:00:00.000Z');
    });

    it('handles NaN or non-finite duration by defaulting to 4 hours', () => {
      const expiry = calculateEmergencyExpiry(NaN, baseTime);
      expect(expiry.toISOString()).toBe('2026-10-26T16:00:00.000Z');
    });
  });

  describe('4. Emergency Session Liveness & Expiration (isEmergencySessionActive)', () => {
    const now = new Date('2026-10-26T12:00:00.000Z');

    const validSession: EmergencySessionRecord = {
      id: 'session-1',
      requester_id: doctorUserId,
      patient_id: patientUserId,
      hospital_id: hospitalId,
      status: 'active',
      reason: 'Acute traumatic brain injury requiring emergency surgical review',
      approved_at: '2026-10-26T11:00:00.000Z',
      expires_at: '2026-10-26T15:00:00.000Z',
      closed_at: null,
    };

    it('confirms session is active when approved/active and unexpired', () => {
      const res = isEmergencySessionActive(validSession, now);
      expect(res.active).toBe(true);
      expect(res.reason).toBeUndefined();
    });

    it('returns inactive when session is null or undefined', () => {
      expect(isEmergencySessionActive(null).active).toBe(false);
      expect(isEmergencySessionActive(undefined).active).toBe(false);
    });

    it('returns inactive when status is expired', () => {
      const expiredSession = { ...validSession, status: 'expired' as const };
      const res = isEmergencySessionActive(expiredSession, now);
      expect(res.active).toBe(false);
      expect(res.reason).toMatch(/has expired/);
    });

    it('returns inactive when status is rejected', () => {
      const rejectedSession = { ...validSession, status: 'rejected' as const };
      const res = isEmergencySessionActive(rejectedSession, now);
      expect(res.active).toBe(false);
      expect(res.reason).toMatch(/was rejected/);
    });

    it('returns inactive when status is pending', () => {
      const pendingSession = { ...validSession, status: 'pending' as const };
      const res = isEmergencySessionActive(pendingSession, now);
      expect(res.active).toBe(false);
      expect(res.reason).toMatch(/pending authorization/);
    });

    it('returns inactive when closed_at is set (explicit session closure)', () => {
      const closedSession = { ...validSession, closed_at: '2026-10-26T11:30:00.000Z' };
      const res = isEmergencySessionActive(closedSession, now);
      expect(res.active).toBe(false);
      expect(res.reason).toMatch(/already been closed/);
    });

    it('enforces expiration deadline at evaluation time', () => {
      const pastSession = { ...validSession, expires_at: '2026-10-26T11:59:59.000Z' };
      const res = isEmergencySessionActive(pastSession, now);
      expect(res.active).toBe(false);
      expect(res.reason).toMatch(/has expired/);
    });
  });

  describe('5. Record Access Authorization Matrix (evaluateEmergencyRecordAccess)', () => {
    const evalTime = new Date('2026-10-26T12:00:00.000Z');

    const targetRecord = {
      id: patientRecordId,
      patientId: patientUserId,
      hospitalId: hospitalId,
      recordType: 'radiology',
    };

    const validSession: EmergencySessionRecord = {
      id: 'session-em-valid',
      requester_id: doctorUserId,
      patient_id: patientUserId,
      hospital_id: hospitalId,
      status: 'active',
      reason: 'Urgent diagnostic radiology access for trauma care',
      approved_at: '2026-10-26T11:00:00.000Z',
      expires_at: '2026-10-26T15:00:00.000Z',
    };

    it('grants access to patient owner', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: patientUserId, role: 'patient' },
        record: targetRecord,
        isPatientOwner: true,
      });

      expect(decision.granted).toBe(true);
      expect(decision.accessType).toBe('patient_owner');
    });

    it('rejects access to administrator without explicit clinical authorization', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: 'admin-uuid', role: 'admin' },
        record: targetRecord,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/do not have blanket clinical record access/);
    });

    it('grants access to administrator with explicit authorized clinical audit justification', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: 'admin-uuid', role: 'admin' },
        record: targetRecord,
        privilegedAudit: {
          authorized: true,
          justification: 'Independent legal and regulatory compliance review subpoena #2026-44',
          auditLogId: 'audit-log-uuid-1',
        },
      });

      expect(decision.granted).toBe(true);
      expect(decision.accessType).toBe('admin_audit');
    });

    it('grants access under active consent', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor' },
        record: targetRecord,
        consent: {
          isActive: true,
          expiresAt: '2026-10-28T12:00:00.000Z',
          requesterId: doctorUserId,
        },
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(true);
      expect(decision.accessType).toBe('consent');
    });

    it('rejects access when consent is expired and no emergency session exists', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor' },
        record: targetRecord,
        consent: {
          isActive: true,
          expiresAt: '2026-10-25T12:00:00.000Z', // Expired yesterday
          requesterId: doctorUserId,
        },
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/No active consent or valid emergency session exists/);
    });

    it('rejects consent spoofing when consent recipient mismatches caller', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor' },
        record: targetRecord,
        consent: {
          isActive: true,
          expiresAt: '2026-10-28T12:00:00.000Z',
          requesterId: 'other-doctor-uuid', // Different doctor!
        },
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Requester identity does not match consent recipient/);
    });

    it('grants access under authorized active emergency session', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: targetRecord,
        session: validSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(true);
      expect(decision.accessType).toBe('emergency');
      expect(decision.emergencyRequestId).toBe(validSession.id);
    });

    it('rejects emergency access when requester identity does not match session holder (session theft)', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: 'unauthorized-doctor-uuid', role: 'doctor', hospitalId },
        record: targetRecord,
        session: validSession, // Held by doctorUserId
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Requester identity does not match authorized session holder/);
    });

    it('rejects emergency access when session target patient mismatches record patient', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: { ...targetRecord, patientId: 'different-patient-uuid' },
        session: validSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Emergency session was granted for a different patient/);
    });

    it('rejects emergency access if session has expired', () => {
      const expiredSession = {
        ...validSession,
        expires_at: '2026-10-26T11:59:00.000Z',
      };

      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: targetRecord,
        session: expiredSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/has expired/);
    });

    it('rejects emergency access if hospital affiliation mismatches', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId: 'hospital-other-uuid' },
        record: targetRecord,
        session: validSession, // session bound to hospitalId
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Requester hospital does not match emergency session facility/);
    });

    it('rejects emergency access if caller has unauthorized role (e.g. hospital_staff)', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: staffUserId, role: 'hospital_staff', hospitalId },
        record: targetRecord,
        session: { ...validSession, requester_id: staffUserId },
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Hospital administrative staff are not licensed/);
    });

    it('rejects access when neither consent nor emergency session exists', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: targetRecord,
        session: null,
        consent: null,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/No active consent or valid emergency session exists/);
    });

    it('grants emergency access when record type is within allowed_record_types scope', () => {
      const scopedSession: EmergencySessionRecord = {
        ...validSession,
        allowed_record_types: ['radiology', 'lab_report'],
      };

      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: { ...targetRecord, recordType: 'radiology' },
        session: scopedSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(true);
      expect(decision.accessType).toBe('emergency');
    });

    it('rejects emergency access when record type is outside allowed_record_types scope', () => {
      const scopedSession: EmergencySessionRecord = {
        ...validSession,
        allowed_record_types: ['radiology', 'lab_report'],
      };

      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: { ...targetRecord, recordType: 'prescription' },
        session: scopedSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Record type 'prescription' is not permitted under this emergency session scope/);
    });

    it('rejects emergency access when emergency session has been closed', () => {
      const closedSession: EmergencySessionRecord = {
        ...validSession,
        closed_at: '2026-10-26T11:30:00.000Z',
      };

      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor', hospitalId },
        record: targetRecord,
        session: closedSession,
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/has already been closed/);
    });

    it('rejects hospital_staff record access when no active consent exists', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: staffUserId, role: 'hospital_staff', hospitalId },
        record: targetRecord,
        consent: null,
        session: null,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/No active consent or valid emergency session exists/);
    });

    it('rejects consent access if doctor table primary key UUID is supplied instead of auth user ID (identity mapping error)', () => {
      const doctorTableUuid = '77777777-7777-7777-7777-777777777777'; // doctors.id, not auth.users.id
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: doctorUserId, role: 'doctor' }, // authenticated caller auth.uid
        record: targetRecord,
        consent: {
          isActive: true,
          expiresAt: '2026-10-28T12:00:00.000Z',
          requesterId: doctorTableUuid, // mismatched identity
        },
        evaluationTime: evalTime,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Requester identity does not match consent recipient/);
    });

    it('rejects evaluation when requester context or userId is missing (unauthenticated / service-role misuse)', () => {
      const decision = evaluateEmergencyRecordAccess({
        requester: { userId: '', role: 'doctor' },
        record: targetRecord,
      });

      expect(decision.granted).toBe(false);
      expect(decision.error).toMatch(/Missing requester context/);
    });
  });

  describe('6. Validation Schemas (Zod)', () => {
    it('validates initiateEmergencyAccessSchema successfully', () => {
      const valid = {
        patient_id: patientUserId,
        hospital_id: hospitalId,
        reason: 'Severe unconscious trauma admission with head injuries.',
        duration_hours: 4,
      };

      const parsed = initiateEmergencyAccessSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });

    it('rejects initiateEmergencyAccessSchema with short justification', () => {
      const invalid = {
        patient_id: patientUserId,
        hospital_id: hospitalId,
        reason: 'Too short',
        duration_hours: 4,
      };

      const parsed = initiateEmergencyAccessSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toMatch(/at least 20 characters/);
      }
    });

    it('rejects initiateEmergencyAccessSchema with duration > 24 hours', () => {
      const invalid = {
        patient_id: patientUserId,
        hospital_id: hospitalId,
        reason: 'Severe unconscious trauma admission with head injuries.',
        duration_hours: 25,
      };

      const parsed = initiateEmergencyAccessSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toMatch(/Maximum emergency session duration is 24 hours/);
      }
    });

    it('validates expireEmergencySessionSchema successfully', () => {
      const valid = {
        emergency_request_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        reason: 'Patient stabilized and transferred to intensive care ward.',
      };

      const parsed = expireEmergencySessionSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });

    it('validates emergencyRecordAccessQuerySchema successfully', () => {
      const valid = {
        emergency_request_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        record_id: patientRecordId,
      };

      const parsed = emergencyRecordAccessQuerySchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });
  });
});
