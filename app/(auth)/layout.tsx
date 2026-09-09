import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Authentication',
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-medical-50 via-background to-medical-100 px-4 py-12">
      <div className="w-full max-w-md">
        {/* Logo / Brand */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary shadow-lg">
            <svg
              className="h-8 w-8 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 12.75l7.5-7.5 7.5 7.5m-15 6l7.5-7.5 7.5 7.5"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">ABEHA</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Emergency Healthcare Access Framework
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground/70">
            Academic Prototype · ABDM-Inspired
          </p>
        </div>

        {/* Auth card */}
        <div className="rounded-xl border border-border bg-card shadow-sm">
          {children}
        </div>

        {/* Disclaimer */}
        <p className="mt-6 text-center text-xs text-muted-foreground/60">
          This is an academic prototype. Not for clinical or production use.
          Use synthetic demo data only.
        </p>
      </div>
    </div>
  )
}
