'use client'

import { useEffect, useState } from 'react'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { CaseAction, CaseView, ResultSource, RiskCategory } from '@/lib/emergency-workflow'

export async function postJson<T>(path: string, body: unknown = {}): Promise<T> {
  const response = await fetch(`/api/emergency/workflow${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error?.message ?? 'The request could not be completed. Try again.')
  return data as T
}
export const caseAction = async (id: string, action: CaseAction) =>
  (await postJson<{ case: CaseView }>(`/cases/${encodeURIComponent(id)}`, action)).case

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')

const CATEGORY_BADGE: Record<RiskCategory, BadgeProps['variant']> = { critical: 'critical', high: 'emergency', moderate: 'warning', low: 'success' }
export function CategoryBadge({ category }: { category: RiskCategory }) {
  return <Badge variant={CATEGORY_BADGE[category]} className="capitalize">{category}</Badge>
}
export function SourceBadge({ source }: { source: ResultSource }) {
  return source === 'live_model'
    ? <Badge variant="success">Live AI service</Badge>
    : <Badge variant="warning">AI offline: demo calculation, not a prediction</Badge>
}
export function SimulatedBadge({ children = 'Simulated', className }: { children?: React.ReactNode; className?: string }) {
  return <Badge variant="warning" className={cn('border-dashed', className)}>{children}</Badge>
}

/** Milliseconds left, updated each second. Null until mounted, so server and client markup agree. */
export function useRemaining(until: string | null): number | null {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!until) { setLeft(null); return }
    const tick = () => setLeft(Math.max(0, Date.parse(until) - Date.now()))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [until])
  return left
}
export const clock = (ms: number | null) =>
  ms === null ? '--:--' : `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
