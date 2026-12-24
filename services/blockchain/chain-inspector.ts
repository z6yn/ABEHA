/**
 * Read-only view of the ABEHA audit ledger for the emergency workspace. Plain JSON-RPC reads against the configured
 * loopback Besu node: no signer, no private key and no transactions. Anything not read from the chain or from the
 * relay's confirmed-transaction table is left empty; nothing is generated.
 */
import { assertServerOnly } from './server-guard'
assertServerOnly('services/blockchain/chain-inspector.ts')

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChainEvent, ChainView } from '@/lib/emergency-workflow'
import { EVENT_TOPICS } from './audit-ledger'

const CHAIN_ID = 1337
const NETWORK = 'ABEHA Besu QBFT (local)'
const MAX_EVENTS = 25
// Besu rejects eth_getLogs ranges above 5,000 blocks, so the ledger is read in windows from the newest block back.
const LOG_WINDOW = 5000
const MAX_WINDOWS = 60
const TOPIC_NAME = new Map(Object.entries(EVENT_TOPICS).map(([name, topic]) => [topic.toLowerCase(), name]))

interface RpcLog { topics: string[]; data: string; blockNumber: string; blockHash: string; transactionHash: string }

function rpcUrl(): URL | null {
  try {
    const url = new URL(process.env.EVM_RPC_URL || 'http://127.0.0.1:8545')
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? url : null
  } catch { return null }
}
async function rpc<T>(url: URL, method: string, params: unknown[] = []): Promise<T> {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', redirect: 'error',
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(2500) })
  const body = await response.json() as { result?: T; error?: unknown }
  if (!response.ok || body.error || body.result === undefined) throw new Error(`RPC ${method} failed`)
  return body.result
}

const eventName = (log: RpcLog) => TOPIC_NAME.get(log.topics[0]?.toLowerCase())

/** Newest contract events first, stopping once enough are found. */
async function recentLogs(url: URL, address: string, latest: number): Promise<RpcLog[]> {
  const found: RpcLog[] = []
  for (let i = 0, to = latest; i < MAX_WINDOWS && to >= 0 && found.length < MAX_EVENTS; i++, to -= LOG_WINDOW) {
    const range = { fromBlock: `0x${Math.max(0, to - LOG_WINDOW + 1).toString(16)}`, toBlock: `0x${to.toString(16)}`, address }
    // Role administration events (OpenZeppelin AccessControl) share this address but are not audit events.
    found.push(...(await rpc<RpcLog[]>(url, 'eth_getLogs', [range])).filter(l => eventName(l) !== undefined).reverse())
  }
  return found.slice(0, MAX_EVENTS)
}

/** Transactions the relay stored as confirmed. Read with the caller's own session, so row security applies. */
async function recordedEvents(supabase: SupabaseClient, contract: string | null): Promise<ChainEvent[]> {
  const { data } = await supabase.from('blockchain_transactions')
    .select('tx_hash, block_number, event_type, contract_address, created_at').order('block_number', { ascending: false }).limit(MAX_EVENTS)
  return (data ?? []).filter(r => !contract || String(r.contract_address).toLowerCase() === contract.toLowerCase()).map(r => ({
    event: r.event_type === 'access_log' ? 'MedicalRecordAccessed' : String(r.event_type), txHash: r.tx_hash, blockNumber: r.block_number,
    blockHash: null, timestamp: null, confirmations: null, source: 'database' as const }))
}

export async function inspectChain(supabase: SupabaseClient): Promise<ChainView> {
  const address = process.env.SMART_CONTRACT_ADDRESS ?? ''
  const contract = /^0x[0-9a-fA-F]{40}$/.test(address) ? address : null
  const url = rpcUrl()
  const base: ChainView = { status: 'disconnected', network: NETWORK, chainId: null, contractAddress: contract, latestBlock: null,
    latestBlockHash: null, validators: null, events: [], checkedAt: new Date().toISOString() }
  if (!url || !contract) return { ...base, status: 'not_configured' }
  try {
    const [chainId, block, code, validators] = await Promise.all([
      rpc<string>(url, 'eth_chainId'),
      rpc<{ number: string; hash: string }>(url, 'eth_getBlockByNumber', ['latest', false]),
      rpc<string>(url, 'eth_getCode', [contract, 'latest']),
      rpc<string[]>(url, 'qbft_getValidatorsByBlockNumber', ['latest']).catch(() => null),
    ])
    if (Number(chainId) !== CHAIN_ID || code === '0x') return { ...base, status: 'not_configured', chainId: Number(chainId) }
    const latest = Number(block.number)
    const events = (await recentLogs(url, contract, latest)).map((l): ChainEvent => {
      const n = Number(l.blockNumber)
      // Every ledger event ends with `uint256 timestamp`, the block time recorded by the contract.
      const seconds = /^0x[0-9a-f]{64,}$/i.test(l.data) ? Number(BigInt(`0x${l.data.slice(-64)}`)) : 0
      return { event: eventName(l)!, txHash: l.transactionHash, blockNumber: n,
        blockHash: l.blockHash, timestamp: seconds > 1e9 && seconds < 1e11 ? new Date(seconds * 1000).toISOString() : null,
        confirmations: Math.max(1, latest - n + 1), source: 'chain' }
    })
    return { ...base, status: 'connected', chainId: CHAIN_ID, latestBlock: latest, latestBlockHash: block.hash, validators: validators?.length ?? null, events }
  } catch {
    return { ...base, events: await recordedEvents(supabase, contract).catch(() => []) }
  }
}
