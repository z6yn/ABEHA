import { z } from 'zod'
import fixtures from '@/ai-service/data/demo.json'

export const AI_DEMO_ROLES = ['doctor', 'hospital_staff', 'emergency_personnel', 'admin'] as const
export const demoCases = fixtures.cases
export const identityFields = ['name', 'mobile', 'simulated_abha', 'date_of_birth', 'gender', 'city'] as const
export const demoRequestSchema = z.object({
  case_id: z.enum(['stable', 'partial', 'ambiguous', 'conflict']),
  mode: z.enum(['identity', 'risk']),
  fields: z.array(z.enum(identityFields)).min(1).max(6).optional(),
}).strict()
const disclaimer = z.string().min(30).max(500)
export const reviewReasons = ['no_strong_identifier_supplied', 'strong_identifier_mismatch', 'strong_identifier_not_unique',
  'supplied_field_conflict', 'supplied_field_not_matched', 'ranking_ambiguous', 'ranking_low_confidence', 'no_candidates'] as const
export const inputReviewReasons = ['heart_rate_context_not_provided', 'heart_rate_context_unknown', 'heart_rate_after_activity',
  'heart_rate_reference_not_age_adjusted', 'feature_saturated', 'value_at_validation_limit'] as const
export const identityResponseSchema = z.object({
  dataset: z.literal('abeha-synthetic-v1'),
  candidates: z.array(z.object({
    candidate_reference: z.string().regex(/^SYN-P\d{3}$/), display_name: z.string().max(80),
    similarity_score: z.number().min(0).max(100), matched_fields: z.array(z.enum(identityFields)).max(6),
    missing_fields: z.array(z.enum(identityFields)).max(6), conflicting_fields: z.array(z.enum(identityFields)).max(6),
    explanation: z.string().max(1200), ambiguous: z.boolean(),
  }).strict()).max(5),
  ambiguous: z.boolean(), low_confidence: z.boolean(),
  // Separate from ranking: evidence support for the top-ranked candidate. Never identity verification.
  confirmation_assessment: z.object({
    status: z.enum(['strongly_supported', 'human_review_required']),
    assessed_candidate_reference: z.string().regex(/^SYN-P\d{3}$/).nullable(),
    supporting_identifiers: z.array(z.enum(['simulated_abha', 'mobile'])).max(2),
    review_reasons: z.array(z.enum(reviewReasons)).max(reviewReasons.length),
    policy_version: z.literal('strong-identifier-v1'), identity_verified: z.literal(false),
    human_confirmation_required: z.literal(true), access_authorized: z.literal(false), note: z.string().max(500),
  }).strict(),
  human_confirmation_required: z.literal(true),
  access_authorized: z.literal(false), algorithm_version: z.literal('weighted-indel-v1'), disclaimer,
}).strict().superRefine((result, ctx) => {
  // Reject upstream results whose ranking and confirmation assessment contradict each other.
  const a = result.confirmation_assessment
  const top = result.candidates[0]
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message, path: ['confirmation_assessment'] })
  if (result.candidates.some((c, i) => i > 0 && c.similarity_score > result.candidates[i - 1].similarity_score)) {
    ctx.addIssue({ code: 'custom', message: 'Candidates must be ranked by similarity', path: ['candidates'] })
  }
  if ((a.assessed_candidate_reference ?? null) !== (top?.candidate_reference ?? null)) issue('Assessment must refer to the top-ranked candidate')
  if (!top && !a.review_reasons.includes('no_candidates')) issue('An empty ranking must report no_candidates')
  if (a.status === 'strongly_supported') {
    if (a.review_reasons.length || !a.supporting_identifiers.length) issue('Strong support needs a strong identifier and no review reasons')
    if (result.ambiguous || result.low_confidence || !top || top.conflicting_fields.length) issue('Strong support contradicts the ranking flags')
  } else if (!a.review_reasons.length || a.supporting_identifiers.length) {
    issue('Human review must state its reasons and claim no supporting identifiers')
  }
})
// Same names, clip points and priority bands as ai-service/app/risk.py (unchanged, mirrored only for validation).
export const riskFeatures = ['oxygen_deficit', 'pulse_deviation', 'pressure_deficit', 'unconscious', 'injury_severity',
  'history_risk_count', 'context', 'age_context'] as const
