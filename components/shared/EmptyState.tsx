import { cn } from '@/lib/utils'

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  /** `page` = standalone dashed panel; `inline` = sits inside an existing card. */
  variant?: 'page' | 'inline'
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'page',
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        variant === 'page'
          ? 'min-h-[260px] gap-4 rounded-lg border border-dashed border-border-strong bg-card/50 p-8'
          : 'gap-3 px-4 py-8',
        className
      )}
    >
      {icon && (
        <div
          aria-hidden
          className="flex h-10 w-10 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
        >
          {icon}
        </div>
      )}
      <div className="max-w-sm">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground text-pretty">{description}</p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  )
}
