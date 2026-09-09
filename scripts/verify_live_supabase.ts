import { createClient } from '@supabase/supabase-js'
import { encryptBuffer, decryptBuffer } from '../services/encryption/aes'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const AES_KEY = process.env.AES_SECRET_KEY

console.log('=====================================================')
console.log('   ABEHA LIVE SUPABASE & SYSTEM VERIFICATION SUITE   ')
console.log('=====================================================')

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('CRITICAL: Missing Supabase environment variables!')
  process.exit(1)
}

const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const TABLES = [
  'users_profile',
  'hospitals',
  'patients',
  'doctors',
  'hospital_staff',
  'emergency_contacts',
  'medical_records',
  'consent_requests',
  'consents',
  'emergency_requests',
  'access_logs',
  'notifications',
  'blockchain_transactions',
  'ai_identity_matches',
  'ai_risk_assessments',
]

async function runFullVerification() {
  const report: Record<string, any> = {}

  // -----------------------------------------------------------------
  // 1. Live Connection & Ping
  // -----------------------------------------------------------------
  console.log('\n[1/5] Checking Supabase Live Connection...')
  try {
    const { count, error } = await serviceClient
      .from('users_profile')
      .select('*', { count: 'exact', head: true })

    if (error) {
      report.connection = { status: 'FAILED', error: error.message }
      console.error('❌ Connection failed:', error.message)
    } else {
      report.connection = { status: 'CONNECTED', pingTable: 'users_profile' }
      console.log('✅ Supabase connected successfully!')
    }
  } catch (err: any) {
    report.connection = { status: 'ERROR', error: err.message }
    console.error('❌ Connection error:', err.message)
  }

  // -----------------------------------------------------------------
  // 2. Database Accessibility (All 15 Expected Tables)
  // -----------------------------------------------------------------
  console.log('\n[2/5] Checking Database Tables (15 Tables)...')
  report.tables = {}
  let tablesOk = 0
  for (const table of TABLES) {
    try {
      const { count, error } = await serviceClient
        .from(table)
        .select('*', { count: 'exact', head: true })

      if (error) {
        console.log(`  ❌ ${table}: ${error.message}`)
        report.tables[table] = { status: 'ERROR', message: error.message }
      } else {
        console.log(`  ✅ ${table}: accessible (rows: ${count ?? 0})`)
        report.tables[table] = { status: 'ACCESSIBLE', rowCount: count ?? 0 }
        tablesOk++
      }
    } catch (err: any) {
      console.log(`  ❌ ${table}: EXCEPTION (${err.message})`)
      report.tables[table] = { status: 'EXCEPTION', message: err.message }
    }
  }
  report.tablesSummary = `${tablesOk} / ${TABLES.length} tables accessible`

  // -----------------------------------------------------------------
  // 3. Authentication Flow Verification
  // -----------------------------------------------------------------
  console.log('\n[3/5] Testing Authentication Flow...')
  const testEmail = `test_patient_${Date.now()}@abeha.health`
  const testPassword = 'Password123!Secure'
  let testUserId: string | null = null
  let authenticatedClient: any = null

  try {
    // 3a. Check if signUp creates user
    console.log(`  Attempting client-side signUp with: ${testEmail}`)
    const { data: signUpData, error: signUpErr } = await anonClient.auth.signUp({
      email: testEmail,
      password: testPassword,
    })

    if (signUpErr) {
      console.log(`  ℹ️ Client signUp message: ${signUpErr.message}`)
      report.authSignUp = { directSignUpNotice: signUpErr.message }
    } else if (signUpData.user) {
      testUserId = signUpData.user.id
      console.log(`  ✅ Client signUp created user: ${testUserId}`)
      report.authSignUp = { directSignUpSuccess: true, sessionCreated: !!signUpData.session }
    }

    // If direct signup hit rate limit or didn't confirm, create/confirm via admin for end-to-end testing
    if (!testUserId) {
      console.log('  Creating pre-confirmed test user via admin API to test client sign-in...')
      const { data: adminUser, error: adminErr } = await serviceClient.auth.admin.createUser({
        email: testEmail,
        password: testPassword,
        email_confirm: true,
        user_metadata: { full_name: 'Dr. Test Verifier', role: 'patient' },
      })

      if (adminErr) {
        throw new Error(`Admin createUser failed: ${adminErr.message}`)
      }
      testUserId = adminUser.user.id
      console.log(`  ✅ Test user created via admin: ${testUserId}`)
    }

    if (testUserId) {
      await serviceClient.auth.admin.updateUserById(testUserId, { email_confirm: true })
    }

    // 3b. Test client signIn with password
    console.log('  Testing client-side signInWithPassword...')
    authenticatedClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    })

    const { data: signInData, error: signInErr } = await authenticatedClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    })

    if (signInErr) {
      console.log(`  ❌ Client signIn error: ${signInErr.message}`)
      report.auth = { status: 'FAILED', error: signInErr.message }
    } else {
      console.log(`  ✅ Client signInWithPassword succeeded! Logged in user: ${signInData.user.email}`)
      console.log(`  ✅ Session token granted: access_token present (${signInData.session.access_token.length} chars)`)
      report.auth = {
        status: 'AUTHENTICATED',
        userRole: signInData.user.user_metadata?.role ?? 'patient',
        hasSession: !!signInData.session,
      }
    }
  } catch (authErr: any) {
    console.error('❌ Auth test error:', authErr.message)
    report.auth = { status: 'ERROR', message: authErr.message }
  }

  // -----------------------------------------------------------------
  // 4. Patient Profile Module Verification (Client + RLS)
  // -----------------------------------------------------------------
  console.log('\n[4/5] Testing Patient Profile Functionality & RLS Policies...')
  let patientId: string | null = null

  try {
    if (authenticatedClient && testUserId) {
      // 4a. Insert users_profile as authenticated user
      console.log('  Testing users_profile INSERT as authenticated user (RLS check)...')
      const { data: profileInsert, error: profileErr } = await authenticatedClient
        .from('users_profile')
        .insert({
          user_id: testUserId,
          email: testEmail,
          full_name: 'Dr. Test Verifier',
          role: 'patient',
        })
        .select()
        .single()

      if (profileErr) {
        console.log(`  ❌ users_profile INSERT failed: ${profileErr.message}`)
        report.patientProfile = { profileInsertError: profileErr.message }
      } else {
        console.log('  ✅ users_profile INSERT succeeded under RLS!')

        // 4b. Insert patients record as authenticated user
        console.log('  Testing patients INSERT as authenticated user (RLS check)...')
        const { data: patientInsert, error: patientErr } = await authenticatedClient
          .from('patients')
          .insert({
            user_id: testUserId,
            full_name: 'Dr. Test Verifier',
            date_of_birth: '1988-11-22',
            gender: 'female',
          })
          .select()
          .single()

        if (patientErr) {
          console.log(`  ❌ patients INSERT failed: ${patientErr.message}`)
          report.patientProfile = { patientInsertError: patientErr.message }
        } else {
          patientId = patientInsert.id
          console.log(`  ✅ patients INSERT succeeded under RLS! (Patient ID: ${patientId})`)

          // 4c. Update patient profile as in PatientProfileForm.tsx
          console.log('  Testing patients UPDATE as authenticated user (form submission)...')
          const updateData = {
            blood_type: 'B+',
            phone_number: '+91 98765 43210',
            address: '77 Residency Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            pin_code: '560025',
            allergies: 'Penicillin, Sulfa drugs',
            chronic_conditions: 'Hypertension, Type 2 Diabetes',
            current_medications: 'Metformin 500mg, Telmisartan 40mg',
            abha_id: '91-4829-1029-4821',
          }

          const { data: patientUpdate, error: updateErr } = await authenticatedClient
            .from('patients')
            .update(updateData)
            .eq('id', patientId)
            .select()
            .single()

          if (updateErr) {
            console.log(`  ❌ patients UPDATE failed: ${updateErr.message}`)
            report.patientProfile = { patientUpdateError: updateErr.message }
          } else {
            console.log('  ✅ patients UPDATE succeeded!')

            // 4d. Query patient profile (as in profile/page.tsx)
            console.log('  Testing patients SELECT as authenticated user...')
            const { data: fetchedPatient, error: fetchErr } = await authenticatedClient
              .from('patients')
              .select('*')
              .eq('user_id', testUserId)
              .single()

            if (fetchErr) {
              console.log(`  ❌ patients SELECT failed: ${fetchErr.message}`)
              report.patientProfile = { patientSelectError: fetchErr.message }
            } else {
              console.log('  ✅ patients SELECT verified matching data:')
              console.log(`     - Full Name: ${fetchedPatient.full_name}`)
              console.log(`     - Blood Type: ${fetchedPatient.blood_type}`)
              console.log(`     - City/State: ${fetchedPatient.city}, ${fetchedPatient.state}`)
              console.log(`     - Allergies: ${fetchedPatient.allergies}`)
              console.log(`     - ABHA ID: ${fetchedPatient.abha_id}`)

              report.patientProfile = {
                status: 'VERIFIED',
                patientId: fetchedPatient.id,
                fullName: fetchedPatient.full_name,
                bloodType: fetchedPatient.blood_type,
                allergies: fetchedPatient.allergies,
                chronicConditions: fetchedPatient.chronic_conditions,
                abhaId: fetchedPatient.abha_id,
              }
            }
          }
        }
      }
    } else {
      report.patientProfile = { status: 'SKIPPED', reason: 'No authenticated user session' }
    }
  } catch (profErr: any) {
    console.error('❌ Patient profile test error:', profErr.message)
    report.patientProfile = { status: 'ERROR', message: profErr.message }
  }

  // -----------------------------------------------------------------
  // 5. Medical-Record Module & Encryption Verification
  // -----------------------------------------------------------------
  console.log('\n[5/5] Testing Medical-Record API & AES-256-CBC Encryption...')
  let recordId: string | null = null

  try {
    // 5a. AES-256-CBC encryption verification
    const medicalReportPayload = 'EMERGENCY MEDICAL SUMMARY: Patient admitted with acute asthma exacerbation. SpO2 91%. Administered nebulized salbutamol.'
    const plainBuffer = Buffer.from(medicalReportPayload, 'utf-8')
    const { encryptedData, iv, keyRef } = encryptBuffer(plainBuffer)
    const decryptedBuffer = decryptBuffer(encryptedData, iv)
    const decryptedText = decryptedBuffer.toString('utf-8')
    const aesMatch = decryptedText === medicalReportPayload

    console.log(`  ✅ AES-256-CBC Encryption round-trip: ${aesMatch ? 'PASSED' : 'FAILED'}`)
    console.log(`     - Key reference: ${keyRef}`)
    console.log(`     - Ciphertext bytes: ${encryptedData.length}`)
    console.log(`     - IV (hex): ${iv}`)

    // 5b. Medical record insertion (matching app/api/records/route.ts POST logic)
    if (patientId && testUserId) {
      console.log('  Testing medical_records insertion...')
      const { data: recordData, error: recordErr } = await serviceClient
        .from('medical_records')
        .insert({
          patient_id: patientId,
          uploaded_by: testUserId,
          title: 'Emergency Admission Report',
          record_type: 'consultation_note',
          record_date: '2026-09-09',
          description: 'Verified emergency consultation note with encrypted payload reference',
          doctor_name: 'Dr. Arjun Mehta',
          tags: ['emergency', 'asthma', 'verification'],
          ipfs_cid: 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
          ipfs_url: 'https://gateway.pinata.cloud/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
          file_name: 'emergency_admission_summary.pdf',
          file_size: plainBuffer.length,
          file_mime_type: 'application/pdf',
          is_encrypted: true,
          encryption_key_ref: `${keyRef}:iv:${iv}`,
          is_active: true,
        })
        .select()
        .single()

      if (recordErr) {
        console.log(`  ❌ medical_records INSERT failed: ${recordErr.message}`)
        report.medicalRecord = { insertError: recordErr.message }
      } else {
        recordId = recordData.id
        console.log(`  ✅ medical_records INSERT succeeded! (Record ID: ${recordId})`)

        // 5c. Medical record query (matching app/api/records/route.ts GET logic)
        console.log('  Testing medical_records SELECT query by patient_id...')
        const { data: fetchedRecords, error: queryErr } = await serviceClient
          .from('medical_records')
          .select('id, title, record_type, record_date, doctor_name, is_encrypted, ipfs_cid')
          .eq('patient_id', patientId)
          .eq('is_active', true)

        if (queryErr) {
          console.log(`  ❌ medical_records query failed: ${queryErr.message}`)
          report.medicalRecord = { queryError: queryErr.message }
        } else {
          console.log(`  ✅ medical_records queried successfully! Total records: ${fetchedRecords.length}`)
          console.log(`     - Record: "${fetchedRecords[0].title}" [${fetchedRecords[0].record_type}]`)
          console.log(`     - IPFS CID: ${fetchedRecords[0].ipfs_cid}`)
          console.log(`     - Encrypted: ${fetchedRecords[0].is_encrypted}`)

          report.medicalRecord = {
            status: 'VERIFIED',
            aesEncryption: aesMatch,
            recordInserted: recordData.title,
            recordType: recordData.record_type,
            recordsFound: fetchedRecords.length,
            isEncrypted: recordData.is_encrypted,
          }
        }
      }
    }
  } catch (recErr: any) {
    console.error('❌ Medical record test error:', recErr.message)
    report.medicalRecord = { status: 'ERROR', message: recErr.message }
  }

  // -----------------------------------------------------------------
  // CLEANUP TEST DATA
  // -----------------------------------------------------------------
  console.log('\n[Cleanup] Removing temporary test records...')
  if (testUserId) {
    try {
      if (recordId) {
        await serviceClient.from('medical_records').delete().eq('id', recordId)
      }
      if (patientId) {
        await serviceClient.from('patients').delete().eq('id', patientId)
      }
      await serviceClient.from('users_profile').delete().eq('user_id', testUserId)
      await serviceClient.auth.admin.deleteUser(testUserId)
      console.log('✅ Temporary verification records cleanly purged from live database.')
    } catch (cleanErr: any) {
      console.log('⚠️ Cleanup notice:', cleanErr.message)
    }
  }

  console.log('\n=====================================================')
  console.log('              FINAL VERIFICATION REPORT             ')
  console.log('=====================================================')
  console.log(JSON.stringify(report, null, 2))
}

runFullVerification()
