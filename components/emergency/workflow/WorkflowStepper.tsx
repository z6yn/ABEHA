import Link from 'next/link'
import { Check } from 'lucide-react'
import { STEPS, canOpen, type CaseView, type StepKey } from '@/lib/emergency-workflow'
import { cn } from '@/lib/utils'

export function stepHref(step: StepKey, caseId: string | null) {
  return step === 'identify' || !caseId ? '/emergency/case/new' : `/emergency/case/${caseId}/${step}`
}

/** Links only to steps the case may open now. The server checks every page again. */
export function WorkflowStepper({ current, view }: { current: StepKey; view: CaseView | null }) {
  const currentIndex = STEPS.findIndex(s => s.key === current)
  const done: Record<StepKey, boolean> = {
    identify: !!view, verify: !!view && view.access.status !== 'none', records: !!view && (!!view.assessment || currentIndex > 2),
    assessment: !!view?.assessment, queue: !!view?.queued,
  }
  return (
    <nav aria-label="Emergency workflow">
      <ol className="flex items-center">
        {STEPS.map((s, i) => {
          const active = s.key === current
          const complete = done[s.key] && !active
          const open = !active && !!view && s.key !== 'identify' && canOpen(s.key, view)
          const content = (
            <>
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular transition-colors',
                active ? 'border-primary bg-primary text-primary-foreground' : complete ? 'border-success-200 bg-success-50 text-success-700' : 'border-border-strong bg-card text-muted-foreground')}>
                {complete ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn('whitespace-nowrap text-[13px]', active ? 'hidden font-semibold text-foreground sm:inline' : 'hidden text-muted-foreground lg:inline')}>
                {s.label}{complete && <span className="sr-only"> (completed)</span>}
              </span>
            </>
          )
          return (
            <li key={s.key} className={cn('flex items-center', i < STEPS.length - 1 && 'flex-1')} aria-current={active ? 'step' : undefined}>
              {open
                ? <Link href={stepHref(s.key, view!.id)} aria-label={`Go to ${s.label}`} className="flex min-h-10 items-center gap-2 rounded-md px-1 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{content}</Link>
                : <span className="flex min-h-10 items-center gap-2 px-1">{content}</span>}
              {i < STEPS.length - 1 && <span aria-hidden className={cn('mx-1.5 h-px min-w-2 flex-1 2xl:mx-3', complete ? 'bg-success-200' : 'bg-border-strong')} />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
