/**
 * ABEHA Emergency Access Authorization & Policy Domain Service.
 *
 * Implements pure, testable authorization logic for break-glass emergency access.
 * Enforces verified professional roles, mandatory clinical justification,
 * strict bounded session expiration windows, and patient/record scope constraints.
 */

export const DEFAULT_EMERGENCY_DURATION_HOURS = 4;
export const MIN_EMERGENCY_DURATION_HOURS = 1;
export const MAX_EMERGENCY_DURATION_HOURS = 24;

export const ALLOWED_EMERGENCY_ROLES = [
  'doctor',
  'emergency_personnel',
  'admin',
] as const;

export type EmergencyRole = (typeof ALLOWED_EMERGENCY_ROLES)[number];

/**
 * Safety Feature Gate:
 * Fail-closed mechanism ensuring emergency API handlers cannot run against un-migrated remote DB.
 */
export function isEmergencyWorkflowEnabled(): boolean {
  return process.env.ENABLE_EMERGENCY_ACCESS === 'true' || process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS === 'true';
}

export function assertEmergencyWorkflowEnabled(): void {
  if (!isEmergencyWorkflowEnabled()) {
    throw new Error('EMERGENCY_FEATURE_GATED: Emergency access workflow is currently inactive pending database migration 004 application.');
  }
}

/**
 * Executes idempotent offline sweep to expire lapsed emergency sessions.
 * Invokes rpc_expire_lapsed_emergency_sessions.
 */
export async function sweepLapsedEmergencySessions(
  supabaseClient: any,
  limit: number = 50
): Promise<{ success: boolean; expiredCount: number; evaluatedAt: string }> {
  assertEmergencyWorkflowEnabled();
  const { data, error } = await supabaseClient.rpc('rpc_expire_lapsed_emergency_sessions', {
    p_limit: limit,
  });

  if (error) {
    throw new Error(`Failed to sweep lapsed emergency sessions: ${error.message}`);
  }

  return data;
}

export interface EmergencySessionRecord {
  id: string;
  requester_id: string;
  patient_id: string;
  hospital_id: string;
  status: 'pending' | 'approved' | 'active' | 'expired' | 'rejected';
  reason: string;
  approved_at: string | null;
  expires_at: string | null;
  closed_at?: string | null;
  allowed_record_types?: string[] | null;
}

export interface RequesterContext {
  userId: string;
  role: string;
  hospitalId?: string | null;
}

export interface TargetRecordContext {
  id: string;
  patientId: string;
  hospitalId?: string | null;
  recordType?: string | null;
}

export interface ConsentContext {
  isActive: boolean;
  expiresAt: string | null;
  requesterId?: string;
  patientId?: string;
  recordId?: string;
}

export interface PrivilegedAuditContext {
  authorized: boolean;
  justification: string;
  auditLogId?: string;
}

export interface EvaluateRecordAccessParams {
  requester: RequesterContext;
  record: TargetRecordContext;
  session?: EmergencySessionRecord | null;
  consent?: ConsentContext | null;
  privilegedAudit?: PrivilegedAuditContext | null;
  isPatientOwner?: boolean;
  evaluationTime?: Date;
}

export interface RecordAccessDecision {
  granted: boolean;
  accessType?: 'patient_owner' | 'admin_audit' | 'consent' | 'emergency';
  emergencyRequestId?: string;
  error?: string;
}

/**
 * 1. Validates whether requester role is authorized for break-glass emergency override.
 * Strictly permits only licensed clinical staff (doctor, emergency_personnel) or admin.
 */
