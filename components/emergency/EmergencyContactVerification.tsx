'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, PhoneCall, ShieldAlert, XCircle } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

interface PatientOption { id: string; full_name: string; abha_id: string | null }
interface Challenge {
  challenge_id: string
  expires_at: string
  patient: { id: string; full_name: string }
  contact: { name: string; relationship: string; masked_phone: string }
}
type Outcome = { kind: 'verified'; receipt?: string; patientId: string } | { kind: 'error'; message: string; attemptsRemaining?: number; terminal?: boolean }
interface Simulation {
  ok: boolean
  checks?: Record<string, boolean>
  production_emergency_access?: string
  preview?: { patient: string; blood_group: string; allergies: string; historical_conditions: string[]; record_titles: string[] }
  message?: string
}
const CHECK_LABELS: Record<string, string> = { synthetic_patient: 'Synthetic patient', contact_verified_receipt: 'Emergency contact verified (single-use)',
  documented_reason: 'Documented emergency reason', permitted_role: 'Permitted clinical role' }

export function EmergencyContactVerification({ patients }: { patients: PatientOption[] }) {
  const [patientId, setPatientId] = useState(patients[0]?.id ?? '')
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [reason, setReason] = useState('')
  const [simulation, setSimulation] = useState<Simulation | null>(null)

  useEffect(() => {
    if (!challenge) return
    const tick = () => setSecondsLeft(Math.max(0, Math.round((Date.parse(challenge.expires_at) - Date.now()) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [challenge])

  async function post(path: string, body: Record<string, string>) {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { res, data: await res.json().catch(() => ({})) }
  }

  async function start() {
    setBusy(true); setOutcome(null); setCode(''); setChallenge(null); setSimulation(null)
    const { res, data } = await post('/api/emergency/contact-verification/start', { patient_id: patientId })
    setBusy(false)
    if (!res.ok) { setOutcome({ kind: 'error', message: data?.error?.message ?? 'Verification could not be started', terminal: true }); return }
    setChallenge(data)
  }

  async function verify() {
    if (!challenge) return
    setBusy(true)
    const { res, data } = await post('/api/emergency/contact-verification/verify',
      { challenge_id: challenge.challenge_id, patient_id: challenge.patient.id, code })
    setBusy(false)
    if (res.ok && data?.verified === true) {
      setOutcome({ kind: 'verified', receipt: data.verification_receipt, patientId: challenge.patient.id }); setChallenge(null); return
    }
    const terminal = [404, 410, 429].includes(res.status)
    if (terminal) setChallenge(null)
    setOutcome({ kind: 'error', message: data?.error?.message ?? 'Verification failed', attemptsRemaining: data?.attempts_remaining, terminal })
  }

  async function simulate() {
    if (outcome?.kind !== 'verified' || !outcome.receipt) return
    setBusy(true)
    const { res, data } = await post('/api/emergency/contact-verification/simulate-access',
      { verification_receipt: outcome.receipt, patient_id: outcome.patientId, reason })
    setBusy(false)
    setSimulation({ ok: res.ok, checks: data?.checks, production_emergency_access: data?.production_emergency_access,
      preview: data?.preview, message: data?.message ?? data?.error?.message ?? 'Simulation failed' })
    setOutcome({ ...outcome, receipt: undefined }) // receipts are single-use
  }

  const minutes = Math.floor(secondsLeft / 60)
  const seconds = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><PhoneCall className="h-4 w-4 text-primary" aria-hidden />Emergency contact verification</CardTitle>
          <CardDescription>
            Confirm the patient&apos;s registered emergency contact before any emergency request. This step verifies the contact only;
            it never opens medical records.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="ecv-patient" className="text-[13px] font-medium text-foreground">Patient</label>
            <select id="ecv-patient" disabled={busy || !!challenge} value={patientId} onChange={(e) => setPatientId(e.target.value)}
              className="control max-w-xl">
              {patients.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.abha_id ? ` · Simulated ABHA ${p.abha_id}` : ''}</option>)}
            </select>
          </div>
          {!challenge && (
            <Button onClick={start} disabled={busy || !patientId}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}Start contact verification
            </Button>
          )}

          {challenge && (
            <section aria-label="Registered emergency contact" className="space-y-4 rounded-md border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="section-label">Registered emergency contact</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">{challenge.contact.name}</p>
                  <p className="text-xs text-muted-foreground">{challenge.contact.relationship} · {challenge.contact.masked_phone}</p>
                </div>
                <Badge variant={secondsLeft < 60 ? 'warning' : 'outline'} className="tabular">Expires in {minutes}:{seconds}</Badge>
              </div>
              <div className="space-y-2">
                <label htmlFor="ecv-code" className="text-[13px] font-medium text-foreground">Enter verification code</label>
                <div className="flex flex-wrap gap-2">
                  <Input id="ecv-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" className="max-w-[180px] font-mono tracking-[0.3em]" />
                  <Button onClick={verify} disabled={busy || code.length !== 6 || secondsLeft === 0}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}Verify code
                  </Button>
                </div>
              </div>
            </section>
          )}

          <div aria-live="polite">
            {outcome?.kind === 'verified' && (
              <div role="status" className="space-y-1 rounded-lg border border-success-200 bg-success-50 p-4 text-sm">
                <p className="flex items-center gap-2 font-semibold text-foreground"><CheckCircle2 className="h-4 w-4 text-success-600" aria-hidden />Verification successful</p>
                <p className="text-[13px] text-foreground/80">The emergency contact has been verified. No records were opened.</p>
              </div>
            )}
            {outcome?.kind === 'verified' && outcome.receipt && !simulation && (
              <section aria-label="Emergency access simulation" className="mt-4 space-y-3 rounded-md border border-dashed border-border-strong bg-muted/40 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">Next: emergency authorization (separate step)</p>
                  <Badge variant="outline" className="text-2xs">SYNTHETIC SIMULATION</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Contact verification alone grants nothing. This development-only simulation runs a separate authorization check and
                  shows a synthetic preview. Real emergency access stays disabled and no real record is retrieved.
                </p>
                <label htmlFor="ecv-reason" className="block text-[13px] font-medium text-foreground">Emergency reason</label>
                <textarea id="ecv-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Unconscious trauma arrival; allergy and history check needed (20+ characters)"
                  className="control h-auto py-2 md:h-auto" />
                <Button onClick={simulate} disabled={busy || reason.trim().length < 20}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}Run simulated authorization check
                </Button>
              </section>
            )}
            {simulation && (
              <section aria-label="Simulation result" className={`mt-4 space-y-3 rounded-md border border-dashed p-4 ${simulation.ok ? 'border-border-strong bg-muted/40' : 'border-emergency-200 bg-emergency-50'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">{simulation.ok ? 'Simulated authorization granted' : 'Simulated authorization denied'}</p>
                  <Badge variant="outline" className="text-2xs">SYNTHETIC DATA</Badge>
                  <Badge variant="outline" className="text-2xs">Real emergency access: {simulation.production_emergency_access ?? 'disabled'}</Badge>
                </div>
                {simulation.checks && (
                  <ul className="grid gap-1 text-xs sm:grid-cols-2">
                    {Object.entries(simulation.checks).map(([k, v]) => (
                      <li key={k} className="flex items-center gap-1.5">{v ? <CheckCircle2 className="h-3.5 w-3.5 text-success-600" /> : <XCircle className="h-3.5 w-3.5 text-emergency-600" />}{CHECK_LABELS[k] ?? k}</li>
                    ))}
                  </ul>
                )}
                {simulation.preview && (
                  <div className="rounded-md border border-border bg-card p-3 text-sm">
                    <p className="font-medium text-foreground">{simulation.preview.patient}</p>
                    <p className="text-xs text-muted-foreground">Blood group {simulation.preview.blood_group} · Allergies: {simulation.preview.allergies}</p>
                    <p className="mt-2 text-xs">Historical: {simulation.preview.historical_conditions.join('; ')}</p>
                    <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">{simulation.preview.record_titles.map((t) => <li key={t}>{t}</li>)}</ul>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">{simulation.message}</p>
              </section>
            )}
            {outcome?.kind === 'error' && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-emergency-200 bg-emergency-50 p-4 text-sm font-medium text-emergency-700">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{outcome.message}{outcome.attemptsRemaining !== undefined ? ` · ${outcome.attemptsRemaining} attempts remaining` : ''}</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div role="note" className="flex items-start gap-3 rounded-lg border border-border bg-muted/50 px-4 py-3 text-[13px] leading-relaxed">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="text-muted-foreground">
          Emergency access is a separate authorization step (permitted role, documented reason, restricted scope, time limit and audit).
          Real emergency access is disabled in this deployment, so contact verification does not unlock any real record. Code delivery
          is simulated: nothing is delivered to a phone or inbox.
        </p>
      </div>
    </div>
  )
}
