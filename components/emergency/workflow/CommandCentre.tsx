import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Button } from '@/components/ui/button'
import { STEPS, type QueueView } from '@/lib/emergency-workflow'
import { cn } from '@/lib/utils'
import { AuditInspector } from './AuditInspector'
import { PriorityQueue } from './PriorityQueue'
import { ResetDemoButton } from './ResetDemoButton'

export function CommandCentre({ queue }: { queue: QueueView }) {
  const count = (f: (r: QueueView['rows'][number]) => boolean) => queue.rows.filter(f).length
  const figures = [
    { label: 'In the queue', value: queue.rows.length, tone: 'text-foreground' },
    { label: 'Critical', value: count(r => r.category === 'critical'), tone: 'text-emergency-600' },
    { label: 'Not yet identified', value: count(r => r.identification !== 'Confirmed'), tone: 'text-warning-600' },
    { label: 'Open access sessions', value: count(r => r.access === 'active'), tone: 'text-success-600' },
  ]
  return (
    <>
      <Header title="Command Centre" />
      <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto bg-background scrollbar-thin focus:outline-none">
        <div className="mx-auto w-full max-w-[1320px] space-y-5 px-4 py-5 sm:px-6 lg:py-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h1 className="page-title">Emergency Department Command Centre</h1><p className="page-subtitle mt-1 max-w-2xl">Identify an unknown patient, get approval from their emergency contact, and see where they stand in the queue.</p></div>
            <AuditInspector events={[]} />
          </div>
          <section aria-label="Start a case" className="card-base flex flex-wrap items-center justify-between gap-x-10 gap-y-5 p-5">
            <div className="min-w-0"><h2 className="text-lg font-semibold text-foreground">A patient has arrived without identification?</h2>
              <ol className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">{STEPS.map((s, i) => <li key={s.key}><span className="font-semibold tabular text-primary">{i + 1}</span> {s.label}</li>)}</ol></div>
            <div className="flex flex-wrap gap-2.5"><ResetDemoButton /><Button asChild variant="emergency" size="lg" className="h-11 px-6 text-[15px]"><Link href="/emergency/case/new"><Plus aria-hidden />New Emergency Case</Link></Button></div>
          </section>
          <dl className="card-base grid grid-cols-2 divide-border sm:grid-cols-4 sm:divide-x">{figures.map(f => <div key={f.label} className="px-5 py-3.5"><dt className="text-[13px] text-muted-foreground">{f.label}</dt><dd className={cn('mt-0.5 text-2xl font-semibold tabular', f.value ? f.tone : 'text-foreground')}>{f.value}</dd></div>)}</dl>
          <PriorityQueue queue={queue} />
          <p className="text-xs text-muted-foreground">All patients, records and approvals here are fictional. Real emergency access is separate and disabled.</p>
        </div>
      </main>
    </>
  )
}
