/**
 * AI access for the synthetic emergency workflow. Uses the existing local FastAPI service and its validated response
 * contracts. If the service is unavailable, a reproducible demonstration calculation is returned and labelled
 * `demo_fallback`; it is never presented as a model prediction.
 */
import fixtures from '@/ai-service/data/demo.json'
import queueFixture from '@/ai-service/data/queue_demo.json'
import { identityResponseSchema, riskResponseSchema } from '@/lib/ai-demo'
import { categoryForScore, type AssessmentView, type CandidateView, type IdentifyRequest, type MatchView, type Observations } from '@/lib/emergency-workflow'
import { DemoError, localServiceUrl, readLimitedJson } from '@/services/ai/demo-service'
import { fetchAiQueue } from '@/services/emergency/demo-queue'
import { SEED_ARRIVALS } from './fixtures'

if (typeof window !== 'undefined') throw new Error('emergency workflow AI client must only run on the server')

const DATASET = 'abeha-synthetic-v1'
type Fields = IdentifyRequest['fields']
type Person = (typeof fixtures.patients)[number]
export type ScoredRisk = Pick<AssessmentView, 'source' | 'score' | 'category' | 'baseline' | 'factors' | 'modelVersion' | 'assessedAt' | 'reviewFlags'>

const people: Person[] = fixtures.patients
export const displayName = (name: string) => name.replace(/^Demo\s+/, '')
export function ageFromBirthDate(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number)
  const before = now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)
  return now.getFullYear() - y - (before ? 1 : 0)
}
export const findPerson = (reference: string) => people.find(p => p.reference === reference)

async function post(path: string, body: unknown): Promise<unknown> {
  const response = await fetch(new URL(path, localServiceUrl()), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Upstream unavailable')
  return readLimitedJson(response, 32768)
}

// ── Input boundary ──────────────────────────────────────────────────────────────────────────────────────────────
// Free text could carry a real person's details, so only values derived from the published synthetic people are
// accepted: name and place words must begin a known synthetic word; identifiers must use the synthetic formats.
const words = (values: string[]) => new Set(values.flatMap(v => v.toLowerCase().split(/\s+/)).filter(w => w.length > 1))
const nameWords = words(people.map(p => p.name))
const cityWords = words(people.map(p => p.city))
const fromVocabulary = (value: string, vocabulary: Set<string>) =>
  value.toLowerCase().split(/\s+/).filter(Boolean).every(w => w.length >= 2 && [...vocabulary].some(v => v.startsWith(w)))

export function toIdentityQuery(fields: Fields): Record<string, string> {
  const bad = (message: string): never => { throw new DemoError(400, 'INVALID_INPUT', message) }
  const query: Record<string, string> = {}
  if (fields.name) {
    if (!fromVocabulary(fields.name, nameWords)) bad('Use one of the synthetic demo names (full or partial): Arjun Nair, Meera Rao or Dev Menon.')
    // The dataset stores every fictional name with a "Demo" prefix.
    query.name = /^demo\b/i.test(fields.name) ? fields.name : `Demo ${fields.name}`
  }
  if (fields.mobile) {
    const mobile = fields.mobile.replace(/[ ()-]/g, '').toLowerCase()
    if (!/^000[0-9x]{1,7}$/.test(mobile) || (mobile.match(/\d/g) ?? []).length < 4) bad('Use a synthetic mobile number starting with 000. Type x for unreadable digits.')
    query.mobile = mobile
  }
  if (fields.simulated_abha) {
    const id = fields.simulated_abha.toUpperCase()
    if (!/^SIM-ABEHA-\d{4}$/.test(id)) bad('Use a simulated identifier such as SIM-ABEHA-0004.')
    query.simulated_abha = id
  }
  if (fields.city) {
    if (!fromVocabulary(fields.city, cityWords)) bad('Choose one of the synthetic demo locations.')
    query.city = fields.city
  }
  if (fields.gender) query.gender = fields.gender
  if (fields.approx_age && !(/^\d{1,3}$/.test(fields.approx_age) && Number(fields.approx_age) <= 110)) bad('Approximate age must be between 0 and 110.')
  if (!query.name && !query.mobile && !query.simulated_abha) bad('Enter a name, mobile number or simulated ABHA identifier.')
  return query
}

// ── Identity ────────────────────────────────────────────────────────────────────────────────────────────────────
interface Ranked { reference: string; score: number; matched: string[]; missing: string[]; conflicts: string[]; ambiguous: boolean }

/** Indel similarity, as used by the service: 2 * LCS / (|a| + |b|). */
function similarity(a: string, b: string) {
  let row = new Array<number>(b.length + 1).fill(0)
  for (const ch of a) {
    const next = [0]
    for (let j = 1; j <= b.length; j++) next[j] = ch === b[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1])
    row = next
  }
  return (2 * row[b.length]) / (a.length + b.length)
}
const WEIGHTS = { name: 30, mobile: 30, simulated_abha: 45, date_of_birth: 15, gender: 5, city: 5 } as const

