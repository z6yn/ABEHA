'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { postJson } from './shared'

export function ResetDemoButton() {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  return <Button variant="outline" size="lg" disabled={state === 'busy'} onClick={async () => {
    setState('busy')
    try { await postJson('/reset'); router.refresh(); setState('idle') } catch { setState('failed') }
  }}>{state === 'busy' ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}{state === 'failed' ? 'Reset failed, try again' : 'Reset demo'}</Button>
}
