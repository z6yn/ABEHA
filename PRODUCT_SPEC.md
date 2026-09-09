# ABEHA PRODUCT SPECIFICATION

## Product Vision

ABEHA is a secure emergency healthcare access platform that helps authorized healthcare providers retrieve patient medical information during critical situations while preserving privacy, consent, accountability and data integrity.

---

# USERS

## Patient

Can:

- register
- login
- manage profile
- add emergency contacts
- view medical history
- upload records
- grant consent
- revoke consent
- view access history

## Doctor

Can:

- search patients
- request record access
- view authorized medical records
- view AI risk assessment
- access emergency cases

## Hospital Staff

Can:

- manage hospital workflows
- request patient records
- initiate emergency cases
- manage patient intake

## Emergency Personnel

Can:

- search for patients
- use AI-assisted identity matching
- initiate emergency overrides
- retrieve authorized emergency information

## Administrator

Can:

- manage users
- manage hospitals
- inspect audit events
- monitor system activity

---

# MEDICAL RECORD TYPES

Supported:

- MRI
- X-ray
- CT scan
- Prescription
- Laboratory report
- Diagnostic report
- Other PDF/image medical documents

---

# MEDICAL FILE FLOW

Upload:

file
→ AES encryption
→ IPFS
→ CID
→ metadata database
→ blockchain reference/audit event

Retrieve:

authorized request
→ consent/emergency validation
→ CID lookup
→ encrypted IPFS file
→ decrypt
→ authorized viewer

---

# CONSENT FLOW

Doctor/Hospital
→ access request
→ patient
→ approve/reject
→ blockchain event
→ temporary permission
→ record access

---

# EMERGENCY FLOW

Emergency personnel
→ patient lookup
→ AI identity matching
→ probable patient
→ emergency request
→ authorization
→ blockchain audit
→ temporary access
→ retrieve records
→ AI risk analysis
→ notify emergency contact
→ expire access

---

# AI

## Identity Matching

Inputs:

- name
- mobile
- date of birth
- simulated ID
- partial information

Output:

- probable patient
- confidence score
- matching explanation

## Risk Prioritization

Inputs:

- age
- chronic conditions
- previous medical conditions
- emergency category
- selected synthetic indicators

Output:

- risk score
- priority
- contributing factors

---

# BLOCKCHAIN

Blockchain is used for:

- consent events
- access events
- emergency override events
- audit records
- IPFS references

Blockchain is NOT used for raw medical file storage.

---

# IPFS

IPFS is used for encrypted:

- MRI
- X-ray
- CT
- prescription
- diagnostic files

---

# NOTIFICATION

Emergency access triggers:

- emergency contact notification
- in-app notification

SMS/email may be simulated.

---

# DEMO HOSPITALS

Hospital A:
Kannur General Hospital

Hospital B:
Mangaluru Medical Centre

These are simulated demonstration entities.

---

# DEMO PATIENT

Use synthetic patient data only.

Do not insert real people's medical information.

---

# MVP PRIORITY

P0:
Authentication
Patient profile
Medical records
AES encryption
IPFS
Consent
Blockchain audit
Emergency override
Emergency contact notification

P1:
AI identity matching
AI risk scoring
Hospital transfer
Audit dashboard

P2:
Emergency wallet simulation
Insurance simulation
Advanced analytics

Out of scope:
Real Aadhaar
Real ABDM
Real ABHA
Real hospital APIs
Real insurance
Medical diagnosis
Native mobile app