const contextReasons = { not_provided: 'heart_rate_context_not_provided', unknown: 'heart_rate_context_unknown',
  after_activity: 'heart_rate_after_activity', resting: null } as const
export function priorityForScore(score: number) {
  return score >= 75 ? 'critical' : score >= 50 ? 'high' : score >= 25 ? 'moderate' : 'low'
}
export const riskResponseSchema = z.object({
  risk_score: z.number().min(0).max(100), priority: z.enum(['low', 'moderate', 'high', 'critical']),
  factors: z.array(z.object({feature: z.enum(riskFeatures), contribution: z.number().min(0).max(100),
    explanation: z.string().max(200)}).strict()).max(8),
  baseline_score: z.number().min(0).max(100), model_version: z.literal('synthetic-linear-v1-seed42'),
  assessed_at: z.string().datetime(),
  // Separate from the score: input suitability flags. Never changes the score or authorizes anything.
  input_assessment: z.object({
    status: z.enum(['no_input_flags', 'input_review_recommended']),
    review_reasons: z.array(z.enum(inputReviewReasons)).max(inputReviewReasons.length),
    heart_rate_context: z.enum(['resting', 'after_activity', 'unknown', 'not_provided']),
    heart_rate_reference: z.literal('fixed_80_bpm_all_ages'),
    saturated_features: z.array(z.enum(riskFeatures)).max(8),
    fields_at_validation_limit: z.array(z.enum(['heart_rate', 'systolic_bp', 'oxygen_saturation', 'age'])).max(4),
    zero_contribution_features: z.array(z.enum(riskFeatures)).max(8),
    model_limitations: z.array(z.enum(['synthetic_formula_labels', 'no_clinical_validation', 'heart_rate_reference_fixed_80_all_ages',
      'heart_rate_context_not_used_in_score', 'high_systolic_pressure_not_scored'])).max(5),
    clinical_validation: z.literal('none'), human_clinical_assessment_required: z.literal(true),
    access_authorized: z.literal(false), note: z.string().max(500),
  }).strict(),
  access_authorized: z.literal(false), disclaimer,
}).strict().superRefine((result, ctx) => {
  // Reject upstream results whose score, urgency band and input assessment contradict each other.
  const a = result.input_assessment
  const issue = (message: string, path: string[] = ['input_assessment']) => ctx.addIssue({ code: 'custom', message, path })
  if (result.priority !== priorityForScore(result.risk_score)) issue('Priority does not match the score band', ['priority'])
  const shown = result.factors.map(f => f.feature)
  if (new Set([...shown, ...a.zero_contribution_features]).size !== shown.length + a.zero_contribution_features.length) {
    issue('A feature cannot be both a factor and a zero contribution')
  }
  if ((a.status === 'no_input_flags') !== (a.review_reasons.length === 0)) issue('Status contradicts the review reasons')
  const expected = contextReasons[a.heart_rate_context]
  const contextFlags = a.review_reasons.filter(r => (Object.values(contextReasons) as (string | null)[]).includes(r))
  if (contextFlags.length !== (expected ? 1 : 0) || (expected && contextFlags[0] !== expected)) {
    issue('Heart-rate context must be reported, never silently cleared')
  }
  if ((a.saturated_features.length > 0) !== a.review_reasons.includes('feature_saturated')) issue('Saturation flag mismatch')
  if ((a.fields_at_validation_limit.length > 0) !== a.review_reasons.includes('value_at_validation_limit')) issue('Validation-limit flag mismatch')
  if (!a.model_limitations.includes('synthetic_formula_labels') || !a.model_limitations.includes('no_clinical_validation')) {
    issue('Synthetic-label and no-clinical-validation limitations must be disclosed')
  }
})
export type IdentityResult = z.infer<typeof identityResponseSchema>
export type RiskResult = z.infer<typeof riskResponseSchema>
