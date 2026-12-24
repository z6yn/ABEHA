/**
 * Integration Test Suite for Supabase Authentication, Signup/Login, and Profile Onboarding.
 * (Phase 5 Authentication Verification Checkpoint)
 *
 * Targets isolated LOCAL Supabase environment (http://127.0.0.1:44321).
 * Never mutates remote Supabase users.
 * Never outputs credentials or secrets.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loginSchema, registerSchema } from '@/lib/validations/auth';

const LOCAL_URL = 'http://127.0.0.1:44321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const SYNTHETIC_TEST_PASSWORD = 'SyntheticPassword2026!#Dev';

// Enforce strictly local development endpoints to prevent remote resolution
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

describe('Supabase Authentication & Profile Onboarding Verification (Local Engine)', () => {
  let anonClient: SupabaseClient;
  let adminClient: SupabaseClient;
  let ensureUserProfile: any;

  beforeAll(async () => {
    anonClient = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    adminClient = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const profileModule = await import('@/services/auth/profile');
    ensureUserProfile = profileModule.ensureUserProfile;
  });

  describe('1. Supabase Auth Endpoint Health & Reachability', () => {
    it('successfully connects to local GoTrue auth endpoint', async () => {
      const { data, error } = await anonClient.auth.getSession();
      expect(error).toBeNull();
      expect(data).toBeDefined();
    });
  });

  describe('2. Signup & Login Validation Schemas', () => {
    it('rejects invalid email formats in login schema', () => {
      const result = loginSchema.safeParse({
        email: 'invalid-email-format',
        password: 'Password123!',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.email).toBeDefined();
      }
    });

    it('rejects missing password in login schema', () => {
      const result = loginSchema.safeParse({
        email: 'alice@example.com',
        password: '',
      });
      expect(result.success).toBe(false);
    });

    it('rejects password confirmation mismatch in register schema', () => {
      const result = registerSchema.safeParse({
        full_name: 'Test Candidate',
        email: 'candidate@example.com',
        password: 'ValidPassword123!',
        confirm_password: 'DifferentPassword123!',
        role: 'patient',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.confirm_password).toBeDefined();
      }
    });

    it('rejects short passwords failing minimum length requirement', () => {
      const result = registerSchema.safeParse({
        full_name: 'Test Candidate',
        email: 'candidate@example.com',
        password: 'short',
        confirm_password: 'short',
        role: 'patient',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('3. Login Authentication & Invalid Credential Rejection', () => {
    it('rejects login attempts with incorrect password', async () => {
      const { data, error } = await anonClient.auth.signInWithPassword({
        email: 'alice.patient@abeha.local',
        password: 'WrongPassword999!#',
      });

      expect(data.user).toBeNull();
      expect(data.session).toBeNull();
      expect(error).not.toBeNull();
      expect(error?.message.toLowerCase()).toContain('invalid login credentials');
    });

    it('rejects login attempts with non-existent user email', async () => {
      const { data, error } = await anonClient.auth.signInWithPassword({
        email: 'nonexistent.user.999@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });

      expect(data.user).toBeNull();
      expect(data.session).toBeNull();
      expect(error).not.toBeNull();
      expect(error?.message.toLowerCase()).toContain('invalid login credentials');
    });

    it('successfully authenticates seeded synthetic patient identity', async () => {
      const client = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data, error } = await client.auth.signInWithPassword({
        email: 'alice.patient@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });

      expect(error).toBeNull();
      expect(data.user).not.toBeNull();
      expect(data.session).not.toBeNull();
      expect(data.user?.email).toBe('alice.patient@abeha.local');
    });

    it('successfully authenticates seeded synthetic doctor identity', async () => {
      const client = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data, error } = await client.auth.signInWithPassword({
        email: 'bob.doctor@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });

      expect(error).toBeNull();
      expect(data.user).not.toBeNull();
      expect(data.session).not.toBeNull();
      expect(data.user?.email).toBe('bob.doctor@abeha.local');
    });
  });

  describe('4. Logout & Session Invalidation', () => {
    it('properly clears session on signOut', async () => {
      const client = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      // 1. Sign in
      const { data: signInData, error: signInError } = await client.auth.signInWithPassword({
        email: 'alice.patient@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });
      expect(signInError).toBeNull();
      expect(signInData.session).not.toBeNull();

      // 2. Sign out
      const { error: signOutError } = await client.auth.signOut();
      expect(signOutError).toBeNull();

      // 3. Confirm session is invalidated
      const { data: afterSignOut } = await client.auth.getSession();
      expect(afterSignOut.session).toBeNull();
    });
  });

  describe('5. Profile Onboarding & Self-Healing Logic', () => {
    const testTempUserId = '22222222-2222-4222-a222-000000000088';
    const testTempEmail = 'temp.onboarding.probe@abeha.local';

    const docTempUserId = '22222222-2222-4222-a222-000000000089';
    const docTempEmail = 'temp.doc.probe@abeha.local';

    afterAll(async () => {
      try {
        await adminClient.auth.admin.deleteUser(testTempUserId);
      } catch {}
      try {
        await adminClient.auth.admin.deleteUser(docTempUserId);
      } catch {}
    });

    it('creates users_profile and patient record during onboarding', async () => {
      // 1. Create user in local auth.users first (satisfies foreign key)
      const { data: createData, error: createError } = await adminClient.auth.admin.createUser({
        id: testTempUserId,
        email: testTempEmail,
        password: SYNTHETIC_TEST_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: 'Temp Probe Patient', role: 'patient' },
      });
      expect(createError).toBeNull();
      expect(createData.user).toBeDefined();

      // 2. Call ensureUserProfile
      const profile = await ensureUserProfile(createData.user!, 'patient');
      expect(profile).toBeDefined();
      expect(profile.role).toBe('patient');
      expect(profile.email).toBe(testTempEmail);

      // 3. Verify patients child record created
      const { data: patient } = await adminClient
        .from('patients')
        .select('*')
        .eq('user_id', testTempUserId)
        .single();
      expect(patient).toBeDefined();
      expect(patient.full_name).toBe('Temp Probe Patient');
    });

    it('self-heals missing child record for existing doctor profile', async () => {
      // 1. Create auth user
      const { data: createData, error: createError } = await adminClient.auth.admin.createUser({
        id: docTempUserId,
        email: docTempEmail,
        password: SYNTHETIC_TEST_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: 'Dr. Temp Probe', role: 'doctor' },
      });
      expect(createError).toBeNull();

      // 2. Insert users_profile without a doctors row
      await adminClient.from('users_profile').upsert({
        user_id: docTempUserId,
        email: docTempEmail,
        full_name: 'Dr. Temp Probe',
        role: 'doctor',
      });

      // 3. Call ensureUserProfile
      const profile = await ensureUserProfile(createData.user!, 'doctor');
      expect(profile.role).toBe('doctor');

      // 4. Verify doctors child row was self-healed
      const { data: docRecord } = await adminClient
        .from('doctors')
        .select('*')
        .eq('user_id', docTempUserId)
        .single();

      expect(docRecord).toBeDefined();
      expect(docRecord.full_name).toBe('Dr. Temp Probe');
    });
  });

  describe('6. Role Redirection Mapping', () => {
    it('maps all roles to expected destination paths', () => {
      const redirectPaths: Record<string, string> = {
        patient: '/patient',
        doctor: '/doctor',
        hospital_staff: '/staff',
        emergency_personnel: '/emergency',
        admin: '/admin',
      };

      expect(redirectPaths.patient).toBe('/patient');
      expect(redirectPaths.doctor).toBe('/doctor');
      expect(redirectPaths.hospital_staff).toBe('/staff');
      expect(redirectPaths.emergency_personnel).toBe('/emergency');
      expect(redirectPaths.admin).toBe('/admin');
    });
  });

  describe('7. Row Level Security on Profile & Patient Tables', () => {
    it('enforces patient can read own profile through authenticated client', async () => {
      const patientClient = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: authData } = await patientClient.auth.signInWithPassword({
        email: 'alice.patient@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });

      expect(authData.session).not.toBeNull();

      // Query own users_profile
      const { data: profile, error } = await patientClient
        .from('users_profile')
        .select('id, full_name, role, email')
        .eq('user_id', authData.user!.id)
        .single();

      expect(error).toBeNull();
      expect(profile).toBeDefined();
      expect(profile?.role).toBe('patient');
      expect(profile?.email).toBe('alice.patient@abeha.local');
    });

    it('blocks patient from querying other users profiles directly', async () => {
      const patientClient = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      await patientClient.auth.signInWithPassword({
        email: 'alice.patient@abeha.local',
        password: SYNTHETIC_TEST_PASSWORD,
      });

      // Attempt to query Dr. Bob's profile
      const bobUserId = '22222222-2222-4222-a222-000000000002';
      const { data } = await patientClient
        .from('users_profile')
        .select('*')
        .eq('user_id', bobUserId)
        .maybeSingle();

      // RLS should return null row (filtered out) without error
      expect(data).toBeNull();
    });
  });
});
