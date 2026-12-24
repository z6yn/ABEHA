/**
 * /api/emergency/reviews — role-neutral path for the post-emergency review API (Phase 7L), used by both the admin and
 * the hospital-staff review pages. Same handlers as /api/admin/emergency-reviews: the database decides eligibility via
 * auth.uid() (admin, or hospital staff of the request hospital; never the requester). No permission is broadened here.
 */
export { GET, POST } from '@/app/api/admin/emergency-reviews/route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
