'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Bone, Brain, Building2, FileText, FlaskConical, Loader2, LockKeyhole, Pill, ScanLine, Stethoscope, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert } from '@/components/shared/Alert'
import { cn, formatDate } from '@/lib/utils'
import type { CaseView, ClinicalProfile, PatientRecord, RecordKind } from '@/lib/emergency-workflow'
import { SimulatedBadge, caseAction, errorText } from './shared'

const KIND: Record<RecordKind, { label: string; icon: React.ElementType; image: boolean }> = {
  mri: { label: 'MRI', icon: Brain, image: true }, ct: { label: 'CT', icon: ScanLine, image: true }, xray: { label: 'X-ray', icon: Bone, image: true },
  lab: { label: 'Laboratory', icon: FlaskConical, image: false }, report: { label: 'Report', icon: FileText, image: false },
}
const FILTERS: { key: string; label: string; kinds: RecordKind[] }[] = [
  { key: 'all', label: 'All', kinds: ['mri', 'ct', 'xray', 'lab', 'report'] }, { key: 'mri', label: 'MRI and CT', kinds: ['mri', 'ct'] },
  { key: 'xray', label: 'X-rays', kinds: ['xray'] }, { key: 'lab', label: 'Laboratory', kinds: ['lab'] }, { key: 'report', label: 'Reports', kinds: ['report'] },
]

function LabTable({ labs }: { labs: NonNullable<PatientRecord['labs']> }) {
  return <table className="w-full text-left text-[13px]"><thead className="text-xs text-muted-foreground"><tr className="border-b border-border"><th className="py-2 font-medium">Test</th><th className="py-2 font-medium">Result</th><th className="py-2 font-medium">Reference</th></tr></thead>
    <tbody className="divide-y divide-border">{labs.map(l => <tr key={l.name}><td className="py-2 pr-2 text-foreground">{l.name}</td>
      <td className={cn('py-2 pr-2 tabular', l.flag ? 'font-semibold text-warning-700' : 'text-foreground')}>{l.value}{l.flag && <span className="ml-1 text-xs font-medium">({l.flag})</span>}</td>
      <td className="py-2 tabular text-muted-foreground">{l.reference}</td></tr>)}</tbody></table>
}

function RecordCard({ record, onOpen }: { record: PatientRecord; onOpen: () => void }) {
  const { label, icon: Icon, image } = KIND[record.kind]
  return (
    <button type="button" onClick={onOpen} className="group flex w-full gap-3.5 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-border-strong hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span aria-hidden className={cn('flex h-16 w-16 shrink-0 items-center justify-center rounded-md', image ? 'bg-slate-900 text-slate-300' : 'bg-brand-50 text-brand-700')}><Icon className="h-7 w-7" strokeWidth={1.5} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{record.title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{label}, {formatDate(record.date)}</span>
        <span className="mt-1.5 line-clamp-2 block text-[13px] leading-snug text-foreground">{record.findings[0]}</span>
      </span>
    </button>
  )
}

function Panel({ title, icon: Icon, children, className }: { title: string; icon: React.ElementType; children: React.ReactNode; className?: string }) {
  return <section aria-label={title} className={cn('card-base p-4', className)}><h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden />{title}</h2>{children}</section>
}

