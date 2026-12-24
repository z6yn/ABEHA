import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface DashboardShellProps {
  children: React.ReactNode
  className?: string
  /** `default` 1152px for dashboards and lists; `narrow` 768px for single forms. */
  width?: 'default' | 'narrow'
}

/**
 * Scrollable main content area. Direct children are spaced evenly (24px), so pages
 * should not add their own bottom margins between sections.
 */
export function DashboardShell({ children, className, width = 'default' }: DashboardShellProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={cn('flex-1 overflow-y-auto bg-background scrollbar-thin focus:outline-none', className)}
    >
      <div
        className={cn(
          'mx-auto w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
          width === 'narrow' ? 'max-w-3xl' : 'max-w-6xl'
        )}
      >
        {children}
      </div>
    </main>
  )
}

/**
 * Page title (the page's <h1>), description and right-aligned actions.
 */
export function PageHeader({
  title,
  description,
  children,
  eyebrow,
  className,
}: {
  title: string
  description?: React.ReactNode
  children?: React.ReactNode
  /** Small label above the title, e.g. a section name */
  eyebrow?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="section-label mb-1.5">{eyebrow}</p>}
        <h1 className="page-title text-balance">{title}</h1>
        {description && <p className="page-subtitle mt-1.5 max-w-2xl text-pretty">{description}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/**
 * Section heading inside a page: title, optional description and actions.
 */
export function SectionHeader({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-snug text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}

/**
 * Small uppercase label.
 */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="section-label mb-2">{children}</p>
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
    4: 'grid-cols-2 lg:grid-cols-4',
  }[cols]

  return <div className={cn('grid grid-cols-1 gap-3 sm:gap-4', colClass)}>{children}</div>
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
    2: 'grid-cols-1 md:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
  }[cols]

  return <div className={cn('grid gap-3 sm:gap-4', colClass, className)}>{children}</div>
}

type StatTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info'

const STAT_TONE: Record<StatTone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  brand: 'bg-brand-50 text-brand-600',
  success: 'bg-success-50 text-success-600',
  warning: 'bg-warning-50 text-warning-600',
  danger: 'bg-emergency-50 text-emergency-600',
  info: 'bg-medical-50 text-medical-600',
}

/**
 * Overview metric. Shows a value that is read from real data, or a short state word.
 */
export function StatCard({
  label,
  title,
  value,
  description,
  icon,
  tone = 'neutral',
  iconBg,
  iconColor,
  trend,
}: {
  label?: string
  title?: string
  value: string | number
  description?: string
  icon: React.ReactNode
  tone?: StatTone
  /** @deprecated use `tone` */
  iconBg?: string
  /** @deprecated use `tone` */
  iconColor?: string
  trend?: { label: string; positive: boolean }
}) {
  const displayLabel = label ?? title ?? ''
  const isNumeric = typeof value === 'number' || /^\d[\d,.]*$/.test(String(value))

  return (
    <div className="card-base flex min-w-0 flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-muted-foreground">{displayLabel}</p>
        <span
          aria-hidden
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md [&_svg]:!h-4 [&_svg]:!w-4',
            iconBg || iconColor ? cn(iconBg, iconColor) : STAT_TONE[tone]
          )}
        >
          {icon}
        </span>
      </div>
      <p
        className={cn(
          'mt-2 break-words font-semibold tracking-tight text-foreground',
          isNumeric ? 'tabular text-[1.625rem] leading-8' : 'text-lg leading-7'
        )}
      >
        {value}
      </p>
      {description && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      )}
      {trend && (
        <p className={cn('mt-1 text-xs font-medium', trend.positive ? 'text-success-600' : 'text-emergency-600')}>
          {trend.label}
        </p>
      )}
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
  return <div className={cn('card-base overflow-hidden', className)}>{children}</div>
}

/**
 * Navigation tile for dashboards: the whole tile is one link to an existing page.
 */
export function NavTile({
  href,
  title,
  description,
  icon,
}: {
  href: string
  title: string
  description: string
  icon: React.ReactNode
}) {
  return (
    <Link
      href={href}
      className="card-base group flex items-start gap-3 p-4 transition-colors hover:border-border-strong hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span
        aria-hidden
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-600 [&_svg]:h-4 [&_svg]:w-4"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
          {title}
          <ArrowRight
            aria-hidden
            className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
          />
        </span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{description}</span>
      </span>
    </Link>
  )
}
