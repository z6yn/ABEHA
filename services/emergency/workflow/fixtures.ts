/**
 * Synthetic clinical profiles for the emergency workflow demonstration. Fictional people, hospitals and findings,
 * keyed by the AI service's own synthetic patient references. Never copied from, or written to, medical_records.
 */
import type { ClinicalProfile, Observations } from '@/lib/emergency-workflow'

const A = 'Hospital A, Westhill General'
const B = 'Hospital B, Coastal Trauma Centre'

export const PROFILES: Record<string, ClinicalProfile> = {
  'SYN-P002': {
    bloodGroup: 'O+',
    contact: { name: 'Priya Nair', relationship: 'Spouse', mobile: '0000002417' },
    allergies: [
      { substance: 'Penicillin', reaction: 'Anaphylaxis (2019)', severe: true },
      { substance: 'Iodinated contrast', reaction: 'Mild rash (2025)', severe: false },
    ],
    conditions: [
      { name: 'Post-traumatic epilepsy', detail: 'Since May 2025; last recorded seizure Aug 2025' },
      { name: 'Mild intermittent asthma', detail: 'Since childhood' },
    ],
    diagnoses: [
      { date: '2025-05-06', title: 'Post-traumatic epilepsy', hospital: A },
      { date: '2025-03-14', title: 'Right temporal lobe contusion, managed conservatively', hospital: A },
      { date: '2025-03-14', title: 'Closed fracture of left distal radius', hospital: A },
    ],
    medications: [
      { name: 'Levetiracetam', dose: '500 mg twice daily', note: 'Last documented Aug 2026; current use not confirmed' },
      { name: 'Salbutamol inhaler', dose: '100 mcg as needed', note: 'Last documented Aug 2026' },
    ],
    stays: [
      { hospital: A, from: '2025-03-14', to: '2025-03-22', reason: 'Head injury after two-wheeler collision' },
      { hospital: A, from: '2025-05-05', to: '2025-05-07', reason: 'First seizure, observation and EEG' },
    ],
    transfer: { from: A, to: B, reason: 'Records created at Hospital A; patient now receiving emergency care at Hospital B' },
    records: [
      { id: 'mri-brain', kind: 'mri', title: 'MRI Brain, follow-up', date: '2025-06-18', hospital: A, author: 'Dr. R. Kumar, Radiology',
        findings: ['Resolving right temporal contusion with residual gliosis', 'No midline shift', 'No new haemorrhage'] },
      { id: 'ct-head', kind: 'ct', title: 'CT Head, non-contrast', date: '2025-03-14', hospital: A, author: 'Dr. R. Kumar, Radiology',
        findings: ['Right temporal contusion, 14 mm', 'No skull fracture', 'No midline shift'] },
      { id: 'xray-chest', kind: 'xray', title: 'Chest X-ray, PA view', date: '2025-03-14', hospital: A, author: 'Dr. L. Dsouza, Radiology',
        findings: ['Clear lung fields', 'No rib fracture or pneumothorax'] },
      { id: 'xray-wrist', kind: 'xray', title: 'Left wrist X-ray', date: '2025-03-14', hospital: A, author: 'Dr. L. Dsouza, Radiology',
        findings: ['Closed distal radius fracture, minimally displaced', 'Treated in cast'] },
      { id: 'lab-cbc', kind: 'lab', title: 'Blood count and biochemistry', date: '2026-08-11', hospital: A, author: 'Dr. S. Rao, Pathology',
        findings: ['Mild anaemia; otherwise within reference limits'],
        labs: [
          { name: 'Haemoglobin', value: '12.4 g/dL', reference: '13.0-17.0', flag: 'low' },
          { name: 'White cell count', value: '7.8 x10³/µL', reference: '4.0-11.0' },
          { name: 'Platelets', value: '246 x10³/µL', reference: '150-410' },
          { name: 'Creatinine', value: '0.9 mg/dL', reference: '0.7-1.3' },
          { name: 'Glucose, random', value: '104 mg/dL', reference: '70-140' },
        ] },
      { id: 'discharge', kind: 'report', title: 'Discharge summary, head injury', date: '2025-03-22', hospital: A, author: 'Dr. V. Seth, Neurosurgery',
        findings: ['Conservative management; GCS 15 at discharge', 'Penicillin avoided because of previous anaphylaxis'] },
      { id: 'eeg', kind: 'report', title: 'EEG report', date: '2025-05-06', hospital: A, author: 'Dr. N. Iyer, Neurology',
        findings: ['Right temporal epileptiform discharges'] },
    ],
    riskIndicators: ['Previous head injury', 'Seizure disorder', 'Severe drug allergy'],
    missing: ['Whether levetiracetam is still being taken', 'Tetanus immunisation status', 'Blood count from today'],
  },
  'SYN-P001': {
    bloodGroup: 'B+',
    contact: { name: 'Ravi Nair', relationship: 'Brother', mobile: '0000002165' },
    allergies: [],
    conditions: [{ name: 'Type 1 diabetes', detail: 'Since 2004' }],
    diagnoses: [{ date: '2024-11-02', title: 'Hypoglycaemic episode', hospital: A }],
    medications: [{ name: 'Insulin, basal-bolus', dose: 'As documented by clinic', note: 'Last documented Jul 2026' }],
    stays: [{ hospital: A, from: '2024-11-02', to: '2024-11-03', reason: 'Hypoglycaemia observation' }],
    transfer: null,
    records: [
      { id: 'lab-hba1c', kind: 'lab', title: 'Diabetes review panel', date: '2026-07-04', hospital: A, author: 'Dr. S. Rao, Pathology',
        findings: ['HbA1c above target'], labs: [{ name: 'HbA1c', value: '8.4 %', reference: '<7.0', flag: 'high' }, { name: 'Creatinine', value: '1.0 mg/dL', reference: '0.7-1.3' }] },
      { id: 'xray-chest', kind: 'xray', title: 'Chest X-ray, PA view', date: '2024-11-02', hospital: A, author: 'Dr. L. Dsouza, Radiology', findings: ['Normal study'] },
      { id: 'discharge', kind: 'report', title: 'Discharge summary, hypoglycaemia', date: '2024-11-03', hospital: A, author: 'Dr. M. Pai, Medicine', findings: ['Recovered fully; insulin education repeated'] },
    ],
    riskIndicators: ['Insulin-treated diabetes', 'Previous hypoglycaemia'],
    missing: ['Allergy status is not documented', 'Current insulin doses'],
  },
  'SYN-P003': {
    bloodGroup: 'A+',
    contact: { name: 'Anil Rao', relationship: 'Son', mobile: '0000002398' },
    allergies: [{ substance: 'Sulfonamides', reaction: 'Skin rash', severe: false }],
    conditions: [{ name: 'COPD', detail: 'Moderate, since 2017' }, { name: 'Hypertension', detail: 'Since 2010' }],
    diagnoses: [{ date: '2026-02-09', title: 'COPD exacerbation', hospital: A }, { date: '2017-06-20', title: 'Chronic obstructive pulmonary disease', hospital: A }],
    medications: [{ name: 'Tiotropium inhaler', dose: '18 mcg daily', note: 'Last documented Sep 2026' }, { name: 'Amlodipine', dose: '5 mg daily', note: 'Last documented Sep 2026' }],
    stays: [{ hospital: A, from: '2026-02-09', to: '2026-02-14', reason: 'COPD exacerbation' }],
    transfer: { from: A, to: B, reason: 'Transferred for respiratory support' },
    records: [
      { id: 'xray-chest', kind: 'xray', title: 'Chest X-ray, PA view', date: '2026-02-09', hospital: A, author: 'Dr. L. Dsouza, Radiology', findings: ['Hyperinflated lungs', 'No consolidation'] },
      { id: 'lab-cbc', kind: 'lab', title: 'Blood count', date: '2026-02-10', hospital: A, author: 'Dr. S. Rao, Pathology', findings: ['Raised white cell count'], labs: [{ name: 'White cell count', value: '13.2 x10³/µL', reference: '4.0-11.0', flag: 'high' }, { name: 'Haemoglobin', value: '13.1 g/dL', reference: '12.0-15.5' }] },
      { id: 'discharge', kind: 'report', title: 'Discharge summary, COPD', date: '2026-02-14', hospital: A, author: 'Dr. M. Pai, Medicine', findings: ['Improved with inhaled therapy'] },
    ],
    riskIndicators: ['Chronic lung disease', 'Hypertension'],
    missing: ['Recent lung function results', 'Home oxygen use'],
  },
  'SYN-P004': {
    bloodGroup: 'AB+',
    contact: { name: 'Leela Menon', relationship: 'Spouse', mobile: '0000002750' },
    allergies: [{ substance: 'Aspirin', reaction: 'Gastric bleeding (2021)', severe: true }],
    conditions: [{ name: 'Ischaemic heart disease', detail: 'Since 2021' }],
    diagnoses: [{ date: '2021-09-12', title: 'Stable angina', hospital: A }],
    medications: [{ name: 'Atorvastatin', dose: '40 mg at night', note: 'Last documented Oct 2026' }, { name: 'Metoprolol', dose: '25 mg twice daily', note: 'Last documented Oct 2026' }],
    stays: [{ hospital: A, from: '2026-12-22', to: '2026-12-24', reason: 'Chest discomfort, observation' }],
    transfer: { from: A, to: B, reason: 'Transferred for cardiology review' },
    records: [
      { id: 'mri-cardiac', kind: 'mri', title: 'Cardiac MRI', date: '2025-10-03', hospital: A, author: 'Dr. R. Kumar, Radiology', findings: ['Mild left ventricular impairment', 'No acute change'] },
      { id: 'xray-chest', kind: 'xray', title: 'Chest X-ray, PA view', date: '2026-12-22', hospital: A, author: 'Dr. L. Dsouza, Radiology', findings: ['Heart size at upper limit of normal'] },
      { id: 'lab-lipid', kind: 'lab', title: 'Lipid profile', date: '2026-10-15', hospital: A, author: 'Dr. S. Rao, Pathology', findings: ['LDL above target'], labs: [{ name: 'LDL cholesterol', value: '124 mg/dL', reference: '<70', flag: 'high' }] },
    ],
    riskIndicators: ['Ischaemic heart disease', 'Severe drug reaction'],
    missing: ['ECG from today', 'Time the discomfort started'],
  },
  'SYN-ED-002': {
    bloodGroup: 'A-',
    contact: { name: 'Deepak Pillai', relationship: 'Son', mobile: '0000002581' },
    allergies: [{ substance: 'Latex', reaction: 'Contact rash', severe: false }],
    conditions: [{ name: 'Asthma', detail: 'Since 1998' }, { name: 'Type 2 diabetes', detail: 'Since 2015' }],
    diagnoses: [{ date: '2025-12-01', title: 'Community-acquired pneumonia', hospital: A }],
    medications: [{ name: 'Metformin', dose: '500 mg twice daily', note: 'Last documented Sep 2026' }],
    stays: [{ hospital: A, from: '2025-12-01', to: '2025-12-06', reason: 'Pneumonia' }],
    transfer: { from: A, to: B, reason: 'Transferred with breathlessness and fever' },
    records: [
      { id: 'xray-chest', kind: 'xray', title: 'Chest X-ray', date: '2025-12-01', hospital: A, author: 'Dr. L. Dsouza, Radiology', findings: ['Right lower zone consolidation'] },
      { id: 'lab-crp', kind: 'lab', title: 'Inflammatory markers', date: '2025-12-02', hospital: A, author: 'Dr. S. Rao, Pathology', findings: ['Raised CRP'], labs: [{ name: 'CRP', value: '86 mg/L', reference: '<5', flag: 'high' }] },
    ],
    riskIndicators: ['Asthma', 'Diabetes'],
    missing: ['Vaccination history'],
  },
  'SYN-ED-005': {
    bloodGroup: 'O-',
    contact: { name: 'Anna Mathew', relationship: 'Daughter', mobile: '0000002906' },
    allergies: [],
    conditions: [{ name: 'Atrial fibrillation', detail: 'Since 2020' }, { name: 'Hypertension', detail: 'Since 2008' }, { name: 'Previous stroke', detail: '2020' }],
    diagnoses: [{ date: '2020-04-17', title: 'Ischaemic stroke', hospital: A }],
    medications: [{ name: 'Apixaban', dose: '5 mg twice daily', note: 'Anticoagulant; last documented Oct 2026' }],
    stays: [{ hospital: A, from: '2020-04-17', to: '2020-04-29', reason: 'Stroke care' }],
    transfer: null,
    records: [
      { id: 'mri-brain', kind: 'mri', title: 'MRI Brain', date: '2020-04-18', hospital: A, author: 'Dr. R. Kumar, Radiology', findings: ['Left middle cerebral artery territory infarct, chronic on later review'] },
      { id: 'lab-renal', kind: 'lab', title: 'Renal function', date: '2026-10-02', hospital: A, author: 'Dr. S. Rao, Pathology', findings: ['Mild reduction in renal function'], labs: [{ name: 'Creatinine', value: '1.4 mg/dL', reference: '0.7-1.3', flag: 'high' }] },
    ],
    riskIndicators: ['Previous stroke', 'Anticoagulant use', 'Hypertension'],
    missing: ['Allergy status is not documented', 'Time of last apixaban dose'],
  },
}

