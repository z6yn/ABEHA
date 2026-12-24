/**
 * Server-held state for the SYNTHETIC emergency workflow demonstration.
 *
 * Isolation: this module holds fictional cases in process memory, separately for each signed-in user. It imports no
 * database client, no storage provider and none of the real emergency-access services, so completing the simulated
 * OTP and approval can never open a real record or create a real grant. A server restart clears it.
 */
import crypto from 'crypto'
import {
  ACCESS_MINUTES, DEMO_PIN, SCENARIOS, canOpen, type AssessmentView, type CaseAction, type CaseView, type ClinicalProfile,
  type MatchView, type Observations, type QueueRow, type QueueView, type ScenarioId, type WorkflowEvent,
} from '@/lib/emergency-workflow'
import { DemoError } from '@/services/ai/demo-service'
import { ageFromBirthDate, displayName, findPerson, scoreArrivals, scoreRisk, type ScoredRisk } from './ai'
import { PROFILES, SEED_ARRIVALS } from './fixtures'

if (typeof window !== 'undefined') throw new Error('emergency workflow store must only run on the server')

const MINUTE = 60_000
const OTP_MINUTES = 5
const MAX_ATTEMPTS = 5
const MAX_CASES = 30

interface StoredCase {
  id: string
  queueRef: string
  arrivalAt: number
  complaint: string
  scenarioId: ScenarioId | null
  profileKey: string
  person: { reference: string; name: string; age: number; gender: string; city: string }
  match: CaseView['match']
  otp: { sentAt: number; attempts: number; verifiedAt: number | null } | null
  access: { grantedAt: number; expiresAt: number; endedAt: number | null } | null
  assessment: AssessmentView | null
  queued: boolean
  events: WorkflowEvent[]
}
interface Session {
  startedAt: number
  counter: number
  match: (MatchView & { scenarioId: ScenarioId }) | null
  cases: Map<string, StoredCase>
}

/** Development demo only. Reuses the existing server-side demo switch, so production builds never expose it. */
export function isWorkflowDemoEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.ABEHA_DEMO_LOGIN_ENABLED === 'true'
}

// globalThis survives module reloads in `next dev` and is shared by pages and API routes in the same process.
const holder = globalThis as typeof globalThis & { __abehaEmergencyWorkflow?: Map<string, Session> }
const sessions = (holder.__abehaEmergencyWorkflow ??= new Map())

const iso = (ms: number) => new Date(ms).toISOString()
const maskMobile = (m: string) => '•'.repeat(m.length - 4) + m.slice(-4)
function log(c: StoredCase, tone: WorkflowEvent['tone'], title: string, detail: string) {
  c.events.push({ at: iso(Date.now()), tone, title, detail })
}

function newSession(): Session {
  const now = Date.now()
  const session: Session = { startedAt: now, counter: 100, match: null, cases: new Map() }
  for (const seed of SEED_ARRIVALS.filter(s => s.openWorkspace)) {
    const id = `seed-${seed.reference.toLowerCase()}`
    const c: StoredCase = { id, queueRef: seed.reference, arrivalAt: now, complaint: '', scenarioId: null, profileKey: seed.reference,
      person: { reference: seed.reference, name: seed.name, age: seed.age, gender: seed.gender, city: seed.city }, match: null,
      otp: { sentAt: now, attempts: 0, verifiedAt: now }, access: { grantedAt: now, expiresAt: now + ACCESS_MINUTES * MINUTE, endedAt: null },
      assessment: null, queued: true, events: [] }
    log(c, 'neutral', 'Seeded demonstration case', 'Starts with an active simulated session')
    session.cases.set(id, c)
  }
  return session
}
function sessionFor(userId: string): Session {
  let s = sessions.get(userId)
  if (!s) { s = newSession(); sessions.set(userId, s) }
  return s
}
export function resetSession(userId: string) { sessions.set(userId, newSession()) }

function profileOf(c: StoredCase): ClinicalProfile {
  const p = PROFILES[c.profileKey]
  if (!p) throw new DemoError(404, 'NOT_FOUND', 'No synthetic profile for this case')
  return p
}
function accessStatus(c: StoredCase): CaseView['access']['status'] {
  if (!c.access) return 'none'
  if (c.access.endedAt) return 'ended'
  return Date.now() < c.access.expiresAt ? 'active' : 'expired'
}
function otpStatus(c: StoredCase): CaseView['otp']['status'] {
  if (!c.otp) return 'not_sent'
  if (c.otp.verifiedAt) return 'verified'
  if (c.otp.attempts >= MAX_ATTEMPTS) return 'locked'
  return Date.now() < c.otp.sentAt + OTP_MINUTES * MINUTE ? 'sent' : 'expired'
}

