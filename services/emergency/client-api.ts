/**
 * ABEHA Emergency Access Frontend Typed API Client.
 *
 * Interacts with /api/emergency/* protected routes.
 * Enforces strict typing, error normalization, and respects the backend feature gate.
 * Never executes direct Supabase or database calls from the client.
 */

import {
  type InitiateEmergencyAccessFormValues,
  type AuthorizeEmergencyAccessFormValues,
  type ExpireEmergencySessionFormValues,
  type AccessEmergencyRecordValues,
} from '@/lib/validations/emergency';
import { type RecordType } from '@/lib/utils';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  status: number;
  isFeatureGated?: boolean;
}

export interface EmergencySessionDTO {
  id: string;
  patient_id: string;
  hospital_id: string;
  requester_id: string;
  approved_by?: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'active' | 'expired' | 'rejected';
  access_type: string;
  allowed_record_types: RecordType[];
  created_at: string;
  approved_at?: string | null;
  expires_at: string | null;
  closed_at?: string | null;
  closure_reason?: string | null;
  blockchain_tx_hash?: string | null;
  hospitals?: { name: string } | null;
  patients?: { full_name: string } | null;
}

export interface MedicalRecordSafeDTO {
  id: string;
  patient_id: string;
  hospital_id: string;
  title: string;
  record_type: RecordType;
  description?: string | null;
  doctor_name?: string | null;
  record_date: string;
  tags?: string[] | null;
  file_name: string;
  file_size: number;
  file_mime_type: string;
  is_encrypted: boolean;
  created_at: string;
}

export interface RecordAccessResponseDTO {
  success: boolean;
  accessLogId: string;
  eventId: string;
  record: MedicalRecordSafeDTO;
}

/**
 * Checks whether the backend emergency workflow feature gate is currently active.
 */
export function isEmergencyFeatureEnabledClient(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_EMERGENCY_ACCESS === 'true';
}

/**
 * Normalizes HTTP response into a typed ApiResponse.
 */
async function parseResponse<T>(res: Response): Promise<ApiResponse<T>> {
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // Response body not JSON
  }

  const isFeatureGated = res.status === 503 || (json?.error && json.error.includes('currently inactive'));

  if (!res.ok) {
    return {
      success: false,
      error: json?.error || `Request failed with status ${res.status}`,
      status: res.status,
      isFeatureGated,
    };
  }

  return {
    success: true,
    data: json?.data ?? json,
    status: res.status,
    isFeatureGated: false,
  };
}

/**
 * POST /api/emergency/request
 * Submits a new break-glass emergency access request.
 */
export async function requestEmergencyAccess(
  payload: InitiateEmergencyAccessFormValues
): Promise<ApiResponse<{ emergencyRequestId: string; status: string; eventId: string }>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const res = await fetch('/api/emergency/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseResponse(res);
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network failure while requesting emergency access',
      status: 0,
    };
  }
}

/**
 * GET /api/emergency/active
 * Retrieves active emergency sessions scoped to the authenticated caller.
 */
export async function getActiveEmergencySessions(): Promise<ApiResponse<EmergencySessionDTO[]>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      data: [],
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const res = await fetch('/api/emergency/active', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return await parseResponse<EmergencySessionDTO[]>(res);
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Network failure while loading active sessions',
      status: 0,
    };
  }
}

/**
 * GET /api/emergency/pending
 * Retrieves pending emergency requests awaiting supervisory authorization.
 */
export async function getPendingEmergencyRequests(): Promise<ApiResponse<EmergencySessionDTO[]>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      data: [],
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const res = await fetch('/api/emergency/pending', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return await parseResponse<EmergencySessionDTO[]>(res);
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Network failure while loading pending requests',
      status: 0,
    };
  }
}

/**
 * POST /api/emergency/[id]/approve
 * Authorizes a pending break-glass request via supervisory two-person approval.
 */
export async function approveEmergencyAccess(
  requestId: string,
  approvalReason: string,
  durationHours?: number
): Promise<ApiResponse<{ emergencyRequestId: string; status: string; expiresAt: string; eventId: string }>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const payload: AuthorizeEmergencyAccessFormValues = {
      emergency_request_id: requestId,
      approval_reason: approvalReason,
      duration_hours: durationHours,
    };

    const res = await fetch(`/api/emergency/${encodeURIComponent(requestId)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseResponse(res);
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network failure while approving emergency access',
      status: 0,
    };
  }
}

/**
 * POST /api/emergency/[id]/expire
 * Closes/terminates an active emergency session manually.
 */
export async function closeEmergencySession(
  requestId: string,
  reason?: string
): Promise<ApiResponse<{ emergencyRequestId: string; status: string; closedAt: string; eventId: string }>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const payload: ExpireEmergencySessionFormValues = {
      emergency_request_id: requestId,
      reason,
    };

    const res = await fetch(`/api/emergency/${encodeURIComponent(requestId)}/expire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseResponse(res);
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network failure while closing emergency session',
      status: 0,
    };
  }
}

/**
 * GET /api/emergency/[id]/records
 * Retrieves scoped medical records under an active emergency session.
 */
export async function getEmergencySessionRecords(
  sessionId: string
): Promise<ApiResponse<MedicalRecordSafeDTO[]>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      data: [],
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const res = await fetch(`/api/emergency/${encodeURIComponent(sessionId)}/records`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return await parseResponse<MedicalRecordSafeDTO[]>(res);
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Network failure while retrieving session records',
      status: 0,
    };
  }
}

/**
 * POST /api/emergency/[id]/records
 * Accesses an individual medical record under an emergency session.
 * Creates an access_logs row and stages a MedicalRecordAccessed audit outbox event.
 */
export async function accessEmergencyRecord(
  sessionId: string,
  recordId: string
): Promise<ApiResponse<RecordAccessResponseDTO>> {
  if (!isEmergencyFeatureEnabledClient()) {
    return {
      success: false,
      error: 'Emergency workflow is currently unavailable pending database migration application.',
      status: 503,
      isFeatureGated: true,
    };
  }

  try {
    const payload: AccessEmergencyRecordValues = { record_id: recordId };
    const res = await fetch(`/api/emergency/${encodeURIComponent(sessionId)}/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseResponse<RecordAccessResponseDTO>(res);
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network failure while logging record access',
      status: 0,
    };
  }
}
