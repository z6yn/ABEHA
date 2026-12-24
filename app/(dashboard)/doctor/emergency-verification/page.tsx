import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmptyState } from '@/components/shared/EmptyState'
import { PhoneOff } from 'lucide-react'
import { EmergencyContactVerification } from '@/components/emergency/EmergencyContactVerification'
import { isDemoOtpEnabled, SYNTHETIC_OTP_PATIENT_IDS } from '@/services/emergency/demo-otp'

export const metadata: Metadata = { title: 'Emergency Contact Verification' }
export const dynamic = 'force-dynamic'

export default async function EmergencyVerificationPage() {
  await requireRole(['doctor', 'admin'])
  const enabled = isDemoOtpEnabled()

  // Only the allowlisted seeded synthetic patients are listed; no other patient data is read.
  const patients = enabled
    ? (await (await createServiceClient())
        .from('patients')
        .select('id, full_name, abha_id')
        .in('id', [...SYNTHETIC_OTP_PATIENT_IDS])).data ?? []
    : []

  return (
    <>
      <Header title="Contact Verification" />
      <DashboardShell>
        <PageHeader
          title="Emergency contact verification"
          description="Check a simulated code with a patient’s registered emergency contact. This is a demonstration step: no message is delivered and no record is opened."
        />
        {enabled && patients.length > 0
          ? <EmergencyContactVerification patients={patients} />
          : <EmptyState icon={<PhoneOff />} title="Not available in this environment" description="Emergency contact verification is switched off here." />}
      </DashboardShell>
    </>
  )
}
