/**
 * Phase 7 synthetic demonstration contracts: ED queue suggestion, clinician decisions, history highlights and
 * the OTP-gated emergency-access SIMULATION. Synthetic fixtures only; nothing here authorizes real access.
 */
import { z } from 'zod'
import { riskResponseSchema } from '@/lib/ai-demo'

export const QUEUE_DEMO_ROLES = ['doctor', 'admin'] as const
export const QUEUE_LABEL = 'Experimental AI-assisted queue suggestion — synthetic model, not clinically validated.'
export const queueReference = z.string().regex(/^SYN-ED-\d{3}$/)
export const historyReference = z.string().regex(/^SYN-HX-[A-Z]{2,20}$/)

export const aiQueueSchema = z.object({
  dataset: z.literal('abeha-synthetic-queue-v1'),
  label: z.literal(QUEUE_LABEL),
  sort_policy: z.literal('synthetic_risk_score_desc_then_arrival_then_reference'),
  entries: z.array(z.object({
    queue_position: z.number().int().min(1), reference: queueReference, arrival_time: z.string().datetime({ offset: true }),
    chief_complaint: z.string().max(120), risk: riskResponseSchema,
  }).strict()).max(50),
  clinician_review_required: z.literal(true),
  access_authorized: z.literal(false),
}).strict().superRefine((queue, ctx) => {
  queue.entries.forEach((e, i) => {
    if (e.queue_position !== i + 1) ctx.addIssue({ code: 'custom', message: 'Queue positions must be sequential', path: ['entries', i] })
    if (i > 0 && e.risk.risk_score > queue.entries[i - 1].risk.risk_score) {
      ctx.addIssue({ code: 'custom', message: 'Entries must be ordered by synthetic score', path: ['entries', i] })
    }
  })
})
export type AiQueue = z.infer<typeof aiQueueSchema>

export const CLINICIAN_PRIORITIES = ['immediate', 'urgent', 'standard', 'non_urgent'] as const
// expected_version: the persisted decision version the clinician saw; stale versions are rejected (409).
const expectedVersion = z.number().int().min(0).max(1_000_000)
export const decisionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('mark_reviewed'), reference: queueReference, expected_version: expectedVersion }).strict(),
  z.object({ action: z.literal('override_priority'), reference: queueReference, expected_version: expectedVersion,
    priority: z.enum(CLINICIAN_PRIORITIES), reason: z.string().trim().min(10).max(300) }).strict(),
  z.object({ action: z.literal('reassessment_note'), reference: queueReference, expected_version: expectedVersion,
    note: z.string().trim().min(5).max(500) }).strict(),
])
export type DecisionRequest = z.infer<typeof decisionRequestSchema>

const sourceId = z.string().regex(/^SRC-\d{2}$/)
const highlight = z.object({
  category: z.enum(['condition', 'diagnosis_or_finding', 'medication', 'laboratory', 'allergy']),
  text: z.string().max(300), evidence: z.string().max(400), source_id: sourceId, documented_on: z.string().date(),
  flags: z.array(z.enum(['abnormal', 'outdated', 'time_limited_course', 'repeated_across_sources'])).max(4),
  status: z.literal('historical_unverified'),
}).strict()
export const historyResponseSchema = z.object({
  dataset: z.literal('abeha-synthetic-history-v1'), patient_reference: historyReference, display_name: z.string().max(80),
  documented_conditions: z.array(highlight).max(50), previous_diagnoses_and_findings: z.array(highlight).max(50),
  historical_medications: z.array(highlight).max(50), laboratory_findings: z.array(highlight).max(50),
  normal_laboratory_results_count: z.number().int().min(0), allergies: z.array(highlight).max(20),
  missing_information: z.array(z.string().max(120)).max(20),
  conflicts_or_outdated: z.array(z.object({
    kind: z.enum(['condition_severity_changed', 'allergy_mismatch', 'date_mismatch']), description: z.string().max(400),
    source_ids: z.array(sourceId).max(10),
  }).strict()).max(20),
  sources: z.array(z.object({ source_id: sourceId, doc_id: z.string().max(40), title: z.string().max(120),
    file: z.string().max(120), page: z.number().int().min(1), date: z.string().date() }).strict()).max(50),
  method: z.literal('deterministic-structured-extraction-v1'), llm_used: z.literal(false), historical_only: z.literal(true),
  human_verification_status: z.literal('not_verified'), doctor_verification_required: z.literal(true),
  treatment_recommendations: z.array(z.string()).max(0), access_authorized: z.literal(false), disclaimer: z.string().max(400),
}).strict().superRefine((h, ctx) => {
  // Every highlight must cite a listed source document.
  const ids = new Set(h.sources.map(s => s.source_id))
  const items = [...h.documented_conditions, ...h.previous_diagnoses_and_findings, ...h.historical_medications,
    ...h.laboratory_findings, ...h.allergies]
  if (items.some(i => !ids.has(i.source_id))) ctx.addIssue({ code: 'custom', message: 'Highlight cites an unknown source' })
})
export type HistoryHighlights = z.infer<typeof historyResponseSchema>
export const historyPatientsSchema = z.array(z.object({ reference: historyReference, display_name: z.string().max(80),
  source_count: z.number().int().min(0) }).strict()).max(20)

