# ABEHA Blockchain — Phase 2 Verification Report
**Private Native Hyperledger Besu QBFT Network Setup & Live Contract Integration**

**Date:** October 24, 2026
**Status:**  COMPLETE & VERIFIED
**Architecture:** ABDM-Inspired AI-Assisted Emergency Healthcare Access Framework (Academic Prototype)

---

## 1. Executive Summary

Phase 2 successfully established and verified a native, 4-node private **Hyperledger Besu QBFT** (Quorum Byzantine Fault Tolerance) consortium blockchain network running locally in WSL2 Ubuntu without Docker.

The smart contract [`ABEHAuditLedger.sol`](file:///d:/ABEHA/blockchain/contracts/ABEHAuditLedger.sol) was deployed directly to the live Besu QBFT network from the Windows development environment over JSON-RPC (`http://127.0.0.1:8545`), and all core healthcare access and consent audit events were executed and permanently committed to the ledger with instant BFT finality.

---

## 2. Network Specifications

| Parameter | Configuration | Verification Status |
| :--- | :--- | :--- |
| **Blockchain Client** | Hyperledger Besu v26.7.1 | Verified |
| **Java Runtime** | Eclipse Temurin OpenJDK 25.0.5 | Verified |
| **Consensus Algorithm** | QBFT (4 Validator Nodes) | Active & Proposing |
| **Chain ID** | `1337` (`0x539`) | Verified via `eth_chainId` |
| **Block Time** | 5 seconds | Consistent 5s block cadence |
| **EVM Version** | Shanghai | Compatible with Solidity 0.8.24 |
| **Gas Model** | Zero gas price (`min-gas-price=0`) | Zero transaction fees for consortium nodes |
| **Primary RPC Host/Port** | `0.0.0.0:8545` (mapped to Windows `127.0.0.1:8545`) | Accessible from both WSL2 and Windows |
| **Node Topology** | Node 1 (Bootnode + RPC: 8545, P2P: 30303)<br>Node 2 (RPC: 8546, P2P: 30304)<br>Node 3 (RPC: 8547, P2P: 30305)<br>Node 4 (RPC: 8548, P2P: 30306) | All 4 nodes peered and participating |

---

## 3. Resource Optimization & Memory Profile

The host environment has approximately 3.7 GiB of RAM in WSL2. Standard Besu instances default to 4 GiB max heap each, which would exhaust memory when running 4 nodes.

Each node was tuned with strict memory constraints:
```bash
export BESU_OPTS="-Xms128m -Xmx384m -XX:MaxMetaspaceSize=128m -XX:+UseG1GC -XX:G1HeapRegionSize=4m"
```

### Measured System Memory During Full Network Operation:
- **Total WSL2 RAM:** 3.7 GiB
- **Used RAM (All 4 Nodes + Supervisor):** ~2.2 GiB
- **Available Free RAM:** ~1.5 GiB
- **Swap Usage:** 0 Bytes (no paging or disk thrashing)

---

## 4. Live Deployment & End-to-End Verification

A live end-to-end verification script ([`verify-besu-network.ts`](file:///d:/ABEHA/blockchain/scripts/verify-besu-network.ts)) executed deployment and transactions against the running QBFT network:

### 4.1 Contract Deployment
- **Contract Name:** `ABEHAuditLedger`
- **Network:** `besu_local` (Chain ID 1337)
- **Deployed Address:** `0xF922F112687eA7EC8FF4ca3c29aFB4f73aEE4840`
- **Deployment Tx Hash:** `0xe0122d01f80eca84e8f8a4ea196f83c3248c29cb9b2a07a77077e9b7d03273ba`
- **Deployment Block:** `#31`
- **Deployer Role (`AUDIT_WRITER_ROLE`):** `VERIFIED (True)`

### 4.2 Lifecycle Audit Event Transactions Committed on QBFT

| Event Type | Method Called | Included Block | Transaction Hash |
| :--- | :--- | :---: | :--- |
| **1. Consent Granted** | `recordConsentGranted()` | **#32** | `0xd89735e3746d28ccc2cee03917d7b89bcc6621ffcb2131bc3380b5fe19fa345e` |
| **2. Medical Record Accessed** | `recordMedicalRecordAccessed()` | **#33** | `0xd244e32da384c2e3c87bc90712c5e6f34aed2906291ef895ab5b473c332c02a7` |
| **3. Emergency Access Requested** | `recordEmergencyAccessRequested()` | **#34** | `0x972022936931c12a880e1ce53f550c7be1192bd8247dd6bf1a2081ad97c5ab1b` |
| **4. Emergency Access Granted** | `recordEmergencyAccessGranted()` | **#35** | `0x2c7f20c2adcb048018e3d4d8ce7e42c700eb7546a97807a624acf2c629d049b4` |
| **5. Emergency Access Expired** | `recordEmergencyAccessExpired()` | **#36** | `0x7daa5eaf8b8ae1be19e1bdfb610b889e85a0042b491b7096cc3e14a0b3a7765c` |
| **6. Consent Revoked** | `recordConsentRevoked()` | **#37** | `0xaf3a80c991b3049341c7305b9f2e9aa2c48f6b737f38ba06798c4cbfd02d0d97` |

### 4.3 On-Chain Verification
- **Total Audit Events Recorded:** `6`
- **Replay Protection / Event Registration Check:** All 6 individual event IDs returned `true` via `isEventRegistered()`
- **Consensus & Finality:** Instant finality confirmed across blocks #31–#37 with zero forks or reorganization.

---

## 5. Network Management Scripts

All network management scripts are located in `~/abeha-besu/scripts/` in WSL2 Ubuntu:

- **Start Daemon Network:** `bash ~/abeha-besu/scripts/run-network.sh`
  *Launches 4 validator nodes with memory limits and runs background health monitoring.*
- **Check Network Status:** `bash ~/abeha-besu/scripts/network-status.sh`
  *Reports running processes, PIDs, block height, and memory.*
- **Stop Network:** `bash ~/abeha-besu/scripts/stop-network.sh`
  *Cleanly shuts down all Besu node processes.*

---

## 6. Testing & Quality Assurance Summary

1. **Smart Contract Unit Tests:** `21/21` passed ([`ABEHAuditLedger.test.ts`](file:///d:/ABEHA/blockchain/test/ABEHAuditLedger.test.ts))
2. **Besu QBFT Integration Script:** `6/6` lifecycle transactions mined and verified ([`verify-besu-network.ts`](file:///d:/ABEHA/blockchain/scripts/verify-besu-network.ts))
3. **Application Type Checking:** `tsc --noEmit` passed with 0 errors
4. **Next.js Integration & Unit Tests:** `33/33` passed across all suites
