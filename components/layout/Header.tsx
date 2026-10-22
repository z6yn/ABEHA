'use client'

import { Bell, Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useMobileNav } from './MobileNavContext'

interface HeaderProps {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  /** Optional breadcrumb segment, e.g. "Patient / Medical Records" */
  breadcrumb?: { label: string; href: string }[]
  notificationHref?: string
  hasNotifications?: boolean
}

export function Header({
  title,
  subtitle,
  actions,
  breadcrumb,
  notificationHref = '/patient/notifications',
  hasNotifications = true,
}: HeaderProps) {
  const { toggle } = useMobileNav()

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card/80 px-4 md:px-6 backdrop-blur-sm">
      <div className="flex items-center gap-3 min-w-0">
        {/* Mobile Hamburger Menu Toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 md:hidden text-muted-foreground hover:text-foreground"
          onClick={toggle}
          aria-label="Open sidebar menu"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <div className="min-w-0">
          {breadcrumb && breadcrumb.length > 0 && (
            <nav
              aria-label="Breadcrumb"
              className="mb-0.5 flex items-center gap-1 text-[10px] text-muted-foreground"
            >
              {breadcrumb.map((crumb, i) => (
                <span key={crumb.href} className="flex items-center gap-1">
                  {i > 0 && <span className="opacity-40">/</span>}
                  <Link
                    href={crumb.href}
                    className="hover:text-foreground transition-colors"
                  >
                    {crumb.label}
                  </Link>
                </span>
              ))}
              <span className="opacity-40">/</span>
              <span className="font-medium text-foreground/80">{title}</span>
            </nav>
          )}
          <h1
            className={cn(
              'font-semibold tracking-tight text-foreground truncate',
              breadcrumb ? 'text-sm' : 'text-base'
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground leading-tight mt-0.5 truncate hidden sm:block">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actions}
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8"
          asChild
        >
          <Link href={notificationHref} aria-label="Notifications">
            <Bell className="h-4 w-4" />
            {hasNotifications && (
              <span className="absolute right-1.5 top-1.5 flex h-2 w-2 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emergency-400 opacity-60" />
                <span className="relative h-1.5 w-1.5 rounded-full bg-emergency-500" />
              </span>
            )}
          </Link>
        </Button>
      </div>
    </header>
  )
}
