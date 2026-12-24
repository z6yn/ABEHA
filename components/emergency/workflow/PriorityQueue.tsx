import Link from 'next/link'
import { ArrowRight, UserRoundSearch } from 'lucide-react'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { cn, formatTime } from '@/lib/utils'
import type { AccessStatus, QueueRow, QueueView } from '@/lib/emergency-workflow'
import { CategoryBadge, SourceBadge } from './shared'
import { CATEGORY_BAR } from './tones'

const ACCESS: Record<AccessStatus, { label: string; variant: BadgeProps['variant'] }> = {
  active: { label: 'Active', variant: 'success' }, expired: { label: 'Expired', variant: 'warning' }, ended: { label: 'Ended', variant: 'neutral' }, none: { label: 'Not requested', variant: 'neutral' } }
const ID_VARIANT: Record<QueueRow['identification'], BadgeProps['variant']> = { Confirmed: 'success', Unidentified: 'emergency', Conflicting: 'warning' }

/** Reopening always goes through the server's own access check; without a live session it leads to verification. */
function target(row: QueueRow): { href: string; label: string } | null {
  if (row.caseId) return row.access === 'active' ? { href: `/emergency/case/${row.caseId}/records`, label: 'Open workspace' } : { href: `/emergency/case/${row.caseId}/verify`, label: 'Verify access' }
  return row.identification === 'Confirmed' ? null : { href: '/emergency/case/new', label: 'Identify' }
}

export function PriorityQueue({ queue, highlight }: { queue: QueueView; highlight?: string }) {
  return (
    <section aria-label="Emergency priority queue" className="card-base overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-5">
        <div><h2 className="text-[15px] font-semibold text-foreground">Emergency priority queue</h2><p className="mt-0.5 text-[13px] text-muted-foreground">Suggested order by synthetic risk score. A clinician decides who is seen first.</p></div>
        <SourceBadge source={queue.source} />
      </div>
      <div role="table" aria-label="Patients in suggested order">
        <div role="row" className="hidden grid-cols-[52px_minmax(0,2.2fr)_minmax(120px,1.1fr)_72px_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_132px] gap-3 border-b border-border bg-muted/40 px-5 py-2 text-xs font-medium text-muted-foreground xl:grid">
          {['Rank', 'Patient', 'Risk', 'Arrived', 'Identity', 'Assessment', 'Access', ''].map((h, i) => <span role="columnheader" key={i}>{h || <span className="sr-only">Action</span>}</span>)}
        </div>
        {queue.rows.map((row, i) => {
          const go = target(row), current = !!highlight && row.caseId === highlight
          return (
            <div role="row" key={row.reference} style={{ animationDelay: `${i * 35}ms` }} aria-current={current || undefined}
              className={cn('relative grid animate-fade-in grid-cols-[44px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 border-b border-border px-4 py-3.5 last:border-b-0 sm:px-5 xl:grid-cols-[52px_minmax(0,2.2fr)_minmax(120px,1.1fr)_72px_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_132px]',
                current ? 'bg-brand-50/70 ring-2 ring-inset ring-primary' : go && 'hover:bg-muted/40')}>
              <span role="cell" className={cn('flex h-9 w-9 items-center justify-center rounded-md text-base font-semibold tabular', row.category === 'critical' ? 'bg-emergency-500 text-white' : row.category === 'high' ? 'bg-emergency-50 text-emergency-700' : row.category === 'moderate' ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700')}><span className="sr-only">Rank </span>{row.rank}</span>
              <div role="cell" className="min-w-0"><p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                {go ? <Link href={go.href} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{row.name}</Link> : row.name}{current && <Badge variant="default">This patient</Badge>}</p>
                <p className="truncate text-[13px] text-muted-foreground" title={row.complaint}>{row.complaint}</p></div>
              <div role="cell" className="col-start-2 flex items-center gap-3 xl:col-start-auto xl:block"><span className="flex items-center gap-2"><strong className="w-7 text-base tabular text-foreground">{Math.round(row.score)}</strong><CategoryBadge category={row.category} /></span>
                <span aria-hidden className="block h-1.5 flex-1 overflow-hidden rounded-full bg-muted xl:mt-1.5"><span className={cn('block h-full rounded-full', CATEGORY_BAR[row.category])} style={{ width: `${row.score}%` }} /></span></div>
              <span role="cell" className="col-start-2 text-[13px] tabular text-foreground xl:col-start-auto"><span className="text-muted-foreground xl:sr-only">Arrived </span>{formatTime(row.arrivalAt)}</span>
              <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 xl:contents">
                <span role="cell"><Badge variant={ID_VARIANT[row.identification]}>{row.identification}</Badge></span>
                <span role="cell" className="text-[13px] text-foreground">{row.assessment}</span>
                <span role="cell"><Badge variant={ACCESS[row.access].variant}><span className="sr-only">Access: </span>{ACCESS[row.access].label}</Badge></span>
              </div>
              <span role="cell" className="col-start-2 text-[13px] font-medium xl:col-start-auto xl:text-right">{go ? <span aria-hidden className="inline-flex items-center gap-1 text-primary">{go.label === 'Identify' && <UserRoundSearch className="h-3.5 w-3.5" />}{go.label}<ArrowRight className="h-3.5 w-3.5" /></span> : <span className="text-muted-foreground">Waiting</span>}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
