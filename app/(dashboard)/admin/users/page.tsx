import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'User Management | ABEHA' }

export default async function AdminUsersPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  const { data: users } = await supabase
    .from('users_profile')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="User & Role Administration"
        subtitle="RBAC governance for clinical, emergency, and patient accounts"
      />

      <DashboardShell>
        <PageHeader
          title="System Accounts"
          description="Enforces strict role-based access control across all authenticated users."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Registered System Users</CardTitle>
            <CardDescription>Total {users?.length ?? 0} user profiles</CardDescription>
          </CardHeader>
          <CardContent>
            {(!users || users.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No users found.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {users.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 font-semibold text-xs">
                        {u.full_name?.charAt(0) ?? 'U'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{u.full_name}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {u.role.replace('_', ' ')}
                          </Badge>
                        </div>
                        <span className="text-xs text-muted-foreground font-mono">{u.email}</span>
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      Joined: {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
