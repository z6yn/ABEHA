import { createClient, createServiceClient } from '@/services/supabase/server'
import type { Consent } from '@/lib/types/database'

/**
 * Checks if a requester (e.g. doctor) has an active, unexpired consent
 * to view or access a specific patient's medical record.
 */
export async function verifyActiveConsent(
  patientId: string,
  recordId: string,
  requesterId: string
): Promise<{ hasConsent: boolean; consent: Consent | null }> {
  try {
    const supabase = await createServiceClient()
    const now = new Date().toISOString()

    const { data, error } = await supabase
      .from('consents')
      .select('*')
      .eq('patient_id', patientId)
      .eq('record_id', recordId)
      .eq('requester_id', requesterId)
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .order('granted_at', { ascending: false })
      .limit(1)

    if (error || !data || data.length === 0) {
      return { hasConsent: false, consent: null }
    }

    return { hasConsent: true, consent: data[0] as Consent }
  } catch (err) {
    console.error('[ConsentService] Error verifying active consent:', err)
    return { hasConsent: false, consent: null }
  }
}

/**
 * Checks if a specific consent is expired.
 */
export function isConsentExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false
  return new Date(expiresAt).getTime() < Date.now()
}
