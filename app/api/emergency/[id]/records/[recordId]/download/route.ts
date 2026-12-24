/**
 * ABEHA — Emergency Break-Glass Medical Record Download API (Phase 5 Checkpoint 5.3B)
 *
 * GET /api/emergency/[id]/records/[recordId]/download
 *
 * SAFETY INVARIANTS:
 * 1. Strict Feature Gate: Disabled by default (returns HTTP 503 fail-closed when ENABLE_EMERGENCY_ACCESS !== 'true').
 * 2. Authoritative PostgreSQL RPC: rpc_access_emergency_record enforces requester identity, active session status,
 *    two-person approval, facility affiliation, and session-specific allowed_record_types scope.
 * 3. Atomic Durable Audit: Inserts access_logs and stages 'MedicalRecordAccessed' in blockchain_audit_outbox.
 * 4. In-Memory Decryption: AEAD verification completed before any binary stream is returned.
 * 5. Strict anti-caching headers: Cache-Control: no-store.
 */

import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';
import {
  decryptMedicalDocument,
  sanitizeDownloadFileName,
  validateSafeMimeType,
  type EncryptedDocumentEnvelope,
} from '@/services/encryption/envelope';
import { retrieveRecordEnvelope } from '@/services/storage/record-retrieval';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

interface RouteContext {
  params: Promise<{ id: string; recordId: string }>;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  // 1. Safety Feature Gate (Fail-Closed)
  if (process.env.ENABLE_EMERGENCY_ACCESS !== 'true') {
    return NextResponse.json(
      { error: 'Emergency access is currently disabled' },
      { status: 503 }
    );
  }

  try {
    const { id: emergencyRequestId, recordId } = await context.params;

    // 2. Validate identifier formats
    if (!emergencyRequestId || !UUID_REGEX.test(emergencyRequestId) || !recordId || !UUID_REGEX.test(recordId)) {
      return NextResponse.json(
        { error: 'Invalid emergency request or record identifier format' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 3. Authenticate clinical caller
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // 4. Authoritative Emergency Access & Audit RPC
    // Enforces:
    // - emergency_requests.status IN ('approved', 'active')
    // - emergency_requests.requester_id === user.id
    // - Not expired and not closed
    // - Target record belongs to emergency session patient
    // - Record type matches session-specific allowed_record_types
    // - Clinician facility alignment
    // - Inserts access_logs (access_type = 'emergency')
    // - Stages 'MedicalRecordAccessed' into blockchain_audit_outbox
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      'rpc_access_emergency_record',
      {
        p_emergency_request_id: emergencyRequestId,
        p_record_id: recordId,
        p_actor_user_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message || '';
      const isAuthDenial =
        msg.includes('Forbidden') ||
        msg.includes('not found') ||
        msg.includes('Access denied') ||
        msg.includes('Unauthorized') ||
        msg.includes('Emergency request') ||
        msg.includes('Medical record');

      if (isAuthDenial) {
        return NextResponse.json(
          { error: 'Emergency record access denied or session invalid' },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: 'Internal emergency audit processing error' },
        { status: 500 }
      );
    }

    if (!rpcResult?.success || !rpcResult?.record) {
      return NextResponse.json(
        { error: 'Emergency record access denied or session invalid' },
        { status: 403 }
      );
    }

    const record = rpcResult.record;

    if (!record.ipfs_cid) {
      return NextResponse.json(
        { error: 'Record has no attached document file' },
        { status: 404 }
      );
    }

    // 5. Retrieve Encrypted Document Envelope from Storage Adapter
    const retrieval = await retrieveRecordEnvelope({
      ipfs_cid: record.ipfs_cid,
      encryption_key_ref: record.encryption_key_ref,
    });

    switch (retrieval.status) {
      case 'ok':
        break;
      case 'not_found':
        return NextResponse.json(
          { error: 'Encrypted document not found in storage repository' },
          { status: 404 }
        );
      case 'legacy_cbc_unsupported':
        return NextResponse.json(
          { error: 'Legacy encrypted record format is not supported by this download path' },
          { status: 409 }
        );
      case 'invalid_descriptor':
      case 'integrity_error':
        return NextResponse.json(
          { error: 'Document integrity check failed or decryption error' },
          { status: 500 }
        );
      default:
        return NextResponse.json(
          { error: 'External IPFS gateway access error' },
          { status: 502 }
        );
    }
    const envelope: EncryptedDocumentEnvelope = retrieval.envelope;

    // 6. Decrypt and Authenticate Payload Server-Side
    let decryptedBuffer: Buffer;
    try {
      decryptedBuffer = decryptMedicalDocument(envelope, {
        expectedRecordId: record.id,
        expectedPatientId: record.patient_id,
        expectedFileName: record.file_name,
        expectedMimeType: record.file_mime_type,
        expectedSizeBytes: record.file_size ? Number(record.file_size) : undefined,
      });
    } catch {
      return NextResponse.json(
        { error: 'Document integrity check failed or decryption error' },
        { status: 500 }
      );
    }

    // 7. Sanitize response headers
    const safeFileName = sanitizeDownloadFileName(record.file_name || 'emergency_record.pdf');
    const safeMimeType = validateSafeMimeType(record.file_mime_type || 'application/pdf');

    // 8. Stream binary document with strict anti-caching headers
    return new NextResponse(new Uint8Array(decryptedBuffer), {
      status: 200,
      headers: {
        'Content-Type': safeMimeType,
        'Content-Disposition': `attachment; filename="${safeFileName}"`,
        'Content-Length': decryptedBuffer.length.toString(),
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'An unexpected error occurred while processing emergency download request' },
      { status: 500 }
    );
  }
}