function toView(c: StoredCase): CaseView {
  const p = profileOf(c)
  return {
    id: c.id, queueRef: c.queueRef, arrivalAt: iso(c.arrivalAt), complaint: c.complaint,
    patient: { ...c.person, bloodGroup: p.bloodGroup }, match: c.match,
    contact: { name: p.contact.name, relationship: p.contact.relationship, maskedMobile: maskMobile(p.contact.mobile) },
    otp: { status: otpStatus(c), attemptsRemaining: MAX_ATTEMPTS - (c.otp?.attempts ?? 0), expiresAt: c.otp ? iso(c.otp.sentAt + OTP_MINUTES * MINUTE) : null },
    access: { status: accessStatus(c), method: c.access ? 'Emergency contact approval (simulated)' : null,
      grantedAt: c.access ? iso(c.access.grantedAt) : null, expiresAt: c.access ? iso(c.access.expiresAt) : null },
    assessment: c.assessment, queued: c.queued, events: [...c.events].reverse(),
  }
}

function requireCase(userId: string, id: string): StoredCase {
  const c = sessionFor(userId).cases.get(id)
  if (!c) throw new DemoError(404, 'NOT_FOUND', 'This demo case no longer exists. Start a new emergency case.')
  return c
}
export function getCase(userId: string, id: string): CaseView | null {
  const c = sessionFor(userId).cases.get(id)
  return c ? toView(c) : null
}

/** Synthetic clinical content. Refused unless the simulated session is active at this moment. */
export function getWorkspace(userId: string, id: string): ClinicalProfile {
  const c = requireCase(userId, id)
  if (accessStatus(c) !== 'active') throw new DemoError(403, 'ACCESS_NOT_ACTIVE', 'Simulated access is not active for this case')
  return profileOf(c)
}
export function defaultObservations(userId: string, id: string): Observations {
  const c = requireCase(userId, id)
  if (c.assessment) return c.assessment.observations
  const scenario = SCENARIOS.find(s => s.id === c.scenarioId) ?? SCENARIOS[1]
  return { ...scenario.observations, age: c.person.age, history_risk_count: Math.min(3, profileOf(c).riskIndicators.length) }
}

export function rememberMatch(userId: string, scenarioId: ScenarioId, result: Omit<MatchView, 'matchId'>): MatchView {
  const match = { ...result, matchId: crypto.randomUUID() }
  sessionFor(userId).match = { ...match, scenarioId }
  return match
}

/** Records the clinician's manual choice. Only a candidate from this user's latest search can be confirmed. */
export function confirmCandidate(userId: string, matchId: string, reference: string): CaseView {
  const session = sessionFor(userId)
  const match = session.match
  if (!match || match.matchId !== matchId) throw new DemoError(409, 'STALE_MATCH', 'Search again before confirming a patient')
  const candidate = match.candidates.find(c => c.reference === reference)
  const person = findPerson(reference)
  if (!candidate || !person) throw new DemoError(400, 'INVALID_INPUT', 'Choose a candidate from the search results')
  if (session.cases.size >= MAX_CASES) throw new DemoError(409, 'TOO_MANY_CASES', 'Reset the demo before adding more cases')
  const scenario = SCENARIOS.find(s => s.id === match.scenarioId)!
  const c: StoredCase = {
    id: crypto.randomUUID(), queueRef: `SYN-ED-${++session.counter}`, arrivalAt: Date.now(), complaint: scenario.arrival,
    scenarioId: scenario.id, profileKey: reference,
    person: { reference, name: displayName(person.name), age: ageFromBirthDate(person.date_of_birth), gender: person.gender, city: person.city },
    match: { score: candidate.score, matched: candidate.matched, source: match.source },
    otp: null, access: null, assessment: null, queued: false, events: [],
  }
  log(c, 'info', 'Identity search completed', `${match.candidates.length} candidates ranked by ${match.source === 'live_model' ? 'the AI matching service' : 'the offline demo calculation'}`)
  log(c, 'success', 'Patient confirmed by clinician', `${c.person.name} (${reference}), match score ${candidate.score}`)
  session.cases.set(c.id, c)
  session.match = null
  return toView(c)
}

function summarise(p: ClinicalProfile, c: StoredCase, o: Observations, risk: ScoredRisk): string[] {
  const severe = p.allergies.filter(a => a.severe).map(a => a.substance)
  return [
    `${c.person.name}, ${c.person.age}. ${c.complaint}.`,
    `Now: ${o.unconscious ? 'unresponsive' : 'responsive'}, oxygen ${o.oxygen_saturation}%, heart rate ${o.heart_rate}/min, systolic pressure ${o.systolic_bp} mmHg.`,
    `History: ${p.conditions.map(x => x.name.toLowerCase()).join(', ') || 'no conditions documented'}.`,
    severe.length ? `Severe allergy on record: ${severe.join(', ')}.`
      : p.allergies.length ? `Allergies on record: ${p.allergies.map(a => a.substance).join(', ')}.` : 'No allergy information is documented.',
    `Synthetic risk score ${risk.score} (${risk.category}). A clinician must review it.`,
  ]
}

