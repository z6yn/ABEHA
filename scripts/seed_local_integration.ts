/**
 * ABEHA — Local Synthetic Integration Seed Pipeline (Phase 5, Checkpoint 5.1)
 *
 * Populates isolated local Supabase PostgreSQL with synthetic clinical fixtures
 * (Hospitals, Patients, Doctors, Supervisors, Scoped Medical Records, and Consent States).
 *
 * STRICT SAFETY RULES:
 * 1. Strictly refuses any remote Supabase host (e.g. *.supabase.co).
 * 2. Prohibited in production (NODE_ENV === 'production').
 * 3. Never outputs user passwords or secrets.
 * 4. Generates synthetic identifiers only (simulated ABHA, synthetic CIDs, mock IVs).
 * 5. 100% idempotent: safe to execute repeatedly without generating duplicate state.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Default local Supabase development endpoints & standard local demo key
const LOCAL_SUPABASE_DEFAULT_URL = 'http://127.0.0.1:44321';
const LOCAL_SUPABASE_DEFAULT_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

// Deterministic UUID definitions (RFC 4122 v4 compliant)
export const SEED_IDS = {
  hospitals: {
    hospitalA: '11111111-1111-4111-a111-000000000001',
    hospitalB: '11111111-1111-4111-a111-000000000002',
  },
  authUsers: {
    alicePatient: '22222222-2222-4222-a222-000000000001',
    bobDoctor: '22222222-2222-4222-a222-000000000002',
    carolSupervisor: '22222222-2222-4222-a222-000000000003',
    daveDoctor: '22222222-2222-4222-a222-000000000004',
    admin: '22222222-2222-4222-a222-000000000005',
  },
  entities: {
    alicePatient: '33333333-3333-4333-a333-000000000001',
    bobDoctor: '33333333-3333-4333-a333-000000000002',
    carolStaff: '33333333-3333-4333-a333-000000000003',
    daveDoctor: '33333333-3333-4333-a333-000000000004',
    aliceContact: '33333333-3333-4333-a333-000000000005',
  },
  medicalRecords: {
    labReport: '44444444-4444-4444-a444-000000000001',
    radiology: '44444444-4444-4444-a444-000000000002',
    dischargeSummary: '44444444-4444-4444-a444-000000000003',
  },
  consentRequests: {
    valid: '55555555-5555-4555-a555-000000000001',
    revoked: '55555555-5555-4555-a555-000000000002',
    expired: '55555555-5555-4555-a555-000000000003',
  },
  consents: {
    valid: '66666666-6666-4666-a666-000000000001',
    revoked: '66666666-6666-4666-a666-000000000002',
    expired: '66666666-6666-4666-a666-000000000003',
  },
  emergencySessions: {
    historicalSession: '77777777-7777-4777-a777-000000000001',
  },
};

// Safe synthetic development password applied to all local identities
// (Meets Supabase complexity requirements; never used in production)
const SYNTHETIC_DEV_PASSWORD = 'SyntheticPassword2026!#Dev';

export interface SeedSummary {
  hospitalsCount: number;
  authUsersCount: number;
  patientsCount: number;
  doctorsCount: number;
  staffCount: number;
  recordsCount: number;
  consentRequestsCount: number;
  consentsCount: number;
  emergencySessionsCount: number;
  targetUrl: string;
}

/**
 * Validates target Supabase URL to guarantee it is strictly local.
 */
