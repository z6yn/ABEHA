import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { Shield } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Patients Directory | ABEHA' }

export default async function DoctorPatientsPage() {
  await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  const { data: patients } = await supabase
    .from('patients')
    .select('*')
    .order('full_name', { ascending: true })

  return (
    <>
      <Header
        title="Patients Directory"
        subtitle="Registered patient health profiles and consent management"
      />

      <DashboardShell>
        <PageHeader
          title="Patient Registry"
          description="Browse registered patients and request consent to access their encrypted IPFS records."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">All Registered Patients</CardTitle>
            <CardDescription>Demographic profiles with simulated ABHA identifiers</CardDescription>
          </CardHeader>
          <CardContent>
            {(!patients || patients.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No registered patient profiles found.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {patients.map((patient) => (
                  <div key={patient.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 font-semibold text-sm">
                        {patient.full_name?.charAt(0) ?? 'P'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{patient.full_name}</span>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {patient.abha_id ?? 'Simulated ABHA'}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {patient.blood_type ?? 'Blood N/A'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span>DOB: {patient.date_of_birth}</span>
                          <span>Gender: {patient.gender}</span>
                          {patient.phone_number && <span>Phone: {patient.phone_number}</span>}
                        </div>
                      </div>
                    </div>
                    <Button asChild size="sm" variant="default" className="gap-1.5 shrink-0">
                      <Link href="/doctor/consent">
                        <Shield className="h-3.5 w-3.5" />
                        Request Access
                      </Link>
                    </Button>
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
