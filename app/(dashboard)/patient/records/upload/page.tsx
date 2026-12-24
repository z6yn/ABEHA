import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { RecordUploadForm } from '@/components/records/RecordUploadForm'
import { Alert } from '@/components/shared/Alert'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Upload Medical Record' }

export default async function UploadRecordPage() {
  const profile = await requireRole(['patient', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createClient()

  const [{ data: patient }, { data: hospitals }] = await Promise.all([
    // Patient record if role is patient
    supabase
      .from('patients')
      .select('id')
      .eq('user_id', profile.user_id)
      .maybeSingle(),
    // Hospitals for the dropdown
    supabase
      .from('hospitals')
      .select('id, name, city')
      .eq('is_active', true)
      .order('name'),
  ])

  return (
    <>
      <Header title="Upload record" breadcrumb={[{ label: 'Medical Records', href: '/patient/records' }]} />
      <DashboardShell>
        <PageHeader
          title="Upload a medical record"
          description="Add the details and, optionally, attach the document. The file is encrypted on the server before it is stored."
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Record details</CardTitle>
                <CardDescription>
                  Fields marked * are required.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecordUploadForm
                  patientId={patient?.id ?? null}
                  hospitals={hospitals ?? []}
                  uploaderRole={profile.role}
                />
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <h2 className="mb-3 text-sm font-semibold text-foreground">
                  What happens to your file
                </h2>
                <ol className="space-y-3 text-[13px] leading-relaxed text-muted-foreground">
                  <li className="flex gap-2.5">
                    <span aria-hidden className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xs font-semibold text-brand-700">1</span>
                    It is encrypted on the server (AES-256-GCM) before it leaves the application
                  </li>
                  <li className="flex gap-2.5">
                    <span aria-hidden className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xs font-semibold text-brand-700">2</span>
                    Only the encrypted copy is placed in file storage
                  </li>
                  <li className="flex gap-2.5">
                    <span aria-hidden className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xs font-semibold text-brand-700">3</span>
                    The record details you enter are saved to your account
                  </li>
                  <li className="flex gap-2.5">
                    <span aria-hidden className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xs font-semibold text-brand-700">4</span>
                    The original, unencrypted file is never kept
                  </li>
                </ol>
              </CardContent>
            </Card>

            <Alert
              variant="neutral"
              title="Use synthetic documents only"
              message="This is an academic prototype. Do not upload real medical documents or personal identifiers."
            />
          </div>
        </div>
      </DashboardShell>
    </>
  )
}
