import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Patient Admissions | ABEHA' }

export default async function StaffPatientsPage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: patients } = await supabase
    .from('patients')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="Patient Admissions Directory"
        subtitle="Manage admitted patients, verify identity records, and validate ABHA tokens"
      />

      <DashboardShell>
        <PageHeader
          title="Patient Roster"
          description="Patients registered in the institutional system with verified health identity attributes."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Admitted Patients</CardTitle>
            <CardDescription>Total {patients?.length ?? 0} registered patients</CardDescription>
          </CardHeader>
          <CardContent>
            {(!patients || patients.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No patient admissions found.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {patients.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 font-semibold text-xs">
                        {p.full_name?.charAt(0) ?? 'P'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{p.full_name}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {p.blood_type ?? 'Blood N/A'}
                          </Badge>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          ABHA: {p.abha_id ?? 'Simulated'} · DOB: {p.date_of_birth}
                        </span>
                      </div>
                    </div>
                    <Badge variant="secondary" className="text-xs">
                      Active
                    </Badge>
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