/** Demonstration-only ranking with the service's published weights. Used only when the service is offline. */
export function fallbackRanking(query: Record<string, string>): Ranked[] {
  const keys = Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]
  const given = keys.filter(k => query[k])
  const ranked = people.map(p => {
    const matched: string[] = [], conflicts: string[] = []
    let sum = 0, total = 0
    for (const k of given) {
      const value = query[k].toLowerCase(), expected = p[k].toLowerCase()
      let s: number
      if (k === 'name' || k === 'city') s = similarity(value, expected)
      else if (k === 'mobile') {
        const ok = [...value].every((c, i) => c === 'x' || c === expected[i])
        s = ok ? [...value].filter(c => c !== 'x').length / 10 : 0
        if (!ok) conflicts.push(k)
      } else { s = value === expected ? 1 : 0; if (!s) conflicts.push(k) }
      sum += WEIGHTS[k] * s; total += WEIGHTS[k]
      if (s >= 0.8) matched.push(k)
    }
    let score = (100 * sum) / total
    if (!query.simulated_abha && !(query.mobile?.length === 10 && !query.mobile.includes('x'))) score *= given.length > 1 ? 0.85 : 0.65
    if (conflicts.some(c => c === 'mobile' || c === 'simulated_abha')) score = Math.min(score * 0.5, 40)
    return { reference: p.reference, score: Math.round(score * 100) / 100, matched, conflicts, missing: keys.filter(k => !query[k]), ambiguous: false }
  }).sort((a, b) => b.score - a.score || a.reference.localeCompare(b.reference))
  const ambiguous = ranked[0].score - ranked[1].score <= 8 || ranked[0].conflicts.length > 0
  return ranked.map(r => ({ ...r, ambiguous: ambiguous && ranked[0].score - r.score <= 8 }))
}

const mask = (value: string, keep: number) => value.slice(0, -keep).replace(/[A-Z0-9]/gi, '•') + value.slice(-keep)

export async function matchIdentity(fields: Fields): Promise<Omit<MatchView, 'matchId'>> {
  const query = toIdentityQuery(fields)
  let ranked: Ranked[], source: MatchView['source'] = 'live_model', ambiguous: boolean, lowConfidence: boolean, strongIdentifier = false
  try {
    const r = identityResponseSchema.parse(await post('/api/v1/identity/match', { dataset: DATASET, ...query }))
    ranked = r.candidates.map(c => ({ reference: c.candidate_reference, score: c.similarity_score, matched: c.matched_fields,
      missing: c.missing_fields, conflicts: c.conflicting_fields, ambiguous: c.ambiguous }))
    ambiguous = r.ambiguous; lowConfidence = r.low_confidence
    strongIdentifier = r.confirmation_assessment.status === 'strongly_supported'
  } catch {
    source = 'demo_fallback'
    ranked = fallbackRanking(query)
    ambiguous = ranked[0].ambiguous; lowConfidence = ranked[0].score < 60
  }
  const wanted = fields.approx_age ? Number(fields.approx_age) : null
  const candidates = ranked.flatMap((r): CandidateView[] => {
    const p = findPerson(r.reference)
    if (!p) return []
    const age = ageFromBirthDate(p.date_of_birth)
    return [{ reference: r.reference, name: displayName(p.name), score: r.score, matched: r.matched, conflicts: r.conflicts,
      notSupplied: r.missing, ambiguous: r.ambiguous, age, gender: p.gender, city: p.city, maskedMobile: mask(p.mobile, 2),
      maskedAbha: mask(p.simulated_abha, 2), ageCheck: wanted === null ? 'not_supplied' : Math.abs(age - wanted) <= 5 ? 'consistent' : 'differs' }]
  })
  return { source, candidates, ambiguous, lowConfidence, strongIdentifier }
}

// ── Risk ────────────────────────────────────────────────────────────────────────────────────────────────────────
const FLAG_TEXT: Record<string, string> = {
  heart_rate_context_not_provided: 'Heart-rate context was not provided',
  heart_rate_context_unknown: 'Heart-rate context is unknown',
  heart_rate_after_activity: 'Heart rate was measured after activity',
  heart_rate_reference_not_age_adjusted: 'Heart-rate reference is not adjusted for young children',
  feature_saturated: 'A value is beyond the range the model can score',
  value_at_validation_limit: 'A value is at the entry limit; check it',
}
const FACTOR_TEXT: Record<string, (o: Observations) => string> = {
  oxygen_deficit: o => `Oxygen saturation ${o.oxygen_saturation}%`,
  pulse_deviation: o => `Heart rate ${o.heart_rate}/min`,
  pressure_deficit: o => `Systolic pressure ${o.systolic_bp} mmHg`,
  unconscious: () => 'Unresponsive',
  injury_severity: o => `Injury severity ${o.injury_severity} of 3`,
  history_risk_count: o => `${o.history_risk_count} risk indicator${o.history_risk_count === 1 ? '' : 's'} from medical history`,
  context: o => `Emergency context: ${o.context}`,
  age_context: o => `Age ${o.age}`,
}
const clip = (v: number) => Math.min(1, Math.max(0, v))

