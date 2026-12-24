/**
 * Development-Only Synthetic Demonstration Engine for ABEHA Phase 4.
 *
 * Provides safe in-memory data for UI testing and academic prototype demonstration
 * without contacting remote Supabase, modifying database state, or broadcasting EVM transactions.
 * Strictly prohibited in production environments.
 */

import { type EmergencySessionDTO, type MedicalRecordSafeDTO } from './client-api';
import { type RecordType } from '@/lib/utils';

export function isSyntheticDemoAllowed(): boolean {
  return process.env.NODE_ENV !== 'production';
}

export interface SyntheticPatient {
  id: string;
  full_name: string;
  abha_id: string;
  blood_type: string;
  allergies: string;
  chronic_conditions: string;
}

export interface SyntheticHospital {
  id: string;
  name: string;
  city: string;
}

export interface SyntheticPractitioner {
  id: string;
  full_name: string;
  role: 'doctor' | 'emergency_personnel' | 'hospital_staff' | 'admin';
  hospital_id: string;
  title: string;
}

export const DEMO_HOSPITALS: SyntheticHospital[] = [
  {
    id: 'hosp-apollo-trauma-demo',
    name: 'Apollo Level-1 Trauma Center (Synthetic Demo)',
    city: 'Bangalore',
  },
  {
    id: 'hosp-manipal-emergency-demo',
    name: 'Manipal Emergency & Critical Care (Synthetic Demo)',
    city: 'Bangalore',
  },
];

export const DEMO_PATIENTS: SyntheticPatient[] = [
  {
    id: 'pat-rahul-sharma-demo',
    full_name: 'Rahul Sharma (Synthetic Persona)',
    abha_id: '91-1234-5678-9012',
    blood_type: 'O+',
    allergies: 'Penicillin, Cephalosporins (Severe Anaphylaxis)',
    chronic_conditions: 'Type 2 Diabetes, Mild Hypertension',
  },
  {
    id: 'pat-ananya-iyer-demo',
    full_name: 'Ananya Iyer (Synthetic Persona)',
    abha_id: '91-9876-5432-1098',
    blood_type: 'B-',
    allergies: 'Latex, Aspirin',
    chronic_conditions: 'Asthma (Steroid responsive)',
  },
];

export const DEMO_PRACTITIONERS: SyntheticPractitioner[] = [
  {
    id: 'user-dr-vikram-seth-demo',
    full_name: 'Dr. Vikram Seth (Emergency Attending)',
    role: 'doctor',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Attending Emergency Physician',
  },
  {
    id: 'user-dr-priya-nair-demo',
    full_name: 'Dr. Priya Nair (Supervisory Director)',
    role: 'hospital_staff',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Clinical Director & Two-Person Supervisor',
  },
  {
    id: 'user-er-staff-karan-demo',
    full_name: 'Karan Mehra (ER Coordinator)',
    role: 'emergency_personnel',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Emergency Triage Coordinator',
  },
];

export const DEMO_RECORDS: MedicalRecordSafeDTO[] = [
  {
    id: 'rec-mri-head-demo',
    patient_id: 'pat-rahul-sharma-demo',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Pre-operative Brain MRI & Contrast Angiography',
    record_type: 'radiology',
    description: 'Acute right temporal contusion with 4mm midline shift observed.',
    doctor_name: 'Dr. Ramesh Kumar (Radiology)',
    record_date: '2026-10-20',
    tags: ['trauma', 'mri', 'critical'],
    file_name: 'mri_cranial_trauma_protocol.dcm',
    file_size: 45200000,
    file_mime_type: 'application/dicom',
    is_encrypted: true,
    created_at: '2026-10-20T10:15:00Z',
  },
  {
    id: 'rec-blood-lab-demo',
    patient_id: 'pat-rahul-sharma-demo',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Trauma Blood Panel & Compatibility Cross-Match',
    record_type: 'lab_report',
    description: 'Confirmed O+ compatibility; standard cross-match pack prepared.',
    doctor_name: 'Dr. Sunita Rao (Pathology)',
    record_date: '2026-10-25',
    tags: ['blood_match', 'emergency'],
    file_name: 'crossmatch_transfusion_panel.pdf',
    file_size: 1450000,
    file_mime_type: 'application/pdf',
    is_encrypted: true,
    created_at: '2026-10-25T18:30:00Z',
  },
  {
    id: 'rec-discharge-summary-demo',
    patient_id: 'pat-rahul-sharma-demo',
    hospital_id: 'hosp-apollo-trauma-demo',
    title: 'Emergency Laparotomy Discharge Summary (2025)',
    record_type: 'discharge_summary',
    description: 'Exploratory laparotomy following vehicular trauma; stable recovery.',
    doctor_name: 'Dr. Vikram Seth',
    record_date: '2025-05-12',
    tags: ['surgery', 'historical'],
    file_name: 'discharge_summary_surgical.pdf',
    file_size: 2100000,
    file_mime_type: 'application/pdf',
    is_encrypted: true,
    created_at: '2025-05-12T14:00:00Z',
  },
];

