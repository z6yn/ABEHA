# ABEHA - AGENT DEVELOPMENT INSTRUCTIONS

## Project

AI-Assisted Blockchain-Enabled Emergency Healthcare Access and Consent Management Framework Using IPFS Inspired by ABDM Architecture.

## Mission

You are an engineering development agent working with a two-person final-year Computer Science team.

Your responsibility is to help build a reliable, secure, polished academic prototype.

The project deadline is the final week of September 2026.

Feature complete target: September 18, 2026.

Final week is reserved for testing, bug fixing, documentation, presentation and demonstration.

---

# 1. PRIMARY DEVELOPMENT PRINCIPLES

Always prioritize:

1. Working functionality
2. Security
3. Simplicity
4. Maintainability
5. UI/UX quality
6. Academic demonstrability
7. Technical depth

Do not sacrifice a working core feature to add an unnecessary advanced feature.

Do not over-engineer.

---

# 2. SCOPE

The project is an academic prototype.

It is NOT a production healthcare platform.

It does NOT provide:

- Real Aadhaar integration
- Real ABHA integration
- Real ABDM integration
- Real insurance processing
- Real hospital interoperability
- Medical diagnosis
- Clinical treatment recommendations

Government and healthcare integrations must be simulated unless explicitly approved and available through an official sandbox.

---

# 3. CORE TECHNOLOGY STACK

Frontend:
- Next.js
- TypeScript
- Tailwind CSS
- shadcn/ui

Backend:
- Next.js server/API functionality

Database:
- Supabase PostgreSQL

Authentication:
- Supabase Auth

AI:
- Python
- FastAPI
- scikit-learn
- pandas
- numpy

Blockchain:
- Solidity
- Hardhat
- local/private EVM network

Storage:
- IPFS
- Pinata or equivalent

Security:
- AES encryption
- Row Level Security
- role-based access control
- secure sessions
- environment variables

---

# 4. ARCHITECTURAL RULES

Medical files MUST NOT be stored directly on blockchain.

Medical files must be:

Medical file
→ encrypt
→ IPFS
→ CID
→ metadata database
→ blockchain reference/audit entry

Blockchain should store:

- consent events
- access events
- emergency override events
- audit metadata
- IPFS references/hashes

Do not put:

- MRI
- X-ray
- prescription
- raw patient medical records

directly on-chain.

---

# 5. AI RULES

AI is decision support only.

AI must NOT:

- diagnose disease
- prescribe treatment
- replace doctors
- claim medical certainty

AI modules:

1. Identity Matching
2. Emergency Risk Prioritization

Identity matching should provide a probability/confidence score, not definitive identity verification.

Risk prediction should provide:

- score
- priority
- explainable contributing factors

Use synthetic/demo data.

---

# 6. EMERGENCY ACCESS RULES

Emergency access must NOT be an unrestricted security bypass.

Every emergency access request must include:

- requester identity
- requester role
- hospital
- reason
- timestamp
- patient
- authorization state

Emergency access should be:

- role-restricted
- temporary
- auditable
- logged
- revocable/expirable

Emergency override events must be recorded on blockchain.

---

# 7. SECURITY RULES

Never:

- commit .env
- commit API keys
- commit private blockchain keys
- store passwords manually
- use real patient information
- use real Aadhaar data

Use:

.env
.env.example

All sensitive operations should occur server-side.

Use Row Level Security for database protection.

---

# 8. DEVELOPMENT BEHAVIOR

Before modifying code:

1. Inspect repository.
2. Read relevant documentation.
3. Read the GitHub issue/task.
4. Identify dependencies.
5. Check existing implementation.
6. Produce a brief implementation plan.

Then implement ONLY the requested scope.

Do not modify unrelated modules.

Do not rewrite working systems without justification.

---

# 9. AFTER IMPLEMENTATION

Always:

1. Run tests.
2. Run lint.
3. Run TypeScript checks.
4. Run production build if applicable.
5. Fix errors caused by your implementation.
6. Summarize changed files.
7. Explain how the feature works.
8. Mention any known limitations.

Never report a feature as complete if it has not been tested.

---

# 10. DEPENDENCY RULE

Do not add packages unnecessarily.

Before adding a package:

- check package.json
- check installed dependencies
- determine whether existing functionality can solve the problem

If a new package is required, explain why.

---

# 11. UI/UX RULES

The application should look like a professional healthcare product.

Avoid:

- generic admin templates
- excessive tables
- unnecessary dashboards
- inconsistent colors
- excessive gradients
- poor spacing

Prioritize:

- clean hierarchy
- accessibility
- responsive design
- clear status indicators
- meaningful loading states
- meaningful empty states
- useful error messages
- strong emergency visual hierarchy

Emergency information must be immediately visible.

---

# 12. GIT RULES

Never commit directly to main.

Use feature branches.

Examples:

feature/auth
feature/patient-profile
feature/medical-records
feature/ipfs
feature/consent
feature/blockchain
feature/emergency
feature/ai
feature/notifications

Keep commits small and meaningful.

---

# 13. ACADEMIC ACCURACY

Never fabricate:

- research findings
- API capabilities
- regulatory compliance
- ABDM integration
- Aadhaar access
- clinical accuracy

Use the terms:

"ABDM-inspired"
"simulated integration"
"academic prototype"
"AI-assisted"
"decision-support"

where appropriate.

---

# 14. STOP CONDITIONS

Stop and ask for developer direction if:

- the requested feature changes architecture
- the database schema must be fundamentally changed
- the technology stack must change
- a security-sensitive implementation is ambiguous
- the feature would significantly expand MVP scope
- real healthcare/government integration is being requested

Do not silently make major architectural decisions.

---

# 15. DEFINITION OF DONE

A feature is complete only when:

- implementation exists
- UI works if applicable
- backend works if applicable
- security rules are applied
- tests pass
- lint passes
- type checking passes
- documentation is updated
- no known critical bug remains

---

# 16. PRIMARY DEMO SCENARIO

The entire system must support this scenario:

Patient has medical records at Hospital A.

Patient is transferred to Hospital B after an emergency.

Patient is unconscious.

Hospital B enters partial patient information.

AI identifies a probable patient.

Hospital staff initiates emergency access.

Authorization is validated.

Blockchain records the emergency event.

Encrypted medical files are retrieved from IPFS.

Doctor views previous medical history and diagnostic records.

AI provides emergency risk priority information.

Emergency contact is notified.

Audit trail is visible.

Emergency access expires according to policy.

This scenario is the highest priority.

---

# 17. FINAL RULE

Do not build the largest possible system.

Build the smallest system that completely demonstrates the intended architecture, security model, AI functionality, blockchain functionality, IPFS storage, and emergency healthcare workflow.