import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  AlertTriangle,
  ShieldAlert,
  Search,
  Clock,
  Activity,
  Cpu,
  ArrowRight,
  Lock,
  CheckCircle2,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Emergency Hub | ABEHA' }

export default async function EmergencyHubPage() {
  await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Fetch real emergency requests count if any
  const { data: emergencyRequests } = await supabase
    .from('emergency_requests')
    .select('*, patients(full_name, blood_type, abha_id), hospitals(name, city)')
    .order('created_at', { ascending: false })
    .limit(10)

  const activeOverrides = emergencyRequests?.filter((r) => r.status === 'active') ?? []

  return (
    <>
      <Header
        title="Emergency Access Hub"
        subtitle="Critical care authorization, patient identification, and blockchain-audited break-glass access"
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="emergency" className="px-2.5 py-1 text-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emergency-500 animate-pulse mr-1.5" />
              Break-Glass Ready
            </Badge>
          </div>
        }
      />

      <DashboardShell>
        {/* Banner: Academic Prototype Notice */}
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-foreground flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">ABDM-Inspired Emergency Override Protocol</span>
              <Badge variant="outline" className="text-[10px] uppercase font-mono tracking-wider">
                Academic Simulation
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              In clinical trauma and unconscious transfers, emergency personnel can initiate temporary break-glass access.
              Every override creates an immutable cryptographic audit record, notifies emergency contacts, and automatically expires per institutional policy.
            </p>
          </div>
        </div>

        {/* Quick KPI stats */}
        <Grid cols={4}>
          <StatCard
            title="Active Overrides"
            value={activeOverrides.length.toString()}
            description="Currently authorized temporary sessions"
            icon={<ShieldAlert className="h-5 w-5" />}
          />
          <StatCard
            title="Total Break-Glass Events"
            value={(emergencyRequests?.length ?? 0).toString()}
            description="Logged break-glass access records"
            icon={<Clock className="h-5 w-5" />}
          />
          <StatCard
            title="AI Identity Matching"
            value="Simulated"
            description="Confidence score support engine"
            icon={<Cpu className="h-5 w-5" />}
          />
          <StatCard
            title="Audit Anchoring"
            value="EVM Ready"
            description="Target: Local private EVM testnet"
            icon={<Lock className="h-5 w-5" />}
          />
        </Grid>

        {/* Main Actions Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Action 1: Identify Unconscious Patient */}
          <Card className="relative overflow-hidden border-border/80 hover:border-brand-300 dark:hover:border-brand-800 transition-colors">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
                  <Search className="h-5 w-5" />
                </div>
                <Badge variant="secondary">Step 1</Badge>
              </div>
              <CardTitle className="text-base font-semibold mt-3">Identify Patient (AI Assisted)</CardTitle>
              <CardDescription>
                Search partial records, demographic indicators, or scan simulated ABHA health ID cards for unconscious patient triage.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="rounded-lg bg-muted/50 p-3 text-xs space-y-2 mb-4">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Match Algorithm:</span>
                  <span className="font-mono text-foreground">Demographic + Biometric Probabilistic</span>
                </div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Target Response Time:</span>
                  <span className="font-mono text-foreground">&lt; 350ms</span>
                </div>
              </div>
              <Button asChild className="w-full gap-2">
                <Link href="/emergency/identify">
                  Launch Patient Identifier
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* Action 2: Break-Glass Access Request */}
          <Card className="relative overflow-hidden border-border/80 hover:border-emergency-300 dark:hover:border-emergency-900 transition-colors">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emergency-500/10 text-emergency-600 dark:text-emergency-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <Badge variant="emergency">Step 2</Badge>
              </div>
              <CardTitle className="text-base font-semibold mt-3">Initiate Break-Glass Access</CardTitle>
              <CardDescription>
                Request role-restricted emergency access to previous diagnostic records, allergies, and critical surgical histories.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="rounded-lg bg-muted/50 p-3 text-xs space-y-2 mb-4">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Required Justification:</span>
                  <span className="font-mono text-foreground">Clinical Trauma Severity Code</span>
                </div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Session Expiration:</span>
                  <span className="font-mono text-foreground">Standard 4 Hours Auto-Revoke</span>
                </div>
              </div>
              <Button asChild variant="destructive" className="w-full gap-2">
                <Link href="/emergency/access">
                  Request Emergency Access
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Live Override Activity / Recent History */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Break-Glass Session Activity</CardTitle>
                <CardDescription>Real-time log of emergency access authorizations and break-glass requests</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/emergency/history">View Full Audit</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {(!emergencyRequests || emergencyRequests.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground mb-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                </div>
                <h4 className="text-sm font-medium text-foreground">No active emergency overrides</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  All medical record accesses are currently governed by standard explicit patient consent.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {emergencyRequests.map((req) => (
                  <div key={req.id} className="py-3 flex items-center justify-between first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emergency-500/10 text-emergency-600 shrink-0">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {req.patients?.full_name ?? 'Unknown Patient'}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {req.patients?.blood_type ?? 'Blood Type N/A'}
                          </Badge>
                          <Badge
                            variant={req.status === 'active' ? 'emergency' : 'secondary'}
                            className="text-[10px] capitalize"
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Hospital: {req.hospitals?.name ?? 'Emergency Ward'} · Reason: {req.reason}
                        </p>
                      </div>
                    </div>
                    <div className="text-right text-xs text-muted-foreground font-mono">
                      {new Date(req.created_at).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
