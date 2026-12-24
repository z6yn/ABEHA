import type { Metadata } from 'next'
import { DemoModeBanner } from '@/components/shared/DemoModeBanner'

export const metadata: Metadata = {
  title: 'Authentication',
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative flex min-h-screen flex-col bg-background">
    <DemoModeBanner />
    <div className="relative flex flex-1 overflow-hidden">

      {/* ── Left panel: decorative brand panel (hidden on mobile) ── */}
      <div
        aria-hidden
        className="hidden lg:flex lg:w-[44%] xl:w-[48%] flex-col items-center justify-center relative overflow-hidden"
        style={{ background: 'hsl(187, 70%, 15%)' }}
      >
        {/* Subtle geometric pattern */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
          }}
        />


        <div className="relative z-10 max-w-md px-12 text-white">
          {/* Brand logo */}
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-white/10 ring-1 ring-white/20">
              <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="none">
                <rect x="8"  y="2"  width="4" height="16" rx="1.5" fill="currentColor" />
                <rect x="2"  y="8"  width="16" height="4" rx="1.5" fill="currentColor" />
              </svg>
            </div>
            <div>
              <p className="text-lg font-semibold tracking-tight">ABEHA</p>
              <p className="text-xs text-white/70">Emergency Healthcare Access</p>
            </div>
          </div>

          <h2 className="text-[1.75rem] font-semibold leading-tight tracking-tight text-balance">
            Consent-controlled<br />emergency healthcare access
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
            Encrypted medical records, patient consent, access auditing and AI decision support.
            An academic prototype inspired by India&apos;s ABDM architecture.
          </p>

          {/* What the prototype demonstrates */}
          <ul className="mt-8 space-y-2.5 border-t border-white/15 pt-6 text-sm text-white/85">
            {[
              'Records encrypted before they are stored',
              'Access only with patient consent',
              'Every access written to an audit log',
              'AI output shown as a suggestion, never a decision',
            ].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-white/60" />
                {f}
              </li>
            ))}
          </ul>

          {/* Academic disclaimer */}
          <p className="mt-10 text-xs text-white/60">
            Academic Prototype · ABDM-Inspired · Not for clinical use
          </p>
        </div>
      </div>

      {/* ── Right panel: form ────────────────────────── */}
      <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="w-full max-w-[480px]">

          {/* Mobile-only brand */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md bg-primary">
              <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="none">
                <rect x="8"  y="2"  width="4" height="16" rx="1.5" fill="currentColor" />
                <rect x="2"  y="8"  width="16" height="4" rx="1.5" fill="currentColor" />
              </svg>
            </div>
            <p className="text-xl font-semibold tracking-tight">ABEHA</p>
            <p className="mt-1 text-sm text-muted-foreground">Emergency Healthcare Access Framework</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Academic prototype · ABDM-inspired</p>
          </div>

          {/* Auth card */}
          <div className="rounded-lg border border-border bg-card shadow-sm">
            {children}
          </div>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            ABEHA Academic Demo · Synthetic data only · Not a clinical or certified product.
          </p>
        </div>
      </div>
    </div>
    </div>
  )
}
