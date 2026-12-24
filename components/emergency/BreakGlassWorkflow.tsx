'use client'

/**
 * Phase 7K emergency personnel dashboard (database policy break-glass-v2).
 * Flow: permission status → exact simulated-ABHA identification (masked; no protected details) → request (hospital
 * from the actor's administrator-granted permission, reason, justification, scope, pathway) → contact pathway:
 * verify the synthetic contact bound to THIS request, then authorize with the single-use receipt; break-glass:
 * authorize with the recorded consent bypass (no OTP) → grant status, in-scope records, download, revoke → history.
 * Every decision is made server-side; this screen only shows server-confirmed state.
 */
import { formatDateTime } from '@/lib/utils'
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock, Download, Loader2, Search, ShieldAlert, ShieldCheck, ShieldX, XCircle } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { REASON_CODES, REASON_LABELS, SCOPE_TYPES } from '@/lib/break-glass'

type Pathway = 'contact_verification' | 'break_glass'
interface RequestRow { id: string; status: string; pathway: string; reason_code: string; allowed_record_types: string[]; created_at: string
  expires_at: string | null; closed_at: string | null; closure_reason: string | null; decision_reason: string | null
  contact_verified_at: string | null; consent_bypass_acknowledged: boolean; post_event_review_required: boolean
  post_event_reviewed_at: string | null; policy_version: string }
interface AuditRow { id: string; event_type: string; outcome: string; detail: string; created_at: string; emergency_request_id: string | null }
interface Permission { status: 'none' | 'active' | 'inactive'; hospital_id?: string; hospital_name?: string | null
  allow_contact_verification?: boolean; allow_break_glass?: boolean }
interface GrantRecord { id: string; title: string; record_type: string; record_date: string | null }

const SCOPE_LABEL: Record<string, string> = { lab_report: 'Lab reports', prescription: 'Prescriptions', radiology: 'Radiology',
  discharge_summary: 'Discharge summaries', consultation_note: 'Consultation notes', surgery_report: 'Surgery reports', vaccination: 'Vaccinations', other: 'Other' }
const REASON_TEXT: Record<string, string> = {
  actor_not_permitted_for_pathway: 'Your account has no active, administrator-granted permission for this pathway.',
  hospital_not_covered_by_permission: 'Your emergency permission does not cover this hospital.',
  emergency_access_disabled: 'Real emergency access is disabled in this deployment.',
  contact_not_verified: 'A valid contact-verification receipt for this request is required.',
  request_not_pending: 'This request was already decided.', identity_not_confirmed: 'Patient identity is not confirmed.',
  patient_not_identified: 'Patient identity is not confirmed.', consent_bypass_not_acknowledged: 'Break-glass requires acknowledging the consent bypass.',
}
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '—')
const reasonText = (data: { reason?: string; error?: { message?: string } }) => REASON_TEXT[data?.reason ?? ''] ?? data?.error?.message ?? 'Request rejected'

function statusLabel(r: RequestRow) {
  if (r.status === 'pending') return { text: 'Authorization pending', icon: Clock, tone: 'text-warning-700' }
  if (r.status === 'rejected') return { text: 'Access denied', icon: ShieldX, tone: 'text-destructive' }
  if (r.closed_at && r.closure_reason !== 'expired') return { text: 'Revoked', icon: ShieldX, tone: 'text-muted-foreground' }
  if (r.status === 'expired' || (r.expires_at && Date.parse(r.expires_at) <= Date.now())) return { text: 'Expired', icon: Clock, tone: 'text-muted-foreground' }
  return { text: 'Access granted (read-only)', icon: ShieldCheck, tone: 'text-success-700' }
}

