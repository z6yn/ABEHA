import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Hospital, MapPin } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Registered Hospitals | ABEHA' }

export default async function AdminHospitalsPage() {
  await requireRole(['admin'])
  const supabase = await createServiceClient()

  const { data: hospitals } = await supabase
    .from('hospitals')
    .select('*')
    .order('name', { ascending: true })

  return (
    <>
      <Header
        title="Hospital Facilities Registry"
        subtitle="Healthcare institutions connected to the ABDM-inspired federation"
      />

      <DashboardShell>
        <PageHeader
          title="Connected Hospitals"
          description="Participating health facilities participating in decentralized patient data exchange."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Institutional Directory</CardTitle>
            <CardDescription>Total {hospitals?.length ?? 0} hospitals registered</CardDescription>
          </CardHeader>
          <CardContent>
            {(!hospitals || hospitals.length === 0) ? (
              <div className="text-xs text-muted-foreground text-center py-10">
                No hospitals registered in the database.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {hospitals.map((h) => (
                  <div key={h.id} className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-medical-500/10 text-medical-600 shrink-0">
                        <Hospital className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{h.name}</span>
                          <Badge variant="outline" className="text-[10px] uppercase font-mono">
                            {h.registration_number}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px] capitalize">
                            {h.type}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {h.city}, {h.state}
                          </span>
                          <span>Beds: {h.bed_count ?? 'N/A'}</span>
                          {h.phone && <span>Phone: {h.phone}</span>}
                        </div>
                      </div>
                    </div>
                    <Badge variant={h.is_active ? 'success' : 'destructive'} className="text-[10px]">
                      {h.is_active ? 'Active' : 'Inactive'}
                    </Badge>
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