export function validateEmergencyRequesterRole(
  role: string | null | undefined
): { allowed: boolean; error?: string } {
  if (!role || typeof role !== 'string' || role.trim().length === 0) {
    return {
      allowed: false,
      error: 'Unauthorized: Missing or unauthenticated user role',
    };
  }

  const normalized = role.trim().toLowerCase();

  if (normalized === 'patient') {
    return {
      allowed: false,
      error: 'Forbidden: Patients cannot initiate emergency break-glass overrides',
    };
  }

  if (normalized === 'hospital_staff') {
    return {
      allowed: false,
      error: 'Forbidden: Hospital administrative staff are not licensed for clinical break-glass access',
    };
  }

  if (ALLOWED_EMERGENCY_ROLES.includes(normalized as EmergencyRole)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    error: `Forbidden: Role '${role}' is not authorized for emergency break-glass access`,
  };
}

/**
 * 2. Validates clinical justification for break-glass access.
 * Enforces non-empty, minimum length (20 chars) and rejects generic evasion strings.
 */
export function validateEmergencyJustification(
  reason: string | null | undefined
): { valid: boolean; normalizedReason?: string; error?: string } {
  if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
    return {
      valid: false,
      error: 'Clinical justification is mandatory for emergency break-glass access',
    };
  }

  const trimmed = reason.trim();

  if (trimmed.length < 20) {
    return {
      valid: false,
      error: 'Clinical justification must be at least 20 characters explaining trauma indication or clinical necessity',
    };
  }

  if (trimmed.length > 500) {
    return {
      valid: false,
      error: 'Clinical justification cannot exceed 500 characters',
    };
  }

  // Detect trivial or repeating character evasion
  const uniqueChars = new Set(trimmed.toLowerCase().replace(/\s+/g, ''));
  if (uniqueChars.size < 5) {
    return {
      valid: false,
      error: 'Invalid clinical justification: Insufficient descriptive information provided',
    };
  }

  return {
    valid: true,
    normalizedReason: trimmed,
  };
}

/**
 * 3. Calculates the emergency access expiration deadline.
 * Enforces institutional boundaries: minimum 1 hour, maximum 24 hours, default 4 hours.
 */
export function calculateEmergencyExpiry(
  durationHours?: number,
  baseTime?: Date
): Date {
  const base = baseTime ? new Date(baseTime) : new Date();

  let hours = durationHours ?? DEFAULT_EMERGENCY_DURATION_HOURS;
  if (isNaN(hours) || !isFinite(hours)) {
    hours = DEFAULT_EMERGENCY_DURATION_HOURS;
  }

  const clamped = Math.max(
    MIN_EMERGENCY_DURATION_HOURS,
    Math.min(MAX_EMERGENCY_DURATION_HOURS, Math.floor(hours))
  );

  return new Date(base.getTime() + clamped * 60 * 60 * 1000);
}

/**
 * 4. Determines whether an emergency session is currently valid and active at evaluation time.
 * Enforces strict approved/active status, non-expired window, and absence of closure flag.
 */
export function isEmergencySessionActive(
  session: EmergencySessionRecord | null | undefined,
  atTime?: Date
): { active: boolean; reason?: string } {
  if (!session) {
    return { active: false, reason: 'Emergency session not found' };
  }

  if (session.closed_at) {
    return { active: false, reason: 'Emergency session has already been closed' };
  }

  if (session.status === 'expired') {
    return { active: false, reason: 'Emergency session has expired' };
  }

  if (session.status === 'rejected') {
    return { active: false, reason: 'Emergency session was rejected' };
  }

  if (session.status === 'pending') {
    return { active: false, reason: 'Emergency session is pending authorization' };
  }

  if (session.status !== 'approved' && session.status !== 'active') {
    return { active: false, reason: `Emergency session state '${session.status}' is not active` };
  }

  if (!session.expires_at) {
    return { active: false, reason: 'Emergency session missing expiration deadline' };
  }

  const expiryTime = new Date(session.expires_at).getTime();
  const currentTime = (atTime ? new Date(atTime) : new Date()).getTime();

  if (isNaN(expiryTime)) {
    return { active: false, reason: 'Invalid session expiration timestamp' };
  }

  if (expiryTime <= currentTime) {
    return { active: false, reason: 'Emergency session has expired' };
  }

  return { active: true };
}

