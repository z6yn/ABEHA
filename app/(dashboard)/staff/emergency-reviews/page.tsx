import type { Metadata } from 'next'
import { requireRole } from '@/services/auth/session'
import { Header } from '@/components/layout/Header'
import { DashboardShell, PageHeader } from '@/components/layout/DashboardShell'
import { EmergencyReviewBoard } from '@/components/emergency/EmergencyReviewBoard'

export const metadata: Metadata = { title: 'Emergency Reviews' }
export const dynamic = 'force-dynamic'

// Hospital staff post-emergency review (Phase 7L). The page only renders the board; the database decides scope via
// auth.uid(): staff see and review ONLY emergency events of their own hospital, never their own requests, and reviews
// are append-only. No permission is broadened for this page.
export default async function StaffEmergencyReviewsPage() {
  await requireRole(['hospital_staff', 'admin'])
  return (
    <>
      <Header title="Emergency Reviews" />
      <DashboardShell>
        <PageHeader
          title="Post-emergency review"
          description="Completed and denied emergency requests at your own hospital. You cannot review a request you made yourself. Reviews are append-only and the audit timeline cannot be edited."
        />
        <EmergencyReviewBoard />
      </DashboardShell>
    </>
  )
}
