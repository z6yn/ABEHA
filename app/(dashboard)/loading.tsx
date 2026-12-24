import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level loading state for every dashboard page: mirrors the top bar,
 * page header, metric row and content cards so the layout does not jump.
 */
export default function DashboardLoading() {
  return (
    <>
      <div className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:px-6">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-7 rounded-full" />
      </div>
      <div className="flex-1 overflow-hidden" role="status" aria-live="polite">
        <span className="sr-only">Loading page…</span>
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card-base space-y-3 p-4">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-7 w-14" />
              </div>
            ))}
          </div>
          <div className="card-base space-y-4 p-5">
            <Skeleton className="h-4 w-48" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-3/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