// Phase 7I — source-grounded history summary (optional MedGemma; labelled rule-based fallback).
export const MEDGEMMA_MODEL_ID = 'google/medgemma-1.5-4b-it'
const missingCategory = z.enum(['Immunisation history', 'Surgical history', 'Family history', 'Renal function (creatinine / urea)',
  'Medication reconciliation (which medicines are current)'])
const finding = z.object({
  finding: z.string().min(2).max(120), detail: z.string().min(2).max(300),
  status: z.enum(['historical', 'unknown', 'conflicting']), // 'current_verified' is never accepted from historical documents
  source_id: sourceId, source_doc_id: z.string().max(40), source_page: z.number().int().min(1).max(500),
  document_date: z.string().date(), quote: z.string().min(8).max(400),
  verification_status: z.literal('source_quote_verified'),
}).strict()
export const historySummarySchema = z.object({
  dataset: z.literal('abeha-synthetic-history-v1'), patient_reference: historyReference, display_name: z.string().max(80),
  document_summary: z.array(z.object({ source_id: sourceId, key_points: z.array(finding).max(10) }).strict()).max(10),
  historical_conditions: z.array(finding).max(40), medication_history: z.array(finding).max(40),
  allergies: z.array(finding).max(10), important_findings: z.array(finding).max(40),
  missing_information: z.array(missingCategory).max(5),
  conflicting_information: z.array(z.object({ description: z.string().min(5).max(300), quotes: z.array(finding).min(2).max(6) }).strict()).max(10),
  source_references: z.array(z.object({ source_id: sourceId, doc_id: z.string().max(40), title: z.string().max(120),
    file: z.string().max(120), page: z.number().int().min(1), date: z.string().date() }).strict()).min(1).max(50),
  human_review_required: z.literal(true), treatment_recommendations: z.array(z.string()).max(0),
  model_metadata: z.object({
    engine: z.enum(['medgemma', 'rule_based_fallback']), llm_used: z.boolean(),
    model_id: z.literal(MEDGEMMA_MODEL_ID).nullable(), revision: z.string().regex(/^[0-9a-f]{40}$/).nullable(),
    inference_mode: z.enum(['local_transformers_cpu', 'local_transformers_cuda', 'injected_test_generator', 'none']),
    fallback_reason: z.enum(['disabled', 'not_ready', 'inference_failed', 'invalid_json', 'schema_invalid', 'grounding_failed']).nullable(),
    rejected_reasons: z.array(z.string().max(200)).max(20),
  }).strict(),
  access_authorized: z.literal(false),
  disclaimer: z.string().includes('requires doctor verification'),
}).strict().superRefine((s, ctx) => {
  const m = s.model_metadata
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (m.engine === 'medgemma' && (!m.llm_used || !m.model_id || !m.revision || m.fallback_reason !== null || m.inference_mode === 'none')) {
    issue('A MedGemma result must name the model, pinned revision and local inference mode')
  }
  if (m.engine === 'rule_based_fallback' && (m.llm_used || m.model_id !== null || m.revision !== null || m.inference_mode !== 'none' || !m.fallback_reason)) {
    issue('A fallback result must not claim model output and must state why it fell back')
  }
  const ids = new Set(s.source_references.map(r => r.source_id))
  const all = [...s.historical_conditions, ...s.medication_history, ...s.allergies, ...s.important_findings,
    ...s.document_summary.flatMap(d => d.key_points), ...s.conflicting_information.flatMap(c => c.quotes)]
  if (all.some(f => !ids.has(f.source_id))) issue('A finding cites an unlisted source')
  if (s.medication_history.some(f => f.status === 'conflicting')) issue('Medication history must be historical or unknown')
})
export type HistorySummary = z.infer<typeof historySummarySchema>

export const simulationRequestSchema = z.object({
  verification_receipt: z.string().regex(/^[0-9a-f]{48}$/),
  patient_id: z.string().uuid(),
  reason: z.string().trim().min(20).max(300),
}).strict()

/** Fixed synthetic preview returned by the simulation. Never read from Supabase medical_records or IPFS. */
export const SYNTHETIC_EMERGENCY_PREVIEW = {
  patient: 'Alice Patient (Synthetic Persona)',
  blood_group: 'O+',
  allergies: 'Penicillin, Aspirin (mild urticaria)',
  historical_conditions: ['Asthma (documented 21/10/2026 as mild persistent; doctor to verify)'],
  record_titles: ['Inpatient Trauma Observation & Discharge Summary (14/08/2026)', 'Complete Blood Count & Liver Function Panel (13/08/2026)',
    'Non-Contrast CT Head & Cervical Spine (13/08/2026)', 'Outpatient Consultation - Respiratory Clinic (21/10/2026)'],
} as const
