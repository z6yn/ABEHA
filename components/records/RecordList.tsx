import { FileText, Calendar, Hospital, Lock, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatDate, truncateCID, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'
import Link from 'next/link'
import type { MedicalRecord } from '@/lib/types/database'

interface RecordWithHospital extends MedicalRecord {
  hospitals?: { name: string; city: string } | null
}

interface RecordListProps {
  records: RecordWithHospital[]
}

export function RecordList({ records }: RecordListProps) {
  if (records.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="h-7 w-7" />}
        title="No medical records"
        description="Upload your first encrypted medical record to IPFS."
        action={
          <Button asChild>
            <Link href="/patient/records/upload">Upload Record</Link>
          </Button>
        }
      />
    )
  }

  return (
    <div className="space-y-3">
      {records.map((record) => (
        <RecordCard key={record.id} record={record} />
      ))}
    </div>
  )
}

function RecordCard({ record }: { record: RecordWithHospital }) {
  const typeLabel = RECORD_TYPE_LABELS[record.record_type as RecordType] ?? record.record_type

  return (
    <div className="flex items-start gap-4 rounded-lg border border-border bg-card p-4 transition-shadow hover:shadow-sm">
      {/* Type icon */}
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-medical-50">
        <FileText className="h-5 w-5 text-medical-600" />
      </div>

      {/* Main content */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{record.title}</h3>
          <Badge variant="secondary" className="shrink-0">
            {typeLabel}
          </Badge>
          {record.ipfs_cid && (
            <Badge variant="success" className="shrink-0">
              <Lock className="mr-1 h-3 w-3" />
              IPFS
            </Badge>
          )}
          {!record.is_active && (
            <Badge variant="destructive" className="shrink-0">
              Inactive
            </Badge>
          )}
        </div>

        {record.description && (
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">
            {record.description}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {formatDate(record.record_date)}
          </span>

          {record.hospitals?.name && (
            <span className="flex items-center gap-1">
              <Hospital className="h-3 w-3" />
              {record.hospitals.name} · {record.hospitals.city}
            </span>
          )}

          {record.doctor_name && (
            <span>{record.doctor_name}</span>
          )}

          {record.ipfs_cid && (
            <span className="font-mono">
              CID: {truncateCID(record.ipfs_cid)}
            </span>
          )}
        </div>

        {/* Tags */}
        {record.tags && record.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {record.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="shrink-0">
        {record.ipfs_cid && (
          <Button asChild variant="ghost" size="sm">
            <a
              href={record.ipfs_url ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              title="View on IPFS gateway (encrypted)"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="sr-only">View on IPFS</span>
            </a>
          </Button>
        )}
      </div>
    </div>
  )
}
