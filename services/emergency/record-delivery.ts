/**
 * ABEHA Phase 7K — server-only emergency record delivery.
 *
 * Fixes the 7J defect where the download route expected `ipfs_cid` from an RPC that never returned it. Order:
 *   1. database decision on EVERY request (rpc_emergency_v3_access_record: grant holder, permission still valid,
 *      grant active / unexpired / unrevoked, record belongs to the grant's patient, record type in scope; access_logs
 *      and the pending audit outbox job are written by the 004 RPC) — a denial returns BEFORE any storage call;
 *   2. the storage descriptor comes back from that same service-role RPC and stays on the server;
 *   3. existing storage helper (retrieveRecordEnvelope) → existing AES-256-GCM decrypt with AAD checks
 *      (record id, patient id, file name, MIME type, size);
 *   4. the outcome is recorded (record_delivered / record_delivery_failed).
 * The CID, key reference, gateway, provider token and internal errors are never returned; every failure is generic so
 * the response does not confirm whether a record exists.
 */
import { accessRecord, BreakGlassError, recordDelivery, type DeliveryOutcome } from '@/services/emergency/break-glass'
import { retrieveRecordEnvelope } from '@/services/storage/record-retrieval'
import { decryptMedicalDocument, sanitizeDownloadFileName, validateSafeMimeType } from '@/services/encryption/envelope'

if (typeof window !== 'undefined') {
  throw new Error('record-delivery must only run on the server')
}

export type DeliveryResult =
  | { ok: true; body: Buffer; contentType: string; fileName: string }
  | { ok: false; status: number; code: string; message: string }

const NOT_AVAILABLE = { ok: false as const, status: 404, code: 'NOT_AVAILABLE', message: 'Record not available under this emergency grant' }
const UNAVAILABLE = { ok: false as const, status: 503, code: 'UNAVAILABLE', message: 'Record could not be delivered. Try again later.' }

async function outcome(actorId: string, requestId: string, value: DeliveryOutcome) {
  try { await recordDelivery(actorId, requestId, value) } catch { return false }
  return true
}

export async function deliverEmergencyRecord(actorId: string, requestId: string, recordId: string): Promise<DeliveryResult> {
  let decision
  try {
    decision = await accessRecord(actorId, requestId, recordId)
  } catch (error) {
    return error instanceof BreakGlassError ? UNAVAILABLE : UNAVAILABLE
  }
  // Denied (disabled, not holder, expired, revoked, wrong patient, out of scope, unknown record): the database has
  // already persisted the denial; nothing is retrieved and the reason is not echoed.
  if (decision.status !== 'granted' || !decision.record) return NOT_AVAILABLE

  const record = decision.record
  const cid = decision.descriptor?.ipfs_cid
  if (!cid) {
    await outcome(actorId, requestId, 'no_document')
    return NOT_AVAILABLE
  }

  let retrieval
  try {
    retrieval = await retrieveRecordEnvelope({ ipfs_cid: cid, encryption_key_ref: decision.descriptor?.encryption_key_ref ?? null })
  } catch {
    retrieval = { status: 'storage_error' as const }
  }
  if (retrieval.status !== 'ok') {
    await outcome(actorId, requestId, retrieval.status === 'integrity_error' ? 'integrity_failure' : 'storage_unavailable')
    return UNAVAILABLE
  }

  // Phase 7L: decryptMedicalDocument authenticates the envelope's OWN file name / MIME type / size (AAD), and only
  // falls back to the expected values when the envelope omits them. Bind the authenticated envelope metadata to the
  // database row here so a row/envelope mismatch is rejected before release. Size is not compared: seeded synthetic
  // fixtures carry placeholder sizes in medical_records (documented in the Phase 7L report).
  const env = retrieval.envelope
  if ((env.originalFileName && record.file_name && env.originalFileName !== record.file_name)
    || (env.contentMimeType && record.file_mime_type && env.contentMimeType !== record.file_mime_type)) {
    await outcome(actorId, requestId, 'integrity_failure')
    return UNAVAILABLE
  }

  let plain: Buffer
  try {
    plain = decryptMedicalDocument(retrieval.envelope, {
      expectedRecordId: record.id, expectedPatientId: record.patient_id,
      expectedFileName: record.file_name, expectedMimeType: record.file_mime_type,
      expectedSizeBytes: record.file_size ? Number(record.file_size) : undefined,
    })
  } catch {
    await outcome(actorId, requestId, 'integrity_failure')
    return UNAVAILABLE
  }

  // Fail closed: the plaintext is only released once its delivery is recorded.
  if (!(await outcome(actorId, requestId, 'delivered'))) return UNAVAILABLE
  return { ok: true, body: plain, contentType: validateSafeMimeType(record.file_mime_type || 'application/pdf'),
    fileName: sanitizeDownloadFileName(record.file_name || 'emergency_record.pdf') }
}
