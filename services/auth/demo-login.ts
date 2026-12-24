/**
 * ABEHA — development-only demo quick login (Phase 6E).
 *
 * Uses EXISTING synthetic accounts whose credentials are supplied only through server-side
 * environment variables (never NEXT_PUBLIC_). Nothing here creates or modifies an account.
 * Enabled only when NODE_ENV === 'development' AND ABEHA_DEMO_LOGIN_ENABLED === 'true';
 * production builds inline NODE_ENV, so the feature is unreachable there even if the flag is set.
 */
import type { UserRole } from '@/lib/types/database'

if (typeof window !== 'undefined') {
  throw new Error('demo-login must only run on the server')
}

export const DEMO_ROLES = ['patient', 'doctor', 'hospital_staff', 'admin', 'emergency_personnel'] as const
export type DemoRole = (typeof DEMO_ROLES)[number]

const ENV_PREFIX: Record<DemoRole, string> = {
  patient: 'ABEHA_DEMO_PATIENT',
  doctor: 'ABEHA_DEMO_DOCTOR',
  hospital_staff: 'ABEHA_DEMO_HOSPITAL',
  admin: 'ABEHA_DEMO_ADMIN',
  emergency_personnel: 'ABEHA_DEMO_EMERGENCY',
}

export const DEMO_REDIRECTS: Record<DemoRole, string> = {
  patient: '/patient',
  doctor: '/doctor',
  hospital_staff: '/staff',
  admin: '/admin',
  emergency_personnel: '/emergency',
}

export function isDemoLoginEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.ABEHA_DEMO_LOGIN_ENABLED === 'true'
}

/** Server-only credential lookup. Returns null when the role is not fully configured. */
export function getDemoCredentials(role: DemoRole): { email: string; password: string } | null {
  if (!isDemoLoginEnabled()) return null
  const email = process.env[`${ENV_PREFIX[role]}_EMAIL`]?.trim()
  const password = process.env[`${ENV_PREFIX[role]}_PASSWORD`]
  if (!email || !password) return null
  return { email, password }
}

export interface DemoRoleOption {
  role: DemoRole
  quickLogin: boolean
  /** Synthetic demo email for manual-login prefill; never a password. Null outside development. */
  prefillEmail: string | null
}

/** Safe, secret-free status passed to the client login page. */
export function getDemoRoleOptions(): DemoRoleOption[] {
  const development = process.env.NODE_ENV === 'development'
  return DEMO_ROLES.map((role) => {
    const email = development ? process.env[`${ENV_PREFIX[role]}_EMAIL`]?.trim() || null : null
    return { role, quickLogin: getDemoCredentials(role) !== null, prefillEmail: email }
  })
}

/** A shortcut may only land on an account whose stored role equals the selected role. */
export function roleMatches(selected: DemoRole, actual: UserRole | null | undefined): boolean {
  return actual === selected
}

/**
 * Same-origin guard: the Origin header must be present and equal the request's own origin, and
 * Sec-Fetch-Site (when the browser sends it) must be same-origin.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  let own: string
  try {
    own = new URL(request.url).origin
  } catch {
    return false
  }
  if (origin !== own) return false
  const fetchSite = request.headers.get('sec-fetch-site')
  return fetchSite === null || fetchSite === 'same-origin'
}
