import { Cpu, UserCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Provenance markers.
 *
 * ABEHA shows two kinds of information side by side: output computed by the system
 * (similarity rankings, experimental synthetic scores, rule-based summaries) and decisions
 * recorded by a clinician. They must never be confused, so each kind has one fixed
 * treatment used everywhere:
 *
 *   system    — dashed border, sunken surface, chip icon, "System-generated" label
 *   clinician — solid brand left rule, card surface, person icon, "Clinician decision" label
 */
type Source = 'system' | 'clinician'

const CONFIG: Record<Source, { label: string; icon: React.ElementType; tag: string; panel: string }> = {
  system: {
    label: 'System-generated',
    icon: Cpu,
    tag: 'border-dashed border-border-strong bg-muted/60 text-muted-foreground',
    panel: 'border border-dashed border-border-strong bg-muted/40',
  },
  clinician: {
    label: 'Clinician decision',
    icon: UserCheck,
    tag: 'border-brand-200 bg-brand-50 text-brand-700',
    panel: 'border border-border border-l-[3px] border-l-primary bg-card',
  },
}

export function ProvenanceTag({
  source,
  label,
  className,
}: {
  source: Source
  label?: string
  className?: string
}) {
  const cfg = CONFIG[source]
  const Icon = cfg.icon
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.04em]',
        cfg.tag,
        className
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {label ?? cfg.label}
    </span>
  )
}

export function ProvenancePanel({
  source,
  label,
  caption,
  children,
  className,
}: {
  source: Source
  label?: string
  /** Short qualifier shown next to the tag, e.g. "not a diagnosis · needs clinician review" */
  caption?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const cfg = CONFIG[source]
  return (
    <section
      aria-label={label ?? cfg.label}
      className={cn('rounded-md p-3 sm:p-4', cfg.panel, className)}
    >
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <ProvenanceTag source={source} label={label} />
        {caption && <span className="text-xs text-muted-foreground">{caption}</span>}
      </div>
      {children}
    </section>
  )
}
