import { createClient } from '@supabase/supabase-js'

export interface ConsentAuditEvent {
  eventType: 'consent_requested' | 'consent_granted' | 'consent_rejected' | 'consent_revoked'
  requestId: string
  patientId: string
  requesterId: string
  recordId: string
  actionBy: string
  reason?: string | null
  ipAddress?: string | null
  userAgent?: string | null
  metadata?: Record<string, unknown>
}

/**
 * Audit preparation hook for consent events.
 * Records the consent event in access_logs and prepares structured payload
 * for future immutable blockchain ledger integration (e.g. ConsentRegistry contract).
 */
export async function logConsentAuditEvent(event: ConsentAuditEvent): Promise<{
  success: boolean
  auditId?: string
  blockchainPayload: Record<string, unknown>
}> {
  const timestamp = new Date().toISOString()

  // Structured payload formatted for future blockchain transaction
  const blockchainPayload = {
    schemaVersion: '1.0',
    event: event.eventType,
    requestId: event.requestId,
    patientId: event.patientId,
    requesterId: event.requesterId,
    recordId: event.recordId,
    actionBy: event.actionBy,
    timestamp,
    reason: event.reason ?? null,
    // When blockchain contract is deployed, this hash will be submitted on-chain
    futureTxType: 'CONSENT_STATE_CHANGE',
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceKey) {
    return { success: false, blockchainPayload }
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data: logEntry, error } = await supabase
      .from('access_logs')
      .insert({
        patient_id: event.patientId,
        record_id: event.recordId,
        accessor_id: event.actionBy,
        access_type: 'consent',
        ip_address: event.ipAddress ?? null,
        user_agent: event.userAgent ?? null,
        blockchain_tx_hash: null, // Staged for future blockchain worker
      })
      .select('id')
      .single()

    if (error) {
      console.warn('[ConsentAudit] access_logs insert warning:', error.message)
    }

    console.log('[ConsentAudit] Recorded consent event:', {
      event: event.eventType,
      requestId: event.requestId,
      patientId: event.patientId,
      auditId: logEntry?.id,
      timestamp,
    })

    return {
      success: true,
      auditId: logEntry?.id,
      blockchainPayload,
    }
  } catch (err) {
    console.error('[ConsentAudit] Failed to record audit log:', err)
    return {
      success: false,
      blockchainPayload,
    }
  }
}
