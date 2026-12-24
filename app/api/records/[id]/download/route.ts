/**
 * ABEHA — Secure Authenticated Medical Record Download API (Phase 5 Checkpoint 5.3B)
 *
 * GET /api/records/[id]/download
 *
 * Security Invariants:
 * 1. Server-side identity verification via Supabase Auth.
 * 2. Atomic authorization and audit logging via PostgreSQL RPC (rpc_access_consent_record).
 * 3. Prevents metadata / existence enumeration: unauthorized requests receive generic 404/403.
 * 4. AES-256-GCM AEAD authenticated decryption in server memory after authorization commits.
 * 5. Sanitized HTTP response headers: Content-Type, Content-Disposition, and Cache-Control: no-store.
 * 6. Never exposes raw keys, plaintext fragments, internal SQL, or public gateway redirects.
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
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;

    // 1. Validate Record ID format
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: 'Invalid record identifier format' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 2. Authenticate caller session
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

    // 3. Atomic Database Authorization & Audit Logging via SECURITY DEFINER RPC
    // Enforces:
    // - Patient ownership OR active unexpired consent
    // - Durable access_logs insertion
    // - Atomic staging of MedicalRecordAccessed event in blockchain_audit_outbox
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      'rpc_access_consent_record',
      {
        p_record_id: id,
        p_actor_user_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message || '';
      const isAuthDenial =
        msg.includes('Forbidden') ||
        msg.includes('not found') ||
        msg.includes('Access denied') ||
        msg.includes('Unauthorized');

      if (isAuthDenial) {
        return NextResponse.json(
          { error: 'Record not found or access denied' },
          { status: 404 }
        );
      }

      // Internal database / audit / outbox failure -> sanitized 500
      return NextResponse.json(
        { error: 'Internal audit processing error' },
        { status: 500 }
      );
    }

    if (!rpcResult?.success || !rpcResult?.record) {
      // Prevent record existence oracle and metadata leakage
      return NextResponse.json(
        { error: 'Record not found or access denied' },
        { status: 404 }
      );
    }

    const record = rpcResult.record;

    // 4. Validate record has associated storage identifier
    if (!record.ipfs_cid) {
      return NextResponse.json(
        { error: 'Record has no attached document file' },
        { status: 404 }
      );
    }

    // 5. Retrieve Encrypted Document Envelope server-side (synthetic, gcm:v1 public/private, or prior path)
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
        // Legacy AES-CBC records are never reinterpreted as GCM envelopes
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
      // Never leak internal crypto/OpenSSL errors or buffer fragments
      return NextResponse.json(
        { error: 'Document integrity check failed or decryption error' },
        { status: 500 }
      );
    }

    // 7. Sanitize response headers
    const safeFileName = sanitizeDownloadFileName(record.file_name || 'medical_record.pdf');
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
      { error: 'An unexpected error occurred while processing download request' },
      { status: 500 }
    );
  }
}
