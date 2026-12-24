/**
 * Emergency Command Centre: shared contract for the SYNTHETIC end-to-end demonstration workflow.
 *
 * Everything here describes fictional patients. The workflow never reads medical_records, never calls the real
 * emergency-access RPCs and never authorizes real access. Safe to import from client components.
 */
import { z } from 'zod'

export const WORKFLOW_ROLES = ['emergency_personnel', 'admin'] as const
/** Published demonstration PIN. Only the isolated synthetic workflow accepts it; the real OTP path has its own code. */
export const DEMO_PIN = '123456'
export const ACCESS_MINUTES = 30

export const STEPS = [
  { key: 'identify', label: 'Identify' },
  { key: 'verify', label: 'Verify' },
  { key: 'records', label: 'Medical Records' },
  { key: 'assessment', label: 'AI Assessment' },
  { key: 'queue', label: 'Priority Queue' },
] as const
export type StepKey = (typeof STEPS)[number]['key']

export const SCENARIO_IDS = ['roadside', 'spelling', 'namesake', 'transfer'] as const
export type ScenarioId = (typeof SCENARIO_IDS)[number]

export interface IdentifyFields {
  name: string
  mobile: string
  approx_age: string
  gender: string
  city: string
  simulated_abha: string
}
export interface Scenario {
  id: ScenarioId
  label: string
  summary: string
  arrival: string
  fields: IdentifyFields
  observations: Omit<Observations, 'age' | 'history_risk_count'>
}

const blank = { name: '', mobile: '', approx_age: '', gender: '', city: '', simulated_abha: '' }
export const SCENARIOS: Scenario[] = [
  { id: 'roadside', label: 'Unconscious road-collision patient', summary: 'Damaged phone and a partial name on a delivery slip',
    arrival: 'Unresponsive after road traffic collision',
    fields: { ...blank, name: 'Arjun Nair', mobile: '00000010x2', approx_age: '35', gender: 'male', city: 'Mangaluru' },
    observations: { heart_rate: 134, systolic_bp: 82, oxygen_saturation: 83, unconscious: true, injury_severity: 3, context: 'trauma', heart_rate_context: 'unknown' } },
  { id: 'spelling', label: 'Breathless patient, misheard name', summary: 'Incomplete surname and a masked phone number',
    arrival: 'Breathlessness and fever after transfer',
    fields: { ...blank, name: 'Meera Ra', mobile: '0000001xx3', approx_age: '65', gender: 'female', city: 'Kannur' },
    observations: { heart_rate: 118, systolic_bp: 94, oxygen_saturation: 88, unconscious: false, injury_severity: 0, context: 'transfer', heart_rate_context: 'resting' } },
  { id: 'namesake', label: 'Two people with the same name', summary: 'Name only: the match must stay ambiguous',
    arrival: 'Collapsed at a bus station',
    fields: { ...blank, name: 'Arjun Nair' },
    observations: { heart_rate: 112, systolic_bp: 98, oxygen_saturation: 92, unconscious: true, injury_severity: 1, context: 'other', heart_rate_context: 'unknown' } },
  { id: 'transfer', label: 'Planned transfer with full identifiers', summary: 'Simulated ABHA identifier available',
    arrival: 'Inter-facility transfer, chest discomfort',
    fields: { ...blank, name: 'Dev Menon', mobile: '0000001004', approx_age: '56', gender: 'male', city: 'Mangaluru', simulated_abha: 'SIM-ABEHA-0004' },
    observations: { heart_rate: 96, systolic_bp: 104, oxygen_saturation: 93, unconscious: false, injury_severity: 0, context: 'transfer', heart_rate_context: 'resting' } },
]

const optional = (max: number) => z.string().trim().max(max).default('')
export const identifyRequestSchema = z.object({
  scenario_id: z.enum(SCENARIO_IDS),
  fields: z.object({
    name: optional(80), mobile: optional(20), approx_age: optional(3),
    gender: z.enum(['', 'male', 'female', 'other']).default(''), city: optional(60), simulated_abha: optional(24),
  }).strict(),
}).strict()
export type IdentifyRequest = z.infer<typeof identifyRequestSchema>

export const createCaseSchema = z.object({
  match_id: z.string().uuid(), candidate_reference: z.string().regex(/^SYN-P\d{3}$/),
}).strict()

/** Same limits as ai-service RiskRequest. history_risk_count and age are filled in by the server, not typed. */
export const observationSchema = z.object({
  heart_rate: z.number().int().min(20).max(250), systolic_bp: z.number().int().min(40).max(250),
  oxygen_saturation: z.number().int().min(50).max(100), unconscious: z.boolean(), injury_severity: z.number().int().min(0).max(3),
  context: z.enum(['trauma', 'transfer', 'other']), heart_rate_context: z.enum(['resting', 'after_activity', 'unknown']),
}).strict()
export type ObservationInput = z.infer<typeof observationSchema>
export type Observations = ObservationInput & { age: number; history_risk_count: number }

