# ABEHA

## AI-Assisted Blockchain-Enabled Emergency Healthcare Access and Consent Management Framework Using IPFS Inspired by ABDM Architecture

ABEHA is a final-year Computer Science engineering project by a two-student team. It is an **academic prototype** focused on secure, privacy-aware emergency healthcare record access.

## Problem Being Solved
In emergency transfers, receiving hospitals may lack full patient context. ABEHA demonstrates how authorized emergency teams can retrieve encrypted records quickly while preserving consent controls, traceability, and integrity.

## Project Goals
- Enable emergency access workflows with role-based controls
- Protect patient privacy with encryption and secure access rules
- Maintain auditable records of consent and emergency override events
- Demonstrate AI-assisted identity matching and emergency risk prioritization

## Major Technologies
- **Frontend & App**: Next.js, TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: Next.js API routes/server features
- **Database & Auth**: Supabase, PostgreSQL, Supabase Auth, RLS
- **AI Service**: Python, FastAPI, scikit-learn, pandas, numpy
- **Blockchain**: Solidity, Hardhat, Hyperledger Besu (local QBFT network)
- **Storage**: IPFS via Pinata (AES-256-GCM encrypted envelopes only)

## Architecture Overview
- Next.js app for user-facing workflows and API orchestration
- Supabase/PostgreSQL for identities, metadata, permissions, and consent state
- Python FastAPI service for identity matching and risk scoring
- Smart contracts for immutable audit/consent/emergency event logging
- IPFS for encrypted medical file storage; blockchain stores references only

## Major Modules
1. Authentication & role management
2. Patient digital health profile
3. Medical record management
4. AES encryption
5. IPFS medical file storage
6. Consent management
7. Blockchain audit logging
8. Emergency override access
9. AI-assisted identity matching
10. AI emergency risk prioritization
11. Emergency contact notification
12. Audit dashboard

## Current Implementation Status (Phase 7L, 10 November 2026)

Academic prototype. Synthetic data only. Not clinically validated, not certified, and not connected to ABDM, ABHA, any SMS
provider or any government system. Full details: `docs/PHASE_7L_FINAL_INTEGRATION_REPORT.md`.

| Area | Status |
|---|---|
| Auth and roles (patient, doctor, hospital staff, emergency personnel, admin) | Implemented: Supabase Auth, middleware and page role checks, RLS |
| Patient profile, medical records, consent | Implemented. Records open only with patient ownership or active consent (RLS + RPC). |
| Encryption and storage | Implemented: AES-256-GCM per-record envelopes (authenticated record, patient and file metadata), stored on IPFS via Pinata. Raw files never go on-chain. |
| Audit | PostgreSQL `access_logs` is authoritative. Opaque events are staged in an outbox and relayed to a local Besu QBFT ledger; only relay-confirmed events count as on-chain. |
| AI identity matching | Implemented (local FastAPI): similarity ranking plus a separate confirmation assessment. Similarity is not identity; a human must confirm. Never authorizes access. |
| AI risk prioritization | Implemented: synthetic linear model, not a diagnosis, no clinical performance |
| Emergency queue and history highlights | Implemented with synthetic fixtures. Clinician overrides are persisted and audited. History highlights are rule-based with server-verified quotes. |
| MedGemma | Adapter present but **disabled**. No model is loaded and no inference is performed. |
| Emergency contact verification (OTP) | Simulated delivery only (**no SMS is sent**). Persisted HMAC-digest challenges and receipts; 5 attempts; 2-minute single-use receipt bound to actor, session, patient and request. Verification is never authorization. |
| Emergency access (contact pathway and break-glass) | Implemented and tested end to end in isolated test transactions. Admin-granted, hospital-specific permissions; independent database authorization; read-only, scoped, 30-minute, revocable grants; server-side decryption; append-only audit; post-event review by admin or same-hospital staff. **Disabled in this deployment** (`ENABLE_EMERGENCY_ACCESS=false`). The local database holds one synthetic emergency-personnel demo account. |

**Tests (Phase 7L):**
- Jest: 809 passed
- Python: 243 passed
- SQL suites, all run in rolled-back transactions: 007 (18), 008 (37), 009 (57), 010 lifecycle (43), integration harness (50)
- Multi-connection concurrency harness: exactly one success in every race

## Local Setup (summary)
- Local Supabase in Docker (migrations `supabase/migrations/001–010`). Server-only secrets go in a git-ignored `.env.development.local`. Never use `NEXT_PUBLIC_` for secrets.
- `npm install`, then `npm run dev` (port 3000). AI service: `ai-service/.venv` with uvicorn on port 8000.
- Demo walkthrough and accounts: `docs/ABEHA_FINAL_DEMO_RUNBOOK.md`.

## Outstanding Before Any Real Use
Legal, clinical and governance review. Real ABDM/ABHA integration. Real contact-delivery channel. Emergency-personnel
onboarding. Key management (KMS/HSM). An operated outbox relay. Clinical validation of any AI. See section 12 of the Phase 7L report.

## Security Disclaimer
- Never commit secrets, private keys, or `.env` files.
- Never store raw medical files on blockchain.
- Encrypt medical files before IPFS upload.
- Use synthetic data only.

## Academic Prototype Disclaimer
This repository is for educational prototyping only. It is not a production healthcare platform and does not provide medical diagnosis or treatment decisions.
