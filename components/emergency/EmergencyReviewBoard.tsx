'use client'

/**
 * Phase 7K post-emergency review: completed or denied emergency requests with their full, immutable audit timeline.
 * Reviewers add append-only reviews (mark reviewed, add a finding, record follow-up, flag for investigation).
 */
import { formatDateTime } from '@/lib/utils'
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Loader2, XCircle } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface ReviewItem {
  id: string; status: string; pathway: string; reason_code: string; justification: string; scope: string[]; created_at: string
  approved_at: string | null; expires_at: string | null; closed_at: string | null; closure_reason: string | null; decision_reason: string | null
  contact_verified_at: string | null; consent_bypass_acknowledged: boolean; post_event_review_required: boolean; post_event_reviewed_at: string | null
  actor: { id: string; name: string | null }; patient_ref: string; hospital: string | null
  records_accessed: { record_id: string; title: string; at: string }[]
  timeline: { event: string; outcome: string; detail: string; at: string }[]
  reviews: { status: string; finding: string; follow_up: string | null; reviewer: string | null; at: string }[]
  may_review: boolean
}
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '—')
const STATUS_LABEL: Record<string, string> = { reviewed: 'Mark reviewed', follow_up_required: 'Record follow-up', flagged_for_investigation: 'Flag for investigation' }
const completed = (r: ReviewItem) => r.status !== 'pending' && !(r.status === 'active' && !r.closed_at && r.expires_at && Date.parse(r.expires_at) > Date.now())

export function EmergencyReviewBoard() {
  const [items, setItems] = useState<ReviewItem[] | null>(null)
  const [draft, setDraft] = useState<Record<string, { status: string; finding: string; follow_up: string }>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const refresh = useCallback(async () => {
    const res = await fetch('/api/emergency/reviews', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    if (res.ok) setItems((data.requests as ReviewItem[]).filter(completed))
    else { setItems([]); setMessage({ ok: false, text: data?.error?.message ?? 'Unable to load reviews' }) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const d = (id: string) => draft[id] ?? { status: 'reviewed', finding: '', follow_up: '' }
  const setD = (id: string, patch: Partial<ReturnType<typeof d>>) => setDraft((m) => ({ ...m, [id]: { ...d(id), ...patch } }))

  async function submit(id: string) {
    const v = d(id)
    setBusy(true); setMessage(null)
    const res = await fetch('/api/emergency/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: id, status: v.status, finding: v.finding, ...(v.follow_up.trim() ? { follow_up: v.follow_up } : {}) }) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    setMessage(res.ok ? { ok: true, text: 'Review recorded (append-only).' } : { ok: false, text: data?.error?.message ?? 'Review rejected' })
    if (res.ok) { setDraft((m) => ({ ...m, [id]: { status: 'reviewed', finding: '', follow_up: '' } })); refresh() }
  }

  return (
    <div className="space-y-4">
      <div aria-live="polite">{message && (
        <div role={message.ok ? 'status' : 'alert'} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${message.ok ? 'border-success-200' : 'border-destructive/40 text-destructive'}`}>
          {message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{message.text}</div>)}</div>
      {items === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
      : items.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground" data-testid="emergency-reviews-empty">
          <ClipboardCheck className="h-8 w-8" /><p className="font-medium text-foreground">No completed or denied emergency requests to review</p>
          <p>Requests appear here once they are denied, expired or revoked.</p></CardContent></Card>
      ) : items.map((r) => { const v = d(r.id); return (
        <Card key={r.id}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">{r.actor.name ?? 'Unknown actor'} · {r.pathway.replace(/_/g, ' ')}
              <Badge variant="outline">{r.status}{r.closure_reason ? ` · ${r.closure_reason}` : ''}</Badge>
              <Badge variant="outline">{r.post_event_reviewed_at ? 'Reviewed' : r.post_event_review_required ? 'Review required' : 'No grant'}</Badge></CardTitle>
            <CardDescription>Patient ref <span className="font-mono">{r.patient_ref.slice(0, 8)}…</span> · {r.hospital ?? '—'} · {r.reason_code.replace(/_/g, ' ')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p><span className="font-medium">Justification:</span> {r.justification}</p>
            <div className="grid gap-1 text-xs text-muted-foreground md:grid-cols-2">
              <span>Scope: {r.scope.join(', ')}</span>
              <span>Contact verification: {r.pathway === 'contact_verification' ? (r.contact_verified_at ? `verified ${when(r.contact_verified_at)}` : 'not verified') : 'n/a (break-glass)'}</span>
              <span>Consent bypass recorded: {r.consent_bypass_acknowledged ? 'yes' : 'no'}</span>
              <span>Decision: {r.decision_reason ?? '—'}</span>
              <span>Start: {when(r.approved_at)} · Expiry: {when(r.expires_at)}</span>
              <span>Closed / revoked: {when(r.closed_at)}{r.closure_reason ? ` (${r.closure_reason})` : ''}</span>
            </div>
            <div><p className="text-xs font-medium">Records accessed ({r.records_accessed.length})</p>
              {r.records_accessed.length === 0 ? <p className="text-xs text-muted-foreground">None.</p> : (
                <ul className="text-xs">{r.records_accessed.map((a, i) => <li key={i}>{a.title} · {when(a.at)}</li>)}</ul>)}</div>
            <div><p className="text-xs font-medium">Audit timeline (immutable)</p>
              <ol className="ml-4 list-decimal text-xs">{r.timeline.map((t, i) => (
                <li key={i}>{t.event.replace(/_/g, ' ')} · {t.outcome} · <span className="text-muted-foreground">{t.detail}</span> · {when(t.at)}</li>))}</ol></div>
            {r.reviews.length > 0 && <div><p className="text-xs font-medium">Reviews</p>
              <ul className="text-xs">{r.reviews.map((rv, i) => <li key={i}><Badge variant="outline" className="mr-1 text-2xs">{rv.status}</Badge>
                {rv.finding}{rv.follow_up ? ` — follow-up: ${rv.follow_up}` : ''} · {rv.reviewer ?? '—'} · {when(rv.at)}</li>)}</ul></div>}
            {r.may_review ? (
              <div className="space-y-2 rounded-lg border bg-muted/30 p-2">
                <select aria-label="Review action" value={v.status} onChange={(e) => setD(r.id, { status: e.target.value })} className="control w-auto max-w-full">
                  {Object.entries(STATUS_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
                <textarea aria-label="Finding" rows={2} placeholder="Finding (10-1000 characters)" value={v.finding} onChange={(e) => setD(r.id, { finding: e.target.value })}
                  className="control h-auto py-2 md:h-auto" />
                <input aria-label="Follow-up" placeholder="Follow-up (required for follow-up)" value={v.follow_up} onChange={(e) => setD(r.id, { follow_up: e.target.value })}
                  className="control" />
                <Button size="sm" onClick={() => submit(r.id)} disabled={busy || v.finding.trim().length < 10}>Record review</Button>
              </div>) : <p className="text-xs text-muted-foreground">You are not an eligible reviewer for this request.</p>}
          </CardContent>
        </Card>) })}
    </div>
  )
}
