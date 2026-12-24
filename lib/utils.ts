import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(date))
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date))
}

/** Short time for same-day operational views, e.g. 14:05 */
export function formatTime(date: string | Date | null | undefined): string {
  if (!date) return '—'
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(date))
}

/** Initials for avatar fallbacks: up to two letters. */
export function getInitials(name: string | null | undefined): string {
  const parts = (name ?? '').replace(/\(.*?\)/g, '').replace(/^\s*(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((n) => n.charAt(0).toUpperCase()).join('') || 'U'
}

/** snake_case / kebab-case status code → sentence case label. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '—'
  const text = value.replace(/[_-]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function truncateCID(cid: string, length = 16): string {
  if (cid.length <= length) return cid
  return `${cid.slice(0, length / 2)}...${cid.slice(-length / 2)}`
}

export function generateABHAId(): string {
  // Simulated ABHA ID format: XX-XXXX-XXXX-XXXX (academic prototype)
  const seg = () => Math.floor(1000 + Math.random() * 9000).toString()
  return `${Math.floor(10 + Math.random() * 90)}-${seg()}-${seg()}-${seg()}`
}

export function bytesToMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const ROLES = {
  PATIENT: 'patient',
  DOCTOR: 'doctor',
  HOSPITAL_STAFF: 'hospital_staff',
  EMERGENCY_PERSONNEL: 'emergency_personnel',
  ADMIN: 'admin',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export const ROLE_LABELS: Record<Role, string> = {
  patient: 'Patient',
  doctor: 'Doctor',
  hospital_staff: 'Hospital Staff',
  emergency_personnel: 'Emergency Personnel',
  admin: 'Administrator',
}

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const
export type BloodType = (typeof BLOOD_TYPES)[number]

export const RECORD_TYPES = [
  'lab_report',
  'prescription',
  'radiology',
  'discharge_summary',
  'consultation_note',
  'surgery_report',
  'vaccination',
  'other',
] as const
export type RecordType = (typeof RECORD_TYPES)[number]

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  lab_report: 'Lab Report',
  prescription: 'Prescription',
  radiology: 'Radiology (MRI/X-Ray/CT)',
  discharge_summary: 'Discharge Summary',
  consultation_note: 'Consultation Note',
  surgery_report: 'Surgery Report',
  vaccination: 'Vaccination Record',
  other: 'Other',
}

export const CONSENT_STATUSES = ['pending', 'approved', 'rejected', 'revoked', 'expired'] as const
export type ConsentStatusType = (typeof CONSENT_STATUSES)[number]

export const CONSENT_STATUS_LABELS: Record<ConsentStatusType, string> = {
  pending: 'Pending Approval',
  approved: 'Approved / Active',
  rejected: 'Rejected',
  revoked: 'Revoked',
  expired: 'Expired',
}

export const ACCESS_TYPES = ['view', 'download'] as const
export type AccessType = (typeof ACCESS_TYPES)[number]

export const ACCESS_TYPE_LABELS: Record<AccessType, string> = {
  view: 'View Only',
  download: 'View & Download',
}

