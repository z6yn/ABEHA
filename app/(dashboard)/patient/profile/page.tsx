import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { PatientProfileForm } from '@/components/patient/PatientProfileForm'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'My Profile | ABEHA' }

export default async function PatientProfilePage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('user_id', profile.user_id)
    .single()

  return (
    <>
      <Header title="My Health Profile" subtitle="Manage your personal and medical information" />
      <DashboardShell>
        <PageHeader
          title="Health Profile"
          description="Keep your health information up-to-date for better emergency care."
        />
        <Card>
          <CardContent className="pt-6">
            <PatientProfileForm
              initialData={patient}
              patientId={patient?.id}
            />
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
