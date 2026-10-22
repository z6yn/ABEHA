import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import Link from 'next/link'
import { ShieldAlert, AlertTriangle } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Break-Glass Emergency Access | ABEHA' }

export default async function EmergencyAccessPage() {
  const profile = await requireRole(['emergency_personnel', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  // Fetch registered hospitals and sample patients for dropdown reference
  const { data: hospitals } = await supabase.from('hospitals').select('id, name, city').limit(5)
  const { data: patients } = await supabase.from('patients').select('id, full_name, abha_id, blood_type').limit(5)

  return (
    <>
      <Header
        title="Break-Glass Emergency Request"
        subtitle="Role-restricted emergency medical record access override"
      />

      <DashboardShell>
        <PageHeader
          title="Emergency Access Protocol"
          description="Initiate temporary emergency override access when explicit patient consent cannot be obtained due to critical trauma or unconsciousness."
        >
          <Badge variant="emergency" className="gap-1.5 font-mono text-xs">
            <ShieldAlert className="h-3.5 w-3.5" />
            Break-Glass Protocol
          </Badge>
        </PageHeader>

        {/* Warning Callout */}
        <div className="rounded-xl border border-emergency-500/20 bg-emergency-500/5 p-4 text-xs text-foreground space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-emergency-600 dark:text-emergency-400">
            <AlertTriangle className="h-4 w-4" />
            Mandatory Legal &amp; Audit Notice (Rule 6)
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Emergency override access is NOT an unrestricted bypass. Every request permanently records requester identity,
            clinical justification, hospital affiliation, and timestamp on an immutable blockchain ledger.
            Misuse is subject to institutional review and statutory penalties.
          </p>
        </div>

        {/* Override Form Preview */}
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle className="text-base">Break-Glass Request Parameters</CardTitle>
            <CardDescription>
              Submit clinical justification to unlock encrypted diagnostic records from IPFS
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-foreground">Requesting Practitioner</label>
                <Input defaultValue={profile.full_name} disabled className="mt-1 bg-muted/40 font-medium" />
                <span className="text-[11px] text-muted-foreground">Authenticated Role: {profile.role}</span>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground">Hospital Facility</label>
                <Input defaultValue={hospitals?.[0]?.name ?? 'Apollo Trauma Center, Bangalore'} disabled className="mt-1 bg-muted/40" />
                <span className="text-[11px] text-muted-foreground">Emergency Medicine Department</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-foreground">Target Patient</label>
                <Input defaultValue={patients?.[0]?.full_name ?? 'Rahul Sharma'} disabled className="mt-1 bg-muted/40 font-medium" />
                <span className="text-[11px] text-muted-foreground">Blood Type: {patients?.[0]?.blood_type ?? 'O+'}</span>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground">Session Expiration Window</label>
                <Input defaultValue="4 Hours (Standard Institutional Limit)" disabled className="mt-1 bg-muted/40" />
                <span className="text-[11px] text-muted-foreground">Auto-revokes upon session expiry</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground">Clinical Reason &amp; Trauma Indication</label>
              <Textarea
                defaultValue="Patient arrived unconscious following severe road traffic accident. No conscious response. Urgent requirement for previous surgical records, allergy profiles, and blood compatibility data prior to immediate emergency surgical intervention."
                disabled
                className="mt-1 bg-muted/30 text-xs resize-none"
                rows={3}
              />
              <span className="text-[11px] text-muted-foreground">
                Clinical justification will be permanently hashed and committed to the audit trail.
              </span>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2 text-xs">
              <span className="font-medium text-foreground">Automated System Triggers Upon Authorization:</span>
              <ul className="list-disc list-inside text-muted-foreground space-y-1">
                <li>Immediate SMS/Email notification sent to registered emergency contacts</li>
                <li>Temporary decryption key granted for previous lab and surgical records</li>
                <li>Cryptographic event logged to blockchain audit ledger</li>
              </ul>
            </div>
          </CardContent>
          <CardFooter className="flex items-center justify-between border-t border-border pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href="/emergency">Cancel</Link>
            </Button>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                Preview Mode
              </Badge>
              <Button size="sm" variant="destructive" className="gap-2" disabled>
                <ShieldAlert className="h-4 w-4" />
                Execute Break-Glass (Prototype Preview)
              </Button>
            </div>
          </CardFooter>
        </Card>
      </DashboardShell>
    </>
  )
}
