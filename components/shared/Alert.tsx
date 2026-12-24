import { AlertCircle, CheckCircle2, Info, AlertTriangle, FlaskConical } from 'lucide-react'
import { cn } from '@/lib/utils'

type AlertVariant = 'error' | 'success' | 'warning' | 'info' | 'neutral' | 'experimental'

interface AlertProps {
  variant?: AlertVariant
  title?: string
  message?: string
  children?: React.ReactNode
  /** Right-aligned action (button or link). Wraps under the text on narrow screens. */
  action?: React.ReactNode
  icon?: React.ElementType
  /** Use role="note" for standing context that is not an alert (disclaimers, explanations). */
  role?: 'alert' | 'status' | 'note'
  className?: string
}

const variantConfig: Record<AlertVariant, { icon: React.ElementType; classes: string; iconClass: string }> = {
  error: {
    icon: AlertCircle,
    classes: 'border-emergency-200 bg-emergency-50',
    iconClass: 'text-emergency-600',
  },
  success: {
    icon: CheckCircle2,
    classes: 'border-success-200 bg-success-50',
    iconClass: 'text-success-600',
  },
  warning: {
    icon: AlertTriangle,
    classes: 'border-warning-200 bg-warning-50',
    iconClass: 'text-warning-600',
  },
  info: {
    icon: Info,
    classes: 'border-medical-200 bg-medical-50',
    iconClass: 'text-medical-600',
  },
  neutral: {
    icon: Info,
    classes: 'border-border bg-muted/50',
    iconClass: 'text-muted-foreground',
  },
  // Experimental / synthetic / not clinically validated context
  experimental: {
    icon: FlaskConical,
    classes: 'border-warning-200 bg-warning-50',
    iconClass: 'text-warning-600',
  },
}

/**
 * Inline notice. Body text stays in the foreground colour for contrast; the variant is
 * carried by the icon, border and tinted surface.
 */
export function Alert({
  variant = 'info',
  title,
  message,
  children,
  action,
  icon,
  role,
  className,
}: AlertProps) {
  const cfg = variantConfig[variant]
  const Icon = icon ?? cfg.icon
  const resolvedRole = role ?? (variant === 'error' ? 'alert' : variant === 'success' ? 'status' : 'note')

  return (
    <div
      role={resolvedRole}
      className={cn(
        'flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-start',
        cfg.classes,
        className
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', cfg.iconClass)} aria-hidden />
        <div className="min-w-0 flex-1 space-y-1 leading-relaxed text-foreground">
          {title && <p className="font-semibold leading-snug">{title}</p>}
          {message && <p className={title ? 'text-[13px] text-foreground/80' : undefined}>{message}</p>}
          {children && <div className="text-[13px] text-foreground/80">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0 pl-7 sm:pl-0">{action}</div>}
    </div>
  )
}
