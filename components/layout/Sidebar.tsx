'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  User,
  FileText,
  Hospital,
  Shield,
  AlertCircle,
  LayoutDashboard,
  LogOut,
  Settings,
  Bell,
  ChevronRight,
  Activity,
  HelpCircle,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/lib/types/database'
import { ROLE_LABELS } from '@/lib/utils'
import { createClient } from '@/services/supabase/client'
import { useMobileNav } from './MobileNavContext'
import { ThemeToggle } from '@/components/ui/theme-toggle'

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
  badge?: string
  badgeVariant?: 'default' | 'emergency' | 'preview'
}

const NAV_ITEMS: Record<UserRole, NavItem[]> = {
  patient: [
    { href: '/patient', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/patient/profile', label: 'My Health Profile', icon: User },
    { href: '/patient/records', label: 'Medical Records', icon: FileText },
    { href: '/patient/consent', label: 'Consent Management', icon: Shield },
    { href: '/patient/emergency', label: 'Emergency Access', icon: AlertCircle, badge: 'PREVIEW', badgeVariant: 'emergency' },
    { href: '/patient/audit', label: 'Audit & Activity', icon: Activity },
    { href: '/patient/notifications', label: 'Notifications', icon: Bell },
  ],
  doctor: [
    { href: '/doctor', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/doctor/patients', label: 'My Patients', icon: User },
    { href: '/doctor/records', label: 'Records', icon: FileText },
    { href: '/doctor/consent', label: 'Consent Requests', icon: Shield },
    { href: '/doctor/audit', label: 'Clinical Audit', icon: Activity },
  ],
  hospital_staff: [
    { href: '/staff', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/staff/hospital', label: 'Hospital Profile', icon: Hospital },
    { href: '/staff/patients', label: 'Patients', icon: User },
    { href: '/staff/records', label: 'Records', icon: FileText },
  ],
  emergency_personnel: [
    { href: '/emergency', label: 'Emergency Hub', icon: AlertCircle, badge: 'LIVE', badgeVariant: 'emergency' },
    { href: '/emergency/identify', label: 'Identify Patient', icon: User },
    { href: '/emergency/access', label: 'Emergency Access', icon: Shield },
    { href: '/emergency/history', label: 'Access History', icon: FileText },
  ],
  admin: [
    { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/admin/users', label: 'Users', icon: User },
    { href: '/admin/hospitals', label: 'Hospitals', icon: Hospital },
    { href: '/admin/audit', label: 'Audit Trail', icon: Activity },
  ],
}

const roleStyles: Record<UserRole, { pill: string; dot: string; label: string }> = {
  patient: { pill: 'bg-brand-50 text-brand-700 border border-brand-200 dark:bg-brand-900/30 dark:text-brand-300 dark:border-brand-800', dot: 'bg-brand-500', label: 'Patient' },
  doctor: { pill: 'bg-success-50 text-success-600 border border-success-500/30 dark:bg-success-900/30 dark:text-success-300 dark:border-success-800', dot: 'bg-success-500', label: 'Doctor' },
  hospital_staff: { pill: 'bg-medical-50 text-medical-700 border border-medical-400/30 dark:bg-medical-900/30 dark:text-medical-300 dark:border-medical-800', dot: 'bg-medical-500', label: 'Hospital Staff' },
  emergency_personnel: { pill: 'bg-emergency-50 text-emergency-600 border border-emergency-400/40 dark:bg-emergency-900/30 dark:text-emergency-300 dark:border-emergency-800', dot: 'bg-emergency-500', label: 'Emergency' },
  admin: { pill: 'bg-muted text-muted-foreground border border-border', dot: 'bg-foreground', label: 'Administrator' },
}

interface SidebarProps {
  role: UserRole
  fullName: string
  email: string
}

export function Sidebar({ role, fullName, email }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { isOpen, close } = useMobileNav()
  const navItems = NAV_ITEMS[role] ?? []
  const rs = roleStyles[role] ?? roleStyles.patient

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n.charAt(0).toUpperCase())
    .join('') || 'U'

  const NavContent = () => (
    <div className="flex h-full flex-col">
      {/* ── Brand mark ──────────────────────────────── */}
      <div className="flex items-center justify-between border-b border-border px-4 py-[15px]">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary shadow-brand transition-transform group-hover:scale-105">
            {/* Health cross + security shield stylized SVG */}
            <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="none">
              <path
                d="M10 2L3 5v5c0 5 3.5 8 7 9 3.5-1 7-4 7-9V5l-7-3z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
                fill="none"
                opacity="0.4"
              />
              <rect x="8.5" y="6" width="3" height="8" rx="1" fill="currentColor" />
              <rect x="6" y="8.5" width="8" height="3" rx="1" fill="currentColor" />
            </svg>
            {role === 'emergency_personnel' && (
              <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emergency-400 opacity-75" />
                <span className="relative h-2 w-2 rounded-full bg-emergency-500" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-bold tracking-tight text-foreground">ABEHA</p>
              <span className="rounded bg-primary/10 px-1 py-0.2 text-[9px] font-semibold text-primary">
                PROTOTYPE
              </span>
            </div>
            <p className="truncate text-[10px] font-medium text-muted-foreground">
              Emergency Healthcare Access
            </p>
          </div>
        </Link>
        {/* Mobile close button */}
        <button
          onClick={close}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted md:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* ── Role badge ───────────────────────────────── */}
      <div className="px-3 py-3">
        <div className={cn('flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium', rs.pill)}>
          <span className={cn('h-1.5 w-1.5 rounded-full', rs.dot)} />
          <span>{ROLE_LABELS[role] ?? role}</span>
        </div>
      </div>

      {/* ── Navigation ───────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto px-2 pb-2 scrollbar-thin">
        <p className="section-label mb-1.5 px-3">Navigation</p>
        <ul className="space-y-0.5">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== `/${role}` && pathname.startsWith(item.href))
            const Icon = item.icon

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={close}
                  className={cn(
                    'nav-item group',
                    isActive ? 'nav-item-active' : 'nav-item-inactive'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                      isActive ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                    )}
                  />
                  <span className="flex-1 truncate">{item.label}</span>

                  {item.badge && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                        item.badgeVariant === 'emergency'
                          ? 'bg-emergency-500 text-white animate-pulse-emergency'
                          : 'bg-primary/20 text-primary'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}

                  {isActive && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* ── Bottom: Help & Theme ──────────────────────── */}
      <div className="border-t border-border px-3 py-2">
        <div className="flex items-center justify-between px-2 py-1">
          <Link
            href="/help"
            onClick={close}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Help & Docs</span>
          </Link>
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-muted-foreground">Theme:</span>
            <ThemeToggle className="h-7 w-7" />
          </div>
        </div>
      </div>

      {/* ── User section ─────────────────────────────── */}
      <div className="border-t border-border p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary ring-2 ring-primary/20">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{fullName}</p>
            <p className="truncate text-[10px] text-muted-foreground">{email}</p>
          </div>
        </div>

        <div className="flex gap-1">
          <Link
            href="/patient/profile"
            onClick={close}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </Link>
          <button
            onClick={handleLogout}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop static sidebar */}
      <aside className="hidden h-full w-[var(--sidebar-width,240px)] shrink-0 flex-col border-r border-border bg-card md:flex">
        <NavContent />
      </aside>

      {/* Mobile drawer backdrop and panel */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" aria-modal="true" role="dialog">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={close}
          />
          <div className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-card shadow-xl animate-slide-in-left">
            <NavContent />
          </div>
        </div>
      )}
    </>
  )
}
