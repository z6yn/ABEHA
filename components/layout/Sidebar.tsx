'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  User,
  FileText,
  Hospital,
  Shield,
  AlertCircle,
  LayoutDashboard,
  LogOut,
  Settings,
  ChevronRight,
  Bell,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/lib/types/database'
import { ROLE_LABELS } from '@/lib/utils'
import { createClient } from '@/services/supabase/client'
import { useRouter } from 'next/navigation'

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
  badge?: string
  badgeVariant?: 'default' | 'emergency'
}

const NAV_ITEMS: Record<UserRole, NavItem[]> = {
  patient: [
    { href: '/patient', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/patient/profile', label: 'My Profile', icon: User },
    { href: '/patient/records', label: 'Medical Records', icon: FileText },
    { href: '/patient/consent', label: 'Consent & Access', icon: Shield },
    { href: '/patient/notifications', label: 'Notifications', icon: Bell },
  ],
  doctor: [
    { href: '/doctor', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/doctor/patients', label: 'Patients', icon: User },
    { href: '/doctor/records', label: 'Records', icon: FileText },
    { href: '/doctor/consent', label: 'Consent Requests', icon: Shield },
  ],
  hospital_staff: [
    { href: '/staff', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/staff/hospital', label: 'Hospital Profile', icon: Hospital },
    { href: '/staff/patients', label: 'Patients', icon: User },
    { href: '/staff/records', label: 'Records', icon: FileText },
  ],
  emergency_personnel: [
    { href: '/emergency', label: 'Emergency Dashboard', icon: AlertCircle },
    { href: '/emergency/identify', label: 'Identify Patient', icon: User },
    { href: '/emergency/access', label: 'Emergency Access', icon: Shield },
    { href: '/emergency/history', label: 'Access History', icon: FileText },
  ],
  admin: [
    { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/admin/users', label: 'Users', icon: User },
    { href: '/admin/hospitals', label: 'Hospitals', icon: Hospital },
    { href: '/admin/audit', label: 'Audit Trail', icon: Shield },
  ],
}

interface SidebarProps {
  role: UserRole
  fullName: string
  email: string
}

export function Sidebar({ role, fullName, email }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const navItems = NAV_ITEMS[role] ?? []

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const roleColors: Record<UserRole, string> = {
    patient: 'bg-medical-500',
    doctor: 'bg-success-500',
    hospital_staff: 'bg-medical-700',
    emergency_personnel: 'bg-emergency-500',
    admin: 'bg-foreground',
  }

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-card">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary shadow-sm">
          <span className="text-sm font-bold text-white">A</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">ABEHA</p>
          <p className="truncate text-xs text-muted-foreground">Healthcare Access</p>
        </div>
      </div>

      {/* Role badge */}
      <div className="px-4 py-3">
        <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
          <div className={cn('h-2 w-2 rounded-full', roleColors[role])} />
          <span className="text-xs font-medium text-muted-foreground">
            {ROLE_LABELS[role]}
          </span>
        </div>
      </div>

      {/* Nav items */}
      <nav className="flex-1 overflow-y-auto px-2 py-2 scrollbar-thin">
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
                  className={cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {item.badge && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-xs font-semibold',
                        item.badgeVariant === 'emergency'
                          ? 'bg-emergency-500 text-white'
                          : 'bg-muted-foreground/20 text-muted-foreground'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                  {isActive && <ChevronRight className="h-3 w-3 opacity-60" />}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* User section */}
      <div className="border-t border-border p-3">
        <div className="mb-2 flex items-center gap-3 px-2 py-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {fullName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-foreground">{fullName}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <div className="flex gap-1">
          <Link
            href="/settings"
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
    </aside>
  )
}
