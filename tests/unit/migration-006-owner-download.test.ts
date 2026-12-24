/**
 * ABEHA — Static checks for migration 006 (owner download RPC fix).
 *
 * Migration 005 read `v_consent.id` from an unassigned RECORD on the owner path,
 * which fails on real PostgreSQL. 006 must replace it with a scalar consent id
 * while keeping authorization, audit and permissions identical to 005.
 * Behaviour was validated separately on local PostgreSQL inside a rolled-back transaction.
 */

import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';

const dir = path.join(process.cwd(), 'supabase', 'migrations');
const sql005 = fs.readFileSync(path.join(dir, '005_record_download_audit.sql'), 'utf8');
const sql006 = fs.readFileSync(path.join(dir, '006_fix_owner_record_download_rpc.sql'), 'utf8');

/** Function body with comments and whitespace normalized. */
function body(sql: string): string {
  const m = sql.match(/AS \$\$([\s\S]*?)\$\$;/);
  return (m ? m[1] : '').replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();
}

describe('Migration 006 — rpc_access_consent_record owner-path fix', () => {
  it('no longer declares or reads the RECORD v_consent', () => {
    expect(body(sql006)).not.toMatch(/\bv_consent\b/);
    expect(body(sql006)).toContain('v_consent_id UUID := NULL;');
    expect(body(sql006)).toContain('SELECT c.id INTO v_consent_id');
  });

  it('keeps the same signature, security definer and search_path', () => {
    for (const fragment of [
      'CREATE OR REPLACE FUNCTION rpc_access_consent_record(',
      'p_record_id     UUID,',
      'p_actor_user_id UUID DEFAULT NULL,',
      'p_event_id      TEXT DEFAULT NULL',
      'SECURITY DEFINER',
      'SET search_path = public, pg_temp',
    ]) {
      expect(sql006).toContain(fragment);
    }
  });

  it('is otherwise identical to 005 apart from the consent variable rename', () => {
    const normalized005 = body(sql005)
      .replace('v_consent RECORD;', 'v_consent_id UUID := NULL;')
      .replace('SELECT * INTO v_consent FROM consents c', 'SELECT c.id INTO v_consent_id FROM consents c')
      .replace(/v_consent\.id/g, 'v_consent_id');
    expect(body(sql006)).toBe(normalized005);
  });

  it('keeps execute revoked from PUBLIC/anon and granted only to authenticated/service_role', () => {
    expect(sql006).toContain('REVOKE EXECUTE ON FUNCTION rpc_access_consent_record FROM PUBLIC, anon;');
    expect(sql006).toContain('GRANT EXECUTE ON FUNCTION rpc_access_consent_record TO authenticated, service_role;');
  });
});
