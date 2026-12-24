'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, Loader2, ScanSearch, TriangleAlert, UserRound, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { FormField } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { cn, humanize } from '@/lib/utils'
import { FIELD_LABELS, SCENARIOS, type CandidateView, type CaseView, type IdentifyFields, type MatchView, type ScenarioId } from '@/lib/emergency-workflow'
import { SourceBadge, errorText, postJson } from './shared'

function Evidence({ candidate: c }: { candidate: CandidateView }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {c.matched.map(f => <Badge key={f} variant="success"><Check aria-hidden />{FIELD_LABELS[f] ?? f}</Badge>)}
      {c.ageCheck === 'consistent' && <Badge variant="success"><Check aria-hidden />Age, not scored</Badge>}
      {c.conflicts.map(f => <Badge key={f} variant="emergency"><X aria-hidden />{FIELD_LABELS[f] ?? f} differs</Badge>)}
      {c.ageCheck === 'differs' && <Badge variant="warning">Age differs, not scored</Badge>}
      {c.matched.length + c.conflicts.length === 0 && c.ageCheck === 'not_supplied' && <span className="text-xs text-muted-foreground">No field matches closely</span>}
    </div>
  )
}

export function IdentifyStep() {
  const router = useRouter()
  const [scenarioId, setScenarioId] = useState<ScenarioId>('roadside')
  const [fields, setFields] = useState<IdentifyFields>(SCENARIOS[0].fields)
  const [match, setMatch] = useState<MatchView | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState<'search' | 'confirm' | null>(null)
  const [error, setError] = useState('')
  const results = useRef<HTMLDivElement>(null)
  const scenario = SCENARIOS.find(s => s.id === scenarioId)!
  const clearResults = () => { setMatch(null); setSelected(null); setError('') }
  const set = (key: keyof IdentifyFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFields(f => ({ ...f, [key]: e.target.value })); clearResults()
  }

  async function search(e: React.FormEvent) {
    e.preventDefault()
    setBusy('search'); clearResults()
    try {
      const { match: found } = await postJson<{ match: MatchView }>('/identify', { scenario_id: scenarioId, fields })
      setMatch(found)
      requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
    } catch (err) { setError(errorText(err)) } finally { setBusy(null) }
  }
  async function confirm() {
    if (!match || !selected) return
    setBusy('confirm'); setError('')
    try {
      const { case: created } = await postJson<{ case: CaseView }>('/cases', { match_id: match.matchId, candidate_reference: selected })
      router.push(`/emergency/case/${created.id}/verify`)
    } catch (err) { setError(errorText(err)); setBusy(null) }
  }
  const chosen = match?.candidates.find(c => c.reference === selected)

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <form onSubmit={search} className="card-base p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold text-foreground">What do you know about the patient?</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">Partial details are fine. Leave anything unknown empty.</p>
        <div className="mt-4 space-y-4">
          <FormField label="Synthetic arrival" description={scenario.summary}>
            <NativeSelect value={scenarioId} disabled={!!busy} onChange={e => {
              const next = SCENARIOS.find(s => s.id === e.target.value)!
              setScenarioId(next.id); setFields(next.fields); clearResults()
            }}>{SCENARIOS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</NativeSelect>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Full or partial name" className="sm:col-span-2"><Input value={fields.name} onChange={set('name')} maxLength={80} autoComplete="off" placeholder="Unknown" /></FormField>
            <FormField label="Mobile number" description="Type x for unreadable digits" className="sm:col-span-2"><Input value={fields.mobile} onChange={set('mobile')} maxLength={20} autoComplete="off" placeholder="000…" className="tabular" /></FormField>
            <FormField label="Approximate age"><Input value={fields.approx_age} onChange={set('approx_age')} inputMode="numeric" maxLength={3} autoComplete="off" placeholder="Unknown" /></FormField>
            <FormField label="Gender"><NativeSelect value={fields.gender} onChange={set('gender')}><option value="">Unknown</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></NativeSelect></FormField>
            <FormField label="Location"><NativeSelect value={fields.city} onChange={set('city')}><option value="">Unknown</option><option>Kannur</option><option>Mangaluru</option></NativeSelect></FormField>
            <FormField label="ABHA identifier (simulated)"><Input value={fields.simulated_abha} onChange={set('simulated_abha')} maxLength={24} autoComplete="off" placeholder="SIM-ABEHA-…" /></FormField>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={!!busy}>
            {busy === 'search' ? <Loader2 className="animate-spin" aria-hidden /> : <ScanSearch aria-hidden />}{busy === 'search' ? 'Searching…' : 'Find possible matches'}
          </Button>
          <p className="text-xs leading-relaxed text-muted-foreground">Only fictional demo identities are searchable. Do not enter a real person&apos;s details.</p>
        </div>
      </form>

      <section ref={results} aria-label="Possible matches" aria-live="polite" className="min-w-0 space-y-3">
        {error && <Alert variant="error" message={error} />}
        {busy === 'search' && [0, 1, 2].map(i => <Skeleton key={i} className="h-28 w-full rounded-lg" />)}
        {!match && busy !== 'search' && <EmptyState icon={<UserRound />} title="No search yet" description="Possible matches will appear here, ranked by similarity. You decide who the patient is." className="min-h-[360px]" />}
        {match && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-foreground">Possible matches</h2><SourceBadge source={match.source} />
          </div>
          {(match.ambiguous || match.lowConfidence) && <Alert variant="warning" icon={TriangleAlert} role="status"
            title={match.ambiguous ? 'More than one person could match' : 'The best match is weak'} message="Check another identifier before confirming." />}
          <fieldset disabled={!!busy} className="space-y-2.5"><legend className="sr-only">Select the patient</legend>
            {match.candidates.map((c, i) => {
              const on = selected === c.reference
              return (
                <label key={c.reference} style={{ animationDelay: `${i * 60}ms` }} className={cn('flex cursor-pointer animate-fade-in items-start gap-3 rounded-lg border bg-card p-4 transition-colors focus-within:ring-2 focus-within:ring-ring',
                  on ? 'border-primary bg-brand-50/50' : 'border-border hover:border-border-strong')}>
                  <input type="radio" name="candidate" value={c.reference} checked={on} onChange={() => setSelected(c.reference)} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" />
                  <span className="min-w-0 flex-1 space-y-2">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0"><span className="block text-[15px] font-semibold text-foreground">{c.name}</span>
                        <span className="block text-[13px] text-muted-foreground">{c.age} years, {humanize(c.gender).toLowerCase()}, {c.city}</span></span>
                      <span className="shrink-0 text-right"><span className="block text-xl font-semibold tabular leading-6 text-foreground">{Math.round(c.score)}%</span><span className="text-2xs text-muted-foreground">similarity</span></span>
                    </span>
                    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full transition-[width] duration-500', i === 0 ? 'bg-primary' : 'bg-border-strong')} style={{ width: `${c.score}%` }} /></span>
                    <Evidence candidate={c} />
                    <span className="flex flex-wrap gap-x-4 gap-y-0.5 tabular text-xs text-muted-foreground"><span>Mobile {c.maskedMobile}</span><span>ABHA {c.maskedAbha}</span></span>
                  </span>
                </label>
              )
            })}
          </fieldset>
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 shadow-md">
            <p className="min-w-0 flex-1 basis-56 text-[13px] text-muted-foreground">{chosen ? <>You are confirming <strong className="text-foreground">{chosen.name}, {chosen.age}</strong>.</> : 'Select the patient. Similarity is a suggestion, not proof of identity.'}</p>
            <Button size="lg" onClick={confirm} disabled={!selected || !!busy}>{busy === 'confirm' ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}Confirm patient</Button>
          </div>
        </>}
      </section>
    </div>
  )
}
