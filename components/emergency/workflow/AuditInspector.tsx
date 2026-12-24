'use client'

import { useCallback, useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Blocks, Check, Copy, RefreshCw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Timeline, TimelineItem } from '@/components/shared/Timeline'
import { cn, formatDateTime, formatTime } from '@/lib/utils'
import type { ChainView, WorkflowEvent } from '@/lib/emergency-workflow'

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-8)}`

function CopyHash({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  return (
    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-label={`Copy ${label}`} onClick={async () => {
      try { await navigator.clipboard.writeText(value); setCopied('yes') } catch { setCopied('no') }
      setTimeout(() => setCopied(null), 1600)
    }}>
      {copied === 'yes' ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied === 'yes' ? 'Copied' : copied === 'no' ? 'Copy failed' : 'Copy hash'}
    </Button>
  )
}
function Fact({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return <div className="min-w-0"><dt className="text-2xs text-muted-foreground">{label}</dt>
    <dd className={cn('truncate text-[13px] text-foreground', mono && 'tabular text-xs')}>{children}</dd></div>
}

/** Always-visible ledger status that expands into the audit drawer. */
export function AuditInspector({ events }: { events: WorkflowEvent[] }) {
  const [open, setOpen] = useState(false)
  const [chain, setChain] = useState<ChainView | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/emergency/workflow/chain', { cache: 'no-store' })
      if (!response.ok) throw new Error()
      setChain((await response.json()).chain); setFailed(false)
    } catch { setFailed(true) } finally { setLoading(false) }
  }, [])
  useEffect(() => {
    load()
    const timer = setInterval(load, open ? 6000 : 30000)
    return () => clearInterval(timer)
  }, [load, open])

  const connected = !failed && chain?.status === 'connected'
  const statusText = !chain && !failed ? 'Checking ledger' : connected ? `Besu block ${chain.latestBlock?.toLocaleString('en-IN')}`
    : chain?.status === 'not_configured' ? 'Ledger not configured' : 'Besu disconnected'

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm" className="shrink-0">
          <span aria-hidden className={cn('h-2 w-2 rounded-full', connected ? 'bg-success-500' : !chain && !failed ? 'bg-border-strong' : 'bg-warning-500')} />
          <Blocks aria-hidden /><span className="hidden sm:inline">Audit trail</span>
          <span className="tabular text-xs font-normal text-muted-foreground">{statusText}</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/30 data-[state=open]:animate-fade-in-fast dark:bg-black/60" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-card shadow-lg focus:outline-none data-[state=open]:animate-fade-in">
          <div className="flex items-start justify-between gap-3 border-b border-border p-4">
            <div><Dialog.Title className="text-[15px] font-semibold text-foreground">Blockchain audit inspector</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[13px] text-muted-foreground">Read directly from the Hyperledger Besu ledger.</Dialog.Description></div>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close audit inspector"><X aria-hidden /></Button></Dialog.Close>
          </div>
          <div className="flex-1 space-y-6 overflow-y-auto p-4 scrollbar-thin">
            <section aria-label="Network">
              <div className="mb-3 flex items-center justify-between gap-2">
                <Badge variant={connected ? 'success' : 'warning'}>{connected ? 'Connected' : !chain && !failed ? 'Checking' : chain?.status === 'not_configured' ? 'Not configured' : 'Disconnected'}</Badge>
                <Button size="sm" variant="ghost" onClick={load} disabled={loading}><RefreshCw className={cn(loading && 'animate-spin')} aria-hidden />Refresh</Button>
              </div>
              {chain && <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Network">{chain.network}</Fact>
                <Fact label="Chain ID">{chain.chainId ?? 'Unavailable'}</Fact>
                <Fact label="Latest block">{chain.latestBlock?.toLocaleString('en-IN') ?? 'Unavailable'}</Fact>
                <Fact label="Validators">{chain.validators ?? 'Unavailable'}</Fact>
                <div className="col-span-2"><Fact label="Contract address" mono>{chain.contractAddress ?? 'Not configured'}</Fact></div>
                {chain.latestBlockHash && <div className="col-span-2"><Fact label="Latest block hash" mono>{chain.latestBlockHash}</Fact></div>}
              </dl>}
              {!connected && (chain || failed) && <p className="mt-3 rounded-md bg-warning-50 p-3 text-[13px] text-warning-700">
                The Besu node cannot be reached, so nothing can be verified on chain right now. No block data is being simulated.</p>}
            </section>

            <section aria-label="This case">
              <h3 className="text-sm font-semibold text-foreground">This demonstration case</h3>
              <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Simulated steps are kept off the ledger, so none of these has a transaction hash.</p>
              {events.length === 0 ? <p className="text-[13px] text-muted-foreground">No case is open.</p>
                : <Timeline>{events.map((e, i) => <TimelineItem key={`${e.at}-${i}`} title={e.title} meta={e.detail} time={formatTime(e.at)} tone={e.tone}
                    badges={<Badge variant="neutral">Not on chain</Badge>} className="pb-4" />)}</Timeline>}
            </section>

            <section aria-label="Confirmed ledger events">
              <h3 className="text-sm font-semibold text-foreground">Confirmed smart contract events</h3>
              <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Earlier ABEHA audit transactions, not from this demonstration case. Newest first.</p>
              {chain && chain.events.length === 0 && <p className="text-[13px] text-muted-foreground">No confirmed events are available.</p>}
              <ul className="space-y-3">
                {chain?.events.map(e => <li key={`${e.txHash}-${e.event}`} className="rounded-lg border border-border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{e.event}</span>
                    <Badge variant={e.source === 'chain' ? 'success' : 'neutral'}>{e.source === 'chain' ? 'Confirmed' : 'Confirmed earlier, not re-checked'}</Badge>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    <Fact label="Block">{e.blockNumber.toLocaleString('en-IN')}</Fact>
                    <Fact label="Confirmations">{e.confirmations?.toLocaleString('en-IN') ?? 'Unavailable'}</Fact>
                    <Fact label="Block hash" mono><span title={e.blockHash ?? undefined}>{e.blockHash ? short(e.blockHash) : 'Unavailable'}</span></Fact>
                    <Fact label="Timestamp">{e.timestamp ? formatDateTime(e.timestamp) : 'Unavailable'}</Fact>
                  </dl>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <span className="min-w-0"><span className="block text-2xs text-muted-foreground">Transaction hash</span>
                      <span className="block truncate tabular text-xs text-foreground" title={e.txHash}>{short(e.txHash)}</span></span>
                    <CopyHash value={e.txHash} label={`transaction hash for ${e.event}`} />
                  </div>
                </li>)}
              </ul>
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
