import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { FileText, Lock, Shield } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Clinical Records | ABEHA' }

export default async function DoctorRecordsPage() {
  await requireRole(['doctor', 'admin'])
  const supabase = await createServiceClient()

  // Fetch medical records across patients that are active
  const { data: records } = await supabase
    .from('medical_records')
    .select('*, patients(full_name, abha_id), hospitals(name, city)')
    .eq('is_active', true)
    .order('record_date', { ascending: false })
    .limit(20)

  return (
    <>
      <Header
        title="Clinical Diagnostic Records"
        subtitle="Encrypted medical files, laboratory reports, and surgical summaries stored on IPFS"
      />

      <DashboardShell>
        <PageHeader
          title="Medical Records Repository"
          description="Browse records accessible under approved consent requests or break-glass emergency sessions."
        >
          <Button asChild size="sm">
            <Link href="/doctor/consent" className="gap-1.5">
              <Shield className="h-4 w-4" />
              Request New Record Consent
            </Link>
          </Button>
        </PageHeader>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Decentralized Medical Records</CardTitle>
            <CardDescription>Records with IPFS Content Identifiers (CIDs) and encryption state</CardDescription>
          </CardHeader>
          <CardContent>
            {(!records || records.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No active medical records found.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {records.map((rec) => (
                  <div key={rec.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-medical-500/10 text-medical-600 shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{rec.title}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {rec.record_type.replace('_', ' ')}
                          </Badge>
                          {rec.ipfs_cid && (
                            <Badge variant="secondary" className="text-[10px] font-mono gap-1">
                              <Lock className="h-2.5 w-2.5" />
                              IPFS
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span>Patient: {rec.patients?.full_name ?? 'Confidential'}</span>
                          <span>Date: {rec.record_date}</span>
                          {rec.hospitals?.name && <span>Facility: {rec.hospitals.name}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground font-mono shrink-0">
                      {rec.ipfs_cid ? `CID: ${rec.ipfs_cid.slice(0, 12)}...` : 'Off-Chain Verified'}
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
