import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * Compact status label. Tinted variants carry meaning (success / warning / emergency / info);
 * `outline` and `neutral` are for metadata. No variant animates: urgency is conveyed by
 * colour, wording and position, not by motion.
 */
const badgeVariants = cva(
  'inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs font-medium leading-4 [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-brand-200 bg-brand-50 text-brand-700',
        destructive: 'border-emergency-200 bg-emergency-50 text-emergency-700',
        outline: 'border-border bg-card text-foreground',
        neutral: 'border-transparent bg-muted text-muted-foreground',
        success: 'border-success-200 bg-success-50 text-success-700',
        warning: 'border-warning-200 bg-warning-50 text-warning-700',
        info: 'border-medical-200 bg-medical-50 text-medical-700',
        emergency: 'border-emergency-200 bg-emergency-50 text-emergency-700',
        critical: 'border-transparent bg-emergency-500 text-white',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
