import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Styled native <select>. Used where the platform picker is the better experience
 * (short option lists, mobile) and where existing code already relies on native change events.
 */
const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }
>(({ className, wrapperClassName, children, ...props }, ref) => (
  <div className={cn('relative w-full', wrapperClassName)}>
    <select ref={ref} className={cn('control appearance-none pr-9', className)} {...props}>
      {children}
    </select>
    <ChevronDown
      aria-hidden
      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
    />
  </div>
))
NativeSelect.displayName = 'NativeSelect'

export { NativeSelect }
