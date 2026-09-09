# ABEHA ARCHITECTURE

## High-Level Architecture

Users
↓
Next.js Application
↓
Authentication / Authorization
↓
Application Services

├── Patient Service
├── Medical Record Service
├── Consent Service
├── Emergency Service
├── Notification Service
├── AI Service
├── IPFS Service
└── Blockchain Service

↓

Supabase PostgreSQL
AI FastAPI Service
Blockchain Network
IPFS Network

---

# STORAGE RESPONSIBILITIES

## PostgreSQL

Stores:

- user metadata
- patient metadata
- hospital metadata
- medical record metadata
- consent metadata
- emergency requests
- notifications
- AI results
- application state

## IPFS

Stores:

- encrypted medical files

## Blockchain

Stores:

- audit transactions
- consent state/event records
- emergency override events
- IPFS references/hashes

---

# AI SERVICE

Frontend/backend communicates with:

FastAPI
↓
Identity Matching
Risk Assessment

AI service never stores permanent medical records.

---

# BLOCKCHAIN SERVICE

Application server
↓
Blockchain service
↓
Smart contract
↓
Transaction
↓
Audit event

Private keys must never be exposed to frontend.

---

# SECURITY MODEL

Patient:
Own data

Doctor:
Authorized patient data

Hospital:
Hospital-related workflows

Emergency personnel:
Restricted emergency access

Administrator:
System/audit management

---

# CRITICAL SECURITY PRINCIPLE

Medical data and blockchain data are intentionally separated.

Medical files remain encrypted and off-chain.

Blockchain provides trust and auditability, not bulk storage.