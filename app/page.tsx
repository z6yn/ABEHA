import Link from 'next/link'
import { getUserProfile } from '@/services/auth/session'
import {
  Shield,
  Lock,
  FileText,
  AlertCircle,
  Database,
  Cpu,
  CheckCircle2,
  ArrowRight,
  Clock,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ThemeToggle } from '@/components/ui/theme-toggle'

export default async function HomePage() {
  const profile = await getUserProfile()

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary/20">
      {/* ── Top Navigation Bar ─────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Logo & Academic Badge */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white shadow-brand transition-transform group-hover:scale-105">
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none">
                <path
                  d="M10 2L3 5v5c0 5 3.5 8 7 9 3.5-1 7-4 7-9V5l-7-3z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  opacity="0.5"
                />
                <rect x="8.5" y="6" width="3" height="8" rx="1" fill="currentColor" />
                <rect x="6" y="8.5" width="8" height="3" rx="1" fill="currentColor" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-foreground">ABEHA</span>
                <span className="hidden sm:inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-semibold text-primary ring-1 ring-primary/20">
                  ABDM-Inspired
                </span>
              </div>
              <p className="text-2xs text-muted-foreground leading-none hidden sm:block">
                Secure Emergency Healthcare Access
              </p>
            </div>
          </Link>

          {/* Center Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-muted-foreground">
            <a href="#problem" className="hover:text-foreground transition-colors">The Problem</a>
            <a href="#how-it-works" className="hover:text-foreground transition-colors">How It Works</a>
            <a href="#security" className="hover:text-foreground transition-colors">Security & Privacy</a>
            <a href="#architecture" className="hover:text-foreground transition-colors">Architecture</a>
            <a href="#prototype" className="hover:text-foreground transition-colors">Prototype Status</a>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2.5">
            <ThemeToggle className="h-8 w-8" />
            {profile ? (
              <Button asChild size="sm">
                <Link href={`/${profile.role === 'admin' ? 'admin' : profile.role === 'doctor' ? 'doctor' : 'patient'}`}>
                  Dashboard <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign In</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register">Get Started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* ── Hero Section ───────────────────────────────────── */}
        <section className="relative overflow-hidden pt-12 pb-20 md:pt-20 md:pb-28">
          {/* Subtle background glow */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-[500px] w-[800px] opacity-15 blur-3xl"
            style={{
              background: 'radial-gradient(circle, hsl(186 68% 54%) 0%, transparent 70%)',
            }}
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
            {/* Pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary mb-6 animate-fade-in">
              <span className="flex h-2 w-2 rounded-full bg-primary" />
              <span>ABDM-Inspired Academic Prototype</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground font-normal">Final Year Engineering Research</span>
            </div>

            {/* Headline */}
            <h1 className="mx-auto max-w-4xl text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl text-foreground leading-[1.12]">
              Secure Access to Critical Health Information{' '}
              <span className="text-primary">
                When It Matters Most
              </span>
            </h1>

            {/* Subtitle */}
            <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg text-muted-foreground leading-relaxed">
              ABEHA combines <strong className="font-semibold text-foreground">server-side AES-256 encrypted records</strong>,{' '}
              <strong className="font-semibold text-foreground">decentralized IPFS storage</strong>,{' '}
              <strong className="font-semibold text-foreground">granular patient consent</strong>, and{' '}
              <strong className="font-semibold text-foreground">auditable emergency access protocols</strong> for break-glass scenarios.
            </p>

            {/* Actions */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {profile ? (
                <Button asChild size="lg" className="shadow-brand">
                  <Link href="/patient">
                    Go to Patient Portal <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <>
                  <Button asChild size="lg" className="shadow-brand">
                    <Link href="/register">
                      Launch Prototype <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link href="/login">Doctor / Staff Sign In</Link>
                  </Button>
                </>
              )}
              <Button asChild variant="ghost" size="lg">
                <a href="#how-it-works">Learn the Protocol</a>
              </Button>
            </div>

            {/* Trust markers */}
            <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4 max-w-3xl mx-auto pt-6 border-t border-border/60">
              <div className="flex flex-col items-center p-2">
                <Shield className="h-5 w-5 text-primary mb-1" />
                <span className="text-xs font-semibold text-foreground">AES-256-GCM</span>
                <span className="text-2xs text-muted-foreground">Pre-Upload Encryption</span>
              </div>
              <div className="flex flex-col items-center p-2">
                <Database className="h-5 w-5 text-primary mb-1" />
                <span className="text-xs font-semibold text-foreground">IPFS Storage</span>
                <span className="text-2xs text-muted-foreground">Content-Addressed CIDs</span>
              </div>
              <div className="flex flex-col items-center p-2">
                <Lock className="h-5 w-5 text-primary mb-1" />
                <span className="text-xs font-semibold text-foreground">Consent Driven</span>
                <span className="text-2xs text-muted-foreground">ABDM Artifact Schema</span>
              </div>
              <div className="flex flex-col items-center p-2">
                <AlertCircle className="h-5 w-5 text-emergency-500 mb-1" />
                <span className="text-xs font-semibold text-foreground">Emergency Hub</span>
                <span className="text-2xs text-muted-foreground">Audited Break-Glass</span>
              </div>
            </div>
          </div>

          {/* ── Product Preview / Dashboard Mockup ───────────── */}
          <div className="mx-auto mt-16 max-w-5xl px-4 sm:px-6">
            <div className="rounded-lg border border-border bg-card shadow-lg p-4 sm:p-6 ring-1 ring-border/50">
              {/* Window Controls & Simulated Breadcrumb */}
              <div className="flex items-center justify-between border-b border-border pb-4 mb-5">
                <div className="flex items-center gap-2">
                  <div className="h-3 w-3 rounded-full bg-emergency-500/80" />
                  <div className="h-3 w-3 rounded-full bg-warning-500/80" />
                  <div className="h-3 w-3 rounded-full bg-success-500/80" />
                  <span className="ml-3 font-mono text-xs text-muted-foreground">
                    https://abeha.prototype/patient/emergency-preview
                  </span>
                </div>
                <Badge variant="outline" className="text-2xs uppercase font-mono">
                  Illustrative mock-up · synthetic data
                </Badge>
              </div>

              {/* Mockup Body: Patient Emergency Protocol */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3 text-left">
                {/* Patient Identity Card */}
                <div className="rounded-lg border border-border bg-muted/20 p-4">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold">
                      RM
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Rahul Menon</p>
                      <p className="font-mono text-xs text-muted-foreground">DEMO-ABHA-001</p>
                    </div>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-border/50">
                      <span className="text-muted-foreground">Blood Group</span>
                      <span className="font-bold text-emergency-600">O+ Positive</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/50">
                      <span className="text-muted-foreground">Allergies</span>
                      <span className="font-medium text-foreground">Penicillin, Sulfa</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/50">
                      <span className="text-muted-foreground">Chronic Conditions</span>
                      <span className="font-medium text-foreground">Hypertension</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted-foreground">Emergency Contact</span>
                      <span className="font-medium text-foreground">Priya Menon (+91 98765-43210)</span>
                    </div>
                  </div>
                </div>

                {/* Emergency Access & Records Retrieved */}
                <div className="rounded-lg border border-emergency-500/30 bg-emergency-50/40 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emergency-600">
                      <AlertCircle className="h-4 w-4" />
                      Emergency Access Triggered
                    </span>
                    <Badge variant="emergency" className="text-2xs">
                      BREAK-GLASS
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
                    Unconscious patient transferred to Mangaluru City Hospital. Requester: Dr. Ananya Rao (ER Head).
                  </p>
                  <div className="rounded-lg bg-card border border-border p-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-foreground">MRI Brain Scan (Encrypted)</span>
                      <span className="text-2xs font-mono text-primary">IPFS: QmXoy...</span>
                    </div>
                    <div className="flex items-center justify-between text-2xs text-muted-foreground">
                      <span>Decrypted via temporary session key</span>
                      <span className="text-success-600 font-medium">Valid: 23m left</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-2xs text-muted-foreground">
                    <span>Audit status:</span>
                    <span className="font-mono text-foreground font-semibold">LOGGED ON-CHAIN</span>
                  </div>
                </div>

                {/* AI Decision Support & Verification */}
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <Cpu className="h-4 w-4" />
                        AI Decision Support
                      </span>
                      <Badge variant="secondary" className="text-2xs">
                        Scikit-Learn Model
                      </Badge>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="rounded-lg bg-card p-2.5 border border-border">
                        <p className="text-2xs font-medium text-muted-foreground">Biometric Match Confidence</p>
                        <p className="text-sm font-bold text-foreground mt-0.5">94.8% Match Probability</p>
                        <p className="text-2xs text-muted-foreground mt-0.5">Demographics + Photo Hash similarity</p>
                      </div>
                      <div className="rounded-lg bg-card p-2.5 border border-border">
                        <p className="text-2xs font-medium text-muted-foreground">Triage Risk Prioritization</p>
                        <p className="text-sm font-bold text-emergency-600 mt-0.5">Priority 1 (Critical ER)</p>
                        <p className="text-2xs text-muted-foreground mt-0.5">Explainable factors: Acute trauma, unconscious</p>
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-2xs text-muted-foreground italic">
                    AI functions solely as clinical decision support. Final medical judgement rests with the attending doctor.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 1: The Problem ──────────────────────────── */}
        <section id="problem" className="py-16 border-t border-border bg-muted/10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">Healthcare Reality</span>
              <h2 className="text-3xl font-bold tracking-tight text-foreground mt-1">
                The Critical Flaws in Modern Emergency Access
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                Emergency medicine often operates in severe information blindness when patients cannot provide informed consent.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="card-hover p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emergency-50 text-emergency-600 mb-4">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground">Unconscious Patients</h3>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  In acute accidents, patients cannot state blood groups, allergies, or prior surgical implants, risking fatal treatment errors.
                </p>
              </div>

              <div className="card-hover p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600 mb-4">
                  <Database className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground">Siloed Hospital Data</h3>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Diagnostic imaging and lab tests taken at Hospital A cannot be retrieved by Hospital B during transfers without manual paperwork.
                </p>
              </div>

              <div className="card-hover p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning-50 text-warning-600 mb-4">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground">Consent Deadlocks</h3>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Standard consent architectures require live OTP or patient confirmation, creating dangerous bottlenecks in ER scenarios.
                </p>
              </div>

              <div className="card-hover p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-medical-50 text-medical-600 mb-4">
                  <FileText className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground">Audit Vulnerabilities</h3>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Internal hospital database logs can be manipulated or lack cryptographic proof when auditing emergency access events.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 2: How ABEHA Works ──────────────────────── */}
        <section id="how-it-works" className="py-16 border-t border-border">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">Protocol Design</span>
              <h2 className="text-3xl font-bold tracking-tight text-foreground mt-1">
                How ABEHA Resolves the Dilemma
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                A 4-step architecture balancing patient sovereignty with lifesaving emergency intervention.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
              <div className="card-base p-5 border-t-4 border-t-primary">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-bold text-primary">STEP 01</span>
                  <Lock className="h-4 w-4 text-primary" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">Client Encryption & IPFS</h4>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Medical records are encrypted on the server with AES-256-GCM before upload. Content-addressable hashes (CIDs) are pinned to decentralized IPFS storage.
                </p>
              </div>

              <div className="card-base p-5 border-t-4 border-t-primary">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-bold text-primary">STEP 02</span>
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">ABDM Consent Engine</h4>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  During routine care, doctors request access to specific record scopes (e.g. Lab Reports). Patients approve or reject through granular consent artifacts.
                </p>
              </div>

              <div className="card-base p-5 border-t-4 border-t-emergency-500">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-bold text-emergency-600">STEP 03</span>
                  <AlertCircle className="h-4 w-4 text-emergency-500" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">Break-Glass Emergency</h4>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  In acute trauma, certified ER doctors trigger temporary access. AI assists with identity matching and risk scoring with immediate emergency contact notification.
                </p>
              </div>

              <div className="card-base p-5 border-t-4 border-t-primary">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-bold text-primary">STEP 04</span>
                  <Shield className="h-4 w-4 text-primary" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">Immutable Audit Trail</h4>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Every consent approval, rejection, and emergency override event is recorded with cryptographic timestamps, ensuring non-repudiation and accountability.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 3: Security & Privacy ───────────────────── */}
        <section id="security" className="py-16 border-t border-border bg-muted/10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">Cryptographic Guarantee</span>
                <h2 className="text-3xl font-bold tracking-tight text-foreground mt-1">
                  Medical Records Never Touch Plaintext Storage
                </h2>
                <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
                  ABEHA enforces strict architectural boundaries: raw medical files (MRIs, CT scans, blood work) are never stored on public ledgers or exposed in plaintext databases.
                </p>

                <div className="mt-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 mt-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">AES-256-GCM Authenticated Encryption</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Files are encrypted on the server before any copy is placed in file storage.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 mt-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">PostgreSQL Row Level Security (RLS)</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        All database queries enforce strict per-user authorization policies, preventing unauthorized tenant data leaks.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 mt-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">Strict Time-Bounded Access</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Both routine consents and emergency overrides feature automated expiry policies, minimizing attack surface.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Architectural Pipeline Diagram Box */}
              <div className="rounded-lg border border-border bg-card p-6 shadow-card">
                <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  ABEHA Secure Data Pipeline
                </h3>
                <div className="space-y-3 font-mono text-xs">
                  <div className="rounded-lg border border-border bg-muted/40 p-3">
                    <div className="text-2xs text-muted-foreground uppercase">1. Patient / Clinical Source</div>
                    <div className="font-semibold text-foreground mt-1">Medical File (PDF, DICOM, JPEG)</div>
                  </div>
                  <div className="flex justify-center text-muted-foreground">↓ Encrypt (AES-256-GCM)</div>
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                    <div className="text-2xs text-primary uppercase">2. Encrypted Ciphertext Blob</div>
                    <div className="font-semibold text-foreground mt-1">Uploaded to IPFS Node → Generates CID</div>
                  </div>
                  <div className="flex justify-center text-muted-foreground">↓ Store CID & Metadata</div>
                  <div className="rounded-lg border border-border bg-muted/40 p-3">
                    <div className="text-2xs text-muted-foreground uppercase">3. Metadata & Access Control</div>
                    <div className="font-semibold text-foreground mt-1">Supabase DB (RLS Protected)</div>
                  </div>
                  <div className="flex justify-center text-muted-foreground">↓ Log Access & Consents</div>
                  <div className="rounded-lg border border-border bg-muted/40 p-3">
                    <div className="text-2xs text-muted-foreground uppercase">4. Audit Verification</div>
                    <div className="font-semibold text-foreground mt-1">Immutable Blockchain Reference Layer</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 4: Core Architecture ────────────────────── */}
        <section id="architecture" className="py-16 border-t border-border">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">System Blueprint</span>
              <h2 className="text-3xl font-bold tracking-tight text-foreground mt-1">
                Four-Tier Layered Architecture
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                Engineered for modularity, academic demonstrability, and robust fault-isolation.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="card-base p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary mb-3">
                  <Layers className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">1. Application Layer</h4>
                <p className="text-xs text-muted-foreground mt-2">
                  Next.js App Router, TypeScript, Tailwind CSS, and shadcn/ui. Provides responsive dashboards for Patients, Doctors, and ER Personnel.
                </p>
              </div>

              <div className="card-base p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary mb-3">
                  <Cpu className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">2. AI Support Layer</h4>
                <p className="text-xs text-muted-foreground mt-2">
                  Python & FastAPI microservice using scikit-learn for probabilistic identity matching and emergency risk triage prioritization.
                </p>
              </div>

              <div className="card-base p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary mb-3">
                  <Database className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">3. Storage & Relational</h4>
                <p className="text-xs text-muted-foreground mt-2">
                  Decentralized IPFS for encrypted blobs; Supabase PostgreSQL for indexed metadata, relational links, and Row Level Security.
                </p>
              </div>

              <div className="card-base p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary mb-3">
                  <Shield className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">4. Audit & Consensus</h4>
                <p className="text-xs text-muted-foreground mt-2">
                  Solidity smart contracts deployed to private/local EVM network to log consent transactions and emergency break-glass receipts.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 5: Prototype Status & Roadmap ───────────── */}
        <section id="prototype" className="py-16 border-t border-border bg-muted/10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">Academic Progress</span>
              <h2 className="text-3xl font-bold tracking-tight text-foreground mt-1">
                Prototype Implementation Roadmap
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                Transparent feature tracking for university committee evaluation and peer review.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              {/* Implemented Slices */}
              <div className="card-base p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-semibold text-foreground">Currently Implemented</h3>
                  <Badge variant="success">Local prototype</Badge>
                </div>
                <ul className="space-y-3 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Authentication & RBAC:</strong> Patient, Doctor, Staff, Emergency, Admin roles with session security.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Emergency Break-Glass Workflow:</strong> Role-restricted, time-limited emergency grants with simulated contact verification, admin review and audit events. Disabled by default behind a feature flag.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">AI Identity & Triage Service:</strong> Local service for similarity-based patient matching and explainable risk scores, built on synthetic data. Decision support only; not clinically validated.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Blockchain Audit Layer:</strong> Solidity audit contract on a local Hyperledger Besu network, fed by a privacy-preserving outbox of hashed access events.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Patient Health Profile:</strong> Demographics, blood group, allergies, chronic conditions, and simulated ABHA ID.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">AES-256 Medical Records:</strong> File encryption, pinning to IPFS, and CID indexing.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Consent Flow & UI/UX Foundation:</strong> Doctor access request creation, patient approval/rejection UI, and comprehensive design system.</span>
                  </li>
                </ul>
              </div>

              {/* Planned Next Slices */}
              <div className="card-base p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-semibold text-foreground">Upcoming Slices</h3>
                  <Badge variant="warning">Not yet built</Badge>
                </div>
                <ul className="space-y-3 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <Clock className="h-4 w-4 text-warning-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Dual-Pathway Emergency Authorization:</strong> Separate patient or representative OTP approval and critical clinician break-glass pathways. Design approved; database migration not yet applied.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Clock className="h-4 w-4 text-warning-600 shrink-0 mt-0.5" />
                    <span><strong className="text-foreground">Emergency Contact Alerts:</strong> Notifying a patient&apos;s emergency contacts when an emergency override starts. No SMS or email provider is connected.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer className="border-t border-border bg-card py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none">
                  <rect x="8.5" y="4" width="3" height="12" rx="1" fill="currentColor" />
                  <rect x="4" y="8.5" width="12" height="3" rx="1" fill="currentColor" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold text-foreground">ABEHA Framework</p>
                <p className="text-xs text-muted-foreground">AI-Assisted Blockchain-Enabled Emergency Healthcare Access</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
              <Link href="/login" className="hover:text-foreground">Sign In</Link>
              <Link href="/register" className="hover:text-foreground">Register</Link>
              <Link href="/help" className="hover:text-foreground">Documentation</Link>
            </div>
          </div>

          <div className="mt-8 border-t border-border/60 pt-6 text-center text-2xs text-muted-foreground leading-relaxed max-w-3xl mx-auto">
            <p>
              <strong>Academic Prototype Notice:</strong> ABEHA is an academic research prototype engineered for final-year Computer Science demonstration. It provides simulated ABDM-inspired concepts and uses synthetic data. It is not connected to live government databases (ABHA/Aadhaar) and does not provide clinical medical diagnosis or treatment.
            </p>
            <p className="mt-2 text-muted-foreground/70">
              © 2026 ABEHA Research Team. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
