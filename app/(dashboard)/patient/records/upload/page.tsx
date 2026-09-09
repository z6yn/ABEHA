import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { RecordUploadForm } from '@/components/records/RecordUploadForm'
import { Alert } from '@/components/shared/Alert'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Upload Medical Record | ABEHA' }

export default async function UploadRecordPage() {
  const profile = await requireRole(['patient', 'doctor', 'hospital_staff', 'admin'])
  const supabase = await createClient()

  // Fetch patient record if role is patient
  const { data: patient } = await supabase
    .from('patients')
    .select('id')
    .eq('user_id', profile.user_id)
    .maybeSingle()

  // Fetch hospitals for the dropdown
  const { data: hospitals } = await supabase
    .from('hospitals')
    .select('id, name, city')
    .eq('is_active', true)
    .order('name')

  return (
    <>
      <Header title="Upload Medical Record" subtitle="Files are encrypted before upload to IPFS" />
      <DashboardShell>
        <PageHeader
          title="Upload Medical Record"
          description="Add a new encrypted health record to your IPFS-backed medical file store."
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Record Details</CardTitle>
                <CardDescription>
                  Provide metadata and select a file to encrypt and upload.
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
                <h3 className="mb-3 text-sm font-semibold text-foreground">
                  How it works
                </h3>
                <ol className="space-y-2 text-xs text-muted-foreground">
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">1</span>
                    File is encrypted with AES-256-CBC server-side
                  </li>
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">2</span>
                    Encrypted file is uploaded to IPFS via Pinata
                  </li>
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">3</span>
                    IPFS CID + metadata saved in PostgreSQL
                  </li>
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">4</span>
                    Raw file never stored in the database
                  </li>
                </ol>
              </CardContent>
            </Card>

            <Alert
              variant="info"
              title="IPFS Mock Mode"
              message="If Pinata is not configured, a synthetic CID will be generated for development purposes."
            />
          </div>
        </div>
      </DashboardShell>
    </>
  )
}
