import { redirect } from 'next/navigation'
import { requireRole } from '@/services/auth/session'

export const dynamic = 'force-dynamic'

// Phase 7K: the emergency request workflow moved to /emergency/dashboard.
export default async function BreakGlassPage() {
  await requireRole(['emergency_personnel', 'admin'])
  redirect('/emergency/dashboard')
}
