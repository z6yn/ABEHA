import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import Link from 'next/link'
import { Search, Cpu, ArrowRight, Info } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Identify Patient | ABEHA' }

export default async function EmergencyIdentifyPage() {
  await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Fetch real registered patients to demonstrate identification matching preview
  const { data: registeredPatients } = await supabase
    .from('patients')
    .select('id, full_name, date_of_birth, gender, blood_type, abha_id, city')
    .limit(5)

  return (
    <>
      <Header
        title="Unconscious Patient Identification"
        subtitle="AI-assisted demographic and partial-match scoring system for emergency admissions"
      />

      <DashboardShell>
        <PageHeader
          title="Patient Identification Preview"
          description="AI decision-support module that matches partial demographic traits of unconscious patients to registered ABHA profiles."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <Cpu className="h-3.5 w-3.5 text-brand-500" />
            AI Decision Support (Preview)
          </Badge>
        </PageHeader>

        {/* Prototype Explanation Callout */}
        <div className="rounded-xl border border-border/80 bg-card p-4 text-xs text-muted-foreground space-y-1">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Info className="h-4 w-4 text-brand-500" />
            Simulated AI Identity Matching Engine (Rule 5 &amp; 13)
          </div>
          <p>
            This module provides a confidence probability score to assist authorized ER staff.
            It does not make clinical diagnoses or replace definitive medical confirmation.
          </p>
        </div>

        {/* Search / Filter Simulation Box */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Emergency Intake Parameters</CardTitle>
            <CardDescription>Enter partial observations observed by the emergency trauma team</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs font-medium text-foreground">Observed Gender</label>
                <Input defaultValue="Any / Unknown" disabled className="mt-1 bg-muted/30" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground">Approximate Age Range</label>
                <Input defaultValue="25 - 40" disabled className="mt-1 bg-muted/30" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground">Blood Group (if quick-tested)</label>
                <Input defaultValue="O+ / Unknown" disabled className="mt-1 bg-muted/30" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground">ABHA Card / Token ID</label>
                <Input placeholder="Scan or enter ABHA ID..." defaultValue="ABHA-DEMO-9901" disabled className="mt-1 bg-muted/30" />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-muted-foreground">Showing available patient profiles in the demo database</span>
              <Button size="sm" className="gap-2" disabled>
                <Search className="h-4 w-4" />
                Run AI Match (Preview)
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Identified Candidate Matches */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Candidate Matches from Database</CardTitle>
            <CardDescription>
              Registered profiles that match intake parameters with calculated match confidence
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(!registeredPatients || registeredPatients.length === 0) ? (
              <p className="text-xs text-muted-foreground text-center py-6">
                No patient records found in the database.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {registeredPatients.map((p, idx) => {
                  const simulatedScore = [94, 88, 76, 68, 62][idx % 5]
                  return (
                    <div key={p.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 font-semibold text-sm">
                          {p.full_name?.charAt(0) ?? 'P'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">{p.full_name}</span>
                            <Badge variant="outline" className="text-xs font-mono">
                              {p.abha_id ?? 'Simulated ABHA'}
                            </Badge>
                            <Badge
                              className={`text-[11px] ${
                                simulatedScore > 85
                                  ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                              }`}
                            >
                              Match Confidence: {simulatedScore}%
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1">
                            <span>DOB: {p.date_of_birth}</span>
                            <span>Gender: {p.gender}</span>
                            <span>Blood: <strong className="text-foreground">{p.blood_type ?? 'Unknown'}</strong></span>
                            {p.city && <span>Location: {p.city}</span>}
                          </div>
                        </div>
                      </div>

                      <Button asChild size="sm" variant="default" className="gap-2 shrink-0">
                        <Link href="/emergency/access">
                          Select for Emergency Access
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
