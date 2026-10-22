import { cn } from '@/lib/utils'

interface DashboardShellProps {
  children: React.ReactNode
  className?: string
}

/**
 * Scrollable main content area for dashboard pages.
 * Provides the animated fade-in container with max-width centering.
 */
export function DashboardShell({ children, className }: DashboardShellProps) {
  return (
    <main className={cn('flex-1 overflow-y-auto bg-background scrollbar-thin', className)}>
      {/* Subtle radial brand gradient in top-right */}
      <div
        aria-hidden
        className="pointer-events-none fixed right-0 top-0 h-[400px] w-[400px] opacity-[0.035]"
        style={{
          background:
            'radial-gradient(ellipse at top right, hsl(258 68% 54%), transparent 70%)',
        }}
      />
      <div className="relative mx-auto max-w-5xl animate-fade-in px-6 py-6">
        {children}
      </div>
    </main>
  )
}

/**
 * Page-level title + description header with optional right-side actions.
 */
export function PageHeader({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-6 flex items-start justify-between gap-4', className)}>
      <div>
        <h2 className="page-title">{title}</h2>
        {description && (
          <p className="page-subtitle mt-0.5 max-w-2xl">{description}</p>
        )}
      </div>
      {children && (
        <div className="flex shrink-0 items-center gap-2">{children}</div>
      )}
    </div>
  )
}

/**
 * Section divider with a small uppercase label.
 */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="section-label mb-2">
      {children}
    </p>
  )
}

/**
 * Horizontal stat row — wraps children in a responsive grid.
 */
export function StatsRow({
  children,
  cols = 3,
}: {
  children: React.ReactNode
  cols?: 2 | 3 | 4
}) {
  const colClass = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-3',
    4: 'sm:grid-cols-2 lg:grid-cols-4',
  }[cols]

  return (
    <div className={cn('mb-6 grid grid-cols-1 gap-4', colClass)}>
      {children}
    </div>
  )
}

/**
 * Grid layout helper for dashboard pages.
 */
export function Grid({
  children,
  cols = 3,
  className,
}: {
  children: React.ReactNode
  cols?: 1 | 2 | 3 | 4
  className?: string
}) {
  const colClass = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  }[cols]

  return (
    <div className={cn('mb-6 grid gap-4', colClass, className)}>
      {children}
    </div>
  )
}

/**
 * Reusable stat card for dashboard overview metrics.
 */
export function StatCard({
  label,
  title,
  value,
  description,
  icon,
  iconBg = 'bg-brand-50 dark:bg-brand-900/20',
  iconColor = 'text-brand-600 dark:text-brand-400',
  trend,
}: {
  label?: string
  title?: string
  value: string | number
  description?: string
  icon: React.ReactNode
  iconBg?: string
  iconColor?: string
  trend?: { label: string; positive: boolean }
}) {
  const displayLabel = label ?? title ?? ''

  return (
    <div className="card-hover p-4 rounded-xl border border-border bg-card">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {displayLabel}
          </p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
            {value}
          </p>
          {description && (
            <p className="mt-1 text-xs text-muted-foreground">
              {description}
            </p>
          )}
          {trend && (
            <p
              className={cn(
                'mt-1 text-[11px] font-medium',
                trend.positive ? 'text-success-600' : 'text-emergency-600'
              )}
            >
              {trend.label}
            </p>
          )}
        </div>
        <div className={cn('stat-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconBg, iconColor)}>
          {icon}
        </div>
      </div>
    </div>
  )
}

/**
 * Content section card wrapper.
 */
export function ContentSection({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('card-base overflow-hidden', className)}>{children}</div>
  )
}
