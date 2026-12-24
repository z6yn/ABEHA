'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/lib/types/database'
import { ROLE_LABELS } from '@/lib/utils'
import { useMobileNav } from './MobileNavContext'
import { NAV_GROUPS, ROLE_HOME, activeHref } from './nav-config'

interface SidebarProps {
  role: UserRole
  fullName: string
  email: string
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground',
        className
      )}
    >
      <svg className="h-[18px] w-[18px]" viewBox="0 0 20 20" fill="none" aria-hidden>
        <path
          d="M10 2L3 5v5c0 5 3.5 8 7 9 3.5-1 7-4 7-9V5l-7-3z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          opacity="0.45"
        />
        <rect x="8.5" y="6" width="3" height="8" rx="1" fill="currentColor" />
        <rect x="6" y="8.5" width="8" height="3" rx="1" fill="currentColor" />
      </svg>
    </span>
  )
}

function NavContent({ role, onNavigate }: { role: UserRole; onNavigate?: () => void }) {
  const pathname = usePathname()
  const groups = NAV_GROUPS[role] ?? []
  const current = activeHref(role, pathname)

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-[var(--topbar-height)] shrink-0 items-center gap-2.5 border-b border-border px-4">
        <Link
          href={ROLE_HOME[role] ?? '/'}
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          aria-label="ABEHA home"
        >
          <BrandMark />
          <span className="min-w-0">
            <span className="block text-sm font-semibold leading-4 tracking-tight text-foreground">ABEHA</span>
            <span className="block truncate text-2xs leading-4 text-muted-foreground">
              Emergency Healthcare Access
            </span>
          </span>
        </Link>
      </div>

      {/* Navigation */}
      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-4 py-3 scrollbar-thin">
        <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
          <span>
            Signed in as <span className="font-medium text-foreground">{ROLE_LABELS[role] ?? role}</span>
          </span>
        </p>
        {groups.map((group, gi) => (
          <div key={group.label ?? `group-${gi}`} className={cn(gi > 0 && 'mt-4')}>
            {group.label && (
              <p className="section-label mb-1 px-2.5" id={`nav-group-${gi}`}>
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5" aria-labelledby={group.label ? `nav-group-${gi}` : undefined}>
              {group.items.map((item) => {
                const isActive = item.href === current
                const Icon = item.icon
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        isActive ? 'nav-item-active' : 'nav-item-inactive',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.tag && (
                        <span className="rounded border border-border bg-card px-1 text-2xs font-medium leading-4 text-muted-foreground">
                          {item.tag}
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 border-t border-border px-4 py-3">
        <p className="text-2xs leading-4 text-muted-foreground">
          Academic prototype · synthetic data only.
          <br />
          Not for clinical use.
        </p>
      </div>
    </div>
  )
}

export function Sidebar({ role }: SidebarProps) {
  const { isOpen, close } = useMobileNav()
  const pathname = usePathname()

  // Close the drawer whenever the route changes (covers back/forward and command-menu navigation).
  useEffect(() => {
    close()
  }, [pathname, close])

  return (
    <>
      {/* Desktop: persistent rail */}
      <aside className="hidden h-full w-[var(--sidebar-width)] shrink-0 border-r border-border bg-card lg:block">
        <NavContent role={role} />
      </aside>

      {/* Tablet and mobile: modal drawer (focus-trapped, Esc to close) */}
      <DialogPrimitive.Root open={isOpen} onOpenChange={(o) => !o && close()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 data-[state=open]:animate-fade-in-fast dark:bg-black/60 lg:hidden" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 w-[min(20rem,86vw)] border-r border-border bg-card shadow-lg focus:outline-none data-[state=open]:animate-slide-in-left data-[state=closed]:animate-slide-out-left lg:hidden"
          >
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <NavContent role={role} onNavigate={close} />
            <DialogPrimitive.Close
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}
