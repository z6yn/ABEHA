'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Check, Loader2, PhoneCall, Send, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/shared/Alert'
import { cn } from '@/lib/utils'
import { ACCESS_MINUTES, DEMO_PIN, type CaseView } from '@/lib/emergency-workflow'
import { SimulatedBadge, caseAction, clock, errorText, useRemaining } from './shared'

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function VerifyStep({ initial }: { initial: CaseView }) {
  const router = useRouter()
  const [view, setView] = useState(initial)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'send' | 'verify' | 'approve' | null>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const approving = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const recordsHref = `/emergency/case/${view.id}/records`
  const otpLeft = useRemaining(view.otp.status === 'sent' ? view.otp.expiresAt : null)
  const entering = view.otp.status === 'sent' && otpLeft !== 0
  // A verified PIN is spent once it has produced a session, so an ended session starts again from "send".
  const awaitingApproval = view.otp.status === 'verified' && view.access.status === 'none'
  const alreadyActive = view.access.status === 'active' && !done

  async function send() {
    setBusy('send'); setError(''); setCode('')
    try { approving.current = false; setView(await caseAction(view.id, { action: 'send_otp' })); setTimeout(() => input.current?.focus(), 50) }
    catch (e) { setError(errorText(e)) } finally { setBusy(null) }
  }
  async function approve() {
    if (approving.current) return
    approving.current = true
    setBusy('approve'); setError('')
    try {
      await pause(1600)
      const next = await caseAction(view.id, { action: 'simulate_approval' })
      if (!mounted.current) return
      setView(next); setDone(true); setBusy(null)
      await pause(1700)
      if (mounted.current) router.push(recordsHref)
    } catch (e) { approving.current = false; setError(errorText(e)); setBusy(null) }
  }
  async function verify(value: string) {
    if (busy || value.length !== 6) return
    setBusy('verify'); setError('')
    try {
      const next = await caseAction(view.id, { action: 'verify_otp', code: value })
      setView(next)
      if (next.otp.status === 'verified') { await approve(); return }
      setCode('')
      setError(next.otp.status === 'locked' ? 'Too many incorrect codes. Send a new notification.' : `That PIN is not correct. ${next.otp.attemptsRemaining} attempts left.`)
      input.current?.focus()
    } catch (e) { setError(errorText(e)) }
    setBusy(null)
  }
  const showApproval = busy === 'approve' || awaitingApproval || done

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section aria-label="Registered emergency contact" className="card-base p-5">
        <p className="text-[13px] text-muted-foreground">Registered emergency contact</p>
        <div className="mt-3 flex items-center gap-4">
          <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><PhoneCall className="h-5 w-5" /></span>
          <div><p className="text-lg font-semibold text-foreground">{view.contact.name}</p><p className="text-sm text-muted-foreground">{view.contact.relationship} of {view.patient.name}</p></div>
        </div>
        <dl className="mt-5 divide-y divide-border border-y border-border text-sm">
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Mobile</dt><dd className="tabular text-foreground">{view.contact.maskedMobile}</dd></div>
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Access requested</dt><dd className="text-right text-foreground">Read only, {ACCESS_MINUTES} minutes</dd></div>
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Reason</dt><dd className="max-w-[60%] text-right text-foreground">{view.complaint}</dd></div>
        </dl>
        <Alert variant="experimental" role="note" className="mt-4" title="Simulated verification" message="No SMS is sent and nobody is contacted. This opens fictional records only; real emergency access stays disabled." />
      </section>

      <section aria-label="Verification" aria-live="polite" className="card-base flex min-h-[400px] flex-col items-center justify-center p-6 text-center sm:p-10">
        {alreadyActive && !showApproval ? <>
          <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-600"><ShieldCheck className="h-7 w-7" /></span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Access is already approved</h2>
          <p className="mt-1 text-sm text-muted-foreground">The temporary session for this patient is still active.</p>
          <Button asChild size="lg" className="mt-6"><Link href={recordsHref}>Open medical records<ArrowRight aria-hidden /></Link></Button>
        </> : showApproval ? (done ? <div className="animate-scale-in">
          <span aria-hidden className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-success-100 motion-safe:animate-ping [animation-iteration-count:1]" />
            <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-success-500 text-white"><Check className="h-10 w-10" strokeWidth={3} /></span>
          </span>
          <h2 className="mt-5 text-xl font-semibold text-foreground">Temporary access approved</h2>
          <p className="mt-1 text-sm text-muted-foreground">{view.contact.name} approved {ACCESS_MINUTES} minutes of read-only access. Opening records…</p>
          <SimulatedBadge className="mt-4">Simulated approval</SimulatedBadge>
        </div> : <>
          <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-primary">{busy === 'approve' ? <Loader2 className="h-7 w-7 animate-spin" /> : <ShieldCheck className="h-7 w-7" />}</span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">PIN verified</h2>
          <p className="mt-1 text-sm text-muted-foreground">{busy === 'approve' ? `Waiting for ${view.contact.name} to approve access…` : `${view.contact.name} still needs to approve access.`}</p>
          <SimulatedBadge className="mt-4">Simulated response</SimulatedBadge>
          {busy !== 'approve' && <Button size="lg" className="mt-6" onClick={approve}>Continue to approval</Button>}
        </>) : entering ? <>
          <h2 className="text-lg font-semibold text-foreground">Enter the six-digit PIN</h2>
          <p className="mt-1 text-sm text-muted-foreground">Ask {view.contact.name} for the PIN in the notification.</p>
          <div className="relative mt-6">
            <input ref={input} value={code} disabled={!!busy} inputMode="numeric" autoComplete="off" maxLength={6} aria-label="Six-digit PIN" autoFocus
              onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) verify(v) }}
              className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0" />
            <div aria-hidden className="flex gap-2 sm:gap-3">
              {Array.from({ length: 6 }, (_, i) => <span key={i} className={cn('flex h-14 w-10 items-center justify-center rounded-lg border bg-card text-2xl font-semibold tabular text-foreground transition-colors sm:w-12',
                i === Math.min(code.length, 5) && !busy ? 'border-primary ring-2 ring-ring/30' : code[i] ? 'border-border-strong' : 'border-border')}>{code[i] ?? ''}</span>)}
            </div>
          </div>
          <p className="mt-5 inline-flex items-center gap-2 rounded-md border border-dashed border-warning-200 bg-warning-50 px-3 py-1.5 text-[13px] text-warning-700">Demo PIN <strong className="tabular tracking-widest">{DEMO_PIN}</strong></p>
          <p className="mt-4 text-[13px] text-muted-foreground">{busy === 'verify' ? 'Checking PIN…' : <>Expires in <span className="tabular">{clock(otpLeft)}</span></>}</p>
          <Button variant="link" className="mt-2" disabled={!!busy} onClick={send}>Send again</Button>
        </> : <>
          <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-primary"><Send className="h-6 w-6" /></span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">{view.access.status === 'none' ? 'Ask the emergency contact for access' : 'The previous session has closed'}</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">They receive an emergency notification with a one-time PIN, then approve temporary access to the records.</p>
          <Button size="lg" className="mt-6" onClick={send} disabled={!!busy}>{busy === 'send' ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}Send Emergency Notification &amp; OTP</Button>
          <SimulatedBadge className="mt-4">Simulated: no message is delivered</SimulatedBadge>
        </>}
        {error && <Alert variant="error" message={error} className="mt-5 w-full max-w-sm text-left" />}
      </section>
    </div>
  )
}
