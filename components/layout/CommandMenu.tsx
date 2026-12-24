'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { CornerDownLeft, Search, SearchX } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/lib/types/database'
import { NAV_GROUPS } from './nav-config'
import { useShell } from './MobileNavContext'

/**
 * Quick navigation (Ctrl/⌘ + K). Lists only the destinations already present in the
 * signed-in role's navigation — it is a faster way to reach existing pages, not a new capability.
 */
export function CommandMenu({ role }: { role: UserRole }) {
  const router = useRouter()
  const { commandOpen, setCommandOpen } = useShell()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen(!commandOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [commandOpen, setCommandOpen])

  useEffect(() => {
    if (commandOpen) {
      setQuery('')
      setIndex(0)
    }
  }, [commandOpen])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (NAV_GROUPS[role] ?? []).flatMap((group) =>
      group.items
        .filter((item) => !q || `${item.label} ${group.label ?? ''} ${item.keywords ?? ''}`.toLowerCase().includes(q))
        .map((item) => ({ ...item, group: group.label ?? 'Overview' }))
    )
  }, [query, role])

  useEffect(() => {
    setIndex(0)
  }, [query])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const go = (href: string) => {
    setCommandOpen(false)
    router.push(href)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => (results.length ? (i + 1) % results.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0))
    } else if (e.key === 'Enter' && results[index]) {
      e.preventDefault()
      go(results[index].href)
    }
  }

  return (
    <DialogPrimitive.Root open={commandOpen} onOpenChange={setCommandOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 data-[state=open]:animate-fade-in-fast dark:bg-black/60" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover shadow-lg focus:outline-none data-[state=open]:animate-fade-in-fast"
        >
          <DialogPrimitive.Title className="sr-only">Go to page</DialogPrimitive.Title>
          <div className="flex items-center gap-2.5 border-b border-border px-3.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Go to page…"
              role="combobox"
              aria-expanded
              aria-controls="command-menu-list"
              aria-activedescendant={results[index] ? `command-item-${index}` : undefined}
              aria-label="Search pages"
              className="h-12 w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none md:text-sm"
            />
            <kbd className="hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-2xs text-muted-foreground sm:block">
              Esc
            </kbd>
          </div>

          <ul
            ref={listRef}
            id="command-menu-list"
            role="listbox"
            aria-label="Pages"
            className="max-h-[min(50vh,22rem)] overflow-y-auto p-1.5 scrollbar-thin"
          >
            {results.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
                <SearchX className="h-5 w-5" aria-hidden />
                No pages match “{query}”.
              </li>
            )}
            {results.map((item, i) => {
              const Icon = item.icon
              const active = i === index
              return (
                <li
                  key={item.href}
                  id={`command-item-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={active}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => go(item.href)}
                  className={cn(
                    'flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm',
                    active ? 'bg-muted text-foreground' : 'text-foreground'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex-1 truncate">{item.label}</span>
                  <span className="hidden text-xs text-muted-foreground sm:block">{item.group}</span>
                  {active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                </li>
              )
            })}
          </ul>

          <div className="hidden items-center gap-4 border-t border-border px-3.5 py-2 text-2xs text-muted-foreground sm:flex">
            <span><kbd className="font-sans font-medium text-foreground">↑↓</kbd> to move</span>
            <span><kbd className="font-sans font-medium text-foreground">Enter</kbd> to open</span>
            <span className="ml-auto">Pages available to your role</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
