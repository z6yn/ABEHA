import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { FileText, Lock } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Hospital Records | ABEHA' }

export default async function StaffRecordsPage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: records } = await supabase
    .from('medical_records')
    .select('*, patients(full_name)')
    .order('created_at', { ascending: false })
    .limit(25)

  return (
    <>
      <Header
        title="Departmental Record Management"
        subtitle="Repository of encrypted clinical files pinned to IPFS"
      />

      <DashboardShell>
        <PageHeader
          title="Institutional Records Archive"
          description="Decentralized diagnostic files and laboratory investigations."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hospital Health Records</CardTitle>
            <CardDescription>Records with IPFS storage CIDs</CardDescription>
          </CardHeader>
          <CardContent>
            {(!records || records.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No clinical records found.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {records.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-medical-500/10 text-medical-600 shrink-0">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{r.title}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {r.record_type.replace('_', ' ')}
                          </Badge>
                          {r.ipfs_cid && (
                            <Badge variant="secondary" className="text-[10px] font-mono gap-1">
                              <Lock className="h-2.5 w-2.5" /> IPFS
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Patient: {r.patients?.full_name ?? 'Confidential'} · Date: {r.record_date}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {r.ipfs_cid ? `${r.ipfs_cid.slice(0, 10)}...` : 'Encrypted'}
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
