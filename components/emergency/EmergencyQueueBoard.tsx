'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, Clock, ListOrdered, Loader2, RefreshCw, SearchX, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import { ProvenancePanel } from '@/components/shared/Provenance'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import { CLINICIAN_PRIORITIES } from '@/lib/emergency-demo'
import { cn, formatTime, humanize } from '@/lib/utils'

type Priority = (typeof CLINICIAN_PRIORITIES)[number]
interface Factor { feature: string; contribution: number; explanation: string }
interface Entry {
  ai_suggestion: {
    queue_position: number; reference: string; arrival_time: string; chief_complaint: string
    risk: { risk_score: number; priority: string; factors: Factor[]; assessed_at: string }
  }
  clinician: {
    reviewed: boolean; reviewed_by: string | null; reviewed_at: string | null; clinician_priority: Priority | null
    override_reason: string | null; notes: { at: string; by: string; note: string }[]; last_updated_at: string | null
    assigned_doctor: string | null; version: number
    history: { at: string; by: string; event_type: string; previous_priority: Priority | null; new_priority: Priority | null
      reason: string | null; ai_risk_score: number | null; ai_priority: string | null }[]
  }
}
const PRIORITY_LABEL: Record<Priority, string> = { immediate: 'Immediate', urgent: 'Urgent', standard: 'Standard', non_urgent: 'Non-urgent' }
/** System suggestions use tinted badges; they are deliberately quieter than a clinician decision. */
const AI_BADGE: Record<string, BadgeProps['variant']> = { critical: 'emergency', high: 'warning', moderate: 'info', low: 'neutral' }
/** Clinician priority: a solid marker, the strongest signal on the row. */
const PRIORITY_DOT: Record<Priority, string> = {
  immediate: 'bg-emergency-500', urgent: 'bg-warning-500', standard: 'bg-primary', non_urgent: 'bg-muted-foreground',
}
const PRIORITY_RANK: Record<Priority, number> = { immediate: 0, urgent: 1, standard: 2, non_urgent: 3 }

type ReviewFilter = 'all' | 'awaiting' | 'reviewed'
type SortKey = 'suggested' | 'arrival' | 'doctor'

