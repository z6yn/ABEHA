import { Droplet, MapPin } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/badge'
import { getInitials, humanize } from '@/lib/utils'
import type { CaseView, StepKey } from '@/lib/emergency-workflow'
import { AuditInspector } from './AuditInspector'
import { AccessTimer } from './AccessTimer'
import { WorkflowStepper } from './WorkflowStepper'
import { SimulatedBadge } from './shared'

/** One frame for every step: stepper, ledger status, the confirmed patient and their access state. */
export function WorkflowShell({ step, view, title, description, children }: {
  step: StepKey; view: CaseView | null; title: string; description: string; children: React.ReactNode
}) {
  return (
    <>
      <Header title={title} />
      <div className="shrink-0 border-b border-border bg-card px-3 py-2 sm:px-6">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-2 xl:flex-row xl:items-center xl:gap-6">
          <div className="min-w-0 xl:flex-1"><WorkflowStepper current={step} view={view} /></div>
          <AuditInspector events={view?.events ?? []} />
        </div>
      </div>
      <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto bg-background scrollbar-thin focus:outline-none">
        <div className="mx-auto w-full max-w-[1320px] space-y-5 px-4 py-5 sm:px-6 lg:py-6">
          {view && (
            <section aria-label="Current patient" className="card-base flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
              <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{getInitials(view.patient.name)}</span>
              <div className="min-w-0 flex-1 basis-52">
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-foreground">{view.patient.name}
                  <span className="tabular text-xs font-normal text-muted-foreground">{view.queueRef}</span></p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted-foreground">
                  <span>{view.patient.age} years, {humanize(view.patient.gender).toLowerCase()}</span>
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{view.patient.city}</span>
                  {view.access.status === 'active' && <span className="inline-flex items-center gap-1"><Droplet className="h-3.5 w-3.5" aria-hidden />{view.patient.bloodGroup}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {view.access.status === 'active' ? <>
                  <div className="text-[13px]"><p className="flex items-center gap-1.5 font-medium text-success-700">Temporary access active <SimulatedBadge /></p>
                    <p className="text-xs text-muted-foreground">Approved by {view.contact.relationship.toLowerCase()}, after contact PIN</p></div>
                  <AccessTimer expiresAt={view.access.expiresAt!} />
                </> : <Badge variant="neutral">{view.access.status === 'none' ? 'Records locked' : view.access.status === 'expired' ? 'Access expired' : 'Access ended'}</Badge>}
              </div>
            </section>
          )}
          <div className="max-w-3xl">
            <h1 className="page-title text-balance">{title}</h1>
            <p className="page-subtitle mt-1 text-pretty">{description}</p>
          </div>
          {children}
        </div>
      </main>
    </>
  )
}
