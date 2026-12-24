import type { MedicalRecord } from '@/lib/types/database'
import { RecordListView, type RecordView } from './RecordListView'

interface RecordWithHospital extends MedicalRecord {
  hospitals?: { name: string; city: string } | null
}

interface RecordListProps {
  records: RecordWithHospital[]
  /** Where the empty-state action goes. Omit to hide the action. */
  uploadHref?: string | null
}

/**
 * Maps database rows to a display-only view model before handing them to the interactive
 * list. Storage descriptors (content identifiers, key references) never leave the server:
 * the browser only learns whether a file exists, and downloads go through the
 * authenticated /api/records/[id]/download route.
 */
export function RecordList({ records, uploadHref = '/patient/records/upload' }: RecordListProps) {
  const view: RecordView[] = records.map((r) => ({
    id: r.id,
    title: r.title,
    recordType: r.record_type,
    recordDate: r.record_date,
    description: r.description ?? null,
    hospital: r.hospitals?.name ? `${r.hospitals.name}${r.hospitals.city ? `, ${r.hospitals.city}` : ''}` : null,
    doctorName: r.doctor_name ?? null,
    tags: r.tags ?? [],
    hasFile: Boolean(r.ipfs_cid),
    isEncrypted: Boolean(r.is_encrypted),
    isActive: r.is_active !== false,
    fileName: r.file_name ?? null,
    fileSize: r.file_size ?? null,
  }))

  return <RecordListView records={view} uploadHref={uploadHref} />
}
