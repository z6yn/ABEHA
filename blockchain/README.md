# ABEHA Blockchain Audit Subsystem

This package provides the smart contract architecture, access control, and testing suite for **ABEHA** (AI-Assisted Blockchain-Enabled Emergency Healthcare Access and Consent Management Framework Inspired by ABDM).

## Architecture & Design Principles

In strict accordance with the ABEHA core architecture (`AGENTS.md` Rule 4 & Rule 6):

1. **Zero Medical Data On-Chain:**
   - Raw patient records, clinical notes, diagnoses, and IPFS CIDs are **never** stored on-chain.
   - All references (`subjectHash`, `actorHash`, `scopeHash`, `recordHash`) are opaque `bytes32` identifiers.
2. **Audit Logging Only:**
   - The contract records non-repudiable events. It does not replace application backend authorization or grant direct access to medical files.
3. **Role-Based Access Control:**
   - Administered via OpenZeppelin `AccessControl`.
   - `DEFAULT_ADMIN_ROLE`: Authorized to grant and revoke audit writing permissions.
   - `AUDIT_WRITER_ROLE`: Authorized to submit audit transactions (held server-side by the ABEHA relayer).
4. **Replay Protection:**
   - Every event requires a unique `bytes32 eventId`. Duplicate submissions are rejected.

---

## Contract Overview (`ABEHAuditLedger.sol`)

### Recorded Events (7 Lifecycle Types)

| Event Name | Description | Key Parameters |
|---|---|---|
| `ConsentGranted` | Patient grants consent to practitioner/hospital | `eventId`, `subjectHash`, `actorHash`, `scopeHash`, `expiresAt`, `timestamp` |
| `ConsentRejected` | Consent request rejected by patient | `eventId`, `subjectHash`, `actorHash`, `reasonHash`, `timestamp` |
| `ConsentRevoked` | Active consent revoked prematurely | `eventId`, `subjectHash`, `actorHash`, `reasonHash`, `timestamp` |
| `EmergencyAccessRequested` | ER personnel initiate break-glass override | `eventId`, `subjectHash`, `actorHash`, `reasonHash`, `timestamp` |
| `EmergencyAccessGranted` | Break-glass override authorized for trauma window | `eventId`, `subjectHash`, `actorHash`, `reasonHash`, `expiresAt`, `timestamp` |
| `EmergencyAccessExpired` | Break-glass session elapsed or closed | `eventId`, `subjectHash`, `actorHash`, `timestamp` |
| `MedicalRecordAccessed` | Diagnostic record decrypted under valid authorization | `eventId`, `subjectHash`, `actorHash`, `recordHash`, `timestamp` |

---

## Commands

### 1. Compile Contracts
```bash
npx hardhat compile
```

### 2. Run Automated Contract Tests (21 Tests)
```bash
npx hardhat test
```

### 3. Deploy to In-Memory Local Hardhat Network
```bash
npx hardhat run scripts/deploy.ts
```

### 4. Deploy to Hyperledger Besu QBFT Network
When your local Besu node is running:
```bash
# 1. Set environment variables in blockchain/.env; preserve any existing account
EVM_RPC_URL=http://127.0.0.1:8545
DEPLOYER_PRIVATE_KEY=<your-besu-account-private-key>

# 2. Deploy to Besu
npx hardhat run scripts/deploy.ts --network besu_local
```

For the native WSL four-validator network, safe lifecycle commands, resource
limits, and the live event/unauthorized-writer smoke test, see [besu/README.md](besu/README.md).
Windows localhost forwarding may be unavailable; run deployment inside Ubuntu
as documented there while retaining loopback-only RPC binding.
