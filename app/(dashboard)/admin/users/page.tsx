import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import type { Metadata } from 'next'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { DirectoryList } from '@/components/shared/DirectoryList'
import { Badge } from '@/components/ui/badge'
import { Lock, UserRound } from 'lucide-react'
import { formatDate, getInitials, ROLE_LABELS, type Role } from '@/lib/utils'

export const metadata: Metadata = { title: 'User Management' }

export default async function AdminUsersPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  const { data: users } = await supabase
    .from('users_profile')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header title="Users" />

      <DashboardShell>
        <PageHeader
          title="Users"
          description="Every account and the role it holds. Roles decide which pages and data each person can reach. This view is read-only."
        >
          <Badge variant="neutral">
            <Lock aria-hidden />
            Admin only
          </Badge>
        </PageHeader>

        <DirectoryList
          noun={{ singular: 'user', plural: 'users' }}
          searchPlaceholder="Search by name or email"
          icon={<UserRound />}
          filter={{
            label: 'Role',
            options: Array.from(new Set((users ?? []).map((u) => u.role as string))).map((r) => ({
              value: r,
              label: ROLE_LABELS[r as Role] ?? r,
            })),
          }}
          empty={{ title: 'No users found' }}
          items={(users ?? []).map((u) => ({
            id: u.id,
            title: u.full_name,
            initials: getInitials(u.full_name),
            filterValue: u.role,
            badges: [{ label: ROLE_LABELS[u.role as Role] ?? u.role, variant: u.role === 'admin' ? 'secondary' : 'outline' }],
            meta: [u.email],
            trailing: `Joined ${formatDate(u.created_at)}`,
          }))}
        />
      </DashboardShell>
    </>
  )
}
