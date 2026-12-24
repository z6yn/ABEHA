import {
  Activity,
  Bell,
  Building2,
  ClipboardCheck,
  FileText,
  History,
  LayoutDashboard,
  ListOrdered,
  PhoneCall,
  ScanSearch,
  ScrollText,
  Shield,
  ShieldAlert,
  Siren,
  UserRound,
  Users,
  KeyRound,
  HeartPulse,
  FileClock,
} from 'lucide-react'
import type { UserRole } from '@/lib/types/database'

export interface NavItem {
  href: string
  label: string
  icon: React.ElementType
  /** Short neutral state tag, e.g. "Disabled" or "Synthetic". Never a counter. */
  tag?: string
  /** Extra words the command menu should match on. */
  keywords?: string
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

/**
 * Role navigation. Destinations mirror the routes each role is permitted to open in
 * middleware.ts — grouping and labels are presentation only.
 */
export const NAV_GROUPS: Record<UserRole, NavGroup[]> = {
  patient: [
    { items: [{ href: '/patient', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview' }] },
    {
      label: 'My health',
      items: [
        { href: '/patient/profile', label: 'Health Profile', icon: HeartPulse, keywords: 'allergies blood contact' },
        { href: '/patient/records', label: 'Medical Records', icon: FileText, keywords: 'documents upload files' },
      ],
    },
    {
      label: 'Access & privacy',
      items: [
        { href: '/patient/consent', label: 'Consent Management', icon: Shield, keywords: 'approve reject revoke requests' },
        { href: '/patient/emergency', label: 'Emergency Access', icon: Siren, tag: 'Off', keywords: 'break glass contacts' },
        { href: '/patient/audit', label: 'Audit & Activity', icon: Activity, keywords: 'access log history' },
      ],
    },
    { label: 'Updates', items: [{ href: '/patient/notifications', label: 'Notifications', icon: Bell }] },
  ],
  doctor: [
    { items: [{ href: '/doctor', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview' }] },
    {
      label: 'Emergency workflow',
      items: [
        { href: '/doctor/queue', label: 'Emergency Queue', icon: ListOrdered, keywords: 'priority triage arrivals' },
        { href: '/emergency/identify', label: 'Patient Identification', icon: ScanSearch, keywords: 'identity match ai risk' },
        { href: '/doctor/history', label: 'History Highlights', icon: History, keywords: 'summary conditions allergies' },
        { href: '/doctor/emergency-verification', label: 'Contact Verification', icon: PhoneCall, keywords: 'emergency contact code otp' },
      ],
    },
    {
      label: 'Records & consent',
      items: [
        { href: '/doctor/records', label: 'Medical Records', icon: FileText, keywords: 'consented documents' },
        { href: '/doctor/patients', label: 'My Patients', icon: Users, keywords: 'directory' },
        { href: '/doctor/consent', label: 'Consent Requests', icon: Shield, keywords: 'request access' },
      ],
    },
    { label: 'Oversight', items: [{ href: '/doctor/audit', label: 'Clinical Audit', icon: Activity, keywords: 'access log' }] },
  ],
  hospital_staff: [
    { items: [{ href: '/staff', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview' }] },
    {
      label: 'Facility',
      items: [
        { href: '/staff/hospital', label: 'Hospital Profile', icon: Building2 },
        { href: '/staff/patients', label: 'Patients', icon: Users, keywords: 'directory' },
        { href: '/staff/records', label: 'Records', icon: FileText, keywords: 'metadata documents' },
      ],
    },
    {
      label: 'Emergency',
      items: [
        { href: '/staff/emergency-reviews', label: 'Emergency Reviews', icon: ClipboardCheck, keywords: 'break glass review' },
        { href: '/emergency/identify', label: 'AI Decision Support', icon: ScanSearch, tag: 'Demo', keywords: 'identity risk' },
      ],
    },
  ],
  emergency_personnel: [
    {
      items: [
        { href: '/emergency', label: 'Command Centre', icon: Siren, keywords: 'home overview hub queue priority' },
        { href: '/emergency/case', label: 'New Emergency Case', icon: ScanSearch, keywords: 'identify patient workflow match' },
      ],
    },
    {
      label: 'Real access system',
      items: [
        { href: '/emergency/dashboard', label: 'Access Requests', icon: LayoutDashboard, tag: 'Off', keywords: 'break glass request' },
        { href: '/emergency/access', label: 'Access Sessions', icon: KeyRound, tag: 'Off', keywords: 'records session' },
        { href: '/emergency/history', label: 'Access History', icon: FileClock, keywords: 'log' },
      ],
    },
  ],
  admin: [
    { items: [{ href: '/admin', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview' }] },
    {
      label: 'Directory',
      items: [
        { href: '/admin/users', label: 'Users', icon: UserRound, keywords: 'roles accounts' },
        { href: '/admin/hospitals', label: 'Hospitals', icon: Building2, keywords: 'facilities' },
        { href: '/admin/emergency-personnel', label: 'Emergency Personnel', icon: ShieldAlert, keywords: 'permissions' },
      ],
    },
    {
      label: 'Oversight',
      items: [
        { href: '/admin/emergency-reviews', label: 'Emergency Reviews', icon: ClipboardCheck, keywords: 'break glass review' },
        { href: '/admin/audit', label: 'Audit Trail', icon: ScrollText, keywords: 'access log outbox ledger' },
      ],
    },
    {
      label: 'Tools',
      items: [
        { href: '/emergency', label: 'Command Centre', icon: Siren, tag: 'Demo', keywords: 'emergency queue workflow' },
        { href: '/emergency/identify', label: 'AI Decision Support', icon: ScanSearch, tag: 'Demo', keywords: 'identity risk' },
      ],
    },
  ],
}

export const ROLE_HOME: Record<UserRole, string> = {
  patient: '/patient',
  doctor: '/doctor',
  hospital_staff: '/staff',
  emergency_personnel: '/emergency',
  admin: '/admin',
}

export function flattenNav(role: UserRole): NavItem[] {
  return (NAV_GROUPS[role] ?? []).flatMap((g) => g.items)
}

/** The nav item that best matches the current path (longest matching href wins). */
export function activeHref(role: UserRole, pathname: string): string | null {
  let best: string | null = null
  for (const item of flattenNav(role)) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.length) best = item.href
    }
  }
  return best
}
