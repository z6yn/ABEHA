/**
 * Phase 7H — synthetic demonstration events stay separate from real audit and blockchain records.
 */
import { describe, it, expect } from '@jest/globals'
import type { SupabaseClient } from '@supabase/supabase-js'
import { listDemoEvents, recordDemoEvent } from '@/services/emergency/demo-audit'

function spyClient(rows: Record<string, unknown>[] = [], rpcError: unknown = null) {
  const tables: string[] = []
  const rpcs: string[] = []
  const client = {
    from: (table: string) => {
      tables.push(table)
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'order']) chain[m] = () => chain
      chain.limit = async () => ({ data: rows, error: null })
      return chain
    },
    rpc: async (name: string) => { rpcs.push(name); return { data: 'id', error: rpcError } },
  }
  return { client: client as unknown as SupabaseClient, tables, rpcs }
}

describe('synthetic demonstration events', () => {
  it('admin listing reads only synthetic_demo_events and drops anything not marked synthetic', async () => {
    const { client, tables } = spyClient([
      { id: '1', event_type: 'queue_reviewed', actor_id: 'u', subject_ref: 'SYN-ED-004', detail: 'x', created_at: '2026-11-09T00:00:00Z', is_synthetic: true },
      { id: '2', event_type: 'MedicalRecordAccessed', actor_id: 'u', subject_ref: 'REAL', detail: 'y', created_at: '2026-11-09T00:00:00Z', is_synthetic: false },
    ])
    const events = await listDemoEvents(client)
    expect(tables).toEqual(['synthetic_demo_events'])
    expect(events.map(e => e.id)).toEqual(['1'])
    expect(events[0].synthetic).toBe(true)
    expect(events[0].actor).toMatch(/^user-[0-9a-f]{8}$/)
  })
  it('recording uses only the synthetic-event RPC (never access_logs, outbox or Besu)', async () => {
    const { client, tables, rpcs } = spyClient()
    await recordDemoEvent(client, 'contact_verification_succeeded', 'SYN-ALICE', 'Code verified (simulated delivery)')
    expect(rpcs).toEqual(['rpc_record_synthetic_demo_event'])
    expect(tables).toEqual([])
  })
  it('a failed write throws so callers fail closed', async () => {
    const { client } = spyClient([], { message: 'down' })
    await expect(recordDemoEvent(client, 'simulated_emergency_access_denied', 'SYN-ALICE', 'x')).rejects.toThrow()
  })
})
