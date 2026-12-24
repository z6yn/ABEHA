'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Download, FileText, Lock, Search, SearchX, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { EmptyState } from '@/components/shared/EmptyState'
import { cn, formatDate, bytesToMB, RECORD_TYPE_LABELS, type RecordType } from '@/lib/utils'

export interface RecordView {
  id: string
  title: string
  recordType: string
  recordDate: string
  description: string | null
  hospital: string | null
  doctorName: string | null
  tags: string[]
  hasFile: boolean
  isEncrypted: boolean
  isActive: boolean
  fileName: string | null
  fileSize: number | null
}

type SortKey = 'newest' | 'oldest' | 'title'

export function RecordListView({
  records,
  uploadHref,
}: {
  records: RecordView[]
  uploadHref?: string | null
}) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [sort, setSort] = useState<SortKey>('newest')
  const [openId, setOpenId] = useState<string | null>(null)

  const typesPresent = useMemo(
    () => Array.from(new Set(records.map((r) => r.recordType))).sort(),
    [records]
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = records.filter((r) => {
      if (type !== 'all' && r.recordType !== type) return false
      if (!q) return true
      return [r.title, r.description, r.hospital, r.doctorName, ...r.tags]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
    return list.sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : sort === 'oldest'
          ? a.recordDate.localeCompare(b.recordDate)
          : b.recordDate.localeCompare(a.recordDate)
    )
  }, [records, query, type, sort])

  if (records.length === 0) {
    return (
      <EmptyState
        icon={<FileText />}
        title="No medical records yet"
        description="Reports, prescriptions and discharge summaries you upload will be listed here. Files are encrypted before they are stored."
        action={
          uploadHref ? (
            <Button asChild>
              <Link href={uploadHref}>Upload record</Link>
            </Button>
          ) : undefined
        }
      />
    )
  }

  const filtered = query.trim() !== '' || type !== 'all'
  const typeLabel = (t: string) => RECORD_TYPE_LABELS[t as RecordType] ?? t

  return (
    <div className="space-y-3">
      {/* Search and filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, hospital, doctor or tag"
            aria-label="Search records"
            className="pl-9"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <NativeSelect
            aria-label="Filter by record type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            wrapperClassName="sm:w-48"
          >
            <option value="all">All types</option>
            {typesPresent.map((t) => (
              <option key={t} value={t}>
                {typeLabel(t)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Sort records"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            wrapperClassName="sm:w-40"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
          </NativeSelect>
        </div>
      </div>

      <div className="flex min-h-6 items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
          {filtered
            ? `${visible.length} of ${records.length} record${records.length === 1 ? '' : 's'}`
            : `${records.length} record${records.length === 1 ? '' : 's'}`}
        </p>
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-muted-foreground"
            onClick={() => {
              setQuery('')
              setType('all')
            }}
          >
            <X aria-hidden />
            Clear filters
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="No records match your filters"
          description="Try a different search term or record type."
        />
      ) : (
        <ul className="card-base divide-y divide-border overflow-hidden">
          {visible.map((record) => {
            const open = openId === record.id
            const detailId = `record-detail-${record.id}`
            return (
              <li key={record.id}>
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                      aria-hidden
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-medical-50 text-medical-600"
                    >
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="min-w-0 break-words text-sm font-medium text-foreground">{record.title}</h3>
                        <Badge variant="outline">{typeLabel(record.recordType)}</Badge>
                        {!record.isActive && <Badge variant="destructive">Inactive</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(record.recordDate)}
                        {record.hospital ? ` · ${record.hospital}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
                    <RowActions record={record} open={open} detailId={detailId} onToggle={() => setOpenId(open ? null : record.id)} />
                  </div>
                </div>

                {open && (
                  <div id={detailId} className="border-t border-border bg-muted/30 px-4 py-4 sm:pl-16">
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                      <Detail label="Description" className="sm:col-span-2">
                        {record.description || 'No description provided'}
                      </Detail>
                      <Detail label="Record date">{formatDate(record.recordDate)}</Detail>
                      <Detail label="Record type">{typeLabel(record.recordType)}</Detail>
                      <Detail label="Hospital">{record.hospital || 'Not specified'}</Detail>
                      <Detail label="Doctor">{record.doctorName || 'Not specified'}</Detail>
                      <Detail label="Attached file">
                        {record.hasFile
                          ? `${record.fileName ?? 'Document'}${record.fileSize ? ` · ${bytesToMB(record.fileSize)}` : ''}`
                          : 'No file attached'}
                      </Detail>
                      <Detail label="Protection">
                        {record.isEncrypted ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Lock className="h-3.5 w-3.5 text-success-600" aria-hidden />
                            Encrypted before storage
                          </span>
                        ) : (
                          'Metadata only'
                        )}
                      </Detail>
                      {record.tags.length > 0 && (
                        <Detail label="Tags" className="sm:col-span-2">
                          <span className="flex flex-wrap gap-1.5">
                            {record.tags.map((tag) => (
                              <Badge key={tag} variant="neutral">
                                {tag}
                              </Badge>
                            ))}
                          </span>
                        </Detail>
                      )}
                    </dl>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function RowActions({
  record,
  open,
  detailId,
  onToggle,
}: {
  record: RecordView
  open: boolean
  detailId: string
  onToggle: () => void
}) {
  return (
    <>
      {record.hasFile && (
        <Button asChild variant="outline" size="sm">
          <a
            href={`/api/records/${record.id}/download`}
            download
            aria-label={`Download ${record.title}`}
            title="Download the decrypted document (your access is logged)"
          >
            <Download aria-hidden />
            Download
          </a>
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={detailId}
        className="text-muted-foreground"
      >
        Details
        <ChevronDown aria-hidden className={cn('transition-transform duration-150', open && 'rotate-180')} />
      </Button>
    </>
  )
}

function Detail({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-foreground">{children}</dd>
    </div>
  )
}
