/**
 * Phase 7J — break-glass v1 request contracts. The browser never supplies a role or a patient id: the patient is
 * resolved on the server from an exact simulated-ABHA match, and authorization is decided in the database.
 */
import { z } from 'zod'

export const REASON_CODES = ['unconscious_or_unresponsive', 'life_threatening_condition', 'major_trauma',
  'altered_mental_status', 'unable_to_communicate'] as const
export const REASON_LABELS: Record<(typeof REASON_CODES)[number], string> = {
  unconscious_or_unresponsive: 'Unconscious or unresponsive', life_threatening_condition: 'Life-threatening condition',
  major_trauma: 'Major trauma', altered_mental_status: 'Altered mental status', unable_to_communicate: 'Unable to communicate',
}
export const SCOPE_TYPES = ['lab_report', 'prescription', 'radiology', 'discharge_summary', 'consultation_note',
  'surgery_report', 'vaccination', 'other'] as const
export const PATHWAYS = ['contact_verification', 'break_glass'] as const

const simulatedAbha = z.string().trim().regex(/^\d{2}-\d{4}-\d{4}-\d{4}$/, 'Enter the simulated ABHA number (xx-xxxx-xxxx-xxxx)')
export const identifySchema = z.object({ simulated_abha: simulatedAbha }).strict()
export const breakGlassRequestSchema = z.object({
  simulated_abha: simulatedAbha,
  reason_code: z.enum(REASON_CODES),
  justification: z.string().trim().min(30).max(500),
  scope: z.array(z.enum(SCOPE_TYPES)).min(1).max(3).refine(s => new Set(s).size === s.length, 'Duplicate scope'),
  pathway: z.enum(PATHWAYS),
  hospital_id: z.string().uuid(),
  acknowledge_consent_bypass: z.boolean().optional(),
}).strict().superRefine((r, ctx) => {
  if (r.pathway === 'break_glass' && r.acknowledge_consent_bypass !== true) {
    ctx.addIssue({ code: 'custom', message: 'Break-glass requires acknowledging that normal consent is bypassed' })
  }
})
/** Contact pathway: the fresh receipt from verifying the code for THIS request. Break-glass sends none (OTP never authorizes it). */
export const authorizeSchema = z.object({ verification_receipt: z.string().regex(/^[0-9a-f]{48}$/).optional() }).strict()
export const revokeSchema = z.object({ reason: z.string().trim().min(10).max(300) }).strict()
export type BreakGlassRequest = z.infer<typeof breakGlassRequestSchema>