export function BreakGlassWorkflow() {
  const [production, setProduction] = useState<string>('disabled')
  const [permission, setPermission] = useState<Permission>({ status: 'none' })
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [abha, setAbha] = useState('')
  const [patient, setPatient] = useState<{ display: string } | null>(null)
  const [reason, setReason] = useState<string>(REASON_CODES[0])
  const [justification, setJustification] = useState('')
  const [scope, setScope] = useState<string[]>(['lab_report'])
  const [pathway, setPathway] = useState<Pathway>('break_glass')
  const [ack, setAck] = useState(false)
  // Contact pathway state, bound to one pending request.
  const [pendingContact, setPendingContact] = useState<{ requestId: string; patientId: string } | null>(null)
  const [challenge, setChallenge] = useState<{ id: string; masked: string; name: string } | null>(null)
  const [code, setCode] = useState('')
  const [receipt, setReceipt] = useState<string | null>(null)
  const [records, setRecords] = useState<Record<string, GrantRecord[]>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const refresh = useCallback(async () => {
    const res = await fetch('/api/emergency/break-glass/requests', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      setProduction(data.production_emergency_access); setRequests(data.requests ?? []); setAudit(data.audit ?? [])
      setPermission(data.permission ?? { status: 'none' })
    }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  async function call(path: string, body?: unknown) {
    setBusy(true); setMessage(null)
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    return { res, data }
  }
  async function identify() {
    const { res, data } = await call('/api/emergency/break-glass/identify', { simulated_abha: abha })
    if (res.ok) setPatient({ display: data.display })
    else { setPatient(null); setMessage({ ok: false, text: data?.error?.message ?? 'Identification failed' }) }
  }
  async function submit() {
    const { res, data } = await call('/api/emergency/break-glass/request', { simulated_abha: abha, reason_code: reason, justification,
      scope, pathway, hospital_id: permission.hospital_id, ...(pathway === 'break_glass' ? { acknowledge_consent_bypass: ack } : {}) })
    if (res.ok) {
      if (pathway === 'contact_verification' && data.patient_id) setPendingContact({ requestId: data.request_id, patientId: data.patient_id })
      setMessage({ ok: true, text: data.message })
    } else setMessage({ ok: false, text: `Request denied: ${reasonText(data)}` })
    refresh()
  }
  async function startContact() {
    if (!pendingContact) return
    const { res, data } = await call('/api/emergency/contact-verification/start',
      { patient_id: pendingContact.patientId, emergency_request_id: pendingContact.requestId })
    if (res.ok) setChallenge({ id: data.challenge_id, masked: data.contact.masked_phone, name: data.contact.name })
    else setMessage({ ok: false, text: data?.error?.message ?? 'Contact verification unavailable' })
    refresh()
  }
  async function verifyContact() {
    if (!pendingContact || !challenge) return
    const { res, data } = await call('/api/emergency/contact-verification/verify', { challenge_id: challenge.id, patient_id: pendingContact.patientId, code })
    setCode('')
    if (res.ok) { setReceipt(data.verification_receipt); setChallenge(null); setMessage({ ok: true, text: 'Contact verified for this request. This is not authorization — request authorization next.' }) }
    else setMessage({ ok: false, text: data?.error?.message ?? 'Verification failed' })
    refresh()
  }
  async function authorize(r: RequestRow) {
    const useReceipt = r.pathway === 'contact_verification' && pendingContact?.requestId === r.id && receipt
    const { res, data } = await call(`/api/emergency/break-glass/${r.id}/authorize`, useReceipt ? { verification_receipt: receipt } : {})
    if (r.pathway === 'contact_verification') { setReceipt(null); setPendingContact(null) } // single-use either way
    setMessage(res.ok ? { ok: true, text: `Access granted (read-only) until ${when(data.expires_at)}.` }
      : { ok: false, text: `Authorization denied: ${reasonText(data)}` })
    refresh()
  }
  async function loadRecords(id: string) {
    setBusy(true); setMessage(null)
    const res = await fetch(`/api/emergency/break-glass/${id}/records`, { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (res.ok) setRecords((m) => ({ ...m, [id]: data.records }))
    else setMessage({ ok: false, text: data?.error?.message ?? 'Records unavailable' })
    refresh()
  }
  async function revoke(id: string) {
    const { res, data } = await call(`/api/emergency/break-glass/${id}/revoke`, { reason: 'Revoked from the emergency dashboard' })
    setMessage(res.ok ? { ok: true, text: 'Grant revoked.' } : { ok: false, text: data?.error?.message ?? 'Revocation denied' })
    refresh()
  }

  const permitted = permission.status === 'active'
  const pathwayAllowed = pathway === 'break_glass' ? !!permission.allow_break_glass : !!permission.allow_contact_verification
  const canSubmit = permitted && pathwayAllowed && !!patient && justification.trim().length >= 30 && scope.length >= 1
    && (pathway === 'break_glass' ? ack : true)

  return (
    <div className="space-y-4">
      <div role="note" className={`flex items-start gap-3 rounded-lg border p-4 text-sm ${production === 'enabled' ? 'border-destructive/50' : 'border-warning-200 bg-warning-50 text-warning-700'}`}>
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">Real emergency access: {production === 'enabled' ? 'ENABLED' : 'disabled in this deployment'}</p>
          <p className="mt-1 opacity-80">Requests and decisions here are real and audited. Authorization requires an emergency-personnel account with an
            active, administrator-granted, hospital-specific permission for the chosen pathway. Contact verification is never authorization and
            never authorizes break-glass. Code delivery is simulated — no SMS is sent. Academic prototype; not clinically or regulatorily certified.</p>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Your emergency permission</CardTitle>
          <CardDescription>Granted and revoked by an administrator. Your role alone does not authorize emergency access.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-sm">
          {permission.status === 'none' && <p className="text-muted-foreground">No emergency permission has been granted to your account.</p>}
          {permission.status !== 'none' && (<>
            <Badge variant="outline">{permission.status === 'active' ? 'Active' : 'Inactive / revoked'}</Badge>
            <Badge variant="outline">Hospital: {permission.hospital_name ?? '—'}</Badge>
            <Badge variant="outline">Contact pathway: {permission.allow_contact_verification ? 'allowed' : 'not allowed'}</Badge>
            <Badge variant="outline">Break-glass: {permission.allow_break_glass ? 'allowed' : 'not allowed'}</Badge></>)}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">1 · Patient identification</CardTitle>
          <CardDescription>Exact simulated-ABHA match only; more than one match requires manual resolution. AI similarity is never identity.
            Only a masked name is shown before authorization.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><label htmlFor="bg-abha" className="text-sm font-medium">Simulated ABHA number</label>
            <Input id="bg-abha" value={abha} onChange={(e) => { setAbha(e.target.value); setPatient(null) }} placeholder="91-1111-2222-3333" className="w-56 font-mono" /></div>
          <Button variant="outline" onClick={identify} disabled={busy || abha.length < 10}><Search className="h-4 w-4" />Identify</Button>
          {patient && <Badge variant="outline" className="gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Identified: {patient.display} (exact identifier)</Badge>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">2 · Hospital, reason, scope and pathway</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">Hospital: <span className="font-medium">{permission.hospital_name ?? 'none (no active permission)'}</span></p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1"><label htmlFor="bg-reason" className="text-sm font-medium">Reason</label>
              <select id="bg-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="control">
                {REASON_CODES.map((r) => <option key={r} value={r}>{REASON_LABELS[r]}</option>)}</select></div>
            <fieldset className="space-y-1"><legend className="text-sm font-medium">Record scope (max 3, read-only)</legend>
              <div className="flex flex-wrap gap-2">{SCOPE_TYPES.map((s) => (
                <label key={s} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={scope.includes(s)}
                  onChange={(e) => setScope(e.target.checked ? [...scope, s].slice(0, 3) : scope.filter((x) => x !== s))} />{SCOPE_LABEL[s]}</label>))}</div></fieldset>
          </div>
          <div className="space-y-1"><label htmlFor="bg-just" className="text-sm font-medium">Clinical justification (30+ characters)</label>
            <textarea id="bg-just" rows={2} value={justification} onChange={(e) => setJustification(e.target.value)} className="control h-auto py-2 md:h-auto" /></div>
          <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="sr-only">Pathway</legend>
            <label className="flex min-h-8 cursor-pointer items-center gap-2"><input type="radio" checked={pathway === 'break_glass'} onChange={() => setPathway('break_glass')} />Break-glass (contact unavailable)</label>
            <label className="flex min-h-8 cursor-pointer items-center gap-2"><input type="radio" checked={pathway === 'contact_verification'} onChange={() => setPathway('contact_verification')} />Contact-verification pathway</label></fieldset>
          {pathway === 'break_glass' && (
            <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
              I understand normal patient consent is bypassed under the authorized emergency policy; this is recorded, access is read-only,
              scoped, time-limited, audited and subject to post-event review.</label>)}
          {permitted && !pathwayAllowed && <p className="text-xs text-destructive">Your permission does not allow this pathway.</p>}
          <Button onClick={submit} disabled={busy || !canSubmit}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Submit emergency request</Button>
        </CardContent>
      </Card>

      {pendingContact && (
        <Card>
          <CardHeader><CardTitle className="text-base">3 · Emergency contact verification (this request)</CardTitle>
            <CardDescription>Bound to this request, your session and this patient. Delivery is simulated; nothing is sent to a phone.</CardDescription></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!challenge && !receipt && <Button size="sm" variant="outline" onClick={startContact} disabled={busy}>Start contact verification</Button>}
            {challenge && (<div className="flex flex-wrap items-end gap-2"><span className="text-xs">{challenge.name} · {challenge.masked}</span>
              <Input id="bg-code" aria-label="Enter verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="w-32 font-mono" />
              <Button size="sm" onClick={verifyContact} disabled={busy || code.length !== 6}>Verify code</Button></div>)}
            {receipt && <p className="text-xs text-success-700">Contact verified — valid for 2 minutes, single use. Request authorization below.</p>}
          </CardContent>
        </Card>)}

      <div aria-live="polite">{message && (
        <div role={message.ok ? 'status' : 'alert'} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${message.ok ? 'border-success-200' : 'border-destructive/40 text-destructive'}`}>
          {message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{message.text}</div>)}</div>

      <Card>
        <CardHeader><CardTitle className="text-base">4 · Authorization, grant, expiry and revocation</CardTitle>
          <CardDescription>Server-confirmed status only. Grants are read-only, scoped, expire automatically and can be revoked.</CardDescription></CardHeader>
        <CardContent>{requests.length === 0 ? <p className="text-sm text-muted-foreground">No emergency requests yet.</p> : (
          <ul className="divide-y">{requests.map((r) => { const s = statusLabel(r); const Icon = s.icon
            const live = r.status === 'active' && !r.closed_at && !!r.expires_at && Date.parse(r.expires_at) > Date.now()
            return (
            <li key={r.id} className="space-y-2 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className={`flex items-center gap-1.5 font-medium ${s.tone}`}><Icon className="h-4 w-4" />{s.text}</p>
                  <p className="text-xs text-muted-foreground">{REASON_LABELS[r.reason_code as keyof typeof REASON_LABELS] ?? r.reason_code} · {r.pathway.replace(/_/g, ' ')} ·
                    scope {r.allowed_record_types.join(', ')} · created {when(r.created_at)}{r.expires_at ? ` · expires ${when(r.expires_at)}` : ''}
                    {r.pathway === 'contact_verification' ? ` · contact ${r.contact_verified_at ? 'verified' : 'not verified'}` : ''}
                    {r.consent_bypass_acknowledged ? ' · consent bypass recorded' : ''}
                    {r.decision_reason && r.decision_reason !== 'granted' ? ` · ${r.decision_reason}` : ''}{r.closure_reason ? ` · closed: ${r.closure_reason}` : ''}
                    {r.post_event_review_required ? ` · post-event review ${r.post_event_reviewed_at ? 'done' : 'required'}` : ''}</p></div>
                <div className="flex gap-2">
                  {r.status === 'pending' && r.policy_version === 'break-glass-v2' && (r.pathway === 'break_glass' || (pendingContact?.requestId === r.id && receipt)) &&
                    <Button size="sm" onClick={() => authorize(r)} disabled={busy}>Request authorization</Button>}
                  {live && <Button size="sm" variant="outline" onClick={() => loadRecords(r.id)} disabled={busy}>Show records</Button>}
                  {live && <Button size="sm" variant="outline" onClick={() => revoke(r.id)} disabled={busy}>Revoke</Button>}
                </div>
              </div>
              {live && records[r.id] && (records[r.id].length === 0 ? <p className="text-xs text-muted-foreground">No records in scope.</p> : (
                <ul className="ml-4 space-y-1">{records[r.id].map((rec) => (
                  <li key={rec.id} className="flex items-center justify-between gap-2 text-xs"><span>{rec.title} · {SCOPE_LABEL[rec.record_type] ?? rec.record_type} · {rec.record_date ?? '—'}</span>
                    <a className="inline-flex items-center gap-1 underline" href={`/api/emergency/break-glass/${r.id}/records/${rec.id}`}><Download className="h-3 w-3" />Download</a></li>))}</ul>))}
            </li>) })}</ul>)}</CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">5 · Emergency audit history</CardTitle>
          <CardDescription>Your emergency workflow audit records (PostgreSQL, append-only). Not blockchain events.</CardDescription></CardHeader>
        <CardContent>{audit.length === 0 ? <p className="text-sm text-muted-foreground">No audit records.</p> : (
          <ul className="divide-y text-sm">{audit.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span>{a.event_type.replace(/_/g, ' ')} · <span className="text-muted-foreground">{a.detail}</span></span>
              <span className="flex items-center gap-2"><Badge variant="outline" className="text-2xs">{a.outcome}</Badge>
                <span className="font-mono text-xs text-muted-foreground">{when(a.created_at)}</span></span></li>))}</ul>)}</CardContent>
      </Card>
    </div>
  )
}