/** The authored synthetic formula the model was trained to reproduce (ai-service/app/risk.py). Fixed and repeatable. */
export function fallbackRisk(o: Observations): ScoredRisk {
  const points: Record<string, number> = {
    oxygen_deficit: 25 * clip((95 - o.oxygen_saturation) / 15), pulse_deviation: 10 * clip(Math.abs(o.heart_rate - 80) / 80),
    pressure_deficit: 15 * clip((100 - o.systolic_bp) / 50), unconscious: o.unconscious ? 20 : 0,
    injury_severity: (10 * o.injury_severity) / 3, history_risk_count: (5 * o.history_risk_count) / 3,
    context: { trauma: 5, transfer: 2.5, other: 0 }[o.context], age_context: 5 * clip((o.age - 65) / 30),
  }
  const round = (n: number) => Math.round(n * 100) / 100
  const score = round(Math.min(100, 5 + Object.values(points).reduce((a, b) => a + b, 0)))
  return {
    source: 'demo_fallback', score, category: categoryForScore(score), baseline: 5, modelVersion: 'demo-formula (AI service offline)',
    factors: Object.entries(points).filter(([, p]) => p > 0.01).sort((a, b) => b[1] - a[1]).map(([k, p]) => ({ label: FACTOR_TEXT[k](o), points: round(p) })),
    assessedAt: new Date().toISOString(),
    reviewFlags: o.heart_rate_context === 'unknown' ? [FLAG_TEXT.heart_rate_context_unknown] : [],
  }
}

export async function scoreRisk(o: Observations): Promise<ScoredRisk> {
  try {
    const r = riskResponseSchema.parse(await post('/api/v1/risk/assess', { dataset: DATASET, ...o }))
    return { source: 'live_model', score: r.risk_score, category: r.priority, baseline: r.baseline_score, modelVersion: r.model_version,
      factors: r.factors.map(f => ({ label: FACTOR_TEXT[f.feature](o), points: f.contribution })), assessedAt: r.assessed_at,
      reviewFlags: r.input_assessment.review_reasons.map(k => FLAG_TEXT[k] ?? k) }
  } catch {
    return fallbackRisk(o)
  }
}

// ── Seeded arrivals ─────────────────────────────────────────────────────────────────────────────────────────────
export interface ScoredArrival { reference: string; complaint: string; arrival: string; observations: Observations; risk: ScoredRisk }

function fixtureObservations(reference: string): { complaint: string; arrival: string; observations: Observations } | null {
  const entry = queueFixture.entries.find(e => e.reference === reference)
  if (!entry) return null
  const risk = 'risk' in entry && entry.risk ? entry.risk : fixtures.cases.find(c => c.id === entry.risk_case)?.risk
  if (!risk) return null
  return { complaint: entry.chief_complaint, arrival: entry.arrival_time, observations: { ...risk, heart_rate_context: 'unknown' } as Observations }
}

/** Scores the synthetic waiting room: the service's own queue endpoint, plus the extra arrivals through its risk endpoint. */
export async function scoreArrivals(): Promise<{ source: MatchView['source']; arrivals: ScoredArrival[] }> {
  const live = await fetchAiQueue().catch(() => null)
  const arrivals = await Promise.all(SEED_ARRIVALS.map(async (seed): Promise<ScoredArrival | null> => {
    const base = seed.extra ?? fixtureObservations(seed.reference)
    if (!base) return null
    const entry = live?.entries.find(e => e.reference === seed.reference)
    const risk: ScoredRisk = entry
      ? { source: 'live_model', score: entry.risk.risk_score, category: entry.risk.priority, baseline: entry.risk.baseline_score,
          modelVersion: entry.risk.model_version, assessedAt: entry.risk.assessed_at,
          factors: entry.risk.factors.map(f => ({ label: FACTOR_TEXT[f.feature](base.observations), points: f.contribution })),
          reviewFlags: entry.risk.input_assessment.review_reasons.map(k => FLAG_TEXT[k] ?? k) }
      : live && seed.extra ? await scoreRisk(base.observations) : fallbackRisk(base.observations)
    return { reference: seed.reference, complaint: base.complaint, arrival: base.arrival, observations: base.observations, risk }
  }))
  const scored = arrivals.filter((a): a is ScoredArrival => a !== null)
  return { source: scored.every(a => a.risk.source === 'live_model') ? 'live_model' : 'demo_fallback', arrivals: scored }
}
