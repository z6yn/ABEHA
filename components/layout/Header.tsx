'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Bell, ChevronRight, LogOut, Menu, Search, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ROLE_LABELS, getInitials } from '@/lib/utils'
import { createClient } from '@/services/supabase/client'
import { useMobileNav, useShell } from './MobileNavContext'
import { ROLE_HOME } from './nav-config'

interface HeaderProps {
  /** Current page name — shown as the last breadcrumb. The page's <h1> lives in PageHeader. */
  title: string
  /** @deprecated Page descriptions are rendered by PageHeader inside the content area. */
  subtitle?: string
  actions?: React.ReactNode
  /** Optional intermediate crumbs between the role home and this page. */
  breadcrumb?: { label: string; href: string }[]
  /** @deprecated The bell is role-aware and reads the signed-in user's own inbox. */
  notificationHref?: string
  /** @deprecated See notificationHref. */
  hasNotifications?: boolean
}

/**
 * Application top bar: navigation toggle (tablet/mobile), breadcrumb, page-level actions,
 * quick navigation, theme, notifications (roles with an inbox only) and the account menu.
 */
export function Header({ title, actions, breadcrumb }: HeaderProps) {
  const { toggle } = useMobileNav()
  const { user, setCommandOpen } = useShell()
  const router = useRouter()

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const home = user ? ROLE_HOME[user.role] : null
  const roleLabel = user ? ROLE_LABELS[user.role] : null
  const unread = user?.unreadNotifications ?? null

  return (
    <header className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-1 shrink-0 text-muted-foreground lg:hidden"
          onClick={toggle}
          aria-label="Open navigation"
        >
          <Menu className="!size-5" />
        </Button>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1 text-[13px]">
            {home && roleLabel && (
              <li className="hidden shrink-0 items-center gap-1 sm:flex">
                <Link
                  href={home}
                  className="rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {roleLabel}
                </Link>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
              </li>
            )}
            {breadcrumb?.map((crumb) => (
              <li key={crumb.href} className="hidden shrink-0 items-center gap-1 md:flex">
                <Link
                  href={crumb.href}
                  className="rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {crumb.label}
                </Link>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
              </li>
            ))}
            <li aria-current="page" className="truncate font-medium text-foreground">
              {title}
            </li>
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {actions && <div className="mr-1 hidden items-center gap-2 md:flex">{actions}</div>}

        {user && (
          <>
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden h-9 items-center gap-2 rounded-md border border-input bg-card pl-2.5 pr-1.5 text-[13px] text-muted-foreground shadow-xs transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:flex"
              aria-label="Go to page (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" aria-hidden />
              Go to…
              <kbd className="ml-3 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-2xs">Ctrl K</kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground xl:hidden"
              onClick={() => setCommandOpen(true)}
              aria-label="Go to page"
            >
              <Search />
            </Button>
          </>
        )}

        <ThemeToggle className="text-muted-foreground" />

        {unread !== null && (
          <Button variant="ghost" size="icon" className="relative text-muted-foreground" asChild>
            <Link
              href="/patient/notifications"
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell />
              {unread > 0 && (
                <span
                  aria-hidden
                  className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-semibold leading-none text-primary-foreground ring-2 ring-card"
                >
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>
          </Button>
        )}

        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="ml-0.5 flex h-9 items-center gap-2 rounded-md pl-1 pr-1 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pr-2 [@media(pointer:coarse)]:min-h-10"
              aria-label={`Account menu for ${user.fullName}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-2xs font-semibold text-brand-700">
                {getInitials(user.fullName)}
              </span>
              <span className="hidden max-w-[10rem] truncate text-[13px] font-medium text-foreground sm:block">
                {user.fullName}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="px-2.5 py-2">
                <p className="truncate text-sm font-medium text-foreground">{user.fullName}</p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                <p className="mt-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-muted-foreground">
                  {ROLE_LABELS[user.role]}
                </p>
              </div>
              <DropdownMenuSeparator />
              {user.role === 'patient' && (
                <DropdownMenuItem asChild>
                  <Link href="/patient/profile">
                    <UserRound aria-hidden />
                    Health profile
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={handleLogout}>
                <LogOut aria-hidden />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  )
}
