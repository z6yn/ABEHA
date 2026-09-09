import { cn } from '@/lib/utils'

interface DashboardShellProps {
  children: React.ReactNode
  className?: string
}

/**
 * Scrollable main content area for dashboard pages
 */
export function DashboardShell({ children, className }: DashboardShellProps) {
  return (
    <main className={cn('flex-1 overflow-y-auto bg-background p-6', className)}>
      <div className="mx-auto max-w-5xl animate-fade-in">{children}</div>
    </main>
  )
}

/**
 * Page-level wrapper with title and optional description
 */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex items-start justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">{title}</h2>
        {description && (
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  )
}

/**
 * Section divider with label
 */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {children}
    </p>
  )
}
