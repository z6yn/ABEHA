/**
 * ABEHA Phase 7K — emergency permission administration and post-event review (migration 009).
 *
 * Every call runs with the CALLER'S OWN session (user client), never the service role: the SECURITY DEFINER RPCs
 * identify the original caller with auth.uid() and check the admin / reviewer role in the database. Accounts and
 * roles are never created or changed here; only existing emergency_personnel accounts are eligible, self-grants and
 * other-hospital changes are rejected, and every grant / revoke / review is written to an append-only table.
 * Managing permissions never turns on ENABLE_EMERGENCY_ACCESS.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

if (typeof window !== 'undefined') {
  throw new Error('emergency admin service must only run on the server')
}

export class AdminActionError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message) }
}

const reason = z.string().trim().min(10).max(300)
export const grantSchema = z.object({
  target_user_id: z.string().uuid(), hospital_id: z.string().uuid(),
  allow_contact_verification: z.boolean(), allow_break_glass: z.boolean(), reason,
}).strict().refine((g) => g.allow_contact_verification || g.allow_break_glass, 'Select at least one permitted pathway')
export const revokeSchema = z.object({ target_user_id: z.string().uuid(), reason }).strict()
export const REVIEW_STATUSES = ['reviewed', 'follow_up_required', 'flagged_for_investigation'] as const
export const reviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES), finding: z.string().trim().min(10).max(1000),
  follow_up: z.string().trim().max(500).optional(),
}).strict().refine((r) => r.status !== 'follow_up_required' || (r.follow_up ?? '').length >= 5, 'Follow-up details are required')

/** Maps the database's fixed, author-written exception prefixes to safe responses; anything else is generic. */
export function mapDbError(error: { message?: string } | null): AdminActionError {
  const msg = error?.message ?? ''
  const m = /^(Unauthorized|Forbidden|Invalid): (.{1,160})$/.exec(msg)
  if (!m) return new AdminActionError(503, 'UNAVAILABLE', 'The action could not be processed')
  const status = m[1] === 'Unauthorized' ? 401 : m[1] === 'Forbidden' ? 403 : 400
  return new AdminActionError(status, m[1].toUpperCase(), m[2])
}

export async function listEmergencyPersonnel(client: SupabaseClient) {
  const { data, error } = await client.rpc('rpc_admin_list_emergency_personnel')
  if (error) throw mapDbError(error)
  return (data ?? []) as {
    user_id: string; full_name: string; email: string | null; hospital_id: string | null; hospital_name: string | null; active: boolean | null
    allow_contact_verification: boolean | null; allow_break_glass: boolean | null; granted_at: string | null; revoked_at: string | null
  }[]
}

/** Permission history, read through RLS (administrators only). */
export async function listPermissionEvents(client: SupabaseClient, limit = 50) {
  const { data } = await client.from('emergency_permission_events')
    .select('id, admin_id, target_user_id, hospital_id, action, allow_contact_verification, allow_break_glass, reason, created_at')
    .order('created_at', { ascending: false }).limit(limit)
  return data ?? []
}

export async function listHospitals(client: SupabaseClient) {
  const { data } = await client.from('hospitals').select('id, name').order('name')
  return (data ?? []) as { id: string; name: string }[]
}

export async function grantPermission(client: SupabaseClient, input: z.infer<typeof grantSchema>) {
  const { data, error } = await client.rpc('rpc_admin_grant_emergency_permission', {
    p_target: input.target_user_id, p_hospital: input.hospital_id, p_allow_contact: input.allow_contact_verification,
    p_allow_break_glass: input.allow_break_glass, p_reason: input.reason })
  if (error) throw mapDbError(error)
  return data as { status: 'granted' }
}

export async function revokePermission(client: SupabaseClient, input: z.infer<typeof revokeSchema>) {
  const { data, error } = await client.rpc('rpc_admin_revoke_emergency_permission', { p_target: input.target_user_id, p_reason: input.reason })
  if (error) throw mapDbError(error)
  return data as { status: 'revoked' }
}

export async function listReviews(client: SupabaseClient) {
  const { data, error } = await client.rpc('rpc_emergency_review_list')
  if (error) throw mapDbError(error)
  return (data ?? []) as Record<string, unknown>[]
}

export async function addReview(client: SupabaseClient, requestId: string, input: z.infer<typeof reviewSchema>) {
  const { data, error } = await client.rpc('rpc_emergency_review_add', {
    p_request_id: requestId, p_status: input.status, p_finding: input.finding, p_follow_up: input.follow_up ?? null })
  if (error) throw mapDbError(error)
  return data as { status: 'recorded' }
}
