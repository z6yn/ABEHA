'use client'

import { useState } from 'react'
import { Activity, AlertTriangle, Check, Loader2, Minus, ScanSearch, ShieldCheck, UserCheck } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { NativeSelect } from '@/components/ui/native-select'
import { Alert } from '@/components/shared/Alert'
import { ProvenancePanel } from '@/components/shared/Provenance'
import { cn, formatDateTime } from '@/lib/utils'
import { demoCases, identityFields, identityResponseSchema, inputReviewReasons, reviewReasons, riskResponseSchema, type IdentityResult, type RiskResult } from '@/lib/ai-demo'

const labels: Record<string, string> = {
  name: 'Synthetic name', mobile: 'Non-dialable mobile', simulated_abha: 'Simulated ID', date_of_birth: 'Date of birth',
  gender: 'Gender', city: 'City', age: 'Age (years)', heart_rate: 'Heart rate (/min)', systolic_bp: 'Systolic pressure (mmHg)',
  oxygen_saturation: 'Oxygen saturation (%)', unconscious: 'Unresponsive', injury_severity: 'Injury severity (0–3)',
  history_risk_count: 'History risk indicators (0–3)', context: 'Emergency context',
}

const reasonLabels: Record<(typeof reviewReasons)[number], string> = {
  no_strong_identifier_supplied: 'no complete simulated ID or unmasked mobile supplied',
  strong_identifier_mismatch: 'supplied strong identifier does not match the top candidate',
  strong_identifier_not_unique: 'strong identifier is shared by more than one candidate',
  supplied_field_conflict: 'a supplied field conflicts', supplied_field_not_matched: 'a supplied field does not match closely',
  ranking_ambiguous: 'ranking is ambiguous', ranking_low_confidence: 'ranking is low confidence', no_candidates: 'no candidates',
}

const inputReasonLabels: Record<(typeof inputReviewReasons)[number], string> = {
  heart_rate_context_not_provided: 'heart-rate measurement context not provided',
  heart_rate_context_unknown: 'heart-rate measurement context unknown',
  heart_rate_after_activity: 'heart rate measured after activity',
  heart_rate_reference_not_age_adjusted: 'heart-rate reference is not age-adjusted for this age',
  feature_saturated: 'a value is beyond the range the model can represent',
  value_at_validation_limit: 'a value is at an input validation limit',
}

const fieldLabel = (f: string) => labels[f] ?? f

/** One group of evidence fields for a candidate (matched / missing / conflicting). */
function FieldGroup({ label, fields, tone }: { label: string; fields: string[]; tone: 'match' | 'missing' | 'conflict' }) {
  const Icon = tone === 'match' ? Check : tone === 'conflict' ? AlertTriangle : Minus
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
      <dt
        className={cn(
          'inline-flex w-[5.5rem] shrink-0 items-center gap-1 font-medium',
          tone === 'match' ? 'text-success-700' : tone === 'conflict' ? 'text-warning-700' : 'text-muted-foreground'
        )}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-foreground">{fields.length ? fields.map(fieldLabel).join(', ') : 'none'}</dd>
    </div>
  )
}

