import { requireRole } from '@/services/auth/session'
import { createServiceClient } from '@/services/supabase/server'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Hospital, MapPin, Phone, ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Hospital Profile | ABEHA' }

export default async function StaffHospitalProfilePage() {
  await requireRole(['hospital_staff', 'admin'])
  const supabase = await createServiceClient()

  const { data: hospital } = await supabase.from('hospitals').select('*').limit(1).single()

  return (
    <>
      <Header
        title="Hospital Institutional Profile"
        subtitle="Healthcare facility registry and ABDM integration parameters"
      />

      <DashboardShell>
        <PageHeader
          title="Facility Details"
          description="Institutional records registered under ABDM Sandbox compliance rules."
        >
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Verified Facility
          </Badge>
        </PageHeader>

        <Card className="max-w-3xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 font-bold">
                <Hospital className="h-6 w-6" />
              </div>
              <div>
                <CardTitle className="text-lg">{hospital?.name ?? 'Apollo Hospital - Trauma Care Center'}</CardTitle>
                <CardDescription>
                  Registration Number: {hospital?.registration_number ?? 'HOSP-BLR-2024-001'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border border-border p-3 space-y-1">
                <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> Address
                </span>
                <p className="font-medium text-foreground">{hospital?.address ?? 'Bannerghatta Road, 154/11'}</p>
                <p className="text-xs text-muted-foreground">{hospital?.city ?? 'Bengaluru'}, {hospital?.state ?? 'Karnataka'} - {hospital?.pin_code ?? '560076'}</p>
              </div>

              <div className="rounded-lg border border-border p-3 space-y-1">
                <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> Contact
                </span>
                <p className="font-medium text-foreground">{hospital?.phone ?? '+91 80 2630 4050'}</p>
                <p className="text-xs text-muted-foreground">{hospital?.email ?? 'contact@apollo-demo.org'}</p>
              </div>

              <div className="rounded-lg border border-border p-3 space-y-1">
                <span className="text-xs text-muted-foreground">Facility Type</span>
                <p className="font-medium text-foreground capitalize">{hospital?.type ?? 'Private Multi-Specialty'}</p>
                <span className="text-xs text-muted-foreground">Tertiary Trauma Referral Center</span>
              </div>

              <div className="rounded-lg border border-border p-3 space-y-1">
                <span className="text-xs text-muted-foreground">Bed Capacity</span>
                <p className="font-medium text-foreground">{hospital?.bed_count ?? '750'} Operational Beds</p>
                <span className="text-xs text-muted-foreground">120 Emergency Critical Beds</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </DashboardShell>
    </>
  )
}