export interface SeedArrival {
  reference: string
  name: string
  age: number
  gender: string
  city: string
  identification: 'Confirmed' | 'Unidentified' | 'Conflicting'
  /** Starts with an active simulated session so the queue can demonstrate reopening a workspace. */
  openWorkspace?: boolean
  /** Arrivals outside the AI service's own queue fixture; scored through the same risk endpoint. */
  extra?: { complaint: string; arrival: string; observations: Observations }
}
export const SEED_ARRIVALS: SeedArrival[] = [
  { reference: 'SYN-ED-001', name: 'Kavya Shetty', age: 28, gender: 'female', city: 'Udupi', identification: 'Confirmed' },
  { reference: 'SYN-ED-002', name: 'Lakshmi Pillai', age: 58, gender: 'female', city: 'Kannur', identification: 'Confirmed', openWorkspace: true },
  { reference: 'SYN-ED-003', name: 'Identity under review', age: 50, gender: 'male', city: 'Unknown', identification: 'Conflicting' },
  { reference: 'SYN-ED-004', name: 'Unidentified patient', age: 75, gender: 'male', city: 'Unknown', identification: 'Unidentified' },
  { reference: 'SYN-ED-005', name: 'Joseph Mathew', age: 67, gender: 'male', city: 'Mangaluru', identification: 'Confirmed', openWorkspace: true },
  { reference: 'SYN-ED-006', name: 'Riya Thomas', age: 28, gender: 'female', city: 'Kannur', identification: 'Confirmed' },
  { reference: 'SYN-ED-007', name: 'Abdul Rahman', age: 71, gender: 'male', city: 'Kasaragod', identification: 'Confirmed',
    extra: { complaint: 'Fall from height, hip and chest pain (synthetic)', arrival: '2026-11-10T10:16:00+05:30',
      observations: { age: 71, heart_rate: 124, systolic_bp: 86, oxygen_saturation: 84, unconscious: false, injury_severity: 3, history_risk_count: 3, context: 'trauma', heart_rate_context: 'resting' } } },
  { reference: 'SYN-ED-008', name: 'Sanjay Kulkarni', age: 45, gender: 'male', city: 'Mangaluru', identification: 'Confirmed',
    extra: { complaint: 'Found confused, reduced responsiveness (synthetic)', arrival: '2026-11-10T10:18:00+05:30',
      observations: { age: 45, heart_rate: 118, systolic_bp: 92, oxygen_saturation: 88, unconscious: true, injury_severity: 1, history_risk_count: 1, context: 'other', heart_rate_context: 'unknown' } } },
]
