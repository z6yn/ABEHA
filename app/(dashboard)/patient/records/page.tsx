import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Button } from '@/components/ui/button'
import { RecordList } from '@/components/records/RecordList'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Medical Records' }

export default async function PatientRecordsPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: patient } = await supabase
    .from('patients')
    .select('id')
    .eq('user_id', profile.user_id)
    .single()

  const { data: records } = await supabase
    .from('medical_records')
    .select('*, hospitals(name, city)')
    .eq('patient_id', patient?.id ?? '')
    .eq('is_active', true)
    .order('record_date', { ascending: false })

  return (
    <>
      <Header title="Medical Records" />
      <DashboardShell>
        <PageHeader
          title="Medical records"
          description="Everything you have uploaded. Files are encrypted before they are stored, and every download is logged."
        >
          <Button asChild>
            <Link href="/patient/records/upload">
              <Plus className="h-4 w-4" />
              Upload record
            </Link>
          </Button>
        </PageHeader>

        <RecordList records={records ?? []} />
      </DashboardShell>
    </>
  )
}
