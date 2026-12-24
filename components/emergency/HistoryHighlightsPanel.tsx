'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Bot, Cpu, FileSearch, HelpCircle, History, Loader2, ShieldCheck } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { NativeSelect } from '@/components/ui/native-select'
import { Alert } from '@/components/shared/Alert'
import { ProvenanceTag } from '@/components/shared/Provenance'
import type { HistorySummary } from '@/lib/emergency-demo'

type Finding = HistorySummary['historical_conditions'][number]
const STATUS_LABEL: Record<Finding['status'], string> = { historical: 'Historical finding', unknown: 'Status unknown', conflicting: 'Conflicting / superseded' }
const FALLBACK_LABEL: Record<string, string> = {
  disabled: 'MedGemma is disabled in this environment', not_ready: 'MedGemma is not available locally (hardware / model access)',
  inference_failed: 'MedGemma inference failed', invalid_json: 'MedGemma returned invalid output', schema_invalid: 'MedGemma output failed the schema',
  grounding_failed: 'MedGemma output failed source verification and was discarded',
}
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })

export function HistoryHighlightsPanel() {
  const [patients, setPatients] = useState<{ reference: string; display_name: string; source_count: number }[]>([])
  const [reference, setReference] = useState('')
  const [data, setData] = useState<HistorySummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetch('/api/demo/history', { cache: 'no-store' }).then(async (res) => {
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body?.error?.message ?? 'History service unavailable'); return }
      setPatients(body); if (body[0]) setReference(body[0].reference)
    })
  }, [])

  useEffect(() => {
    if (!reference) return
    setLoading(true); setError(null)
    fetch(`/api/demo/history?reference=${encodeURIComponent(reference)}&view=summary`, { cache: 'no-store' }).then(async (res) => {
      const body = await res.json().catch(() => ({}))
      setLoading(false)
      if (!res.ok) { setError(body?.error?.message ?? 'History unavailable'); setData(null); return }
      setData(body)
    })
  }, [reference])

  const sources = Object.fromEntries((data?.source_references ?? []).map((s) => [s.source_id, s]))
  const meta = data?.model_metadata
  const FindingItem = ({ f }: { f: Finding }) => (
    <li className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{f.finding}</span>
        <Badge variant={f.status === 'conflicting' ? 'warning' : 'neutral'}>{STATUS_LABEL[f.status]}</Badge>
        <Badge variant="outline"><ShieldCheck aria-hidden />Quote verified · doctor review pending</Badge>
      </div>
      {f.detail !== f.finding && <p className="mt-1 text-[13px] leading-relaxed text-foreground">{f.detail}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        Source: {sources[f.source_id]?.title ?? f.source_id} · {f.source_doc_id} · page {f.source_page} · {day(f.document_date)}
      </p>
      <blockquote className="mt-2 border-l-2 border-border-strong pl-3 text-xs italic leading-relaxed text-muted-foreground">&ldquo;{f.quote}&rdquo;</blockquote>
    </li>
  )
  const Section = ({ title, items, empty, description }: { title: string; items: Finding[]; empty: string; description?: string }) => (
    <Card>
      <CardHeader className="pb-3"><CardTitle>{title}</CardTitle>{description && <CardDescription>{description}</CardDescription>}</CardHeader>
      <CardContent>{items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p>
        : <ul className="space-y-3">{items.map((f, i) => <FindingItem key={`${f.source_id}-${i}`} f={f} />)}</ul>}</CardContent>
    </Card>
  )

  return (
    <div className="space-y-4">
      <Alert variant="experimental" role="note" icon={History} title="Historical information — doctor verification required">
        {data?.disclaimer ?? 'Historical information from synthetic source documents.'} Every item below quotes its source document,
        and the quote was checked on the server. No treatment recommendations are generated.
      </Alert>

      <div className="card-base flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="space-y-1.5 lg:w-80">
          <label htmlFor="hx-patient" className="text-[13px] font-medium text-foreground">Synthetic patient</label>
          <NativeSelect id="hx-patient" value={reference} onChange={(e) => setReference(e.target.value)}>
            {patients.length === 0 && <option value="">{error ? 'No patients available' : 'Loading patients…'}</option>}
            {patients.map((p) => <option key={p.reference} value={p.reference}>{p.display_name} · {p.source_count} source records</option>)}
          </NativeSelect>
        </div>
        {loading && <span role="status" className="mb-2 inline-flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Loading summary…</span>}
        {meta && (
          <div aria-label="Model status" className="flex flex-wrap items-center gap-2 lg:mb-1.5">
            <ProvenanceTag source="system" />
            {meta.engine === 'medgemma'
              ? <Badge variant="info"><Bot aria-hidden />MedGemma ({meta.inference_mode === 'injected_test_generator' ? 'test generator' : 'local'}) · rev {meta.revision?.slice(0, 8)}</Badge>
              : <Badge variant="outline"><Cpu aria-hidden />Rule-based fallback (not AI-generated)</Badge>}
            {meta.fallback_reason && <span className="text-xs text-muted-foreground">{FALLBACK_LABEL[meta.fallback_reason]}</span>}
            <Badge variant="warning"><ShieldCheck aria-hidden />Human verification: not yet verified by a doctor</Badge>
          </div>
        )}
      </div>

      {error && <Alert variant="error" title="History could not be loaded" message={error} />}

      {data && (
        <>
          <Card>
            <CardHeader className="pb-3"><CardTitle>Summary overview</CardTitle>
              <CardDescription>What each source record documents (all historical)</CardDescription></CardHeader>
            <CardContent>
              <ul className="-my-1 divide-y divide-border text-sm">
                {data.document_summary.map((d) => {
                  const s = sources[d.source_id]
                  return (
                    <li key={d.source_id} className="py-2.5">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium text-foreground">{s?.title ?? d.source_id}</span>
                        <span className="font-mono text-xs text-muted-foreground">{s?.doc_id} · {s ? day(s.date) : ''} · p.{s?.page}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{d.key_points.map((k) => k.finding).join(' · ') || 'No highlighted findings'}</p>
                    </li>
                  )
                })}
              </ul>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Historical conditions" items={data.historical_conditions} empty="None documented in the available records." />
            <Section title="Allergies (as documented)" items={data.allergies} empty="No allergy statement found." />
          </div>
          <Section title="Medication history (not a current medication list)" items={data.medication_history} empty="None documented."
            description="Medicines documented in past records. Whether any is taken now is unknown until the doctor verifies." />
          <Section title="Important findings" items={data.important_findings} empty="None documented." />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2"><HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden />Missing information</CardTitle>
                <CardDescription>Not found in any available record — ask the patient or family</CardDescription></CardHeader>
              <CardContent>{data.missing_information.length === 0 ? <p className="text-sm text-muted-foreground">Nothing flagged as missing.</p> : <ul className="list-disc space-y-1 pl-5 text-[13px] text-foreground marker:text-muted-foreground">{data.missing_information.map((m) => <li key={m}>{m}</li>)}</ul>}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-warning-600" aria-hidden />Conflicting information</CardTitle><CardDescription>Records that disagree with each other — resolve before relying on either</CardDescription></CardHeader>
              <CardContent>
                {data.conflicting_information.length === 0 ? <p className="text-sm text-muted-foreground">None detected.</p> : (
                  <ul className="space-y-3 text-sm">
                    {data.conflicting_information.map((c, i) => (
                      <li key={i}>
                        <p>{c.description}</p>
                        <ul className="mt-1 space-y-1">{c.quotes.map((q, j) => (
                          <li key={j} className="border-l-2 border-warning-200 pl-3 text-xs italic leading-relaxed text-muted-foreground">
                            &ldquo;{q.quote}&rdquo; — {q.source_doc_id}, p.{q.source_page}, {day(q.document_date)}</li>))}</ul>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2"><FileSearch className="h-4 w-4 text-muted-foreground" aria-hidden />Source records</CardTitle><CardDescription>The synthetic documents this summary was built from</CardDescription></CardHeader>
            <CardContent>
              <ul className="-my-1 divide-y divide-border text-sm">
                {data.source_references.map((s) => (
                  <li key={s.source_id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{s.source_id} · {s.title}</span>
                    <span className="font-mono text-xs text-muted-foreground">{s.doc_id} · {day(s.date)} · p.{s.page}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