export function validateLocalSeedTarget(url: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: seed_local_integration cannot run in production environment (NODE_ENV=production).');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (err) {
    throw new Error(`FATAL: Invalid Supabase URL provided: ${url}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocal = hostname === '127.0.0.1' || hostname === 'localhost';

  if (!isLocal || hostname.includes('supabase.co')) {
    throw new Error(
      `FATAL: Remote Supabase URL detected (${hostname}). seed_local_integration is strictly restricted to local development (127.0.0.1/localhost).`
    );
  }
}

/**
 * Creates an authorized local Supabase client with fail-closed URL validation.
 */
export function getLocalSeedClient(customUrl?: string, customServiceKey?: string): SupabaseClient {
  const targetUrl = customUrl || process.env.LOCAL_SUPABASE_URL || LOCAL_SUPABASE_DEFAULT_URL;
  validateLocalSeedTarget(targetUrl);

  const serviceKey =
    customServiceKey || process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY || LOCAL_SUPABASE_DEFAULT_SERVICE_KEY;

  return createClient(targetUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Ensures an auth user exists in local Supabase Auth idempotently.
 */
async function ensureAuthUser(
  supabase: SupabaseClient,
  id: string,
  email: string,
  fullName: string,
  role: string
): Promise<string> {
  // Check if user already exists
  const { data: listData, error: listError } = await supabase.auth.admin.listUsers();
  if (listError) {
    throw new Error(`Failed to list local auth users: ${listError.message}`);
  }

  const existing = listData.users.find((u) => u.id === id || u.email?.toLowerCase() === email.toLowerCase());

  if (existing) {
    // Update user metadata and password to maintain consistency
    const { error: updateError } = await supabase.auth.admin.updateUserById(existing.id, {
      password: SYNTHETIC_DEV_PASSWORD,
      user_metadata: { full_name: fullName, role },
      email_confirm: true,
    });
    if (updateError) {
      throw new Error(`Failed to update existing auth user ${email}: ${updateError.message}`);
    }
    return existing.id;
  }

  // Create new user with deterministic ID
  const { data: createData, error: createError } = await supabase.auth.admin.createUser({
    id,
    email,
    password: SYNTHETIC_DEV_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });

  if (createError || !createData.user) {
    throw new Error(`Failed to create local auth user ${email}: ${createError?.message}`);
  }

  return createData.user.id;
}

/**
 * Executes the complete local synthetic seed pipeline idempotently.
 */
export async function seedLocalIntegration(options: { verbose?: boolean } = {}): Promise<SeedSummary> {
  const verbose = options.verbose ?? true;
  const targetUrl = process.env.LOCAL_SUPABASE_URL || LOCAL_SUPABASE_DEFAULT_URL;
  validateLocalSeedTarget(targetUrl);

  const supabase = getLocalSeedClient();

  if (verbose) {
    console.log('------------------------------------------------------------');
    console.log('ABEHA — Local Integration Synthetic Seed Pipeline (Phase 5)');
    console.log(`Target: ${targetUrl} (Strictly Local)`);
    console.log('------------------------------------------------------------');
  }

  // 1. Seed Synthetic Hospitals
  const hospitals = [
    {
      id: SEED_IDS.hospitals.hospitalA,
      name: 'Apollo Multi-Specialty & Trauma Hospital (Hospital A - Synthetic)',
      registration_number: 'HOSP-REG-BLR-001-DEMO',
      address: '154/11 Bannerghatta Main Road',
      city: 'Bangalore',
      state: 'Karnataka',
      pin_code: '560076',
      phone: '+91-80-2630-4001',
      email: 'info@hospital-a.synthetic.local',
      type: 'private' as const,
      bed_count: 250,
      is_active: true,
    },
    {
      id: SEED_IDS.hospitals.hospitalB,
      name: 'Manipal Emergency & Critical Care Hospital (Hospital B - Synthetic)',
      registration_number: 'HOSP-REG-BLR-002-DEMO',
      address: '98 HAL Old Airport Road',
      city: 'Bangalore',
      state: 'Karnataka',
      pin_code: '560017',
      phone: '+91-80-2502-4002',
      email: 'info@hospital-b.synthetic.local',
      type: 'private' as const,
      bed_count: 180,
      is_active: true,
    },
  ];

  for (const h of hospitals) {
    const { error } = await supabase.from('hospitals').upsert(h, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert hospital ${h.name}: ${error.message}`);
  }

  // 2. Seed Synthetic Auth Identities
  const identities = [
    {
      id: SEED_IDS.authUsers.alicePatient,
      email: 'alice.patient@abeha.local',
      fullName: 'Alice Patient (Synthetic Persona)',
      role: 'patient',
    },
    {
      id: SEED_IDS.authUsers.bobDoctor,
      email: 'bob.doctor@abeha.local',
      fullName: 'Dr. Bob Attending (Synthetic Persona)',
      role: 'doctor',
    },
    {
      id: SEED_IDS.authUsers.carolSupervisor,
      email: 'carol.supervisor@abeha.local',
      fullName: 'Carol Supervisor (Synthetic Persona)',
      role: 'hospital_staff',
    },
    {
      id: SEED_IDS.authUsers.daveDoctor,
      email: 'dave.doctor@abeha.local',
      fullName: 'Dr. Dave Clinician (Synthetic Persona)',
      role: 'doctor',
    },
    {
      id: SEED_IDS.authUsers.admin,
      email: 'admin@abeha.local',
      fullName: 'System Administrator (Synthetic Persona)',
      role: 'admin',
    },
  ];

  for (const ident of identities) {
    await ensureAuthUser(supabase, ident.id, ident.email, ident.fullName, ident.role);
  }

  // 3. Seed users_profile records
  for (const ident of identities) {
    const { error } = await supabase.from('users_profile').upsert(
      {
        user_id: ident.id,
        email: ident.email,
        full_name: ident.fullName,
        role: ident.role as any,
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(`Failed to upsert user_profile for ${ident.email}: ${error.message}`);
  }

  // 4. Seed Domain Entities: Patient Alice
  const patientAlice = {
    id: SEED_IDS.entities.alicePatient,
    user_id: SEED_IDS.authUsers.alicePatient,
    full_name: 'Alice Patient (Synthetic Persona)',
    date_of_birth: '1994-06-15',
    gender: 'female' as const,
    blood_type: 'O+' as const,
    phone_number: '+91-98765-43210',
    address: '42 Indiranagar 100ft Road',
    city: 'Bangalore',
    state: 'Karnataka',
    pin_code: '560038',
    allergies: 'Penicillin, Aspirin (Mild Urticaria)',
    chronic_conditions: 'Mild Asthma',
    current_medications: 'Salbutamol Inhaler (as needed)',
    abha_id: '91-1111-2222-3333', // Simulated format
    primary_hospital_id: SEED_IDS.hospitals.hospitalA,
    is_active: true,
  };

  const { error: patientError } = await supabase.from('patients').upsert(patientAlice, { onConflict: 'id' });
  if (patientError) throw new Error(`Failed to upsert patient: ${patientError.message}`);

  // Emergency contact for Alice
  const emergencyContact = {
    id: SEED_IDS.entities.aliceContact,
    patient_id: SEED_IDS.entities.alicePatient,
    name: 'Bob Guardian (Synthetic Next-of-Kin)',
    relationship: 'Spouse',
    phone: '+91-98765-43211',
    email: 'bob.guardian@abeha.local',
    is_primary: true,
  };
  const { error: contactError } = await supabase.from('emergency_contacts').upsert(emergencyContact, { onConflict: 'id' });
  if (contactError) throw new Error(`Failed to upsert emergency contact: ${contactError.message}`);

  // 5. Seed Domain Entities: Clinicians & Staff
  const doctors = [
    {
      id: SEED_IDS.entities.bobDoctor,
      user_id: SEED_IDS.authUsers.bobDoctor,
      hospital_id: SEED_IDS.hospitals.hospitalA,
      full_name: 'Dr. Bob Attending (Synthetic Persona)',
      specialization: 'Emergency & Critical Trauma Medicine',
      registration_number: 'KMC-DOC-10001-DEMO',
      phone: '+91-98765-10001',
    },
    {
      id: SEED_IDS.entities.daveDoctor,
      user_id: SEED_IDS.authUsers.daveDoctor,
      hospital_id: SEED_IDS.hospitals.hospitalB,
      full_name: 'Dr. Dave Clinician (Synthetic Persona)',
      specialization: 'Critical Care & Resuscitation',
      registration_number: 'KMC-DOC-20002-DEMO',
      phone: '+91-98765-20002',
    },
  ];

  for (const doc of doctors) {
    const { error } = await supabase.from('doctors').upsert(doc, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert doctor ${doc.full_name}: ${error.message}`);
  }

  const staffCarol = {
    id: SEED_IDS.entities.carolStaff,
    user_id: SEED_IDS.authUsers.carolSupervisor,
    hospital_id: SEED_IDS.hospitals.hospitalA,
    role_title: 'Emergency Medical Supervisor',
  };
  const { error: staffError } = await supabase.from('hospital_staff').upsert(staffCarol, { onConflict: 'id' });
  if (staffError) throw new Error(`Failed to upsert staff: ${staffError.message}`);

  // 6. Seed Synthetic Medical Records (Distinct Record Types)
  // Mock encryption references & synthetic IPFS CIDs prevent mistaking metadata for decryptable clinical files
  const medicalRecords = [
    {
      id: SEED_IDS.medicalRecords.labReport,
      patient_id: SEED_IDS.entities.alicePatient,
      hospital_id: SEED_IDS.hospitals.hospitalA,
      uploaded_by: SEED_IDS.authUsers.bobDoctor,
      title: 'Complete Blood Count & Liver Function Diagnostic Panel (Synthetic)',
      record_type: 'lab_report' as const,
      record_date: '2026-08-10',
      description: 'Routine trauma admission blood work showing normal platelet and hemoglobin counts. Synthetic sample.',
      doctor_name: 'Dr. Bob Attending',
      tags: ['trauma', 'hematology', 'cbc', 'synthetic'],
      file_name: 'synthetic_cbc_panel_alice.pdf',
      file_size: 142850,
      file_mime_type: 'application/pdf',
      is_encrypted: true,
      encryption_key_ref: 'mock:key_ref:synthetic_aes256_cbc:iv:0123456789abcdef0123456789abcdef',
      ipfs_cid: 'mock:ipfs:bafybeicbcpanelexample00000000000000000000000000000000001',
      ipfs_url: 'http://127.0.0.1:8080/ipfs/bafybeicbcpanelexample00000000000000000000000000000000001',
      is_active: true,
    },
    {
      id: SEED_IDS.medicalRecords.radiology,
      patient_id: SEED_IDS.entities.alicePatient,
      hospital_id: SEED_IDS.hospitals.hospitalA,
      uploaded_by: SEED_IDS.authUsers.bobDoctor,
      title: 'Non-Contrast Computed Tomography Head & Cervical Spine (Synthetic)',
      record_type: 'radiology' as const,
      record_date: '2026-08-11',
      description: 'CT trauma scan ruling out acute intracranial hemorrhage or cervical fracture. Synthetic sample.',
      doctor_name: 'Dr. Bob Attending',
      tags: ['radiology', 'ct-scan', 'trauma', 'synthetic'],
      file_name: 'synthetic_ct_head_alice.pdf',
      file_size: 5242880,
      file_mime_type: 'application/pdf',
      is_encrypted: true,
      encryption_key_ref: 'mock:key_ref:synthetic_aes256_cbc:iv:abcdef0123456789abcdef0123456789',
      ipfs_cid: 'mock:ipfs:bafybeictheadexample000000000000000000000000000000000002',
      ipfs_url: 'http://127.0.0.1:8080/ipfs/bafybeictheadexample000000000000000000000000000000000002',
      is_active: true,
    },
    {
      id: SEED_IDS.medicalRecords.dischargeSummary,
      patient_id: SEED_IDS.entities.alicePatient,
      hospital_id: SEED_IDS.hospitals.hospitalA,
      uploaded_by: SEED_IDS.authUsers.bobDoctor,
      title: 'Inpatient Trauma Observation & Discharge Clinical Summary (Synthetic)',
      record_type: 'discharge_summary' as const,
      record_date: '2026-08-14',
      description: 'Stable post-observation discharge directive with pain management plan. Synthetic sample.',
      doctor_name: 'Dr. Bob Attending',
      tags: ['discharge', 'clinical-summary', 'synthetic'],
      file_name: 'synthetic_discharge_summary_alice.pdf',
      file_size: 210540,
      file_mime_type: 'application/pdf',
      is_encrypted: true,
      encryption_key_ref: 'mock:key_ref:synthetic_aes256_cbc:iv:9876543210fedcba9876543210fedcba',
      ipfs_cid: 'mock:ipfs:bafybeidischargeexample00000000000000000000000000000000003',
      ipfs_url: 'http://127.0.0.1:8080/ipfs/bafybeidischargeexample00000000000000000000000000000000003',
      is_active: true,
    },
  ];

  for (const mr of medicalRecords) {
    const { error } = await supabase.from('medical_records').upsert(mr as any, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert medical record ${mr.title}: ${error.message}`);
  }

  // 7. Seed Consent Fixtures (Valid, Revoked, Expired, and Implicit Absent)
  const now = new Date();
  const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();

  // Fixture 1: Valid / Active Consent (Doctor Dave for Lab Report)
  const req1 = {
    id: SEED_IDS.consentRequests.valid,
    record_id: SEED_IDS.medicalRecords.labReport,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    patient_id: SEED_IDS.entities.alicePatient,
    reason: 'Specialist second opinion for critical trauma follow-up',
    status: 'approved' as const,
    expires_at: sevenDaysLater,
    responded_at: now.toISOString(),
  };
  const consent1 = {
    id: SEED_IDS.consents.valid,
    request_id: SEED_IDS.consentRequests.valid,
    patient_id: SEED_IDS.entities.alicePatient,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    record_id: SEED_IDS.medicalRecords.labReport,
    granted_at: now.toISOString(),
    expires_at: sevenDaysLater,
    is_active: true,
  };

  // Fixture 2: Revoked Consent (Doctor Dave for Radiology)
  const req2 = {
    id: SEED_IDS.consentRequests.revoked,
    record_id: SEED_IDS.medicalRecords.radiology,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    patient_id: SEED_IDS.entities.alicePatient,
    reason: 'Radiological consultation review',
    status: 'revoked' as const,
    expires_at: sevenDaysLater,
    responded_at: twoDaysAgo,
  };
  const consent2 = {
    id: SEED_IDS.consents.revoked,
    request_id: SEED_IDS.consentRequests.revoked,
    patient_id: SEED_IDS.entities.alicePatient,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    record_id: SEED_IDS.medicalRecords.radiology,
    granted_at: twoDaysAgo,
    expires_at: sevenDaysLater,
    is_active: false, // Explicitly revoked
  };

  // Fixture 3: Expired Consent (Doctor Dave for Discharge Summary)
  const req3 = {
    id: SEED_IDS.consentRequests.expired,
    record_id: SEED_IDS.medicalRecords.dischargeSummary,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    patient_id: SEED_IDS.entities.alicePatient,
    reason: 'Post-discharge follow-up cross-reference',
    status: 'expired' as const,
    expires_at: oneDayAgo,
    responded_at: eightDaysAgo,
  };
  const consent3 = {
    id: SEED_IDS.consents.expired,
    request_id: SEED_IDS.consentRequests.expired,
    patient_id: SEED_IDS.entities.alicePatient,
    requester_id: SEED_IDS.authUsers.daveDoctor,
    record_id: SEED_IDS.medicalRecords.dischargeSummary,
    granted_at: eightDaysAgo,
    expires_at: oneDayAgo, // Explicitly expired timestamp
    is_active: true,
  };

  const consentRequests = [req1, req2, req3];
  for (const cr of consentRequests) {
    const { error } = await supabase.from('consent_requests').upsert(cr as any, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert consent_request: ${error.message}`);
  }

  const consents = [consent1, consent2, consent3];
  for (const c of consents) {
    const { error } = await supabase.from('consents').upsert(c as any, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert consent: ${error.message}`);
  }

  // 8. Seed Emergency Fixtures (Historical Session for UI/Audit testing)
  const emergencySession = {
    id: SEED_IDS.emergencySessions.historicalSession,
    patient_id: SEED_IDS.entities.alicePatient,
    hospital_id: SEED_IDS.hospitals.hospitalA,
    requester_id: SEED_IDS.authUsers.bobDoctor,
    approved_by: SEED_IDS.authUsers.carolSupervisor,
    reason: 'Simulated prior acute trauma triage admission - baseline historical audit fixture',
    status: 'expired' as const,
    access_type: 'emergency',
    allowed_record_types: ['lab_report', 'radiology', 'discharge_summary'],
    expires_at: twoDaysAgo,
    closed_at: twoDaysAgo,
    closure_reason: 'Trauma stabilized; inpatient observation completed',
  };

  const { error: emError } = await supabase.from('emergency_requests').upsert(emergencySession as any, { onConflict: 'id' });
  if (emError) throw new Error(`Failed to upsert historical emergency session: ${emError.message}`);

  const summary: SeedSummary = {
    hospitalsCount: hospitals.length,
    authUsersCount: identities.length,
    patientsCount: 1,
    doctorsCount: doctors.length,
    staffCount: 1,
    recordsCount: medicalRecords.length,
    consentRequestsCount: consentRequests.length,
    consentsCount: consents.length,
    emergencySessionsCount: 1,
    targetUrl,
  };

  if (verbose) {
    console.log('Seed execution completed successfully:');
    console.log(`- Hospitals seeded:           ${summary.hospitalsCount}`);
    console.log(`- Auth identities seeded:     ${summary.authUsersCount}`);
    console.log(`- Patient records seeded:     ${summary.patientsCount}`);
    console.log(`- Doctor profiles seeded:     ${summary.doctorsCount}`);
    console.log(`- Hospital staff seeded:      ${summary.staffCount}`);
    console.log(`- Medical records seeded:     ${summary.recordsCount}`);
    console.log(`- Consent requests seeded:    ${summary.consentRequestsCount}`);
    console.log(`- Consents seeded:            ${summary.consentsCount} (1 Valid, 1 Revoked, 1 Expired)`);
    console.log(`- Emergency sessions seeded:  ${summary.emergencySessionsCount} (Historical Closed Fixture)`);
    console.log('------------------------------------------------------------');
    console.log('NOTICE: All fixtures are synthetic. Passwords are dev-only and never logged.');
  }

  return summary;
}

// Direct CLI execution
if (require.main === module) {
  seedLocalIntegration({ verbose: true })
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed_local_integration] Error:', err.message || err);
      process.exit(1);
    });
}
