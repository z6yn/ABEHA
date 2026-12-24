/**
 * ABEHA — Live Local Browser Auth, Session & API Verification Script
 * (Phase 5 Checkpoint 5.2)
 *
 * Interacts with running Next.js server (http://localhost:3000) and local Supabase (127.0.0.1:44321).
 * Uses real client-side @supabase/ssr cookie generation to simulate real browser sessions.
 * Never connects to remote Supabase. Never prints credentials or secrets.
 */

import { createBrowserClient } from '@supabase/ssr';
import { SEED_IDS } from './seed_local_integration';

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:44321';
const LOCAL_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const NEXTJS_BASE_URL = 'http://localhost:3000';
const SYNTHETIC_PASSWORD = 'SyntheticPassword2026!#Dev';

interface PersonaAuthSession {
  email: string;
  role: string;
  userId: string;
  cookieHeader: string;
}

/**
 * Signs in a synthetic user and extracts the exact Supabase SSR cookie string.
 */
async function loginSyntheticPersona(email: string, expectedRole: string): Promise<PersonaAuthSession> {
  const cookiesMap = new Map<string, string>();

  const client = createBrowserClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => Array.from(cookiesMap.entries()).map(([name, value]) => ({ name, value })),
      setAll: (toSet) => {
        toSet.forEach((c) => cookiesMap.set(c.name, c.value));
      },
    },
  });

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: SYNTHETIC_PASSWORD,
  });

  if (error || !data.user || !data.session) {
    throw new Error(`Failed to sign in synthetic user ${email}: ${error?.message || 'unknown error'}`);
  }

  // Format cookie header for HTTP requests
  const cookieHeader = Array.from(cookiesMap.entries())
    .map(([name, val]) => `${name}=${encodeURIComponent(val)}`)
    .join('; ');

  return {
    email,
    role: expectedRole,
    userId: data.user.id,
    cookieHeader,
  };
}

/**
 * Sends HTTP request to Next.js server with manual redirect handling.
 */
async function requestNextJs(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: any;
    followRedirects?: boolean;
  } = {}
): Promise<{ status: number; location: string | null; body: any; rawText: string }> {
  const url = `${NEXTJS_BASE_URL}${path}`;
  const headers: Record<string, string> = {};

  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: 'manual', // Do not automatically follow so we can inspect 307 redirects
  });

  const location = res.headers.get('location');
  const rawText = await res.text();
  let jsonBody = null;
  try {
    jsonBody = JSON.parse(rawText);
  } catch {}

  return {
    status: res.status,
    location,
    body: jsonBody,
    rawText,
  };
}

