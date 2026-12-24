import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Alert } from '@/components/shared/Alert'
import { FileText } from 'lucide-react'
import { formatDate, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'

export const metadata: Metadata = { title: 'Hospital Records' }

interface StaffRecordItem {
  id: string
  patient_id: string
  hospital_id: string | null
  uploaded_by: string
  title: string
  record_type: string
  description: string | null
  doctor_name: string | null
  record_date: string
  tags: string[] | null
  is_encrypted: boolean
  ipfs_cid: string | null
  patients: { full_name: string } | null
}

export default async function StaffRecordsPage() {
  const profile = await requireRole(['hospital_staff', 'admin'])
  const supabase = await createClient()

  const now = new Date().toISOString()

  // Affiliation and consent scope are independent; both are read fresh on every
  // request and fetched concurrently (nothing is cached).
  const [{ data: staffMember }, { data: activeConsents }] = await Promise.all([
    // 1. Staff facility affiliation
    supabase
      .from('hospital_staff')
      .select('hospital_id')
      .eq('user_id', profile.user_id)
      .maybeSingle(),
    // 2. Active consents granted to this staff member
    supabase
      .from('consents')
      .select('record_id')
      .eq('requester_id', profile.user_id)
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${now}`),
  ])

  const consentRecordIds = (activeConsents || []).map((c) => c.record_id).filter(Boolean)

  const orConditions: string[] = []
  if (staffMember?.hospital_id) {
    orConditions.push(`hospital_id.eq.${staffMember.hospital_id}`)
  }
  if (consentRecordIds.length > 0) {
    orConditions.push(`id.in.(${consentRecordIds.join(',')})`)
  }
  orConditions.push(`uploaded_by.eq.${profile.user_id}`)

  let records: StaffRecordItem[] = []
  if (orConditions.length > 0) {
    const { data } = await supabase
      .from('medical_records')
      .select('id, patient_id, hospital_id, uploaded_by, title, record_type, description, doctor_name, record_date, tags, is_encrypted, ipfs_cid, patients(full_name)')
      .eq('is_active', true)
      .or(orConditions.join(','))
      .order('created_at', { ascending: false })
      .limit(25)

    records = (data as unknown as StaffRecordItem[]) ?? []
  }

  return (
    <>
      <Header title="Records" />

      <DashboardShell>
        <PageHeader
          title="Record metadata"
          description="Records linked to your facility, shared with you by consent, or uploaded by you. Latest 25."
        />

        <Alert variant="neutral" title="Metadata only">
          This list shows what a record is, not its contents. Opening a document requires the patient&apos;s consent.
        </Alert>

        <DirectoryList
          noun={{ singular: 'record', plural: 'records' }}
          searchPlaceholder="Search by title or patient"
          icon={<FileText />}
          filter={{
            label: 'Type',
            options: Array.from(new Set(records.map((r) => r.record_type))).map((t) => ({
              value: t,
              label: RECORD_TYPE_LABELS[t as RecordType] ?? t,
            })),
          }}
          empty={{
            title: 'No records to show',
            description: 'Records linked to your facility will be listed here.',
          }}
          items={records.map((r) => ({
            id: r.id,
            title: r.title,
            filterValue: r.record_type,
            badges: [{ label: RECORD_TYPE_LABELS[r.record_type as RecordType] ?? r.record_type }],
            meta: [
              `Patient: ${r.patients?.full_name ?? 'Confidential'}`,
              formatDate(r.record_date),
              r.doctor_name,
            ],
            trailing: r.is_encrypted ? 'Encrypted' : undefined,
          }))}
        />
      </DashboardShell>
    </>
  )
}