export function EmergencyIntelligenceDemo() {
  const [caseId, setCaseId] = useState('stable')
  const demo = demoCases.find(c => c.id === caseId)!
  const [fields, setFields] = useState<string[]>(Object.keys(demo.identity))
  const [identity, setIdentity] = useState<IdentityResult | null>(null)
  const [risk, setRisk] = useState<RiskResult | null>(null)
  const [busy, setBusy] = useState<'identity' | 'risk' | null>(null)
  const [error, setError] = useState('')
  async function run(mode: 'identity' | 'risk') {
    setBusy(mode); setError('')
    if (mode === 'identity') setIdentity(null); else setRisk(null)
    try {
      const response = await fetch('/api/ai/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ case_id: caseId, mode, ...(mode === 'identity' ? { fields } : {}) }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error?.message || 'The local AI service could not complete this request')
      if (mode === 'identity') setIdentity(identityResponseSchema.parse(data))
      else setRisk(riskResponseSchema.parse(data))
    } catch (err) {
      setError(err instanceof Error && !('issues' in err) ? err.message : 'AI service returned an invalid result')
    } finally { setBusy(null) }
  }

  const maxContribution = risk ? Math.max(1, ...risk.factors.map(f => f.contribution)) : 1

  return <div className="space-y-6">
    <Alert variant="experimental" role="note">
      <div className="space-y-2">
        <Badge variant="outline">Synthetic academic prototype · live local service</Badge>
        <h2 className="text-sm font-semibold text-foreground">Demonstration only. Not clinically validated.</h2>
        <p>Identity similarity suggests candidates; risk prioritization scores a separate synthetic case.
          Neither verifies identity, diagnoses illness, recommends treatment, or authorizes emergency access.</p>
        <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Human confirmation and existing authorization are required before any record disclosure. This demo exposes no medical records.</p>
      </div>
    </Alert>

    <ol aria-label="Decision stages" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border text-[13px] sm:grid-cols-3">
      <li className="bg-card p-3.5"><span className="font-semibold text-foreground">1 · Ranking</span><span className="text-muted-foreground"> — similarity of synthetic candidates (not a probability)</span></li>
      <li className="bg-card p-3.5"><span className="font-semibold text-foreground">2 · Confirmation assessment</span><span className="text-muted-foreground"> — is a strong identifier present? Never identity verification</span></li>
      <li className="bg-muted/60 p-3.5"><span className="font-semibold text-foreground">3 · Authorization</span><span className="text-muted-foreground"> — not done by AI: only patient consent opens a record</span></li>
    </ol>

    <div className="card-base space-y-2 p-4 sm:p-5">
      <label htmlFor="ai-demo-case" className="text-[13px] font-medium text-foreground">Reproducible synthetic case</label>
      <NativeSelect id="ai-demo-case" disabled={!!busy} value={caseId} wrapperClassName="max-w-xl"
        onChange={e => { const next = demoCases.find(c => c.id === e.target.value)!; setCaseId(next.id);
          setFields(Object.keys(next.identity)); setIdentity(null); setRisk(null); setError('') }}>
        {demoCases.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
      </NativeSelect>
      <p className="text-[13px] leading-relaxed text-muted-foreground">{demo.description} Only these synthetic fixtures are sent to FastAPI.</p>
    </div>

    {error && <Alert variant="error" message={error} />}

    <div className="grid items-start gap-6 xl:grid-cols-2">
      {/* ── 1. Identity matching ─────────────────────────────── */}
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><ScanSearch className="h-4 w-4 text-primary" aria-hidden />1. Identity matching</CardTitle>
        <CardDescription>Include or omit synthetic identifiers. Scores are similarity measures, not probabilities.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <fieldset disabled={!!busy} className="space-y-2"><legend className="mb-2 text-xs font-medium text-muted-foreground">Evidence to submit</legend>
            <span className="sr-only">Identity evidence to submit</span>
            {identityFields.filter(f => Object.hasOwn(demo.identity, f)).map(field => <label key={field} className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors',
              fields.includes(field) ? 'border-brand-200 bg-brand-50/60' : 'border-border bg-card hover:bg-muted/40')}>
              <input type="checkbox" checked={fields.includes(field)} onChange={e => {
                setFields(old => e.target.checked ? [...old, field] : old.filter(f => f !== field)); setIdentity(null)
              }} />
              <span className="min-w-0"><span className="block text-xs text-muted-foreground">{labels[field]}</span><span className="break-words font-medium text-foreground">{(demo.identity as Record<string, string>)[field]}</span></span>
            </label>)}
          </fieldset>
          <Button disabled={!!busy || fields.length === 0} onClick={() => run('identity')}>{busy === 'identity' && <Loader2 className="animate-spin" aria-hidden />}{busy === 'identity' ? 'Matching synthetic identifiers…' : 'Run identity match'}</Button>
          <div aria-live="polite" className="space-y-4">
            {!identity && <p className="rounded-md border border-dashed border-border-strong p-4 text-[13px] text-muted-foreground">Run a match to see ranked synthetic candidates. No prediction is prefilled.</p>}
            {identity && <>
              <Alert variant={identity.ambiguous ? 'warning' : 'neutral'} role="note"
                title={identity.ambiguous ? 'Ambiguous or conflicting evidence — human review required.' : 'Candidate ranking — human confirmation still required.'}>
                {identity.low_confidence && <Badge variant="warning">Low confidence</Badge>}
              </Alert>

              <ProvenancePanel source="system" caption="similarity ranking · a suggestion, not a match decision">
                <p className="section-label mb-2">Candidate ranking by similarity</p>
                <ol className="space-y-2">
                  {identity.candidates.map((c, i) => <li key={c.candidate_reference}><article className="space-y-2.5 rounded-md border border-border bg-card p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0"><h3 className="text-sm font-semibold text-foreground">{i + 1}. {c.display_name}</h3>
                        <p className="font-mono text-xs text-muted-foreground">{c.candidate_reference}</p></div>
                      <Badge variant="outline" className="tabular">{c.similarity_score}% similarity</Badge>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-muted-foreground/60" style={{ width: `${Math.max(0, Math.min(100, c.similarity_score))}%` }} />
                    </div>
                    <dl className="space-y-1">
                      <FieldGroup label="Matched" fields={c.matched_fields} tone="match" />
                      <FieldGroup label="Missing" fields={c.missing_fields} tone="missing" />
                      {c.conflicting_fields.length > 0 && <FieldGroup label="Conflicts" fields={c.conflicting_fields} tone="conflict" />}
                    </dl>
                    <p className="text-xs leading-relaxed text-muted-foreground">{c.explanation}</p>
                  </article></li>)}
                </ol>
              </ProvenancePanel>

              <section aria-label="Confirmation assessment" className="space-y-1.5 rounded-md border border-dashed border-border-strong bg-muted/40 p-3 text-sm sm:p-4">
                <p className="section-label">Confirmation assessment (separate from ranking)</p>
                {identity.confirmation_assessment.status === 'strongly_supported'
                  ? <p className="font-medium text-foreground">Strong identifier support for {identity.confirmation_assessment.assessed_candidate_reference} ({identity.confirmation_assessment.supporting_identifiers.map(f => labels[f]).join(', ')}) — not identity verification.</p>
                  : <p className="font-medium text-warning-700">Human review required: {identity.confirmation_assessment.review_reasons.map(r => reasonLabels[r]).join('; ')}.</p>}
                <p className="text-xs leading-relaxed text-muted-foreground">{identity.confirmation_assessment.note}</p>
              </section>

              <div className="flex items-start gap-2.5 rounded-md border border-border border-l-[3px] border-l-primary bg-card p-3 text-[13px]">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <p className="leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">Clinician step.</span> Confirming who the patient is remains a human decision made outside this demo. Nothing here records a confirmation or opens a record.</p>
              </div>
            </>}
          </div>
        </CardContent></Card>

      {/* ── 2. Risk prioritisation ───────────────────────────── */}
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" aria-hidden />2. Risk prioritization</CardTitle>
        <CardDescription>A trained linear model reproduces authored synthetic scoring labels. It has no established clinical performance.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Synthetic case inputs</p>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border">{Object.entries(demo.risk).map(([key, value]) => <div key={key} className="bg-card px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{labels[key]}</dt><dd className="mt-0.5 text-sm font-medium tabular text-foreground">{typeof value === 'boolean' ? value ? 'Yes' : 'No' : value}</dd>
            </div>)}</dl>
          </div>
          <Button disabled={!!busy} onClick={() => run('risk')}>{busy === 'risk' && <Loader2 className="animate-spin" aria-hidden />}{busy === 'risk' ? 'Assessing synthetic case…' : 'Assess synthetic risk'}</Button>
          <div aria-live="polite" className="space-y-4">
            {!risk && <p className="rounded-md border border-dashed border-border-strong p-4 text-[13px] text-muted-foreground">Submit the case to the local model. Results do not enable emergency access.</p>}
            {risk && <>
              <ProvenancePanel source="system" label="Experimental model output" caption="needs clinician review">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <p><span className="block text-xs text-muted-foreground">Synthetic priority score (not a diagnosis or probability)</span><strong className="text-3xl font-semibold tabular text-foreground">{risk.risk_score}<span className="text-sm font-normal text-muted-foreground"> / 100</span></strong></p>
                  <div className="text-right"><span className="mb-1 block text-xs text-muted-foreground">Synthetic urgency category</span>
                    <Badge variant={risk.priority === 'critical' ? 'critical' : risk.priority === 'high' ? 'warning' : 'outline'}>{risk.priority.toUpperCase()}</Badge></div>
                </div>
                <div className="mt-4 border-t border-dashed border-border-strong pt-3">
                  <p className="text-[13px] text-foreground">Model baseline: {risk.baseline_score} points. Contributing synthetic factors:</p>
                  <ul className="mt-2 space-y-2.5 text-[13px]">{risk.factors.map(f => <li key={f.feature}>
                    <div className="flex justify-between gap-3"><span className="text-foreground">{f.explanation}</span><strong className="tabular text-foreground">+{f.contribution}</strong></div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full rounded-full bg-muted-foreground/60" style={{ width: `${(f.contribution / maxContribution) * 100}%` }} /></div>
                  </li>)}</ul>
                  {risk.factors.length === 0 && <p className="mt-2 text-[13px] text-muted-foreground">No additional factors above the model baseline.</p>}
                </div>
              </ProvenancePanel>

              <section aria-label="Input assessment" className="space-y-1.5 rounded-md border border-dashed border-border-strong bg-muted/40 p-3 text-sm sm:p-4">
                <p className="section-label">Input assessment (separate from the score)</p>
                {risk.input_assessment.status === 'no_input_flags'
                  ? <p className="font-medium text-foreground">No configured input flags detected. This is not a finding that the case is safe, normal or clinically cleared; human clinical assessment is still required.</p>
                  : <p className="font-medium text-warning-700">Review recommended: {risk.input_assessment.review_reasons.map(r => inputReasonLabels[r]).join('; ')}.</p>}
                <p className="text-xs text-foreground">Heart-rate context: {risk.input_assessment.heart_rate_context.replace('_', ' ')} (not used in the score). Reference: fixed 80 bpm for all ages.</p>
                {risk.input_assessment.zero_contribution_features.length > 0 && <p className="text-xs text-muted-foreground">Features adding no points: {risk.input_assessment.zero_contribution_features.join(', ')}</p>}
                <p className="text-xs leading-relaxed text-muted-foreground">{risk.input_assessment.note}</p>
              </section>

              <p className="text-xs text-muted-foreground">{risk.model_version} · {formatDateTime(risk.assessed_at)}</p>
              <p className="rounded-md bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">{risk.disclaimer}</p>
            </>}
          </div>
        </CardContent></Card>
    </div>
  </div>
}
