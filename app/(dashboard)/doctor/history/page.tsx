import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { HistoryHighlightsPanel } from '@/components/emergency/HistoryHighlightsPanel'

export const metadata: Metadata = { title: 'Medical-History Highlights' }
export const dynamic = 'force-dynamic'

export default async function HistoryHighlightsPage() {
  await requireRole(['doctor', 'admin'])
  return (
    <>
      <Header title="History Highlights" />
      <DashboardShell>
        <PageHeader
          title="Medical-history highlights"
          description="A source-linked summary of what past synthetic records document. Every finding quotes its source and still needs your verification."
        />
        <HistoryHighlightsPanel />
      </DashboardShell>
    </>
  )
}
