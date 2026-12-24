import * as React from 'react'
import { AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface FormFieldProps {
  label: string
  error?: string
  description?: string
  required?: boolean
  className?: string
  /** Explicit control id. Defaults to the child's own `id`, then a generated one. */
  htmlFor?: string
  children: React.ReactNode
}

/**
 * Label + control + help/error text. The label is programmatically associated with the
 * control, and help/error text is announced via aria-describedby / aria-invalid.
 */
export function FormField({
  label,
  error,
  description,
  required,
  className,
  htmlFor,
  children,
}: FormFieldProps) {
  const generatedId = React.useId()
  const child = React.isValidElement<Record<string, unknown>>(children) ? children : null
  // Only native-like controls receive injected props; wrappers (e.g. a div holding an input) are left alone.
  const childType = child?.type
  const isWrapper = typeof childType === 'string' && !['input', 'select', 'textarea'].includes(childType)
  const childId = typeof child?.props.id === 'string' ? (child.props.id as string) : undefined
  const controlId = htmlFor ?? childId ?? (child && !isWrapper ? generatedId : undefined)
  const messageId = `${generatedId}-msg`
  const hasMessage = Boolean(error || description)

  const control =
    child && !isWrapper
      ? React.cloneElement(child, {
          id: controlId,
          'aria-invalid': error ? true : child.props['aria-invalid'],
          'aria-describedby': hasMessage ? messageId : child.props['aria-describedby'],
          'aria-required': required ? true : child.props['aria-required'],
        })
      : children

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={controlId} className="text-[13px] font-medium leading-5 text-foreground">
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden>
            *
          </span>
        )}
      </label>
      {control}
      {description && !error && (
        <p id={messageId} className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {error && (
        <p id={messageId} role="alert" className="flex items-start gap-1.5 text-xs font-medium text-destructive">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * Two-column form grid
 */
export function FormGrid({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', className)}>
      {children}
    </div>
  )
}

/**
 * Form section with optional title and description
 */
export function FormSection({
  title,
  description,
  children,
  className,
}: {
  title?: string
  description?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('space-y-4', className)}>
      {(title || description) && (
        <div className="border-b border-border pb-3">
          {title && <h3 className="text-sm font-semibold text-foreground">{title}</h3>}
          {description && (
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
      )}
      {children}
    </section>
  )
}
