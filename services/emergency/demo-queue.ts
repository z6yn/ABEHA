/**
 * Phase 7/7H — synthetic ED queue: AI suggestion from FastAPI (unchanged risk model) + persisted clinician
 * decisions (migration 007: synthetic_queue_encounters / synthetic_queue_decision_events).
 *
 * Reads and writes use the caller's own Supabase session, so RLS applies (doctor/admin) and the SECURITY
 * DEFINER RPC re-checks the role. The AI suggestion is fetched fresh and never merged into the decision fields;
 * each decision snapshots the AI score it was made against in separate columns. Decisions carry the version they
 * were based on; a stale version is rejected (409) instead of overwriting another clinician's decision.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { aiQueueSchema, type AiQueue, type DecisionRequest, CLINICIAN_PRIORITIES } from '@/lib/emergency-demo'
import { DemoError, localServiceUrl, readLimitedJson } from '@/services/ai/demo-service'
import { actorTag } from '@/services/emergency/demo-audit'

if (typeof window !== 'undefined') {
  throw new Error('demo-queue must only run on the server')
}

type Priority = (typeof CLINICIAN_PRIORITIES)[number]
export interface DecisionEvent {
  at: string
  by: string
  event_type: 'reviewed' | 'priority_override' | 'reassessment_note'
  previous_priority: Priority | null
  new_priority: Priority | null
  reason: string | null
  note: string | null
  ai_risk_score: number | null
  ai_priority: string | null
}
export interface ClinicianDecision {
  version: number
  reviewed: boolean
  reviewed_by: string | null
  reviewed_at: string | null
  clinician_priority: Priority | null
  override_reason: string | null
  overridden_by: string | null
  notes: { at: string; by: string; note: string }[]
  history: DecisionEvent[]
  last_updated_at: string | null
  assigned_doctor: string | null
}

const tag = (id: string | null) => (id ? actorTag(id) : null)
const empty = (): ClinicianDecision => ({ version: 0, reviewed: false, reviewed_by: null, reviewed_at: null, clinician_priority: null,
  override_reason: null, overridden_by: null, notes: [], history: [], last_updated_at: null, assigned_doctor: null })

export async function fetchAiQueue(fetcher: typeof fetch = fetch): Promise<AiQueue> {
  const base = localServiceUrl()
  try {
    const response = await fetcher(new URL('/api/v1/queue/synthetic', base), {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error('Upstream unavailable')
    return aiQueueSchema.parse(await readLimitedJson(response, 131072))
  } catch {
    throw new DemoError(503, 'AI_UNAVAILABLE', 'Local AI service unavailable or returned an invalid queue. No suggestion was substituted.')
  }
}

/** Loads persisted decisions for the given synthetic references (RLS: doctor/admin only). */
export async function loadDecisions(supabase: SupabaseClient, references: string[]): Promise<Map<string, ClinicianDecision>> {
  const [{ data: rows, error: e1 }, { data: events, error: e2 }] = await Promise.all([
    supabase.from('synthetic_queue_encounters').select('*').in('encounter_ref', references),
    supabase.from('synthetic_queue_decision_events').select('*').in('encounter_ref', references).order('created_at', { ascending: true }),
  ])
  if (e1 || e2) throw new DemoError(503, 'PERSISTENCE_UNAVAILABLE', 'Clinician decisions could not be loaded. No decision was assumed.')
  const out = new Map<string, ClinicianDecision>()
  for (const row of rows ?? []) {
    out.set(row.encounter_ref, { ...empty(), version: row.version, reviewed: row.reviewed, reviewed_by: tag(row.reviewed_by),
      reviewed_at: row.reviewed_at, clinician_priority: row.clinician_priority, override_reason: row.override_reason,
      overridden_by: tag(row.overridden_by), last_updated_at: row.updated_at, assigned_doctor: tag(row.assigned_clinician) })
  }
  for (const e of events ?? []) {
    const d = out.get(e.encounter_ref)
    if (!d) continue
    const event: DecisionEvent = { at: e.created_at, by: actorTag(e.clinician_id), event_type: e.event_type,
      previous_priority: e.previous_priority, new_priority: e.new_priority, reason: e.reason, note: e.note,
      ai_risk_score: e.ai_risk_score === null ? null : Number(e.ai_risk_score), ai_priority: e.ai_priority }
    d.history.push(event)
    if (e.event_type === 'reassessment_note') d.notes.push({ at: e.created_at, by: event.by, note: e.note })
  }
  return out
}

/** AI suggestion and persisted clinician decision side by side; decisions never change the AI order. */
export async function mergeQueue(queue: AiQueue, supabase: SupabaseClient) {
  const decisions = await loadDecisions(supabase, queue.entries.map(e => e.reference))
  return {
    label: queue.label, sort_policy: queue.sort_policy, access_authorized: false as const, persistence: 'database' as const,
    entries: queue.entries.map(e => ({ ai_suggestion: e, clinician: decisions.get(e.reference) ?? empty() })),
  }
}

const ACTION = { mark_reviewed: 'reviewed', override_priority: 'priority_override', reassessment_note: 'reassessment_note' } as const

function mapRpcError(message: string): DemoError {
  if (message.startsWith('Conflict:')) return new DemoError(409, 'CONFLICT', 'This entry changed since you loaded it. Reload to see the latest clinician decision.')
  if (message.startsWith('Forbidden:')) return new DemoError(403, 'FORBIDDEN', 'Only doctors or administrators may record queue decisions')
  if (message.startsWith('Unauthorized:')) return new DemoError(401, 'UNAUTHORIZED', 'Authentication required')
  if (message.startsWith('Invalid:')) return new DemoError(400, 'INVALID_INPUT', 'Invalid clinician decision')
  return new DemoError(503, 'PERSISTENCE_UNAVAILABLE', 'The decision could not be saved. Nothing was changed.')
}

/** Persists one clinician action through the RPC; returns the reloaded decision for that entry. */
export async function applyDecision(supabase: SupabaseClient, input: DecisionRequest, queue: AiQueue): Promise<ClinicianDecision> {
  const ai = queue.entries.find(e => e.reference === input.reference)
  if (!ai) throw new DemoError(404, 'NOT_FOUND', 'Unknown synthetic queue entry')
  const { error } = await supabase.rpc('rpc_record_synthetic_queue_decision', {
    p_encounter_ref: input.reference, p_action: ACTION[input.action], p_expected_version: input.expected_version,
    p_priority: input.action === 'override_priority' ? input.priority : null,
    p_reason: input.action === 'override_priority' ? input.reason : null,
    p_note: input.action === 'reassessment_note' ? input.note : null,
    p_ai_risk_score: ai.risk.risk_score, p_ai_priority: ai.risk.priority,
  })
  if (error) throw mapRpcError(error.message ?? '')
  return (await loadDecisions(supabase, [input.reference])).get(input.reference) ?? empty()
}
