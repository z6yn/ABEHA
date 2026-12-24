/**
 * GET /api/emergency/break-glass/requests — the caller's break-glass v1 requests and emergency workflow audit rows,
 * read with the caller's own session (RLS: own rows; administrators see all), plus whether real emergency access is
 * enabled in this deployment.
 */
import { NextResponse } from 'next/server'
import { getMyPermission, listAudit, listMyRequests } from '@/services/emergency/break-glass'
import { isEmergencyWorkflowEnabled } from '@/services/emergency/emergency-service'
import { failFrom, guard, noStore } from '../shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const g = await guard(request)
  if (!g.ok) return g.response
  try {
    const [requests, audit, permission] = await Promise.all([listMyRequests(g.userClient), listAudit(g.userClient), getMyPermission(g.userId)])
    return NextResponse.json({ production_emergency_access: isEmergencyWorkflowEnabled() ? 'enabled' : 'disabled',
      permission, requests, audit }, { headers: noStore })
  } catch (error) {
    return failFrom(error)
  }
}
