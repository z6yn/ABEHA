'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { LockKeyhole, Timer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'
import { cn } from '@/lib/utils'
import { clock, useRemaining } from './shared'

export function AccessTimer({ expiresAt }: { expiresAt: string }) {
  const left = useRemaining(expiresAt)
  const soon = left !== null && left < 5 * 60_000
  return (
    <span role="timer" aria-label="Access time remaining" className={cn('inline-flex items-center gap-1.5 text-sm font-semibold tabular', soon ? 'text-warning-700' : 'text-success-700')}>
      <Timer className="h-4 w-4" aria-hidden />{clock(left)}<span className="text-xs font-normal text-muted-foreground">left</span>
    </span>
  )
}

/**
 * Removes clinical content the moment the session expires, including on pages restored by the browser's back button,
 * and asks the server again. The server makes the actual access decision.
 */
export function AccessGate({ expiresAt, verifyHref, children }: { expiresAt: string; verifyHref: string; children: React.ReactNode }) {
  const router = useRouter()
  const left = useRemaining(expiresAt)
  const refreshed = useRef(false)
  useEffect(() => {
    if (left === 0 && !refreshed.current) { refreshed.current = true; router.refresh() }
  }, [left, router])
  useEffect(() => {
    const recheck = (e: PageTransitionEvent) => { if (e.persisted) router.refresh() }
    window.addEventListener('pageshow', recheck)
    return () => window.removeEventListener('pageshow', recheck)
  }, [router])
  if (left === 0) return <EmptyState icon={<LockKeyhole />} title="Temporary access has expired"
    description="Records are closed. Verify the emergency contact again to reopen them." action={<Button asChild><Link href={verifyHref}>Verify again</Link></Button>} />
  return <>{children}</>
}
