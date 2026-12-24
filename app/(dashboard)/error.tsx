'use client'

import { useEffect } from 'react'
import { RotateCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Error boundary for dashboard pages. Shows a recoverable failure state without
 * exposing internal error details; the digest helps correlate with server logs.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main id="main-content" className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <div role="alert" className="card-base w-full max-w-md p-6 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md bg-emergency-50 text-emergency-600">
          <TriangleAlert className="h-5 w-5" aria-hidden />
        </div>
        <h1 className="mt-4 text-base font-semibold text-foreground">This page could not be loaded</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Something went wrong while loading this view. No changes were made. You can try again, or use the
          navigation to open another page.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-2xs text-muted-foreground">Reference: {error.digest}</p>
        )}
        <Button onClick={reset} className="mt-5">
          <RotateCw aria-hidden />
          Try again
        </Button>
      </div>
    </main>
  )
}
