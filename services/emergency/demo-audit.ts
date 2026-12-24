/**
 * ABEHA — SYNTHETIC emergency-simulation events (Phase 7, persisted in Phase 7H via migration 007).
 *
 * Stored in `synthetic_demo_events` (is_synthetic = TRUE, append-only). These are demonstration events about
 * synthetic fixtures, NOT audit records: never written to access_logs, the blockchain outbox or Besu, and shown
 * in a separate, clearly labelled admin section. OTP/simulation events are written with the caller's session via
 * rpc_record_synthetic_demo_event; queue events are written by rpc_record_synthetic_queue_decision.
 */
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

if (typeof window !== 'undefined') {
  throw new Error('demo-audit must only run on the server')
}

export type DemoEventType =
  | 'queue_reviewed' | 'queue_priority_override' | 'queue_reassessment_note'
  | 'contact_verification_succeeded' | 'simulated_emergency_access_granted' | 'simulated_emergency_access_denied'

export interface DemoEvent {
  id: string
  at: string
  type: DemoEventType
  actor: string // short pseudonymous actor tag, never an email or full user id
  subject: string // synthetic reference, e.g. SYN-ED-004
  detail: string
  synthetic: true
}

export function actorTag(userId: string): string {
  return `user-${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 8)}`
}

export class DemoEventError extends Error {}

/** Records an OTP / simulated-authorization demonstration event. Throws if it cannot be persisted. */
export async function recordDemoEvent(
  supabase: SupabaseClient,
  type: Extract<DemoEventType, 'contact_verification_succeeded' | 'simulated_emergency_access_granted' | 'simulated_emergency_access_denied'>,
  subject: string, detail: string,
): Promise<void> {
  const { error } = await supabase.rpc('rpc_record_synthetic_demo_event', {
    p_event_type: type, p_subject_ref: subject, p_detail: detail.slice(0, 300) })
  if (error) throw new DemoEventError('Synthetic demonstration event could not be recorded')
}

/** Latest demonstration events for the admin page (caller supplies an admin-capable client). */
export async function listDemoEvents(supabase: SupabaseClient, limit = 25): Promise<DemoEvent[]> {
  const { data, error } = await supabase.from('synthetic_demo_events')
    .select('id, event_type, actor_id, subject_ref, detail, created_at, is_synthetic')
    .order('created_at', { ascending: false }).limit(limit)
  if (error || !data) return []
  return data.filter(r => r.is_synthetic === true).map(r => ({ id: r.id, at: r.created_at, type: r.event_type, actor: actorTag(r.actor_id),
    subject: r.subject_ref, detail: r.detail, synthetic: true as const }))
}