/**
 * 5. Evaluates complete authorization for reading a target medical record.
 * Evaluates patient ownership, administrative audit, active consent, and active emergency session.
 * Prevents identity and session spoofing.
 */
export function evaluateEmergencyRecordAccess(
  params: EvaluateRecordAccessParams
): RecordAccessDecision {
  const { requester, record, session, consent, isPatientOwner, evaluationTime } = params;

  if (!requester || !requester.userId) {
    return { granted: false, error: 'Unauthorized: Missing requester context' };
  }

  if (!record || !record.id || !record.patientId) {
    return { granted: false, error: 'Invalid record context: missing record ID or patient ID' };
  }

  // 1. Patient accessing their own record
  if (isPatientOwner || requester.userId === record.patientId) {
    return { granted: true, accessType: 'patient_owner' };
  }

  // 2. Administrator clinical inspection (Strict zero-trust: no blanket access)
  if (requester.role === 'admin') {
    if (
      params.privilegedAudit &&
      params.privilegedAudit.authorized === true &&
      typeof params.privilegedAudit.justification === 'string' &&
      params.privilegedAudit.justification.trim().length >= 20
    ) {
      return { granted: true, accessType: 'admin_audit' };
    }
    return {
      granted: false,
      error: 'Forbidden: Institutional administrators do not have blanket clinical record access without independent authorization and audit logging',
    };
  }

  // 3. Active unexpired consent grant
  if (consent && consent.isActive) {
    const consentExpired =
      consent.expiresAt &&
      new Date(consent.expiresAt).getTime() <= (evaluationTime ? evaluationTime.getTime() : Date.now());

    if (!consentExpired) {
      // Validate consent requester binding if provided
      if (consent.requesterId && consent.requesterId !== requester.userId) {
        return {
          granted: false,
          error: 'Security violation: Requester identity does not match consent recipient',
        };
      }
      return { granted: true, accessType: 'consent' };
    }
  }

  // 4. Emergency break-glass session
  if (session) {
    // 4A. Check role authorization
    const roleCheck = validateEmergencyRequesterRole(requester.role);
    if (!roleCheck.allowed) {
      return { granted: false, error: roleCheck.error };
    }

    // 4B. Check session active state & expiration
    const sessionActive = isEmergencySessionActive(session, evaluationTime);
    if (!sessionActive.active) {
      return { granted: false, error: sessionActive.reason };
    }

    // 4C. Check requester identity binding (prevent session theft/spoofing)
    if (session.requester_id !== requester.userId) {
      return {
        granted: false,
        error: 'Security violation: Requester identity does not match authorized session holder',
      };
    }

    // 4D. Check patient scope binding (prevent session reuse across patients)
    if (session.patient_id !== record.patientId) {
      return {
        granted: false,
        error: 'Security violation: Emergency session was granted for a different patient',
      };
    }

    // 4E. Check hospital affiliation if both contexts specify hospital
    if (
      requester.hospitalId &&
      session.hospital_id &&
      requester.hospitalId !== session.hospital_id
    ) {
      return {
        granted: false,
        error: 'Security violation: Requester hospital does not match emergency session facility',
      };
    }

    // 4F. Check specific record scope: allowed_record_types
    if (session.allowed_record_types && session.allowed_record_types.length > 0) {
      if (!record.recordType || !session.allowed_record_types.includes(record.recordType)) {
        return {
          granted: false,
          error: `Security violation: Record type '${record.recordType ?? 'unspecified'}' is not permitted under this emergency session scope`,
        };
      }
    }

    return {
      granted: true,
      accessType: 'emergency',
      emergencyRequestId: session.id,
    };
  }

  return {
    granted: false,
    error: 'Access denied: No active consent or valid emergency session exists for this record',
  };
}
