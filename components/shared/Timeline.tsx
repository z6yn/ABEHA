import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info'

const DOT: Record<Tone, string> = {
  neutral: 'bg-border-strong',
  brand: 'bg-primary',
  success: 'bg-success-500',
  warning: 'bg-warning-500',
  danger: 'bg-emergency-500',
  info: 'bg-medical-500',
}

/**
 * Vertical activity timeline for chronological, read-only event lists
 * (access logs, consent decisions, audit events). Purely presentational.
 */
export function Timeline({
  children,
  className,
  ...props
}: React.OlHTMLAttributes<HTMLOListElement>) {
  return (
    <ol className={cn('relative', className)} {...props}>
      {children}
    </ol>
  )
}

export function TimelineItem({
  title,
  meta,
  time,
  tone = 'neutral',
  badges,
  children,
  className,
}: {
  title: React.ReactNode
  /** Secondary line under the title */
  meta?: React.ReactNode
  /** Pre-formatted timestamp */
  time?: React.ReactNode
  tone?: Tone
  badges?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <li className={cn('group relative flex gap-3 pb-5 last:pb-0', className)}>
      {/* rail */}
      <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-border group-last:hidden" />
      <span
        aria-hidden
        className={cn('relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ring-4 ring-card', DOT[tone])}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-x-3 gap-y-0.5 sm:flex-row sm:items-baseline sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium text-foreground">{title}</span>
            {badges}
          </div>
          {time && (
            <time className="shrink-0 text-xs tabular text-muted-foreground">{time}</time>
          )}
        </div>
        {meta && <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{meta}</p>}
        {children}
      </div>
    </li>
  )
}
