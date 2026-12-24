import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Bell } from 'lucide-react'
import { cn, formatDateTime, humanize } from '@/lib/utils'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Notifications' }

export default async function PatientNotificationsPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: notifications } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', profile.user_id)
    .order('created_at', { ascending: false })

  const unread = notifications?.filter((n) => !n.is_read).length ?? 0

  return (
    <>
      <Header title="Notifications" />

      <DashboardShell width="narrow">
        <PageHeader
          title="Notifications"
          description="In-app updates about consent requests and activity on your account. No SMS or email is sent."
        >
          {unread > 0 && <Badge variant="secondary">{unread} unread</Badge>}
        </PageHeader>

        {!notifications || notifications.length === 0 ? (
          <EmptyState
            icon={<Bell />}
            title="No notifications"
            description="You will see an update here when a doctor requests access to one of your records."
          />
        ) : (
          <ul className="card-base divide-y divide-border overflow-hidden" aria-label="Notifications">
            {notifications.map((n) => (
              <li key={n.id} className={cn('flex items-start gap-3 p-4', !n.is_read && 'bg-brand-50/50')}>
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md',
                    n.is_read ? 'bg-muted text-muted-foreground' : 'bg-brand-100 text-brand-700'
                  )}
                >
                  <Bell className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={cn('text-sm text-foreground', n.is_read ? 'font-medium' : 'font-semibold')}>
                      {n.title}
                    </span>
                    <Badge variant="outline">{humanize(n.type)}</Badge>
                    {!n.is_read && (
                      <span className="inline-flex items-center gap-1 text-2xs font-medium text-brand-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
                        Unread
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{n.body}</p>
                  <time className="mt-1 block text-xs tabular text-muted-foreground">
                    {formatDateTime(n.created_at)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashboardShell>
    </>
  )
}
