import React from 'react'
import { cn } from '@/lib/utils'

export type SystemStatus =
  | 'active'
  | 'approved'
  | 'pending'
  | 'rejected'
  | 'expired'
  | 'emergency'
  | 'critical'
  | 'revoked'
  | 'secure'

interface StatusIndicatorProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: SystemStatus
  label?: string
  pulse?: boolean
  size?: 'sm' | 'md'
}

const statusConfig: Record<
  SystemStatus,
  { dot: string; bg: string; text: string; defaultLabel: string }
> = {
  active: {
    dot: 'bg-success-500',
    bg: 'bg-success-50 border-success-500/30',
    text: 'text-success-600',
    defaultLabel: 'Active',
  },
  approved: {
    dot: 'bg-success-500',
    bg: 'bg-success-50 border-success-500/30',
    text: 'text-success-600',
    defaultLabel: 'Approved',
  },
  pending: {
    dot: 'bg-warning-500',
    bg: 'bg-warning-50 border-warning-500/30',
    text: 'text-warning-600',
    defaultLabel: 'Pending',
  },
  rejected: {
    dot: 'bg-destructive',
    bg: 'bg-destructive/10 border-destructive/30',
    text: 'text-destructive',
    defaultLabel: 'Rejected',
  },
  expired: {
    dot: 'bg-muted-foreground',
    bg: 'bg-muted border-border',
    text: 'text-muted-foreground',
    defaultLabel: 'Expired',
  },
  emergency: {
    dot: 'bg-emergency-500',
    bg: 'bg-emergency-50 border-emergency-500/40',
    text: 'text-emergency-600',
    defaultLabel: 'Emergency Mode',
  },
  critical: {
    dot: 'bg-emergency-600',
    bg: 'bg-emergency-500 text-white border-transparent',
    text: 'text-white',
    defaultLabel: 'Critical Alert',
  },
  revoked: {
    dot: 'bg-destructive',
    bg: 'bg-destructive/10 border-destructive/30',
    text: 'text-destructive',
    defaultLabel: 'Revoked',
  },
  secure: {
    dot: 'bg-primary',
    bg: 'bg-brand-50 border-brand-200',
    text: 'text-brand-700',
    defaultLabel: 'AES-256 Secured',
  },
}

export function StatusIndicator({
  status,
  label,
  pulse = false,
  size = 'md',
  className,
  ...props
}: StatusIndicatorProps) {
  const cfg = statusConfig[status] ?? statusConfig.pending
  const displayLabel = label ?? cfg.defaultLabel

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium select-none',
        cfg.bg,
        cfg.text,
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        className
      )}
      {...props}
    >
      <span className="relative flex h-2 w-2">
        {(pulse || status === 'emergency' || status === 'critical') && (
          <span
            className={cn(
              'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
              cfg.dot
            )}
          />
        )}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', cfg.dot)} />
      </span>
      <span>{displayLabel}</span>
    </span>
  )
}
