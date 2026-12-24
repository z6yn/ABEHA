'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Search, SearchX, X } from 'lucide-react'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { EmptyState } from '@/components/shared/EmptyState'
import { cn } from '@/lib/utils'

export interface DirectoryItem {
  id: string
  title: string
  /** Mono identifier shown next to the title (e.g. a simulated ABHA number) */
  identifier?: string | null
  /** Short facts shown on the secondary line, joined with a separator */
  meta?: (string | null | undefined)[]
  badges?: { label: string; variant?: BadgeProps['variant'] }[]
  /** Two-letter avatar text. Omit to use the leading icon instead. */
  initials?: string
  /** Value used by the filter select */
  filterValue?: string
  /** Right-aligned text (e.g. a date) */
  trailing?: string
  action?: { label: string; href: string; download?: boolean }
}

interface DirectoryListProps {
  items: DirectoryItem[]
  /** Accessible name of the list, also used in the result count ("12 patients") */
  noun: { singular: string; plural: string }
  searchPlaceholder: string
  filter?: { label: string; options: { value: string; label: string }[] }
  icon?: React.ReactNode
  empty: { title: string; description?: string }
}

/**
 * Searchable, filterable read-only list for directories (patients, users, hospitals,
 * record metadata). Filtering happens in the browser over rows the server already
 * decided this role may see — it never widens access.
 */
export function DirectoryList({ items, noun, searchPlaceholder, filter, icon, empty }: DirectoryListProps) {
  const [query, setQuery] = useState('')
  const [filterValue, setFilterValue] = useState('all')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (filterValue !== 'all' && item.filterValue !== filterValue) return false
      if (!q) return true
      return [item.title, item.identifier, ...(item.meta ?? []), ...(item.badges ?? []).map((b) => b.label)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [items, query, filterValue])

  if (items.length === 0) {
    return <EmptyState icon={icon} title={empty.title} description={empty.description} />
  }

  const filtered = query.trim() !== '' || filterValue !== 'all'
  const count = (n: number) => `${n} ${n === 1 ? noun.singular : noun.plural}`

  return (
    <div className="space-y-3">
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
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="pl-9"
          />
        </div>
        {filter && (
          <NativeSelect
            aria-label={filter.label}
            value={filterValue}
            onChange={(e) => setFilterValue(e.target.value)}
            wrapperClassName="sm:w-52"
          >
            <option value="all">{filter.label}: all</option>
            {filter.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>

      <div className="flex min-h-6 items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
          {filtered ? `${visible.length} of ${count(items.length)}` : count(items.length)}
        </p>
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-muted-foreground"
            onClick={() => {
              setQuery('')
              setFilterValue('all')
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
          title={`No ${noun.plural} match your filters`}
          description="Try a different search term or clear the filters."
        />
      ) : (
        <ul className="card-base divide-y divide-border overflow-hidden" aria-label={noun.plural}>
          {visible.map((item) => {
            const meta = (item.meta ?? []).filter(Boolean)
            return (
              <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-hidden
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center text-xs font-semibold [&_svg]:h-4 [&_svg]:w-4',
                      item.initials
                        ? 'rounded-full bg-brand-100 text-brand-700'
                        : 'rounded-md bg-muted text-muted-foreground'
                    )}
                  >
                    {item.initials ?? icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 break-words text-sm font-medium text-foreground">{item.title}</span>
                      {item.identifier && <span className="abha-pill">{item.identifier}</span>}
                      {item.badges?.map((b) => (
                        <Badge key={b.label} variant={b.variant ?? 'outline'}>
                          {b.label}
                        </Badge>
                      ))}
                    </div>
                    {meta.length > 0 && (
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
                        {meta.join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                {(item.trailing || item.action) && (
                  <div className="flex shrink-0 items-center gap-3 pl-12 sm:pl-0">
                    {item.trailing && (
                      <span className="text-xs tabular text-muted-foreground">{item.trailing}</span>
                    )}
                    {item.action &&
                      (item.action.download ? (
                        <Button asChild variant="outline" size="sm">
                          <a href={item.action.href} download aria-label={`${item.action.label}: ${item.title}`}>
                            {item.action.label}
                          </a>
                        </Button>
                      ) : (
                        <Button asChild variant="outline" size="sm">
                          <Link href={item.action.href} aria-label={`${item.action.label}: ${item.title}`}>
                            {item.action.label}
                          </Link>
                        </Button>
                      ))}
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
