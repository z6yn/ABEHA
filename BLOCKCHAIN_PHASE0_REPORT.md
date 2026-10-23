# ABEHA Blockchain Implementation — Phase 0: Project Preparation Report

**Date:** 2026-10-22  
**Target Milestone:** Phase 0 Completion (Preparation & Environment Baseline)  
**Target Blockchain Architecture:** Hyperledger Besu (QBFT Private Permissioned Network)  
**Contract Framework:** Solidity + Hardhat (Isolated Subproject)  
**Integration Layer:** Next.js Server-Side EVM Client + Supabase PostgreSQL Audit Storage  

---

## 1. Executive Summary

Phase 0 has completed all repository inspection, secret safety validation, baseline quality verification, and git checkpointing without modifying application logic or installing unverified packages.

The existing ABEHA Next.js application, Supabase database integration, IPFS/AES encryption pipeline, and consent management system remain 100% intact and functional. All 33 unit and integration tests pass, TypeScript compilation passes with zero errors, and an optimized production build was verified across all 38 application routes.

A safe git checkpoint commit (`480a566`) has been created. The primary environment finding and blocker for Hyperledger Besu execution is that **neither Docker nor Docker Compose is currently installed on the host system or inside WSL2**, and the machine has **~8 GB total RAM (~1 GB free)**, requiring a lightweight single/dual-node Besu architecture or Docker Desktop installation with resource caps.

---

## 2. Current Repository State

- **Branch:** `main` (tracked with `origin/main`)
- **Git Commit History (latest 3 commits):**
  - `480a566` — `chore: checkpoint before blockchain implementation` (Phase 0 Checkpoint)
  - `61c17ab` — `chore: establish abeha foundation`
  - `78e0cfc` — `chore: establish ABEHA foundation`
