import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmergencyReviewBoard } from '@/components/emergency/EmergencyReviewBoard'

export const metadata: Metadata = { title: 'Emergency Reviews' }
export const dynamic = 'force-dynamic'

// Admin only at the page level; the review RPCs re-check the reviewer (auth.uid()) and never allow self-review.
export default async function EmergencyReviewsPage() {
  await requireRole(['admin'])
  return (
    <>
      <Header title="Emergency Reviews" />
      <DashboardShell>
        <PageHeader
          title="Post-emergency review"
          description="Completed and denied emergency requests across hospitals, each with its immutable audit timeline. Reviews are append-only."
        />
        <EmergencyReviewBoard />
      </DashboardShell>
    </>
  )
}
