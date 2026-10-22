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

/**
 * Parses the access type tag encoded within the clinical reason string
 * (e.g. "[Access: DOWNLOAD] Clinical review") and extracts clean clinical justification.
 */
export function parseConsentAccessType(reason: string | null): {
  accessType: 'view' | 'download'
  cleanReason: string | null
} {
  if (!reason) {
    return { accessType: 'view', cleanReason: null }
  }

  const downloadMatch = reason.match(/^\[Access:\s*DOWNLOAD\]\s*/i)
  if (downloadMatch) {
    return {
      accessType: 'download',
      cleanReason: reason.replace(downloadMatch[0], '').trim() || null,
    }
  }

  const viewMatch = reason.match(/^\[Access:\s*VIEW\]\s*/i)
  if (viewMatch) {
    return {
      accessType: 'view',
      cleanReason: reason.replace(viewMatch[0], '').trim() || null,
    }
  }

  return { accessType: 'view', cleanReason: reason }
}

export interface EnrichedRequester {
  user_id: string
  full_name: string
  email: string
  role: string
  hospital_name: string | null
  specialization: string | null
}

interface ProfileRecord {
  user_id: string
  full_name: string
  email: string
  role: string
}

interface HospitalRelation {
  name: string
}

interface DoctorRecord {
  user_id: string
  specialization: string | null
  hospital_id: string | null
  hospitals: HospitalRelation | HospitalRelation[] | null
}

interface StaffRecord {
  user_id: string
  role_title: string | null
  hospital_id: string | null
  hospitals: HospitalRelation | HospitalRelation[] | null
}

function resolveHospitalName(hospitals: HospitalRelation | HospitalRelation[] | null | undefined): string | null {
  if (!hospitals) return null
  if (Array.isArray(hospitals)) {
    return hospitals[0]?.name ?? null
  }
  return hospitals.name ?? null
}

/**
 * Batch-enriches raw consent requests with requester profile,
 * hospital name, doctor specialization, and parsed access type.
 */
export async function enrichConsentRequests<T extends { requester_id: string; reason?: string | null }>(
  serviceClient: { from: (table: string) => any },
  rawRequests: T[]
): Promise<Array<T & { requester: EnrichedRequester | null; access_type: 'view' | 'download' }>> {
  if (!rawRequests || rawRequests.length === 0) {
    return []
  }

  const requesterIds = Array.from(
    new Set(rawRequests.map((r) => r.requester_id).filter(Boolean))
  )

  if (requesterIds.length === 0) {
    return rawRequests.map((r) => {
      const { accessType, cleanReason } = parseConsentAccessType(r.reason ?? null)
      return {
        ...r,
        reason: cleanReason,
        access_type: accessType,
        requester: null,
      }
    })
  }

  // 1. Fetch user profiles
  const { data: profiles } = await serviceClient
    .from('users_profile')
    .select('user_id, full_name, email, role')
    .in('user_id', requesterIds)

  // 2. Fetch doctors with hospitals
  const { data: doctors } = await serviceClient
    .from('doctors')
    .select('user_id, specialization, hospital_id, hospitals(name)')
    .in('user_id', requesterIds)

  // 3. Fetch hospital staff with hospitals
  const { data: staff } = await serviceClient
    .from('hospital_staff')
    .select('user_id, role_title, hospital_id, hospitals(name)')
    .in('user_id', requesterIds)

  const profileMap = new Map<string, ProfileRecord>(
    ((profiles as ProfileRecord[] | null) ?? []).map((p) => [p.user_id, p])
  )
  const doctorMap = new Map<string, DoctorRecord>(
    ((doctors as DoctorRecord[] | null) ?? []).map((d) => [d.user_id, d])
  )
  const staffMap = new Map<string, StaffRecord>(
    ((staff as StaffRecord[] | null) ?? []).map((s) => [s.user_id, s])
  )

  const requesterMap = new Map<string, EnrichedRequester>()

  for (const uid of requesterIds) {
    const prof = profileMap.get(uid)
    const doc = doctorMap.get(uid)
    const stf = staffMap.get(uid)

    const hospitalName =
      resolveHospitalName(doc?.hospitals) ??
      resolveHospitalName(stf?.hospitals) ??
      null

    const specialization = doc?.specialization ?? stf?.role_title ?? null

    requesterMap.set(uid, {
      user_id: uid,
      full_name: prof?.full_name ?? 'Authorized Healthcare Provider',
      email: prof?.email ?? '',
      role: prof?.role ?? 'doctor',
      hospital_name: hospitalName,
      specialization,
    })
  }

  return rawRequests.map((r) => {
    const { accessType, cleanReason } = parseConsentAccessType(r.reason ?? null)
    return {
      ...r,
      reason: cleanReason,
      access_type: accessType,
      requester: requesterMap.get(r.requester_id) ?? null,
    }
  })
}
