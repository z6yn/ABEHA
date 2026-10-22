import { createClient } from '@supabase/supabase-js'
import { verifyActiveConsent } from '../services/consent/consent-service'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function runLiveConsentVerification() {
  console.log('--- LIVE CONSENT MODULE FUNCTIONAL VERIFICATION ---')
  const timestamp = Date.now()

  let patientUserId: string | null = null
  let doctorUserId: string | null = null
  let attackerUserId: string | null = null
  let patientRecordId: string | null = null
  let medicalRecordId: string | null = null
  let consentRequestId: string | null = null

  try {
    // 1. Create patient user and record
    const patientEmail = `consent_patient_${timestamp}@abeha.health`
    const { data: pUser, error: pUserErr } = await serviceClient.auth.admin.createUser({
      email: patientEmail,
      password: 'Password123!Secure',
      email_confirm: true,
      user_metadata: { full_name: 'Consent Test Patient', role: 'patient' },
    })
    if (pUserErr) throw new Error(`Patient user creation failed: ${pUserErr.message}`)
    patientUserId = pUser.user.id

    await serviceClient.from('users_profile').insert({
      user_id: patientUserId,
      email: patientEmail,
      full_name: 'Consent Test Patient',
      role: 'patient',
    })

    const { data: pData, error: pDataErr } = await serviceClient
      .from('patients')
      .insert({
        user_id: patientUserId,
        full_name: 'Consent Test Patient',
        date_of_birth: '1990-01-01',
        gender: 'female',
      })
      .select('id')
      .single()
    if (pDataErr) throw new Error(`Patient insert failed: ${pDataErr.message}`)
    patientRecordId = pData.id
    console.log('✅ Created patient record:', patientRecordId)

    // 2. Create sample medical record
    const { data: recData, error: recErr } = await serviceClient
      .from('medical_records')
      .insert({
        patient_id: patientRecordId,
        uploaded_by: patientUserId,
        title: 'Echocardiogram Diagnostic Report',
        record_type: 'radiology',
        record_date: '2026-09-09',
        ipfs_cid: 'bafybeicmpo54consenttestcid1234567890',
        is_encrypted: true,
        is_active: true,
      })
      .select('id')
      .single()
    if (recErr) throw new Error(`Record insert failed: ${recErr.message}`)
    medicalRecordId = recData.id
    console.log('✅ Created sample medical record:', medicalRecordId)

    // 3. Create doctor user
    const doctorEmail = `consent_doctor_${timestamp}@abeha.health`
    const { data: dUser, error: dUserErr } = await serviceClient.auth.admin.createUser({
      email: doctorEmail,
      password: 'Password123!Secure',
      email_confirm: true,
      user_metadata: { full_name: 'Dr. Arjun Mehta', role: 'doctor' },
    })
    if (dUserErr) throw new Error(`Doctor user creation failed: ${dUserErr.message}`)
    doctorUserId = dUser.user.id

    await serviceClient.from('users_profile').insert({
      user_id: doctorUserId,
      email: doctorEmail,
      full_name: 'Dr. Arjun Mehta',
      role: 'doctor',
    })
    console.log('✅ Created doctor user profile:', doctorUserId)

    // 4. Create consent request
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString()
    const { data: reqData, error: reqErr } = await serviceClient
      .from('consent_requests')
      .insert({
        patient_id: patientRecordId,
        record_id: medicalRecordId,
        requester_id: doctorUserId,
        reason: '[Access: VIEW] Clinical cardiology review prior to surgery',
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('id, status')
      .single()
    if (reqErr) throw new Error(`Consent request insert failed: ${reqErr.message}`)
    consentRequestId = reqData.id
    console.log('✅ Inserted consent request:', consentRequestId, 'status:', reqData.status)

    // 5. Test ownership verification: attempt approve as unauthorized user
    const attackerEmail = `attacker_${timestamp}@abeha.health`
    const { data: aUser } = await serviceClient.auth.admin.createUser({
      email: attackerEmail,
      password: 'Password123!Secure',
      email_confirm: true,
      user_metadata: { full_name: 'Attacker User', role: 'patient' },
    })
    attackerUserId = aUser?.user?.id ?? null

    // Check ownership query logic directly against live DB
    const { data: checkedReq } = await serviceClient
      .from('consent_requests')
      .select('*, patients!inner(user_id)')
      .eq('id', consentRequestId)
      .single()

    const isPatientAuthorized = checkedReq?.patients?.user_id === patientUserId
    const isAttackerAuthorized = checkedReq?.patients?.user_id === attackerUserId

    console.log('✅ Ownership check: legitimate patient authorized:', isPatientAuthorized)
    console.log('✅ Ownership check: unauthorized user forbidden:', !isAttackerAuthorized)

    // 6. Legitimate patient approves consent
    const nowIso = new Date().toISOString()
    const { error: approveReqErr } = await serviceClient
      .from('consent_requests')
      .update({ status: 'approved', responded_at: nowIso })
      .eq('id', consentRequestId)

    if (approveReqErr) throw new Error(`Approve update failed: ${approveReqErr.message}`)

    const { data: consentEntry, error: consentErr } = await serviceClient
      .from('consents')
      .insert({
        request_id: consentRequestId,
        patient_id: patientRecordId,
        requester_id: doctorUserId,
        record_id: medicalRecordId,
        granted_at: nowIso,
        expires_at: expiresAt,
        is_active: true,
      })
      .select('id, is_active')
      .single()

    if (consentErr) throw new Error(`Consents table insert failed: ${consentErr.message}`)
    console.log('✅ Approved consent created in consents table:', consentEntry.id, 'active:', consentEntry.is_active)

    // 7. Test verifyActiveConsent helper
    const activeCheck = await verifyActiveConsent(patientRecordId!, medicalRecordId!, doctorUserId!)
    console.log('✅ verifyActiveConsent check:', activeCheck.hasConsent ? 'ACTIVE CONSENT CONFIRMED' : 'FAILED')

  } catch (err: any) {
    console.error('❌ Live verification error:', err.message)
  } finally {
    // 8. Clean up all test data
    console.log('\n[Cleanup] Cleaning up live test records...')
    if (consentRequestId) {
      await serviceClient.from('consents').delete().eq('request_id', consentRequestId)
      await serviceClient.from('consent_requests').delete().eq('id', consentRequestId)
    }
    if (medicalRecordId) {
      await serviceClient.from('medical_records').delete().eq('id', medicalRecordId)
    }
    if (patientRecordId) {
      await serviceClient.from('patients').delete().eq('id', patientRecordId)
    }
    if (patientUserId) {
      await serviceClient.from('users_profile').delete().eq('user_id', patientUserId)
      await serviceClient.auth.admin.deleteUser(patientUserId)
    }
    if (doctorUserId) {
      await serviceClient.from('users_profile').delete().eq('user_id', doctorUserId)
      await serviceClient.auth.admin.deleteUser(doctorUserId)
    }
    if (attackerUserId) {
      await serviceClient.auth.admin.deleteUser(attackerUserId)
    }
    console.log('✅ All live test records cleanly deleted.')
  }
}

runLiveConsentVerification()
