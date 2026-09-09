import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

type AlertVariant = 'error' | 'success' | 'warning' | 'info'

interface AlertProps {
  variant?: AlertVariant
  title?: string
  message: string
  className?: string
}

const variantConfig: Record<
  AlertVariant,
  { icon: React.ElementType; classes: string; iconClass: string }
> = {
  error: {
    icon: AlertCircle,
    classes: 'bg-destructive/10 border-destructive/30 text-destructive',
    iconClass: 'text-destructive',
  },
  success: {
    icon: CheckCircle2,
    classes: 'bg-success-50 border-success-500/30 text-success-600',
    iconClass: 'text-success-600',
  },
  warning: {
    icon: AlertTriangle,
    classes: 'bg-warning-50 border-warning-500/30 text-warning-600',
    iconClass: 'text-warning-600',
  },
  info: {
    icon: Info,
    classes: 'bg-medical-50 border-medical-400/30 text-medical-700',
    iconClass: 'text-medical-500',
  },
}

export function Alert({ variant = 'info', title, message, className }: AlertProps) {
  const { icon: Icon, classes, iconClass } = variantConfig[variant]

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        classes,
        className
      )}
    >
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconClass)} />
      <div className="flex-1">
        {title && <p className="font-medium">{title}</p>}
        <p className={title ? 'mt-0.5 opacity-90' : ''}>{message}</p>
      </div>
    </div>
  )
}