export const caseActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send_otp') }).strict(),
  z.object({ action: z.literal('verify_otp'), code: z.string().regex(/^\d{6}$/) }).strict(),
  z.object({ action: z.literal('simulate_approval') }).strict(),
  z.object({ action: z.literal('assess'), observations: observationSchema }).strict(),
  z.object({ action: z.literal('enqueue') }).strict(),
  z.object({ action: z.literal('end_access') }).strict(),
])
export type CaseAction = z.infer<typeof caseActionSchema>

export type ResultSource = 'live_model' | 'demo_fallback'
export type RiskCategory = 'low' | 'moderate' | 'high' | 'critical'

export interface CandidateView {
  reference: string
  name: string
  score: number
  matched: string[]
  conflicts: string[]
  notSupplied: string[]
  ambiguous: boolean
  age: number
  gender: string
  city: string
  maskedMobile: string
  maskedAbha: string
  /** Compared by the web app only; approximate age is not an input to the matching service. */
  ageCheck: 'consistent' | 'differs' | 'not_supplied'
}
export interface MatchView {
  matchId: string
  source: ResultSource
  candidates: CandidateView[]
  ambiguous: boolean
  lowConfidence: boolean
  strongIdentifier: boolean
}

export interface AssessmentView {
  source: ResultSource
  score: number
  category: RiskCategory
  baseline: number
  factors: { label: string; points: number }[]
  modelVersion: string
  assessedAt: string
  observations: Observations
  reviewFlags: string[]
  summary: string[]
  missing: string[]
}

export interface WorkflowEvent { at: string; title: string; detail: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }

export type AccessStatus = 'none' | 'active' | 'expired' | 'ended'
export interface CaseView {
  id: string
  queueRef: string
  arrivalAt: string
  complaint: string
  patient: { reference: string; name: string; age: number; gender: string; city: string; bloodGroup: string }
  match: { score: number; matched: string[]; source: ResultSource } | null
  contact: { name: string; relationship: string; maskedMobile: string }
  otp: { status: 'not_sent' | 'sent' | 'verified' | 'locked' | 'expired'; attemptsRemaining: number; expiresAt: string | null }
  access: { status: AccessStatus; method: string | null; grantedAt: string | null; expiresAt: string | null }
  assessment: AssessmentView | null
  queued: boolean
  events: WorkflowEvent[]
}

export type RecordKind = 'mri' | 'ct' | 'xray' | 'lab' | 'report'
export interface PatientRecord {
  id: string
  kind: RecordKind
  title: string
  date: string
  hospital: string
  author: string
  findings: string[]
  labs?: { name: string; value: string; reference: string; flag?: 'high' | 'low' }[]
}
export interface ClinicalProfile {
  bloodGroup: string
  contact: { name: string; relationship: string; mobile: string }
  allergies: { substance: string; reaction: string; severe: boolean }[]
  conditions: { name: string; detail: string }[]
  diagnoses: { date: string; title: string; hospital: string }[]
  medications: { name: string; dose: string; note: string }[]
  stays: { hospital: string; from: string; to: string; reason: string }[]
  transfer: { from: string; to: string; reason: string } | null
  records: PatientRecord[]
  riskIndicators: string[]
  missing: string[]
}

export interface QueueRow {
  rank: number
  reference: string
  name: string
  complaint: string
  arrivalAt: string
  score: number
  category: RiskCategory
  identification: 'Confirmed' | 'Unidentified' | 'Conflicting'
  assessment: 'Clinician review pending' | 'Scored on arrival'
  access: AccessStatus
  /** Null when this demo user has no case for the arrival. */
  caseId: string | null
}
export interface QueueView { source: ResultSource; rows: QueueRow[] }

export interface ChainEvent {
  event: string
  txHash: string
  blockNumber: number
  blockHash: string | null
  timestamp: string | null
  confirmations: number | null
  source: 'chain' | 'database'
}
export interface ChainView {
  status: 'connected' | 'disconnected' | 'not_configured'
  network: string
  chainId: number | null
  contractAddress: string | null
  latestBlock: number | null
  latestBlockHash: string | null
  validators: number | null
  events: ChainEvent[]
  checkedAt: string
}

export const FIELD_LABELS: Record<string, string> = {
  name: 'Name', mobile: 'Mobile', simulated_abha: 'ABHA (simulated)', date_of_birth: 'Date of birth', gender: 'Gender', city: 'Location',
}

export function categoryForScore(score: number): RiskCategory {
  return score >= 75 ? 'critical' : score >= 50 ? 'high' : score >= 25 ? 'moderate' : 'low'
}

/** Furthest step a case may open. Records and assessment always need an active simulated session. */
export function canOpen(step: StepKey, view: Pick<CaseView, 'access' | 'queued'>): boolean {
  if (step === 'records' || step === 'assessment') return view.access.status === 'active'
  if (step === 'queue') return view.queued
  return true
}