export async function runLocalBrowserAuthVerification(): Promise<void> {
  console.log('================================================================');
  console.log('ABEHA Phase 5 Checkpoint 5.2: Local Browser & API Verification');
  console.log(`Target: Next.js (${NEXTJS_BASE_URL}) -> Supabase (${LOCAL_SUPABASE_URL})`);
  console.log('================================================================\n');

  // STEP 1: Verify All 5 Synthetic Persona Logins
  console.log('--- Step 1: Authentic Persona Sign-ins (Local GoTrue) ---');
  const alice = await loginSyntheticPersona('alice.patient@abeha.local', 'patient');
  console.log(`[PASS] Alice Patient login -> User ID: ${alice.userId}`);

  const bob = await loginSyntheticPersona('bob.doctor@abeha.local', 'doctor');
  console.log(`[PASS] Bob Doctor login -> User ID: ${bob.userId}`);

  const carol = await loginSyntheticPersona('carol.supervisor@abeha.local', 'hospital_staff');
  console.log(`[PASS] Carol Supervisor login -> User ID: ${carol.userId}`);

  const dave = await loginSyntheticPersona('dave.doctor@abeha.local', 'doctor');
  console.log(`[PASS] Dave Doctor (Hospital B) login -> User ID: ${dave.userId}`);

  const admin = await loginSyntheticPersona('admin@abeha.local', 'admin');
  console.log(`[PASS] System Admin login -> User ID: ${admin.userId}`);

  // STEP 2: Middleware Route Protection & Dashboard Access
  console.log('\n--- Step 2: Middleware & Dashboard Role Isolation ---');

  // 2A: Unauthenticated access
  const unauthReq = await requestNextJs('/patient');
  if (unauthReq.status === 307 && unauthReq.location?.includes('/login')) {
    console.log('[PASS] Unauthenticated access to /patient redirected to /login (307)');
  } else {
    throw new Error(`FAIL: Expected 307 redirect to /login, got status ${unauthReq.status}`);
  }

  // 2B: Patient Alice access
  const alicePatient = await requestNextJs('/patient', { cookie: alice.cookieHeader });
  if (alicePatient.status === 200) {
    console.log('[PASS] Alice Patient access to /patient returned 200 OK');
  } else {
    throw new Error(`FAIL: Alice accessing /patient got status ${alicePatient.status}`);
  }

  const aliceDoctor = await requestNextJs('/doctor', { cookie: alice.cookieHeader });
  if (aliceDoctor.status === 307 && aliceDoctor.location?.includes('/unauthorized')) {
    console.log('[PASS] Alice Patient access to /doctor blocked -> redirected to /unauthorized (307)');
  } else {
    throw new Error(`FAIL: Alice accessing /doctor should be 307 /unauthorized, got ${aliceDoctor.status}`);
  }

  const aliceAdmin = await requestNextJs('/admin', { cookie: alice.cookieHeader });
  if (aliceAdmin.status === 307 && aliceAdmin.location?.includes('/unauthorized')) {
    console.log('[PASS] Alice Patient access to /admin blocked -> redirected to /unauthorized (307)');
  } else {
    throw new Error(`FAIL: Alice accessing /admin should be 307 /unauthorized, got ${aliceAdmin.status}`);
  }

  // 2C: Doctor Bob access
  const bobDoctor = await requestNextJs('/doctor', { cookie: bob.cookieHeader });
  if (bobDoctor.status === 200) {
    console.log('[PASS] Dr. Bob access to /doctor returned 200 OK');
  } else {
    throw new Error(`FAIL: Bob accessing /doctor got status ${bobDoctor.status}`);
  }

  const bobPatient = await requestNextJs('/patient', { cookie: bob.cookieHeader });
  if (bobPatient.status === 307 && bobPatient.location?.includes('/unauthorized')) {
    console.log('[PASS] Dr. Bob access to /patient blocked -> redirected to /unauthorized (307)');
  } else {
    throw new Error(`FAIL: Bob accessing /patient should be 307 /unauthorized, got ${bobPatient.status}`);
  }

  // 2D: Staff Carol access
  const carolStaff = await requestNextJs('/staff', { cookie: carol.cookieHeader });
  if (carolStaff.status === 200) {
    console.log('[PASS] Carol Supervisor access to /staff returned 200 OK');
  } else {
    throw new Error(`FAIL: Carol accessing /staff got status ${carolStaff.status}`);
  }

  // 2E: Admin access
  const adminRes = await requestNextJs('/admin', { cookie: admin.cookieHeader });
  if (adminRes.status === 200) {
    console.log('[PASS] Administrator access to /admin returned 200 OK');
  } else {
    throw new Error(`FAIL: Admin accessing /admin got status ${adminRes.status}`);
  }

  // 2F: Authenticated user visiting /login redirected to role dashboard
  const aliceLoginRedirect = await requestNextJs('/login', { cookie: alice.cookieHeader });
  if (aliceLoginRedirect.status === 307 && aliceLoginRedirect.location?.includes('/patient')) {
    console.log('[PASS] Authenticated Alice visiting /login redirected to /patient (307)');
  } else {
    throw new Error(`FAIL: Authenticated user visiting /login not redirected properly`);
  }

  // STEP 3: Profile API Integration (/api/auth/profile)
  console.log('\n--- Step 3: Profile API Integration (/api/auth/profile) ---');
  const aliceProfileRes = await requestNextJs('/api/auth/profile', {
    method: 'POST',
    cookie: alice.cookieHeader,
    body: {},
  });
  if (aliceProfileRes.status === 200 && aliceProfileRes.body?.profile?.role === 'patient') {
    console.log('[PASS] POST /api/auth/profile (Alice) returned role "patient"');
  } else {
    throw new Error(`FAIL: Alice profile fetch failed with status ${aliceProfileRes.status}`);
  }

  const bobProfileRes = await requestNextJs('/api/auth/profile', {
    method: 'POST',
    cookie: bob.cookieHeader,
    body: {},
  });
  if (bobProfileRes.status === 200 && bobProfileRes.body?.profile?.role === 'doctor') {
    console.log('[PASS] POST /api/auth/profile (Dr. Bob) returned role "doctor"');
  } else {
    throw new Error(`FAIL: Bob profile fetch failed with status ${bobProfileRes.status}`);
  }

  // STEP 4: Medical Records RLS & Consent Enforcement (/api/records)
  console.log('\n--- Step 4: Medical Records RLS & Consent Scoping (/api/records) ---');
  const alicePatientId = SEED_IDS.entities.alicePatient;

  // 4A: Alice reads own records
  const aliceRecordsRes = await requestNextJs(`/api/records?patient_id=${alicePatientId}`, {
    cookie: alice.cookieHeader,
  });
  if (aliceRecordsRes.status === 200 && Array.isArray(aliceRecordsRes.body?.data)) {
    const records = aliceRecordsRes.body.data;
    console.log(`[PASS] Alice retrieves own medical records: ${records.length} records returned (Expected: 3)`);
    if (records.length !== 3) {
      throw new Error(`FAIL: Expected 3 records for Alice, got ${records.length}`);
    }
  } else {
    throw new Error(`FAIL: Alice reading records failed with status ${aliceRecordsRes.status}`);
  }

  // 4B: Dr. Dave (Hospital B) queries Alice's records under consent:
  // - Dave holds active consent for Record 1 (Lab Report).
  // - Dave holds revoked consent for Record 2 (Radiology).
  // - Dave holds expired consent for Record 3 (Discharge Summary).
  // RLS (has_active_consent_access) must return ONLY Record 1!
  const daveRecordsRes = await requestNextJs(`/api/records?patient_id=${alicePatientId}`, {
    cookie: dave.cookieHeader,
  });
  if (daveRecordsRes.status === 200 && Array.isArray(daveRecordsRes.body?.data)) {
    const daveRecords = daveRecordsRes.body.data;
    console.log(`[PASS] Dr. Dave queries Alice records: ${daveRecords.length} record(s) returned under RLS`);
    if (daveRecords.length === 1 && daveRecords[0].record_type === 'lab_report') {
      console.log('       -> Record 1 (Lab Report, Valid Consent): RETURNED');
      console.log('       -> Record 2 (Radiology, Revoked Consent): BLOCKED BY RLS');
      console.log('       -> Record 3 (Discharge Summary, Expired Consent): BLOCKED BY RLS');
    } else {
      throw new Error(`FAIL: Dr. Dave should only see 1 record under active consent, got ${daveRecords.length}`);
    }
  } else {
    throw new Error(`FAIL: Dr. Dave record query failed with status ${daveRecordsRes.status}`);
  }

  // 4C: Patient cannot query other patient's records
  const bogusPatientId = '33333333-3333-4333-a333-999999999999';
  const aliceTamperRes = await requestNextJs(`/api/records?patient_id=${bogusPatientId}`, {
    cookie: alice.cookieHeader,
  });
  if (aliceTamperRes.status === 403) {
    console.log('[PASS] Alice querying other patient ID blocked -> 403 Forbidden');
  } else {
    throw new Error(`FAIL: Alice querying non-owned ID should be 403, got ${aliceTamperRes.status}`);
  }

  // STEP 5: Emergency Feature Gate Enforcement
  console.log('\n--- Step 5: Feature Gate Verification (ENABLE_EMERGENCY_ACCESS=false) ---');
  const emergencyReqRes = await requestNextJs('/api/emergency/request', {
    method: 'POST',
    cookie: bob.cookieHeader,
    body: {
      patient_id: alicePatientId,
      hospital_id: SEED_IDS.hospitals.hospitalA,
      reason: 'Trauma triage test request',
    },
  });
  if (emergencyReqRes.status === 503) {
    console.log('[PASS] POST /api/emergency/request returned 503 Service Unavailable (Feature Gated)');
  } else {
    throw new Error(`FAIL: Emergency route should return 503 when disabled, got ${emergencyReqRes.status}`);
  }

  // STEP 6: Session Invalidation on Logout
  console.log('\n--- Step 6: Session Logout & Invalidation ---');
  const logoutCookies = new Map<string, string>();
  const clientToSignOut = createBrowserClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => Array.from(logoutCookies.entries()).map(([name, value]) => ({ name, value })),
      setAll: (toSet) => {
        toSet.forEach((c) => {
          if (!c.value) {
            logoutCookies.delete(c.name);
          } else {
            logoutCookies.set(c.name, c.value);
          }
        });
      },
    },
  });
  await clientToSignOut.auth.signInWithPassword({
    email: 'alice.patient@abeha.local',
    password: SYNTHETIC_PASSWORD,
  });
  const { data: sessionBefore } = await clientToSignOut.auth.getSession();
  if (!sessionBefore.session) throw new Error('FAIL: Expected active session before logout');

  await clientToSignOut.auth.signOut();
  const { data: sessionAfterSignOut } = await clientToSignOut.auth.getSession();
  if (sessionAfterSignOut.session === null) {
    console.log('[PASS] Client-side signOut() cleanly cleared local session');
  } else {
    throw new Error('FAIL: Session remained after signOut()');
  }

  // Also verify that subsequent request with cleared cookies is redirected to /login
  const clearedCookieHeader = Array.from(logoutCookies.entries())
    .map(([name, val]) => `${name}=${encodeURIComponent(val)}`)
    .join('; ');
  const afterLogoutReq = await requestNextJs('/patient', { cookie: clearedCookieHeader });
  if (afterLogoutReq.status === 307 && afterLogoutReq.location?.includes('/login')) {
    console.log('[PASS] Subsequent request to /patient with cleared session redirected to /login (307)');
  } else {
    throw new Error(`FAIL: Subsequent request should be redirected to /login, got ${afterLogoutReq.status}`);
  }

  console.log('\n================================================================');
  console.log('ALL PHASE 5.2 VERIFICATIONS PASSED SUCCESSFULLY!');
  console.log('================================================================');
}

if (require.main === module) {
  runLocalBrowserAuthVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\n[verify_local_browser_auth] FATAL:', err.message || err);
      process.exit(1);
    });
}
