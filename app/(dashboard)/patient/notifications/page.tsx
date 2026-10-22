import { requireRole } from '@/services/auth/session'
import { createClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Bell } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Notifications | ABEHA' }

export default async function PatientNotificationsPage() {
  const profile = await requireRole(['patient', 'admin'])
  const supabase = await createClient()

  const { data: notifications } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', profile.user_id)
    .order('created_at', { ascending: false })

  return (
    <>
      <Header
        title="Notifications Center"
        subtitle="Alerts for consent requests, emergency overrides, and medical record uploads"
      />

      <DashboardShell>
        <PageHeader
          title="Recent Alerts &amp; Activities"
          description="Important updates regarding clinical data access requests and system security notices."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">System Notifications</CardTitle>
            <CardDescription>Chronological inbox of consent queries and account actions</CardDescription>
          </CardHeader>
          <CardContent>
            {(!notifications || notifications.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Bell className="h-10 w-10 text-muted-foreground mb-2" />
                <h4 className="text-sm font-medium text-foreground">No unread notifications</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  You are all caught up! You will be notified whenever a doctor requests access to your records.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3 flex items-start gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 shrink-0 mt-0.5">
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{n.title}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {n.type}
                        </Badge>
                        {!n.is_read && (
                          <span className="h-2 w-2 rounded-full bg-brand-500" />
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>
                      <span className="text-[11px] text-muted-foreground font-mono mt-1 block">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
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
