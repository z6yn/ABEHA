/**
 * ABEHA Phase 7J → 7K — emergency access server service (database policy 'break-glass-v2', migration 009).
 *
 * All decisions are made by SECURITY DEFINER RPCs (service_role only) with the actor id taken from the authenticated
 * session. An authorized emergency actor is role 'emergency_personnel' PLUS an active, administrator-granted,
 * hospital-specific permission that explicitly allows the chosen pathway; break-glass is never inferred from the role.
 * Contact pathway: the single-use OTP receipt is consumed inside the authorization transaction, bound to the request,
 * actor, session and patient — it is an input to authorization, never authorization by itself and never usable for
 * break-glass. Real record access additionally requires ENABLE_EMERGENCY_ACCESS=true (currently false).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/services/supabase/server'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { receiptDigest, sessionDigest } from '@/services/emergency/demo-otp'
import type { BreakGlassRequest } from '@/lib/break-glass'

if (typeof window !== 'undefined') {
  throw new Error('break-glass must only run on the server')
}

export const POLICY_VERSIONS = ['break-glass-v1', 'break-glass-v2'] as const

export class BreakGlassError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message) }
}

async function service(): Promise<SupabaseClient> {
  return (await createServiceClient()) as unknown as SupabaseClient
}

function mask(name: string): string {
  return name.split(/\s+/).map(w => (w.startsWith('(') ? w : w[0] + '•'.repeat(Math.max(1, w.length - 1)))).join(' ')
}

/** Exact simulated-ABHA lookup. Exactly one match is required; anything else needs human resolution. */
export async function identifyPatient(simulatedAbha: string) {
  const { data, error } = await (await service()).from('patients').select('id, full_name').eq('abha_id', simulatedAbha).limit(3)
  if (error) throw new BreakGlassError(503, 'UNAVAILABLE', 'Patient lookup unavailable')
  const rows = data ?? []
  if (rows.length === 0) return { status: 'not_found' as const }
  if (rows.length > 1) return { status: 'ambiguous' as const, candidates: rows.length }
  return { status: 'identified' as const, patient_id: rows[0].id as string, display: mask(rows[0].full_name as string),
    basis: 'exact_simulated_abha_match' as const }
}

/** The caller's own permission row (hospital and allowed pathways) — status only, never other actors'. */
export async function getMyPermission(actorId: string) {
  const { data, error } = await (await service()).from('emergency_actor_permissions')
    .select('hospital_id, active, revoked_at, allow_contact_verification, allow_break_glass, hospitals(name)')
    .eq('user_id', actorId).maybeSingle()
  if (error) throw new BreakGlassError(503, 'UNAVAILABLE', 'Permission status unavailable')
  if (!data) return { status: 'none' as const }
  const hospital = (data as { hospitals?: { name?: string } | { name?: string }[] }).hospitals
  const hospitalName = Array.isArray(hospital) ? hospital[0]?.name : hospital?.name
  const active = data.active === true && !data.revoked_at
  return { status: active ? 'active' as const : 'inactive' as const, hospital_id: data.hospital_id as string,
    hospital_name: hospitalName ?? null, allow_contact_verification: active && data.allow_contact_verification === true,
    allow_break_glass: active && data.allow_break_glass === true }
}

export async function createRequest(actorId: string, patientId: string, input: BreakGlassRequest) {
  const { data, error } = await (await service()).rpc('rpc_emergency_v3_create_request', {
    p_actor_user_id: actorId, p_patient_id: patientId, p_hospital_id: input.hospital_id, p_reason_code: input.reason_code,
    p_justification: input.justification, p_scope: input.scope, p_pathway: input.pathway,
    p_identity_basis: 'exact_simulated_abha_match',
  })
  if (error || !data) throw new BreakGlassError(503, 'UNAVAILABLE', 'Emergency request could not be processed')
  return data as { status: 'pending' | 'denied'; request_id?: string; reason?: string }
}