- **Working Tree:** Completely clean (`git status --short` returns empty).
- **Existing Blockchain Directory (`d:\ABEHA\blockchain\`):**
  - Contains empty scaffolding with `.gitkeep` files in `blockchain/contracts/`, `blockchain/scripts/`, and `blockchain/test/`.
  - Zero contracts or dependencies currently installed.
- **Existing Database Schema (`supabase/migrations/001_initial_schema.sql`):**
  - Already contains blockchain-ready fields: `medical_records.blockchain_tx_hash`, `emergency_requests.blockchain_tx_hash`, and `access_logs.blockchain_tx_hash`.
  - Defines dedicated audit table: `blockchain_transactions` (`id`, `tx_hash`, `contract_address`, `event_type`, `related_id`, `patient_id`, `block_number`, `network`, `created_at`).
  - Defines enum `blockchain_event_type`: `'consent'`, `'emergency_access'`, `'record_upload'`, `'access_log'`.

---

## 3. Git Checkpoint Status

- **Status:** **SUCCESSFULLY CREATED**
- **Commit Hash:** `480a566`
- **Commit Message:** `chore: checkpoint before blockchain implementation`
- **Files Included:** 54 source files (dashboard routes for admin, doctor, emergency, patient, staff; UI components; consent APIs; live verification scripts).
- **Files Excluded:** `.env.local`, `.next/`, `node_modules/`, `*.tsbuildinfo`, credentials, build artifacts.
- **Staging Verification:** Inspected with `git status --short` and `git diff --check` prior to commit. Zero secrets or sensitive keys were staged.

---

## 4. Secret Safety Check Results

| Check | Command | Verified Result | Safety Status |
|---|---|---|---|
| `.env.local` Git Ignore | `git check-ignore -v .env.local` | Matched line 7 of `.gitignore` (`.env*.local`) | **SAFE / EXCLUDED** |
| `.env.local` Tracking | `git ls-files .env.local` | Empty (file is untracked) | **SAFE / NOT IN GIT** |
| Tracked Environment Files | `git ls-files \| Select-String "env"` | Only `next-env.d.ts` (Next.js TS types) | **SAFE** |
| Private Key Patterns in Diff | Grep for `BEGIN PRIVATE KEY` | 0 matches | **SAFE** |
| Credential Exposure | Audit of staged source code | No API keys, passwords, or secrets staged | **SAFE** |

> [!NOTE]
> `.env.local` exists on the local filesystem with active credentials for local development, but is strictly ignored by Git. No secrets have been exposed or committed.

---

## 5. Development Environment Inventory

| Tool / Component | Version / Status | Verified Source | Notes |
|---|---|---|---|
| **Operating System** | Windows 11 Home Single Language (64-bit) | `Win32_OperatingSystem` | Build 10.0.22631.5624 |
| **System Memory** | 8.08 GB Total / ~1.00 GB Available | `Win32_OperatingSystem` | Tight memory for heavy multi-container Docker workloads |
| **Node.js** | `v22.20.0` | `node --version` | Compatible with Hardhat >= 2.22 |
| **npm** | `11.6.2` | `npm --version` | Supported |
| **Git** | `2.51.0.windows.2` | `git --version` | Working properly |
| **WSL2** | `3.0.3.0` (Kernel: 6.18.54.1-1) | `wsl --version` | Installed and working |
| **WSL Distro** | `Ubuntu` (Version 2) | `wsl -l -v` | Stopped; available for Linux tooling |
| **Docker (Windows)** | **NOT INSTALLED** | `docker --version` | CommandNotFoundException |
| **Docker Compose** | **NOT INSTALLED** | `docker compose version` | CommandNotFoundException |
| **Docker (WSL2)** | **NOT INSTALLED** | `wsl docker --version` | `/bin/bash: docker: command not found` |

---

## 6. Hardhat & Solidity Compatibility Assessment

### Version Recommendations
- **Hardhat:** `^2.22.18` (Hardhat v2.22+ officially supports Node.js 22.x).
- **Solidity:** `0.8.24` (or `0.8.20`).
- **EVM Target Configuration:** Set `evmVersion: "shanghai"` or `"paris"` in `hardhat.config.ts`.
  - *Rationale:* Solidity 0.8.20 introduced the `PUSH0` opcode (Shanghai). Hyperledger Besu supports Shanghai / `PUSH0` from Besu v23.4.0 onward. If deploying to a Besu network configured with an older genesis EVM level (e.g. London or Paris), targeting `"paris"` avoids unsupported opcode errors.
- **EVM Client Library for Next.js:** `ethers` v6 (`^6.13.0`) or `viem` (`^2.21.0`).

### Workspace Isolation Design
To prevent polluting or breaking the Next.js 15 / React 19 application dependencies, Hardhat will reside in an isolated workspace under `d:\ABEHA\blockchain\`:

```
blockchain/
├── contracts/
│   ├── ConsentRegistry.sol          # Immutable record of consent grant/revoke
│   ├── EmergencyAccessLedger.sol    # Break-glass override audit events
│   └── interfaces/
├── scripts/
│   ├── deploy.ts                    # Deployment to local Besu network
│   └── export-abi.ts                # Copies contract ABI & addresses to Next.js
├── test/
│   ├── ConsentRegistry.test.ts      # Unit tests for consent logic
│   └── EmergencyAccessLedger.test.ts # Unit tests for break-glass audit
├── hardhat.config.ts                # Hardhat network config (Besu RPC target)
├── package.json                     # Isolated blockchain dependencies
├── tsconfig.json                    # Isolated TS config (CommonJS/Node)
└── README.md                        # Contract architecture and deployment guide
```

---

## 7. Hyperledger Besu Readiness Assessment

### Target Architecture
- **Network Type:** Private permissioned consortium EVM network.
- **Consensus Algorithm:** QBFT (Quorum Byzantine Fault Tolerance).
- **Target RPC Endpoint:** `http://127.0.0.1:8545` (Chain ID: e.g. `1337` or `2026`).

### Readiness & Blocker Analysis

1. **Docker / Docker Compose Missing (Critical Blocker for Quickstart):**
   - The official Hyperledger Besu Quickstart uses Docker Compose to orchestrate 4 validator nodes, an RPC node, and monitoring tools.
   - Because Docker is not installed on Windows or in WSL2, the Docker-based multi-node cluster cannot be run yet.
2. **System Memory Constraints (8 GB RAM):**
   - A standard 4-node Besu Docker cluster with monitoring (Blockscout, Prometheus, Grafana) allocates 1-2 GB heap per node and requires ~6-8 GB free RAM. Running this alongside Next.js and the IDE on an 8 GB machine will cause memory exhaustion.
3. **Recommended Execution Strategy for Academic Prototype:**
   - **Approach 1 (Recommended for lightweight local demo):** Install OpenJDK 21 in WSL2 Ubuntu and run a single or dual-node Besu instance natively with QBFT and a tuned JVM heap (`-Xmx512m` or `-Xmx1g`), requiring zero Docker overhead and under 1 GB RAM.
   - **Approach 2:** Install Docker Desktop on Windows with WSL2 engine enabled, allocate a 3.5 GB memory ceiling via `.wslconfig`, and run a pruned Besu compose setup with nodes only (no Grafana/Prometheus).

---

## 8. Blockchain Workspace Boundary & Security Model

In adherence to `AGENTS.md` (Rules 4, 6, and 7):

1. **No Medical Files On-Chain (Rule 4):**
   - Medical records, PDFs, images, and raw patient clinical notes MUST NEVER be stored on-chain.
   - Flow: Medical File $\rightarrow$ AES Encrypt $\rightarrow$ IPFS CID $\rightarrow$ Supabase Metadata $\rightarrow$ Blockchain Hash / Reference.
2. **What Contracts Will Store:**
   - Patient ID hash (pseudonymized string / bytes32).
   - Requester role and practitioner identifier.
   - Reason hash (SHA-256 of clinical justification).
   - Timestamp and expiration timestamp.
   - Event types: `EMERGENCY_OVERRIDE`, `CONSENT_GRANTED`, `CONSENT_REVOKED`.
3. **Emergency Override Rules (Rule 6):**
   - Break-glass is NOT an unrestricted bypass; it requires authorized role, timestamp, justification hash, and generates an unalterable on-chain log.
4. **Key Management (Rule 7):**
   - Contract deployer and relayer private keys are stored only server-side in `.env.local` (e.g. `DEPLOYER_PRIVATE_KEY`).
   - Private keys are NEVER exposed to the frontend browser bundle.

---

## 9. Baseline Quality Verification Results

All checks were executed against the active repository:

| Verification Script | Command | Result | Details |
|---|---|---|---|
| **TypeScript Type Check** | `npm run type-check` | **PASS (Exit Code 0)** | 0 type errors across entire codebase. |
| **Jest Automated Tests** | `npm test` | **PASS (Exit Code 0)** | 3 test suites passed, 33 tests passed, 0 failures. |
| **Production Build** | `npm run build` | **PASS (Exit Code 0)** | All 38 routes & middleware compiled into optimized output. |
| **Code Linting** | `next lint` (in build) | **PASS (5 Warnings, 0 Errors)** | 5 non-blocking unused variables/tags. |

---

## 10. Blockers & Required Manual Actions

Before starting live contract deployment to a Besu network in Phase 1:

1. **Install Besu Runtime Environment (Choose one):**
   - **Option A (WSL2 Native Java — Recommended for 8 GB RAM):**
     - Run `sudo apt update && sudo apt install -y openjdk-21-jre` inside WSL2 Ubuntu.
     - Download the official Hyperledger Besu binary release (`tar.gz`) to run the node locally.
   - **Option B (Docker Desktop):**
     - Download and install Docker Desktop for Windows.
     - Enable the WSL2 engine in Docker Desktop settings.
2. **Install Blockchain Tooling in `blockchain/` (Phase 1):**
   - Run `npm install` inside the `d:\ABEHA\blockchain\` directory with Hardhat, ethers, and TypeScript.

---

## 11. Phase 1 Implementation Plan

Once the developer confirms readiness:

1. **Phase 1.1 — Scaffold Isolated Blockchain Workspace:**
   - Create `blockchain/package.json` with Hardhat, TypeScript, and ethers dependencies.
   - Create `blockchain/hardhat.config.ts` configured for local EVM/Besu RPC (`http://127.0.0.1:8545`).
2. **Phase 1.2 — Implement Core Smart Contracts:**
   - `EmergencyAccessLedger.sol`: Break-glass access event logging with tamper-proof audit trails.
   - `ConsentRegistry.sol`: Granular consent state and expiration verification.
3. **Phase 1.3 — Automated Contract Tests:**
   - Comprehensive Hardhat Chai tests validating permission checks, event emissions, and expiration math.
4. **Phase 1.4 — Next.js Integration Service:**
   - Server-side client (`services/blockchain/besu.ts`) that records transaction receipts and writes `tx_hash` to Supabase `blockchain_transactions` and `emergency_requests`.
