// Database types matching the PostgreSQL schema
// These are hand-crafted types for the ABEHA project.
// For production, generate these from the Supabase CLI.

export type UserRole =
  | 'patient'
  | 'doctor'
  | 'hospital_staff'
  | 'emergency_personnel'
  | 'admin'

export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'

export type RecordType =
  | 'lab_report'
  | 'prescription'
  | 'radiology'
  | 'discharge_summary'
  | 'consultation_note'
  | 'surgery_report'
  | 'vaccination'
  | 'other'

export type HospitalType = 'government' | 'private' | 'trust' | 'other'

export type ConsentStatus = 'pending' | 'approved' | 'rejected' | 'revoked' | 'expired'

export type EmergencyRequestStatus =
  | 'pending'
  | 'approved'
  | 'active'
  | 'expired'
  | 'rejected'

export interface UserProfile {
  id: string
  user_id: string
  email: string
  full_name: string
  role: UserRole
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface Patient {
  id: string
  user_id: string
  full_name: string
  date_of_birth: string
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say'
  blood_type: BloodType | null
  phone_number: string | null
  address: string | null
  city: string | null
  state: string | null
  pin_code: string | null
  allergies: string | null
  chronic_conditions: string | null
  current_medications: string | null
  abha_id: string | null // Simulated ABHA ID — academic prototype
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Hospital {
  id: string
  name: string
  registration_number: string
  address: string
  city: string
  state: string
  pin_code: string
  phone: string
  email: string | null
  type: HospitalType
  bed_count: number | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Doctor {
  id: string
  user_id: string
  hospital_id: string | null
  full_name: string
  specialization: string | null
  registration_number: string | null
  phone: string | null
  created_at: string
  updated_at: string
}

export interface HospitalStaff {
  id: string
  user_id: string
  hospital_id: string
  role_title: string | null
  created_at: string
}

export interface EmergencyContact {
  id: string
  patient_id: string
  name: string
  relationship: string
  phone: string
  email: string | null
  is_primary: boolean
  created_at: string
  updated_at: string
}

export interface MedicalRecord {
  id: string
  patient_id: string
  hospital_id: string | null
  uploaded_by: string
  title: string
  record_type: RecordType
  description: string | null
  doctor_name: string | null
  record_date: string
  tags: string[] | null
  // IPFS fields
  ipfs_cid: string | null
  ipfs_url: string | null
  file_name: string | null
  file_size: number | null
  file_mime_type: string | null
  is_encrypted: boolean
  encryption_key_ref: string | null // Reference to key in secure store
  // Blockchain ref
  blockchain_tx_hash: string | null
  // Access control
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface ConsentRequest {
  id: string
  record_id: string
  requester_id: string
  patient_id: string
  reason: string | null
  status: ConsentStatus
  expires_at: string | null
  responded_at: string | null
  created_at: string
  updated_at: string
}

export interface Consent {
  id: string
  request_id: string
  patient_id: string
  requester_id: string
  record_id: string
  granted_at: string
  expires_at: string | null
  is_active: boolean
}

export interface EmergencyRequest {
  id: string
  requester_id: string
  patient_id: string
  hospital_id: string
  reason: string
  status: EmergencyRequestStatus
  approved_at: string | null
  expires_at: string | null
  blockchain_tx_hash: string | null
  created_at: string
  updated_at: string
}

export interface AccessLog {
  id: string
  patient_id: string
  record_id: string | null
  accessor_id: string
  access_type: 'view' | 'download' | 'emergency' | 'consent'
  ip_address: string | null
  user_agent: string | null
  blockchain_tx_hash: string | null
  created_at: string
}

export interface Notification {
  id: string
  user_id: string
  title: string
  body: string
  type:
    | 'consent_request'
    | 'consent_granted'
    | 'consent_rejected'
    | 'emergency_access'
    | 'record_upload'
    | 'system'
  related_id: string | null
  is_read: boolean
  created_at: string
}

export interface BlockchainTransaction {
  id: string
  tx_hash: string
  contract_address: string | null
  event_type: 'consent' | 'emergency_access' | 'record_upload' | 'access_log'
  related_id: string | null
  patient_id: string | null
  block_number: number | null
  network: string
  created_at: string
}

export interface AIIdentityMatch {
  id: string
  query_data: Record<string, string>
  matched_patient_id: string | null
  confidence_score: number
  matching_factors: Record<string, number>
  requested_by: string
  created_at: string
}

export interface AIRiskAssessment {
  id: string
  patient_id: string
  emergency_request_id: string | null
  risk_score: number
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  contributing_factors: Record<string, unknown>
  assessed_at: string
  requested_by: string
}

// API response wrappers
export interface ApiResponse<T> {
  data: T | null
  error: string | null
}

export interface PaginatedResponse<T> {
  data: T[]
  count: number
  page: number
  per_page: number
}

// Atomic Consent RPC response interfaces
export interface ApproveConsentRpcResult {
  success: boolean
  requestId: string
  consentId: string
  eventId: string
  status: 'approved'
}

export interface RejectConsentRpcResult {
  success: boolean
  requestId: string
  eventId: string
  status: 'rejected'
}

export interface RevokeConsentRpcResult {
  success: boolean
  consentId: string
  requestId: string
  eventId: string
  status: 'revoked'
}