/**
 * In-Memory Demo State Store
 */
class SyntheticDemoStore {
  private sessions: EmergencySessionDTO[] = [];

  constructor() {
    this.resetToDefaults();
  }

  public resetToDefaults(): void {
    const now = Date.now();
    this.sessions = [
      {
        id: 'demo-req-pending-01',
        patient_id: 'pat-rahul-sharma-demo',
        hospital_id: 'hosp-apollo-trauma-demo',
        requester_id: 'user-dr-vikram-seth-demo',
        reason: 'Unconscious vehicular collision casualty with Glasgow Coma Scale 6. Immediate access required for surgical planning and allergy verification.',
        status: 'pending',
        access_type: 'emergency',
        allowed_record_types: ['radiology', 'lab_report', 'discharge_summary'],
        created_at: new Date(now - 15 * 60 * 1000).toISOString(),
        expires_at: null,
        hospitals: { name: 'Apollo Level-1 Trauma Center (Synthetic Demo)' },
        patients: { full_name: 'Rahul Sharma (Synthetic Persona)' },
      },
      {
        id: 'demo-session-active-02',
        patient_id: 'pat-rahul-sharma-demo',
        hospital_id: 'hosp-apollo-trauma-demo',
        requester_id: 'user-dr-vikram-seth-demo',
        approved_by: 'user-dr-priya-nair-demo',
        reason: 'Verified polytrauma admission with active subdural bleed.',
        status: 'active',
        access_type: 'emergency',
        allowed_record_types: ['radiology', 'lab_report'],
        created_at: new Date(now - 45 * 60 * 1000).toISOString(),
        approved_at: new Date(now - 40 * 60 * 1000).toISOString(),
        expires_at: new Date(now + 3 * 3600 * 1000).toISOString(), // 3 hours left
        hospitals: { name: 'Apollo Level-1 Trauma Center (Synthetic Demo)' },
        patients: { full_name: 'Rahul Sharma (Synthetic Persona)' },
      },
    ];
  }

  public getSessions(): EmergencySessionDTO[] {
    if (!isSyntheticDemoAllowed()) {
      return [];
    }
    return [...this.sessions];
  }

  public createRequest(params: {
    patient_id: string;
    hospital_id: string;
    reason: string;
    allowed_record_types: RecordType[];
    duration_hours: number;
    requester_id: string;
  }): EmergencySessionDTO {
    if (!isSyntheticDemoAllowed()) {
      throw new Error('Synthetic demonstration store is prohibited in production.');
    }
    const id = `demo-req-${Date.now()}`;
    const patient = DEMO_PATIENTS.find((p) => p.id === params.patient_id);
    const hospital = DEMO_HOSPITALS.find((h) => h.id === params.hospital_id);

    const newReq: EmergencySessionDTO = {
      id,
      patient_id: params.patient_id,
      hospital_id: params.hospital_id,
      requester_id: params.requester_id,
      reason: params.reason,
      status: 'pending',
      access_type: 'emergency',
      allowed_record_types: params.allowed_record_types,
      created_at: new Date().toISOString(),
      expires_at: null,
      hospitals: { name: hospital?.name ?? 'Synthetic Hospital' },
      patients: { full_name: patient?.full_name ?? 'Synthetic Patient' },
    };

    this.sessions.unshift(newReq);
    return newReq;
  }

  public approveRequest(requestId: string, approverId: string, durationHours: number = 4): EmergencySessionDTO {
    if (!isSyntheticDemoAllowed()) {
      throw new Error('Synthetic demonstration store is prohibited in production.');
    }
    const req = this.sessions.find((s) => s.id === requestId);
    if (!req) {
      throw new Error(`Demo request ${requestId} not found`);
    }

    if (req.requester_id === approverId) {
      throw new Error('Forbidden: Two-person authorization required. Requester cannot approve own emergency request.');
    }

    req.status = 'active';
    req.approved_by = approverId;
    req.approved_at = new Date().toISOString();
    req.expires_at = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();
    return req;
  }

  public closeSession(sessionId: string): EmergencySessionDTO {
    if (!isSyntheticDemoAllowed()) {
      throw new Error('Synthetic demonstration store is prohibited in production.');
    }
    const req = this.sessions.find((s) => s.id === sessionId);
    if (!req) {
      throw new Error(`Demo session ${sessionId} not found`);
    }

    req.status = 'expired';
    req.closed_at = new Date().toISOString();
    return req;
  }
}

export const demoStore = new SyntheticDemoStore();