export async function runAction(userId: string, id: string, input: CaseAction): Promise<CaseView> {
  const c = requireCase(userId, id)
  const needAccess = () => { if (accessStatus(c) !== 'active') throw new DemoError(403, 'ACCESS_NOT_ACTIVE', 'Simulated access has ended. Verify the emergency contact again.') }
  switch (input.action) {
    case 'send_otp':
      if (accessStatus(c) === 'active') throw new DemoError(409, 'ALREADY_ACTIVE', 'Access is already active for this case')
      c.otp = { sentAt: Date.now(), attempts: 0, verifiedAt: null }
      log(c, 'info', 'Emergency notification simulated', 'No SMS was sent. Demo PIN issued on screen.')
      break
    case 'verify_otp': {
      const status = otpStatus(c)
      if (status !== 'sent') throw new DemoError(409, 'OTP_NOT_ACTIVE', status === 'locked' ? 'Too many incorrect codes. Send a new one.' : 'Send a new code first.')
      if (input.code !== DEMO_PIN) {
        c.otp!.attempts++
        log(c, 'warning', 'Incorrect demo PIN', `${MAX_ATTEMPTS - c.otp!.attempts} attempts left`)
        break
      }
      c.otp!.verifiedAt = Date.now()
      log(c, 'success', 'Emergency contact verified (simulated)', 'The demo PIN matched. Verification alone does not open records.')
      break
    }
    case 'simulate_approval': {
      if (accessStatus(c) === 'active') break
      // A verified code is good for one approval only: an ended or expired session needs a fresh code.
      if (otpStatus(c) !== 'verified' || (c.access && c.access.grantedAt >= c.otp!.verifiedAt!)) {
        throw new DemoError(409, 'NOT_VERIFIED', 'Verify the emergency contact first')
      }
      const now = Date.now()
      c.access = { grantedAt: now, expiresAt: now + ACCESS_MINUTES * MINUTE, endedAt: null }
      const contact = profileOf(c).contact
      log(c, 'success', 'Temporary access approved (simulated)', `${contact.name} (${contact.relationship}), ${ACCESS_MINUTES} minutes, synthetic records only`)
      break
    }
    case 'assess': {
      needAccess()
      const p = profileOf(c)
      const o: Observations = { ...input.observations, age: c.person.age, history_risk_count: Math.min(3, p.riskIndicators.length) }
      const risk = await scoreRisk(o)
      needAccess()
      c.assessment = { ...risk, observations: o, summary: summarise(p, c, o, risk), missing: p.missing }
      log(c, 'info', 'Risk assessment completed', `Score ${risk.score} (${risk.category}), ${risk.source === 'live_model' ? 'live AI model' : 'offline demo calculation'}`)
      break
    }
    case 'enqueue':
      if (!c.assessment) throw new DemoError(409, 'NOT_ASSESSED', 'Complete the AI risk assessment first')
      c.queued = true
      log(c, 'success', 'Added to emergency priority queue', `${c.queueRef}, clinician review pending`)
      break
    case 'end_access':
      needAccess()
      c.access!.endedAt = Date.now()
      log(c, 'neutral', 'Temporary access ended early', 'Records closed by the clinician')
      break
  }
  return toView(c)
}

export async function buildQueue(userId: string): Promise<QueueView> {
  const session = sessionFor(userId)
  const { source, arrivals } = await scoreArrivals()
  // The fixture's dates are fixed; shift them so the last arrival is a few minutes before this demo session began.
  const shift = session.startedAt - 6 * MINUTE - Math.max(...arrivals.map(a => Date.parse(a.arrival)))
  const rows: Omit<QueueRow, 'rank'>[] = arrivals.map(a => {
    const seed = SEED_ARRIVALS.find(s => s.reference === a.reference)!
    const c = [...session.cases.values()].find(x => x.queueRef === a.reference)
    const arrivalAt = Date.parse(a.arrival) + shift
    if (c) {
      c.arrivalAt = arrivalAt
      c.complaint = a.complaint.replace(' (synthetic)', '')
      c.assessment ??= { ...a.risk, observations: a.observations, summary: summarise(profileOf(c), c, a.observations, a.risk), missing: profileOf(c).missing }
    }
    const risk = c?.assessment ?? a.risk
    return { reference: a.reference, name: seed.name, complaint: a.complaint.replace(' (synthetic)', ''), arrivalAt: iso(arrivalAt), score: risk.score,
      category: risk.category, identification: seed.identification, assessment: c ? 'Clinician review pending' : 'Scored on arrival',
      access: c ? accessStatus(c) : 'none', caseId: c?.id ?? null }
  })
  for (const c of session.cases.values()) {
    if (!c.queued || !c.assessment || rows.some(r => r.caseId === c.id)) continue
    rows.push({ reference: c.queueRef, name: c.person.name, complaint: c.complaint, arrivalAt: iso(c.arrivalAt), score: c.assessment.score,
      category: c.assessment.category, identification: 'Confirmed', assessment: 'Clinician review pending', access: accessStatus(c), caseId: c.id })
  }
  rows.sort((a, b) => b.score - a.score || a.arrivalAt.localeCompare(b.arrivalAt) || a.reference.localeCompare(b.reference))
  return { source, rows: rows.map((r, i) => ({ rank: i + 1, ...r })) }
}

export { canOpen }
