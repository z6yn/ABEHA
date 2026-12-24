import { FlaskConical } from 'lucide-react'

/**
 * Thin, dev-only notice that every record shown is fictional. Renders nothing in production.
 * Deliberately avoids any wording that suggests clinical certification.
 */
export function DemoModeBanner() {
  if (process.env.NODE_ENV !== 'development') return null
  return (
    <div
      role="note"
      className="flex shrink-0 items-center justify-center gap-2 border-b border-warning-200 bg-warning-50 px-4 py-1 text-center text-2xs font-medium text-warning-700"
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>ABEHA Academic Demo — Synthetic Data · not a clinical or certified product</span>
    </div>
  )
}