/** Authorization; the raw receipt and session id are turned into keyed digests here and never stored or logged. */
export async function authorizeRequest(actorId: string, requestId: string, sessionId: string, receipt: string | null) {
  const { data, error } = await (await service()).rpc('rpc_emergency_v3_authorize', {
    p_actor_user_id: actorId, p_request_id: requestId, p_feature_enabled: isEmergencyWorkflowEnabled(),
    p_receipt_hash: receipt ? receiptDigest(receipt) : null, p_session_hash: sessionDigest(sessionId), p_duration_minutes: 30 })
  if (error || !data) throw new BreakGlassError(503, 'UNAVAILABLE', 'Authorization could not be processed')
  return data as { status: 'granted' | 'denied'; reason?: string; expires_at?: string; scope?: string[] }
}

export async function listGrantRecords(actorId: string, requestId: string) {
  const { data, error } = await (await service()).rpc('rpc_emergency_v3_list_records', {
    p_actor_user_id: actorId, p_request_id: requestId, p_feature_enabled: isEmergencyWorkflowEnabled() })
  if (error || !data) throw new BreakGlassError(503, 'UNAVAILABLE', 'Records could not be listed')
  return data as { status: 'granted' | 'denied'; reason?: string; records?: { id: string; title: string; record_type: string; record_date: string | null }[] }
}

export type AccessDecision = {
  status: 'granted' | 'denied'; reason?: string
  record?: { id: string; patient_id: string; file_name?: string; file_mime_type?: string; file_size?: number | string }
  descriptor?: { ipfs_cid: string | null; encryption_key_ref: string | null }
}

/** Server-only: the descriptor in the result must never be forwarded to the browser. */
export async function accessRecord(actorId: string, requestId: string, recordId: string): Promise<AccessDecision> {
  const { data, error } = await (await service()).rpc('rpc_emergency_v3_access_record', {
    p_actor_user_id: actorId, p_request_id: requestId, p_record_id: recordId, p_feature_enabled: isEmergencyWorkflowEnabled() })
  if (error || !data) throw new BreakGlassError(503, 'UNAVAILABLE', 'Record access could not be processed')
  return data as AccessDecision
}

export type DeliveryOutcome = 'delivered' | 'no_document' | 'storage_unavailable' | 'integrity_failure'
export async function recordDelivery(actorId: string, requestId: string, outcome: DeliveryOutcome) {
  const { error } = await (await service()).rpc('rpc_emergency_v3_record_delivery', {
    p_actor_user_id: actorId, p_request_id: requestId, p_delivered: outcome === 'delivered', p_outcome: outcome })
  if (error) throw new BreakGlassError(503, 'EVENT_NOT_RECORDED', 'Delivery outcome could not be recorded')
}

export async function revokeRequest(actorId: string, requestId: string, reason: string) {
  const { data, error } = await (await service()).rpc('rpc_emergency_v2_revoke', {
    p_actor_user_id: actorId, p_request_id: requestId, p_reason: reason })
  if (error || !data) throw new BreakGlassError(503, 'UNAVAILABLE', 'Revocation could not be processed')
  return data as { status: 'revoked' | 'denied'; reason?: string }
}

/** Requests visible to the caller under existing RLS (own requests; admins see all). */
export async function listMyRequests(userClient: SupabaseClient) {
  const { data } = await userClient.from('emergency_requests')
    .select('id, status, pathway, reason_code, allowed_record_types, hospital_id, created_at, approved_at, expires_at, closed_at, closure_reason, decision_reason, contact_verified_at, consent_bypass_acknowledged, post_event_review_required, post_event_reviewed_at, policy_version')
    .in('policy_version', POLICY_VERSIONS as unknown as string[]).order('created_at', { ascending: false }).limit(20)
  return data ?? []
}

/** Emergency workflow audit visible to the caller under RLS (own rows; admins see all). */
export async function listAudit(userClient: SupabaseClient, limit = 30) {
  const { data } = await userClient.from('emergency_access_audit')
    .select('id, event_type, outcome, detail, reason_code, scope, emergency_request_id, created_at')
    .order('created_at', { ascending: false }).limit(limit)
  return data ?? []
}