export function RecordsWorkspace({ view, profile: p }: { view: CaseView; profile: ClinicalProfile }) {
  const router = useRouter()
  const [open, setOpen] = useState<PatientRecord | null>(null)
  const [ending, setEnding] = useState(false)
  const [error, setError] = useState('')
  async function endAccess() {
    setEnding(true); setError('')
    try { await caseAction(view.id, { action: 'end_access' }); router.push(`/emergency/case/${view.id}/verify`); router.refresh() }
    catch (e) { setError(errorText(e)); setEnding(false) }
  }
  return (
    <div className="space-y-5">
      {error && <Alert variant="error" message={error} />}
      <section aria-label="Allergies" className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-4', p.allergies.some(a => a.severe) ? 'border-emergency-200 bg-emergency-50' : 'border-warning-200 bg-warning-50')}>
        <p className={cn('flex items-center gap-2 text-sm font-semibold', p.allergies.some(a => a.severe) ? 'text-emergency-700' : 'text-warning-700')}><TriangleAlert className="h-4 w-4" aria-hidden />Allergies</p>
        {p.allergies.length ? p.allergies.map(a => <p key={a.substance} className="text-sm text-foreground"><strong className={a.severe ? 'text-emergency-700' : undefined}>{a.substance}</strong>: {a.reaction}</p>)
          : <p className="text-sm text-foreground">Not documented. Do not assume there are none.</p>}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-1">
          <Panel title="Previous hospitals and transfer" icon={Building2}>
            {p.transfer && <p className="mb-3 rounded-md bg-muted/60 p-3 text-[13px] text-foreground"><strong className="block">{p.transfer.from.split(',')[0]} <ArrowRight className="inline h-3.5 w-3.5" aria-label="to" /> {p.transfer.to.split(',')[0]}</strong><span className="text-muted-foreground">{p.transfer.reason}</span></p>}
            <ul className="space-y-2.5">{p.stays.map(s => <li key={s.from} className="text-[13px]"><p className="font-medium text-foreground">{s.reason}</p><p className="text-muted-foreground">{s.hospital}</p><p className="text-xs tabular text-muted-foreground">{formatDate(s.from)} to {formatDate(s.to)}</p></li>)}</ul>
          </Panel>
          <Panel title="Medical history" icon={Stethoscope}>
            <ul className="space-y-2.5">{p.conditions.map(c => <li key={c.name} className="text-[13px]"><p className="font-medium text-foreground">{c.name}</p><p className="text-muted-foreground">{c.detail}</p></li>)}</ul>
            <h3 className="mb-2 mt-4 border-t border-border pt-3 text-xs font-medium text-muted-foreground">Previous diagnoses</h3>
            <ul className="space-y-1.5">{p.diagnoses.map(d => <li key={d.title} className="flex gap-3 text-[13px]"><span className="w-20 shrink-0 tabular text-muted-foreground">{formatDate(d.date).replace(/^\d+ /, '')}</span><span className="text-foreground">{d.title}</span></li>)}</ul>
          </Panel>
          <Panel title="Medications" icon={Pill} className="md:col-span-2 xl:col-span-1">
            <ul className="space-y-2.5">{p.medications.map(m => <li key={m.name} className="text-[13px]"><p className="text-foreground"><strong className="font-medium">{m.name}</strong>, {m.dose}</p><p className="text-muted-foreground">{m.note}</p></li>)}</ul>
          </Panel>
        </div>

        <section aria-label="Records" className="card-base p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold text-foreground">Scans, results and reports</h2><SimulatedBadge>Synthetic records</SimulatedBadge></div>
          <Tabs defaultValue="all">
            <TabsList className="mb-3 h-auto flex-wrap">{FILTERS.filter(f => f.key === 'all' || p.records.some(r => f.kinds.includes(r.kind))).map(f => <TabsTrigger key={f.key} value={f.key}>{f.label}</TabsTrigger>)}</TabsList>
            {FILTERS.map(f => <TabsContent key={f.key} value={f.key} className="mt-0"><ul className="space-y-2.5">{p.records.filter(r => f.kinds.includes(r.kind)).map(r => <li key={r.id}><RecordCard record={r} onOpen={() => setOpen(r)} /></li>)}</ul></TabsContent>)}
          </Tabs>
        </section>
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 shadow-md">
        <Button variant="ghost" onClick={endAccess} disabled={ending}>{ending ? <Loader2 className="animate-spin" aria-hidden /> : <LockKeyhole aria-hidden />}End access now</Button>
        <Button asChild size="lg"><Link href={`/emergency/case/${view.id}/assessment`}>Proceed to AI Risk Assessment<ArrowRight aria-hidden /></Link></Button>
      </div>

      <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
        {open && <DialogContent className="max-w-2xl">
          <div className="pr-8"><DialogTitle>{open.title}</DialogTitle><DialogDescription className="mt-1">{formatDate(open.date)}, {open.hospital}. {open.author}</DialogDescription></div>
          {KIND[open.kind].image && <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-lg bg-slate-900 text-slate-300">
            {(() => { const Icon = KIND[open.kind].icon; return <Icon className="h-12 w-12" strokeWidth={1} aria-hidden /> })()}<p className="text-xs">Placeholder. This synthetic record has a report but no image.</p></div>}
          <div><h3 className="mb-1.5 text-sm font-semibold text-foreground">Findings</h3><ul className="list-disc space-y-1 pl-5 text-sm text-foreground">{open.findings.map(f => <li key={f}>{f}</li>)}</ul></div>
          {open.labs && <LabTable labs={open.labs} />}
          <div className="flex gap-2"><Badge variant="outline">{KIND[open.kind].label}</Badge><SimulatedBadge>Synthetic record</SimulatedBadge></div>
        </DialogContent>}
      </Dialog>
    </div>
  )
}