export function EmergencyQueueBoard() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [label, setLabel] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [review, setReview] = useState<ReviewFilter>('all')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<SortKey>('suggested')

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const res = await fetch('/api/demo/queue', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    setLoading(false)
    if (!res.ok) { setError(data?.error?.message ?? 'Queue unavailable'); return }
    setEntries(data.entries); setLabel(data.label)
  }, [])
  useEffect(() => { load() }, [load])

  const counts = useMemo(() => ({
    total: entries.length,
    awaiting: entries.filter((e) => !e.clinician.reviewed).length,
    reviewed: entries.filter((e) => e.clinician.reviewed).length,
    prioritised: entries.filter((e) => e.clinician.clinician_priority).length,
  }), [entries])

  const categories = useMemo(() => Array.from(new Set(entries.map((e) => e.ai_suggestion.risk.priority))), [entries])

  const visible = useMemo(() => {
    const list = entries.filter((e) =>
      (review === 'all' || (review === 'reviewed') === e.clinician.reviewed) &&
      (category === 'all' || e.ai_suggestion.risk.priority === category))
    if (sort === 'arrival') return [...list].sort((a, b) => a.ai_suggestion.arrival_time.localeCompare(b.ai_suggestion.arrival_time))
    if (sort === 'doctor') return [...list].sort((a, b) =>
      (a.clinician.clinician_priority ? PRIORITY_RANK[a.clinician.clinician_priority] : 9) -
      (b.clinician.clinician_priority ? PRIORITY_RANK[b.clinician.clinician_priority] : 9) ||
      a.ai_suggestion.queue_position - b.ai_suggestion.queue_position)
    return [...list].sort((a, b) => a.ai_suggestion.queue_position - b.ai_suggestion.queue_position)
  }, [entries, review, category, sort])

  return (
    <div className="space-y-4">
      <Alert variant="experimental" role="note"
        title={label || 'Experimental AI-assisted queue suggestion — synthetic model, not clinically validated.'}>
        Synthetic arrivals only. Scores come from the existing synthetic risk model (not ESI levels) and are not a
        diagnosis. The clinician decision is recorded separately and is never overwritten by the AI suggestion.
      </Alert>

      {/* Summary */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4" aria-label="Queue summary">
        {[
          { label: 'In queue', value: counts.total },
          { label: 'Awaiting clinician review', value: counts.awaiting },
          { label: 'Reviewed', value: counts.reviewed },
          { label: 'Doctor priority set', value: counts.prioritised },
        ].map((s) => (
          <div key={s.label} className="bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular text-foreground">{loading && entries.length === 0 ? '—' : s.value}</dd>
          </div>
        ))}
      </dl>

      {/* Filters and sorting */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex">
          <NativeSelect aria-label="Filter by review status" value={review} onChange={(e) => setReview(e.target.value as ReviewFilter)} wrapperClassName="lg:w-52">
            <option value="all">Review status: all</option>
            <option value="awaiting">Awaiting clinician review</option>
            <option value="reviewed">Reviewed</option>
          </NativeSelect>
          <NativeSelect aria-label="Filter by AI-suggested category" value={category} onChange={(e) => setCategory(e.target.value)} wrapperClassName="lg:w-52">
            <option value="all">AI category: all</option>
            {categories.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Sort queue" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} wrapperClassName="lg:w-56">
            <option value="suggested">Sort: AI-suggested order</option>
            <option value="doctor">Sort: doctor priority</option>
            <option value="arrival">Sort: arrival time</option>
          </NativeSelect>
        </div>
        <Button variant="outline" onClick={load} disabled={loading} className="shrink-0">
          {loading ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}Refresh AI suggestion
        </Button>
      </div>
      <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
        {sort === 'suggested'
          ? 'Ordered by synthetic score, highest first (ties: earlier arrival first).'
          : sort === 'doctor' ? 'Ordered by the doctor’s priority; entries without one follow in AI-suggested order.' : 'Ordered by arrival time, earliest first.'}
        {' '}Showing {visible.length} of {entries.length}.
      </p>

      {error && <Alert variant="error" title="The queue could not be loaded" message={error}
        action={<Button size="sm" variant="outline" onClick={load}>Try again</Button>} />}

      {loading && entries.length === 0 && !error && (
        <div className="space-y-3" role="status" aria-label="Loading queue">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card-base space-y-3 p-4">
              <Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-1/3" /><Skeleton className="h-16 w-full" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <EmptyState icon={<ListOrdered />} title="The queue is empty" description="No synthetic arrivals are waiting." />
      )}
      {!loading && entries.length > 0 && visible.length === 0 && (
        <EmptyState icon={<SearchX />} title="No arrivals match your filters" description="Change the review status or AI category filter." />
      )}

      <ol className="space-y-3" aria-label="Emergency department queue">
        {visible.map((entry) => (
          <QueueRow key={entry.ai_suggestion.reference} entry={entry} expanded={open === entry.ai_suggestion.reference}
            onToggle={() => setOpen(open === entry.ai_suggestion.reference ? null : entry.ai_suggestion.reference)}
            onUpdated={(clinician) => setEntries((all) => all.map((e) => e.ai_suggestion.reference === entry.ai_suggestion.reference ? { ...e, clinician } : e))}
            onConflict={load} />
        ))}
      </ol>
    </div>
  )
}

function QueueRow({ entry, expanded, onToggle, onUpdated, onConflict }: {
  entry: Entry; expanded: boolean; onToggle: () => void; onUpdated: (c: Entry['clinician']) => void; onConflict: () => void
}) {
  const { ai_suggestion: ai, clinician } = entry
  const [priority, setPriority] = useState<Priority>(clinician.clinician_priority ?? 'urgent')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function act(body: Record<string, string>) {
    setBusy(true); setMessage(null)
    const res = await fetch('/api/demo/queue/decision', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: ai.reference, expected_version: clinician.version, ...body }) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (res.status === 409) { setMessage({ ok: false, text: data?.error?.message ?? 'Changed by another clinician; reloaded' }); onConflict(); return }
    if (!res.ok) { setMessage({ ok: false, text: data?.error?.message ?? 'Action failed' }); return }
    onUpdated(data.clinician); setReason(''); setNote(''); setMessage({ ok: true, text: 'Saved' })
  }

  const overrides = clinician.history.filter((h) => h.event_type === 'priority_override')
  const panelId = `queue-controls-${ai.reference}`

  return (
    <li className="card-base overflow-hidden">
      {/* Identity of the arrival */}
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold tabular text-foreground"
            title="AI-suggested queue position" aria-label={`AI-suggested position ${ai.queue_position}`}>
            {ai.queue_position}
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold leading-snug text-foreground">
              <span className="font-mono text-[13px] font-medium text-muted-foreground">{ai.reference}</span>
              <span className="mx-1.5 text-muted-foreground" aria-hidden>·</span>{ai.chief_complaint}
            </h3>
            <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />Arrived {formatTime(ai.arrival_time)}</span>
              <span>Last assessed {formatTime(clinician.last_updated_at ?? ai.risk.assessed_at)}</span>
              <span>Assigned doctor: {clinician.assigned_doctor ?? 'unassigned'}</span>
            </p>
          </div>
        </div>
        {clinician.reviewed
          ? <Badge variant="success"><CheckCircle2 aria-hidden />Reviewed {formatTime(clinician.reviewed_at)}</Badge>
          : <Badge variant="warning">Awaiting clinician review</Badge>}
      </div>

      {/* System suggestion and clinician decision, always side by side and never merged */}
      <div className="grid gap-3 px-4 pb-4 md:grid-cols-2">
        <ProvenancePanel source="system" label="AI suggestion" caption="experimental · not a diagnosis">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold tabular text-foreground">{ai.risk.risk_score.toFixed(2)}</span>
            <span className="text-xs text-muted-foreground">synthetic score</span>
            <Badge variant={AI_BADGE[ai.risk.priority] ?? 'neutral'}>{humanize(ai.risk.priority)}</Badge>
          </div>
          <p className="mt-2 text-xs font-medium text-muted-foreground">Why the model scored it this way</p>
          {ai.risk.factors.length === 0
            ? <p className="mt-1 text-xs text-muted-foreground">No factors above the model baseline.</p>
            : <ul className="mt-1 space-y-1 text-xs text-foreground">
                {ai.risk.factors.slice(0, 3).map((f) => (
                  <li key={f.feature} className="flex justify-between gap-3">
                    <span>{f.explanation}</span><span className="shrink-0 tabular text-muted-foreground">+{f.contribution}</span>
                  </li>
                ))}
              </ul>}
        </ProvenancePanel>

        <ProvenancePanel source="clinician" label="Doctor decision">
          {clinician.clinician_priority ? (
            <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <span className={cn('h-2.5 w-2.5 rounded-full', PRIORITY_DOT[clinician.clinician_priority])} aria-hidden />
              {PRIORITY_LABEL[clinician.clinician_priority]}
              <span className="text-xs font-normal text-muted-foreground">doctor priority</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No doctor priority set. The AI suggestion above has not been accepted or changed.</p>
          )}
          {clinician.override_reason && (
            <p className="mt-2 text-xs leading-relaxed text-foreground"><span className="font-medium">Override reason:</span> {clinician.override_reason}</p>
          )}
          {clinician.reviewed && clinician.reviewed_by && (
            <p className="mt-1 text-xs text-muted-foreground">Reviewed by {clinician.reviewed_by}</p>
          )}
          {clinician.notes.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{clinician.notes.length} reassessment note{clinician.notes.length === 1 ? '' : 's'}</p>
          )}
        </ProvenancePanel>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
        <Button size="sm" variant="outline" onClick={() => act({ action: 'mark_reviewed' })} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <UserCheck aria-hidden />}Mark reviewed
        </Button>
        <Button size="sm" variant="ghost" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId}>
          {expanded ? 'Hide doctor controls' : 'Doctor decision & notes'}
          <ChevronDown aria-hidden className={cn('transition-transform duration-150', expanded && 'rotate-180')} />
        </Button>
        {message && (
          <span role={message.ok ? 'status' : 'alert'}
            className={cn('text-xs font-medium', message.ok ? 'text-success-700' : 'text-emergency-700')}>{message.text}</span>
        )}
      </div>

      {expanded && (
        <div id={panelId} className="space-y-4 border-t border-border p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Manual priority override (doctor decision)</p>
              <label htmlFor={`prio-${ai.reference}`} className="block text-xs text-muted-foreground">Doctor priority</label>
              <NativeSelect id={`prio-${ai.reference}`} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {CLINICIAN_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </NativeSelect>
              <label htmlFor={`reason-${ai.reference}`} className="block text-xs text-muted-foreground">Reason (required, at least 10 characters)</label>
              <Textarea id={`reason-${ai.reference}`} placeholder="Why this priority is appropriate" value={reason}
                onChange={(e) => setReason(e.target.value)} rows={2} />
              <Button size="sm" onClick={() => act({ action: 'override_priority', priority, reason })} disabled={busy || reason.trim().length < 10}>
                Save doctor priority
              </Button>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Reassessment notes</p>
              <label htmlFor={`note-${ai.reference}`} className="block text-xs text-muted-foreground">New note (at least 5 characters)</label>
              <Textarea id={`note-${ai.reference}`} placeholder="e.g. Repeat vitals stable after 15 min" value={note}
                onChange={(e) => setNote(e.target.value)} rows={2} />
              <Button size="sm" variant="outline" onClick={() => act({ action: 'reassessment_note', note })} disabled={busy || note.trim().length < 5}>
                Add note
              </Button>
              {clinician.notes.length > 0 && (
                <Timeline aria-label="Reassessment notes" className="pt-2">
                  {clinician.notes.map((n) => <TimelineItem key={n.at} title={n.note} time={formatTime(n.at)} meta={n.by} tone="brand" />)}
                </Timeline>
              )}
            </div>
          </div>

          {overrides.length > 0 && (
            <div className="border-t border-border pt-4">
              <p className="mb-3 text-sm font-medium text-foreground">Override history ({overrides.length})</p>
              <Timeline aria-label="Priority override history">
                {overrides.map((h) => (
                  <TimelineItem key={h.at} tone="brand" time={formatTime(h.at)}
                    title={`${h.previous_priority ? PRIORITY_LABEL[h.previous_priority] : 'None'} → ${h.new_priority ? PRIORITY_LABEL[h.new_priority] : '—'}`}
                    meta={<>{h.by}{h.reason ? ` — ${h.reason}` : ''}<br />AI suggestion at the time: {h.ai_risk_score ?? '—'} · {h.ai_priority ?? '—'}</>} />
                ))}
              </Timeline>
            </div>
          )}
        </div>
      )}
    </li>
  )
}
