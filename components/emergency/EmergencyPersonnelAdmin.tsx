'use client'

/**
 * Phase 7K admin: hospital-specific emergency permission management for EXISTING emergency_personnel accounts only.
 * No account creation, no role changes, no self-grant; the global switch is shown read-only.
 */
import { formatDateTime } from '@/lib/utils'
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, ShieldAlert, UserX, XCircle } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface Person { user_id: string; full_name: string; email: string | null; hospital_id: string | null; hospital_name: string | null
  active: boolean | null; allow_contact_verification: boolean | null; allow_break_glass: boolean | null; granted_at: string | null; revoked_at: string | null }
interface PermissionEvent { id: string; admin_id: string; target_user_id: string; hospital_id: string; action: string
  allow_contact_verification: boolean; allow_break_glass: boolean; reason: string; created_at: string }
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '—')

export function EmergencyPersonnelAdmin() {
  const [loaded, setLoaded] = useState(false)
  const [personnel, setPersonnel] = useState<Person[]>([])
  const [hospitals, setHospitals] = useState<{ id: string; name: string }[]>([])
  const [events, setEvents] = useState<PermissionEvent[]>([])
  const [globalSwitch, setGlobalSwitch] = useState('disabled')
  const [form, setForm] = useState<Record<string, { hospital: string; contact: boolean; breakGlass: boolean; reason: string }>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const refresh = useCallback(async () => {
    const res = await fetch('/api/admin/emergency-personnel', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    setLoaded(true)
    if (!res.ok) { setMessage({ ok: false, text: data?.error?.message ?? 'Unable to load emergency personnel' }); return }
    setPersonnel(data.personnel); setHospitals(data.hospitals); setEvents(data.events); setGlobalSwitch(data.global_emergency_access)
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const nameOf = (id: string) => personnel.find((p) => p.user_id === id)?.full_name ?? 'Administrator'
  const hospitalOf = (id: string) => hospitals.find((h) => h.id === id)?.name ?? '—'
  const f = (id: string) => form[id] ?? { hospital: hospitals[0]?.id ?? '', contact: true, breakGlass: false, reason: '' }
  const setF = (id: string, patch: Partial<ReturnType<typeof f>>) => setForm((m) => ({ ...m, [id]: { ...f(id), ...patch } }))

  async function post(body: Record<string, unknown>) {
    setBusy(true); setMessage(null)
    const res = await fetch('/api/admin/emergency-personnel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    setMessage(res.ok ? { ok: true, text: data.status === 'granted' ? 'Permission granted and recorded.' : 'Permission revoked and recorded.' }
      : { ok: false, text: data?.error?.message ?? 'Action rejected' })
    if (res.ok) await refresh()
  }

  return (
    <div className="space-y-4">
      <div role="note" className="flex items-start gap-3 rounded-lg border border-warning-200 bg-warning-50 p-4 text-sm text-warning-700">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Global emergency access switch: {globalSwitch === 'enabled' ? 'ENABLED' : 'disabled'} (read-only)</p>
          <p className="mt-1 opacity-80">Granting a hospital-specific permission does not enable emergency access. Only existing emergency-personnel
            accounts are listed; accounts and roles are never created or changed here, and you cannot grant permission to yourself.
            Every grant and revocation is recorded in an append-only history.</p></div>
      </div>

      <div aria-live="polite">{message && (
        <div role={message.ok ? 'status' : 'alert'} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${message.ok ? 'border-success-200' : 'border-destructive/40 text-destructive'}`}>
          {message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{message.text}</div>)}</div>

      <Card>
        <CardHeader><CardTitle className="text-base">Emergency personnel accounts</CardTitle>
          <CardDescription>Identity, hospital and permission status for accounts that already hold the emergency_personnel role.</CardDescription></CardHeader>
        <CardContent>
          {!loaded ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
          : personnel.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground" data-testid="emergency-personnel-empty">
              <UserX className="h-8 w-8" />
              <p className="font-medium text-foreground">No eligible emergency-personnel accounts</p>
              <p className="max-w-md">There are no existing accounts with the emergency_personnel role. This page does not create accounts or
                change roles, so no emergency permission can be granted until such an account exists.</p>
            </div>
          ) : (
            <ul className="divide-y">{personnel.map((p) => { const active = p.active === true && !p.revoked_at; const v = f(p.user_id); return (
              <li key={p.user_id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-medium">{p.full_name}</p><p className="text-xs text-muted-foreground">{p.email ?? '—'}</p></div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="outline">{active ? `Active · ${p.hospital_name}` : p.hospital_id ? 'Revoked' : 'No permission'}</Badge>
                    {active && <Badge variant="outline">Contact: {p.allow_contact_verification ? 'yes' : 'no'}</Badge>}
                    {active && <Badge variant="outline">Break-glass: {p.allow_break_glass ? 'yes' : 'no'}</Badge>}
                    {active && <Badge variant="outline">Since {when(p.granted_at)}</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-2">
                  {!active && (<>
                    <label className="text-xs">Hospital <select value={v.hospital} onChange={(e) => setF(p.user_id, { hospital: e.target.value })}
                      className="control ml-1 inline-flex w-auto max-w-full">{hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
                    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={v.contact} onChange={(e) => setF(p.user_id, { contact: e.target.checked })} />Contact pathway</label>
                    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={v.breakGlass} onChange={(e) => setF(p.user_id, { breakGlass: e.target.checked })} />Break-glass</label></>)}
                  <input aria-label={`Reason for ${p.full_name}`} placeholder="Reason (10-300 characters)" value={v.reason}
                    onChange={(e) => setF(p.user_id, { reason: e.target.value })} className="control min-w-0 flex-1 basis-full sm:basis-64" />
                  {active
                    ? <Button size="sm" variant="outline" disabled={busy || v.reason.trim().length < 10}
                        onClick={() => post({ action: 'revoke', target_user_id: p.user_id, reason: v.reason })}>Revoke</Button>
                    : <Button size="sm" disabled={busy || v.reason.trim().length < 10 || (!v.contact && !v.breakGlass) || !v.hospital}
                        onClick={() => post({ action: 'grant', target_user_id: p.user_id, hospital_id: v.hospital,
                          allow_contact_verification: v.contact, allow_break_glass: v.breakGlass, reason: v.reason })}>Grant</Button>}
                </div>
              </li>) })}</ul>)}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Permission history</CardTitle>
          <CardDescription>Append-only record of every grant and revocation (administrator, target, hospital, action, reason, time).</CardDescription></CardHeader>
        <CardContent>{events.length === 0 ? <p className="text-sm text-muted-foreground">No permission changes recorded.</p> : (
          <ul className="divide-y text-sm">{events.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span><Badge variant="outline" className="mr-1 text-2xs">{e.action}</Badge>{nameOf(e.target_user_id)} · {hospitalOf(e.hospital_id)} ·
                <span className="text-muted-foreground"> {e.reason}</span></span>
              <span className="font-mono text-xs text-muted-foreground">{when(e.created_at)}</span></li>))}</ul>)}</CardContent>
      </Card>
    </div>
  )
}
