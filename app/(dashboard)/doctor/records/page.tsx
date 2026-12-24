import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { FileText, Shield } from 'lucide-react'
import { formatDate, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'

export const metadata: Metadata = { title: 'Clinical Records' }

interface DoctorRecordItem {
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
  patients: { full_name: string; abha_id: string | null } | null
  hospitals: { name: string; city: string } | null
}

export default async function DoctorRecordsPage() {
  const profile = await requireRole(['doctor', 'admin'])
  const supabase = await createClient()
  const now = new Date().toISOString()

  // 1–2. Both authorization scopes are read fresh on every request; they are
  // independent of each other, so they are fetched concurrently (nothing is cached).
  const [{ data: activeConsents }, { data: activeEmergencies }] = await Promise.all([
    // 1. Record IDs where this doctor has active, unexpired consent
    supabase
      .from('consents')
      .select('record_id')
      .eq('requester_id', profile.user_id)
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${now}`),
    // 2. Patient IDs where this doctor holds an active break-glass emergency session
    supabase
      .from('emergency_requests')
      .select('patient_id')
      .eq('requester_id', profile.user_id)
      .in('status', ['approved', 'active'])
      .is('closed_at', null)
      .gt('expires_at', now),
  ])

  const consentRecordIds = (activeConsents || []).map((c) => c.record_id).filter(Boolean)
  const emergencyPatientIds = (activeEmergencies || []).map((e) => e.patient_id).filter(Boolean)

  // 3. Query records strictly bounded to authorized scopes using authenticated client
  const orConditions: string[] = []
  if (consentRecordIds.length > 0) {
    orConditions.push(`id.in.(${consentRecordIds.join(',')})`)
  }
  if (emergencyPatientIds.length > 0) {
    orConditions.push(`patient_id.in.(${emergencyPatientIds.join(',')})`)
  }
  orConditions.push(`uploaded_by.eq.${profile.user_id}`)

  let records: DoctorRecordItem[] = []
  if (orConditions.length > 0) {
    const { data } = await supabase
      .from('medical_records')
      .select('id, patient_id, hospital_id, uploaded_by, title, record_type, description, doctor_name, record_date, tags, is_encrypted, ipfs_cid, patients(full_name, abha_id), hospitals(name, city)')
      .eq('is_active', true)
      .or(orConditions.join(','))
      .order('record_date', { ascending: false })
      .limit(20)

    records = (data as unknown as DoctorRecordItem[]) ?? []
  }

  return (
    <>
      <Header title="Medical Records" />

      <DashboardShell>
        <PageHeader
          title="Medical records"
          description="Records you may open: those covered by an active patient consent, an open emergency session, or uploaded by you. Every download is logged."
        >
          <Button asChild>
            <Link href="/doctor/consent">
              <Shield aria-hidden />
              Request record consent
            </Link>
          </Button>
        </PageHeader>

        <DirectoryList
          noun={{ singular: 'record', plural: 'records' }}
          searchPlaceholder="Search by title, patient or facility"
          icon={<FileText />}
          filter={{
            label: 'Type',
            options: Array.from(new Set(records.map((r) => r.record_type))).map((t) => ({
              value: t,
              label: RECORD_TYPE_LABELS[t as RecordType] ?? t,
            })),
          }}
          empty={{
            title: 'No records available to you',
            description: 'Records appear here once a patient approves your consent request.',
          }}
          items={records.map((rec) => ({
            id: rec.id,
            title: rec.title,
            filterValue: rec.record_type,
            badges: [{ label: RECORD_TYPE_LABELS[rec.record_type as RecordType] ?? rec.record_type }],
            meta: [
              `Patient: ${rec.patients?.full_name ?? 'Confidential'}`,
              formatDate(rec.record_date),
              rec.hospitals?.name,
              rec.is_encrypted ? 'Encrypted at rest' : null,
            ],
            action: rec.ipfs_cid
              ? { label: 'Download', href: `/api/records/${rec.id}/download`, download: true }
              : undefined,
          }))}
        />
      </DashboardShell>
    </>
  )
}
