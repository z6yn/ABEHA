import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Authentication | ABEHA',
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative flex min-h-screen overflow-hidden bg-background">

      {/* ── Left panel: decorative brand panel (hidden on mobile) ── */}
      <div
        aria-hidden
        className="hidden lg:flex lg:w-[44%] xl:w-[48%] flex-col items-center justify-center relative overflow-hidden"
        style={{
          background: 'linear-gradient(145deg, hsl(258, 68%, 46%) 0%, hsl(258, 72%, 30%) 100%)',
        }}
      >
        {/* Subtle geometric pattern */}
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
          }}
        />

        {/* Radial glow */}
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at 30% 40%, hsl(258 80% 70% / 0.25) 0%, transparent 65%)',
          }}
        />

        <div className="relative z-10 px-12 text-white">
          {/* Brand logo */}
          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm ring-1 ring-white/20">
              <svg className="h-7 w-7 text-white" viewBox="0 0 20 20" fill="none">
                <rect x="8"  y="2"  width="4" height="16" rx="1.5" fill="currentColor" />
                <rect x="2"  y="8"  width="16" height="4" rx="1.5" fill="currentColor" />
              </svg>
            </div>
            <div>
              <p className="text-xl font-bold tracking-tight">ABEHA</p>
              <p className="text-xs font-medium text-white/60">Emergency Healthcare Access</p>
            </div>
          </div>

          <h2 className="text-3xl font-bold leading-snug tracking-tight">
            Secure healthcare<br />access at scale
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
            AI-assisted, blockchain-audited, IPFS-stored medical record management.
            Inspired by India&apos;s ABDM architecture.
          </p>

          {/* Feature pills */}
          <div className="mt-8 flex flex-wrap gap-2">
            {[
              'AES-256 Encryption',
              'IPFS Storage',
              'Blockchain Audit',
              'AI Risk Assessment',
              'Consent Management',
            ].map((f) => (
              <span
                key={f}
                className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80 ring-1 ring-white/15"
              >
                {f}
              </span>
            ))}
          </div>

          {/* Academic disclaimer */}
          <p className="mt-10 text-[11px] text-white/40">
            Academic Prototype · ABDM-Inspired · Not for clinical use
          </p>
        </div>
      </div>

      {/* ── Right panel: form ────────────────────────── */}
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px]">

          {/* Mobile-only brand */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary shadow-brand">
              <svg className="h-7 w-7 text-white" viewBox="0 0 20 20" fill="none">
                <rect x="8"  y="2"  width="4" height="16" rx="1.5" fill="currentColor" />
                <rect x="2"  y="8"  width="16" height="4" rx="1.5" fill="currentColor" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">ABEHA</h1>
            <p className="mt-1 text-sm text-muted-foreground">Emergency Healthcare Access Framework</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground/60">Academic Prototype · ABDM-Inspired</p>
          </div>

          {/* Auth card */}
          <div className="animate-scale-in rounded-2xl border border-border bg-card shadow-card">
            {children}
          </div>

          <p className="mt-5 text-center text-[11px] text-muted-foreground/50">
            This is an academic prototype. Not for clinical or production use.
          </p>
        </div>
      </div>
    </div>
  )
}
