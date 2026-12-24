'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, ArrowRight, CircleHelp, ClipboardPlus, FileClock, Loader2, Stethoscope } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { FormField } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'
import { cn, formatDate, formatTime } from '@/lib/utils'
import { observationSchema, type AssessmentView, type CaseView, type ClinicalProfile, type Observations } from '@/lib/emergency-workflow'
import { CategoryBadge, SourceBadge, caseAction, errorText } from './shared'
import { CATEGORY_BAR, CATEGORY_TEXT } from './tones'

function ScoreRing({ a }: { a: AssessmentView }) {
  const r = 52, length = 2 * Math.PI * r
  return (
    <div className="relative h-36 w-36 shrink-0" role="img" aria-label={`Risk score ${a.score} of 100, ${a.category}`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90"><circle cx="60" cy="60" r={r} fill="none" strokeWidth="9" className="stroke-muted" />
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="9" strokeLinecap="round" stroke="currentColor" strokeDasharray={length} strokeDashoffset={length * (1 - a.score / 100)} className={cn('transition-[stroke-dashoffset] duration-700', CATEGORY_TEXT[a.category])} /></svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-3xl font-semibold tabular text-foreground">{Math.round(a.score)}</span><span className="text-xs text-muted-foreground">of 100</span></span>
    </div>
  )
}

type Numeric = 'heart_rate' | 'systolic_bp' | 'oxygen_saturation'
const VITALS: { key: Numeric; label: string; unit: string }[] = [
  { key: 'oxygen_saturation', label: 'Oxygen saturation', unit: '50 to 100 %' }, { key: 'heart_rate', label: 'Heart rate', unit: '20 to 250 per minute' },
  { key: 'systolic_bp', label: 'Systolic pressure', unit: '40 to 250 mmHg' },
]

export function AssessmentStep({ initial, profile: p, defaults }: { initial: CaseView; profile: ClinicalProfile; defaults: Observations }) {
  const router = useRouter()
  const { age, history_risk_count, ...start } = defaults
  const [view, setView] = useState(initial)
  const [form, setForm] = useState({ ...start, heart_rate: String(start.heart_rate), systolic_bp: String(start.systolic_bp), oxygen_saturation: String(start.oxygen_saturation) })
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState<'assess' | 'queue' | null>(null)
  const [error, setError] = useState('')
  const result = useRef<HTMLElement>(null)
  const a = view.assessment
  const update = (patch: Partial<typeof form>) => { setForm(f => ({ ...f, ...patch })); setStale(true); setError('') }

  async function assess(e: React.FormEvent) {
    e.preventDefault()
    const number = (v: string) => (v.trim() === '' ? NaN : Number(v))
    const parsed = observationSchema.safeParse({ ...form, heart_rate: number(form.heart_rate), systolic_bp: number(form.systolic_bp), oxygen_saturation: number(form.oxygen_saturation) })
    if (!parsed.success) { setError('Enter whole numbers within the ranges shown.'); return }
    setBusy('assess'); setError('')
    try {
      setView(await caseAction(view.id, { action: 'assess', observations: parsed.data })); setStale(false)
      requestAnimationFrame(() => result.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    } catch (err) { setError(errorText(err)); router.refresh() } finally { setBusy(null) }
  }
  async function enqueue() {
    setBusy('queue'); setError('')
    try { await caseAction(view.id, { action: 'enqueue' }); router.push(`/emergency/case/${view.id}/queue`) }
    catch (err) { setError(errorText(err)); setBusy(null) }
  }

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <form onSubmit={assess} noValidate className="card-base p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-foreground"><Activity className="h-4 w-4 text-primary" aria-hidden />Current observations</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">Synthetic starting values for this arrival. Adjust them if needed.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {VITALS.map(v => <FormField key={v.key} label={v.label} description={v.unit}><Input value={form[v.key]} onChange={e => update({ [v.key]: e.target.value })} inputMode="numeric" maxLength={3} className="h-11 text-lg font-semibold tabular" /></FormField>)}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField label="Responsiveness"><NativeSelect value={form.unconscious ? 'yes' : 'no'} onChange={e => update({ unconscious: e.target.value === 'yes' })}><option value="yes">Unresponsive</option><option value="no">Responsive</option></NativeSelect></FormField>
            <FormField label="Injury severity"><NativeSelect value={form.injury_severity} onChange={e => update({ injury_severity: Number(e.target.value) })}><option value={0}>0, none</option><option value={1}>1, minor</option><option value={2}>2, moderate</option><option value={3}>3, severe</option></NativeSelect></FormField>
            <FormField label="Emergency context"><NativeSelect value={form.context} onChange={e => update({ context: e.target.value as typeof form.context })}><option value="trauma">Trauma</option><option value="transfer">Hospital transfer</option><option value="other">Other</option></NativeSelect></FormField>
            <FormField label="Heart rate measured"><NativeSelect value={form.heart_rate_context} onChange={e => update({ heart_rate_context: e.target.value as typeof form.heart_rate_context })}><option value="unknown">Unknown</option><option value="resting">At rest</option><option value="after_activity">After activity</option></NativeSelect></FormField>
          </div>
          {error && <Alert variant="error" message={error} className="mt-4" />}
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={!!busy} variant={a && !stale ? 'outline' : 'default'}>{busy === 'assess' ? <Loader2 className="animate-spin" aria-hidden /> : <Activity aria-hidden />}{busy === 'assess' ? 'Assessing…' : a ? 'Run assessment again' : 'Run AI risk assessment'}</Button>
        </form>

        <section aria-label="Relevant medical history" className="card-base p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-foreground"><FileClock className="h-4 w-4 text-primary" aria-hidden />From the medical records</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">Filled in automatically. The model uses the age and the number of risk indicators.</p>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-md bg-muted/60 p-3"><dt className="text-xs text-muted-foreground">Age used by the model</dt><dd className="mt-0.5 text-lg font-semibold tabular text-foreground">{age}</dd></div>
            <div className="rounded-md bg-muted/60 p-3"><dt className="text-xs text-muted-foreground">History risk indicators</dt><dd className="mt-0.5 text-lg font-semibold tabular text-foreground">{history_risk_count} of 3</dd></div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-1.5">{p.riskIndicators.map(r => <Badge key={r} variant="warning">{r}</Badge>)}</div>
          <dl className="mt-4 divide-y divide-border border-t border-border text-[13px]">
            {([['Allergies', p.allergies.map(x => `${x.substance}: ${x.reaction}`)], ['Conditions', p.conditions.map(x => x.name)], ['Medications', p.medications.map(x => `${x.name}, ${x.dose}`)],
              ['Key records', p.records.slice(0, 3).map(x => `${x.title}, ${formatDate(x.date)}`)]] as [string, string[]][]).map(([k, items]) =>
              <div key={k} className="grid grid-cols-[96px_1fr] gap-3 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="space-y-0.5 text-foreground">{items.length ? items.map(x => <p key={x}>{x}</p>) : <p>Not documented</p>}</dd></div>)}
          </dl>
        </section>
      </div>

      {a && <section ref={result} aria-label="Assessment result" aria-live="polite" className={cn('card-base scroll-mt-4 animate-fade-in p-4 transition-opacity sm:p-6', stale && 'opacity-60')}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-foreground">Assessment result</h2>
          <div className="flex flex-wrap items-center gap-2"><SourceBadge source={a.source} /><span className="text-xs text-muted-foreground">{formatTime(a.assessedAt)}, {a.modelVersion}</span></div></div>
        <div className="mt-5 grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
          <div className="flex items-center gap-5 lg:flex-col lg:justify-center lg:gap-3"><ScoreRing a={a} /><div className="lg:text-center"><CategoryBadge category={a.category} /><p className="mt-1.5 max-w-36 text-xs text-muted-foreground">Synthetic score, not a diagnosis or probability</p></div></div>
          <div><h3 className="mb-3 text-sm font-semibold text-foreground">What raised the score</h3>
            <ul className="space-y-2.5">{a.factors.map(f => <li key={f.label} className="text-[13px]"><div className="flex justify-between gap-3"><span className="text-foreground">{f.label}</span><span className="font-medium tabular text-foreground">+{f.points.toFixed(1)}</span></div>
              <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', CATEGORY_BAR[a.category])} style={{ width: `${(f.points / 25) * 100}%` }} /></div></li>)}</ul>
            <p className="mt-2.5 text-xs text-muted-foreground">Every case starts from a baseline of {a.baseline.toFixed(0)} points.</p></div>
          <div className="space-y-5"><div><h3 className="mb-2 text-sm font-semibold text-foreground">Summary</h3><ul className="space-y-1.5 text-[13px] leading-relaxed text-foreground">{a.summary.map(s => <li key={s}>{s}</li>)}</ul><p className="mt-1.5 text-xs text-muted-foreground">Assembled by fixed rules from the records and observations.</p></div>
            <div><h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground"><CircleHelp className="h-4 w-4 text-warning-600" aria-hidden />Missing information</h3><ul className="list-disc space-y-1 pl-5 text-[13px] text-foreground">{[...a.missing, ...a.reviewFlags].map(m => <li key={m}>{m}</li>)}</ul></div></div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
          <p className="flex max-w-xl items-start gap-2 text-[13px] text-foreground"><Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span><strong>Clinician review required.</strong> {stale ? 'The observations changed. Run the assessment again before queueing.' : 'The score only suggests an order. A clinician decides priority and care.'}</span></p>
          <Button size="lg" onClick={enqueue} disabled={!!busy || stale}>{busy === 'queue' ? <Loader2 className="animate-spin" aria-hidden /> : view.queued ? <ArrowRight aria-hidden /> : <ClipboardPlus aria-hidden />}{view.queued ? 'View Priority Queue' : 'Add to Emergency Priority Queue'}</Button>
        </div>
      </section>}
    </div>
  )
}
