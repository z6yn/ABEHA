/**
 * POST /api/emergency/break-glass/identify {"simulated_abha":"xx-xxxx-xxxx-xxxx"}
 * Exact simulated-ABHA lookup only. Exactly one match → server-validated patient reference + masked name. The
 * reference is re-validated on every later step (OTP allow-list, request re-resolution, receipt binding).
 * No match or more than one match → human resolution required; nothing is auto-selected.
 * AI similarity ranking is never used to identify a patient for emergency access.
 */
import { NextResponse } from 'next/server'
import { identifySchema } from '@/lib/break-glass'
import { identifyPatient } from '@/services/emergency/break-glass'
import { fail, failFrom, guard, noStore, readJson } from '../shared'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const g = await guard(request, { mutating: true })
  if (!g.ok) return g.response
  const parsed = identifySchema.safeParse(await readJson(request))
  if (!parsed.success) return fail(400, 'INVALID_INPUT', 'Enter a simulated ABHA number')
  try {
    const result = await identifyPatient(parsed.data.simulated_abha)
    if (result.status === 'not_found') return fail(404, 'NOT_FOUND', 'No patient matches this simulated ABHA number')
    if (result.status === 'ambiguous') return fail(409, 'HUMAN_RESOLUTION_REQUIRED', 'More than one record matches; resolve identity manually')
    return NextResponse.json({ status: 'identified', patient_ref: result.patient_id, display: result.display, basis: result.basis,
      note: 'Exact identifier match. Similarity scores are never treated as verified identity.' }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
