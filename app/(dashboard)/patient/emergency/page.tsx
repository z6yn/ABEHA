import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader, StatCard, Grid } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import {
  Phone,
  Clock,
  Heart,
  AlertTriangle,
  CheckCircle2,
  Lock,
} from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Emergency Settings | ABEHA' }

export default async function PatientEmergencyPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('id, full_name, blood_type, allergies, chronic_conditions')
    .eq('user_id', profile.user_id)
    .single()

  const { data: emergencyContacts } = await supabase
    .from('emergency_contacts')
    .select('*')
    .eq('patient_id', patient?.id ?? '')

  const { data: emergencyEvents } = await supabase
    .from('emergency_requests')
    .select('*, hospitals(name, city)')
    .eq('patient_id', patient?.id ?? '')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="Emergency Access & Preferences"
        subtitle="Manage break-glass authorization preferences and primary emergency contacts"
      />

      <DashboardShell>
        <PageHeader
          title="Emergency Care Management"
          description="In critical life-threatening situations where you cannot provide explicit consent, authorized ER trauma units can access essential medical indicators."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <Lock className="h-3.5 w-3.5 text-brand-500" />
            ABDM Protected
          </Badge>
        </PageHeader>

        {/* Emergency Triage Summary Cards */}
        <Grid cols={3}>
          <StatCard
            title="Blood Group"
            value={patient?.blood_type ?? 'Not Set'}
            description="Crucial for trauma blood transfusions"
            icon={<Heart className="h-5 w-5 text-emergency-500" />}
          />
          <StatCard
            title="Known Allergies"
            value={patient?.allergies ? 'Recorded' : 'None Recorded'}
            description={patient?.allergies ?? 'No severe allergies registered'}
            icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
          />
          <StatCard
            title="Break-Glass Policy"
            value="Standard (4h)"
            description="Auto-expires and notifies contacts"
            icon={<Clock className="h-5 w-5 text-brand-500" />}
          />
        </Grid>

        {/* Emergency Contacts Section */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Registered Emergency Contacts</CardTitle>
                <CardDescription>
                  These individuals are automatically alerted via SMS/Email whenever an emergency override is triggered
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/patient/profile">Update in Profile</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {(!emergencyContacts || emergencyContacts.length === 0) ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center">
                <Phone className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <h4 className="text-sm font-medium text-foreground">No emergency contacts registered</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Add at least one next-of-kin or emergency guardian in your profile to ensure prompt notifications.
                </p>
                <Button asChild size="sm" className="mt-4">
                  <Link href="/patient/profile">Add Contact</Link>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {emergencyContacts.map((contact) => (
                  <div key={contact.id} className="rounded-xl border border-border bg-card p-4 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{contact.name}</span>
                        {contact.is_primary && (
                          <Badge variant="secondary" className="text-[10px]">
                            Primary Contact
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Relationship: {contact.relationship} · Phone: {contact.phone}
                      </p>
                      {contact.email && (
                        <p className="text-xs text-muted-foreground">Email: {contact.email}</p>
                      )}
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500/10 text-brand-600">
                      <Phone className="h-4 w-4" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Override History for this Patient */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Break-Glass Access History</CardTitle>
            <CardDescription>
              Historical log of every emergency override event involving your health records
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(!emergencyEvents || emergencyEvents.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle2 className="h-9 w-9 text-emerald-500 mb-2" />
                <h4 className="text-sm font-medium text-foreground">No break-glass accesses on record</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Your records have never been accessed via emergency override. All past access occurred with standard consent.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {emergencyEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {ev.hospitals?.name ?? 'Emergency Ward'}
                        </span>
                        <Badge variant={ev.status === 'active' ? 'emergency' : 'secondary'} className="text-[10px]">
                          {ev.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Reason: {ev.reason}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {new Date(ev.created_at).toLocaleDateString()}
                    </span>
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
