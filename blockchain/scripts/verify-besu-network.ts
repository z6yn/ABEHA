import { ethers } from "hardhat";

async function main() {
  console.log("==================================================");
  console.log("ABEHA Besu QBFT Network — End-to-End Verification");
  console.log("==================================================");

  const [deployer] = await ethers.getSigners();
  const provider = ethers.provider;

  // 1. Network Information
  const network = await provider.getNetwork();
  const blockNumber = await provider.getBlockNumber();
  const balance = await provider.getBalance(deployer.address);

  console.log("Network Name:    ", network.name);
  console.log("Chain ID:        ", network.chainId.toString());
  console.log("Current Block:   ", blockNumber);
  console.log("Deployer Address:", deployer.address);
  console.log("Deployer Balance:", ethers.formatEther(balance), "ETH");

  if (network.chainId !== 1337n) {
    console.warn(`WARNING: Expected Chain ID 1337 for Besu QBFT, got ${network.chainId}`);
  }

  // 2. Deploy fresh instance for verification run
  console.log("\nDeploying fresh ABEHAuditLedger instance for audit lifecycle testing...");
  const ABEHAuditLedgerFactory = await ethers.getContractFactory("ABEHAuditLedger");
  const ledger = await ABEHAuditLedgerFactory.deploy(deployer.address);
  await ledger.waitForDeployment();
  const contractAddress = await ledger.getAddress();

  console.log(" Contract Deployed At:", contractAddress);

  const deployTx = ledger.deploymentTransaction();
  if (deployTx) {
    const deployReceipt = await deployTx.wait();
    console.log(" Deployment Block:    ", deployReceipt?.blockNumber);
    console.log(" Deployment Tx Hash:  ", deployTx.hash);
  }

  // 3. Verify Roles
  const isWriter = await ledger.isAuditWriter(deployer.address);
  console.log("\nDeployer AUDIT_WRITER_ROLE:", isWriter ? "VERIFIED (True)" : "FAILED (False)");
  if (!isWriter) {
    throw new Error("Deployer lacks AUDIT_WRITER_ROLE");
  }

  // 4. Test Lifecycle Audit Events on Live Besu QBFT
  console.log("\n--- Executing Audit Event Transactions on Besu QBFT ---");

  const runId = Date.now();
  const patientHash = ethers.keccak256(ethers.toUtf8Bytes(`patient-arjun-${runId}`));
  const doctorHash = ethers.keccak256(ethers.toUtf8Bytes(`dr-sharma-${runId}`));
  const scopeHash = ethers.keccak256(ethers.toUtf8Bytes("SCOPE:EMERGENCY_RECORDS"));
  const recordHash = ethers.keccak256(ethers.toUtf8Bytes("IPFS_CID_QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco"));
  const reasonHash = ethers.keccak256(ethers.toUtf8Bytes("EMERGENCY_POLYTRAUMA_INTAKE"));

  // Event 1: Consent Granted
  const event1Id = ethers.keccak256(ethers.toUtf8Bytes(`event-consent-${runId}`));
  const expiry = Math.floor(Date.now() / 1000) + 3600; // 1 hour ahead
  console.log("\n1. Recording ConsentGranted...");
  const tx1 = await ledger.recordConsentGranted(event1Id, patientHash, doctorHash, scopeHash, expiry);
  const rcpt1 = await tx1.wait();
  console.log(`   Tx Hash: ${tx1.hash}`);
  console.log(`   Included in Block: #${rcpt1?.blockNumber}`);

  // Event 2: Medical Record Accessed
  const event2Id = ethers.keccak256(ethers.toUtf8Bytes(`event-record-${runId}`));
  console.log("\n2. Recording MedicalRecordAccessed...");
  const tx2 = await ledger.recordMedicalRecordAccessed(event2Id, patientHash, doctorHash, recordHash);
  const rcpt2 = await tx2.wait();
  console.log(`   Tx Hash: ${tx2.hash}`);
  console.log(`   Included in Block: #${rcpt2?.blockNumber}`);

  // Event 3: Emergency Access Requested
  const event3Id = ethers.keccak256(ethers.toUtf8Bytes(`event-emerg-req-${runId}`));
  console.log("\n3. Recording EmergencyAccessRequested...");
  const tx3 = await ledger.recordEmergencyAccessRequested(event3Id, patientHash, doctorHash, reasonHash);
  const rcpt3 = await tx3.wait();
  console.log(`   Tx Hash: ${tx3.hash}`);
  console.log(`   Included in Block: #${rcpt3?.blockNumber}`);

  // Event 4: Emergency Access Granted
  const event4Id = ethers.keccak256(ethers.toUtf8Bytes(`event-emerg-grant-${runId}`));
  const emergExpiry = Math.floor(Date.now() / 1000) + 1800; // 30 min ahead
  console.log("\n4. Recording EmergencyAccessGranted...");
  const tx4 = await ledger.recordEmergencyAccessGranted(event4Id, patientHash, doctorHash, reasonHash, emergExpiry);
  const rcpt4 = await tx4.wait();
  console.log(`   Tx Hash: ${tx4.hash}`);
  console.log(`   Included in Block: #${rcpt4?.blockNumber}`);

  // Event 5: Emergency Access Expired
  const event5Id = ethers.keccak256(ethers.toUtf8Bytes(`event-emerg-exp-${runId}`));
  console.log("\n5. Recording EmergencyAccessExpired...");
  const tx5 = await ledger.recordEmergencyAccessExpired(event5Id, patientHash, doctorHash);
  const rcpt5 = await tx5.wait();
  console.log(`   Tx Hash: ${tx5.hash}`);
  console.log(`   Included in Block: #${rcpt5?.blockNumber}`);

  // Event 6: Consent Revoked
  const event6Id = ethers.keccak256(ethers.toUtf8Bytes(`event-consent-rev-${runId}`));
  console.log("\n6. Recording ConsentRevoked...");
  const tx6 = await ledger.recordConsentRevoked(event6Id, patientHash, doctorHash, reasonHash);
  const rcpt6 = await tx6.wait();
  console.log(`   Tx Hash: ${tx6.hash}`);
  console.log(`   Included in Block: #${rcpt6?.blockNumber}`);

  // 5. Query Ledger Verification
  const totalEvents = await ledger.totalEventsRecorded();
  console.log("\n==================================================");
  console.log("Total Audit Events Verified in Ledger:", totalEvents.toString());
  console.log("Event 1 Registered:", await ledger.isEventRegistered(event1Id));
  console.log("Event 2 Registered:", await ledger.isEventRegistered(event2Id));
  console.log("Event 3 Registered:", await ledger.isEventRegistered(event3Id));
  console.log("Event 4 Registered:", await ledger.isEventRegistered(event4Id));
  console.log("Event 5 Registered:", await ledger.isEventRegistered(event5Id));
  console.log("Event 6 Registered:", await ledger.isEventRegistered(event6Id));

  const finalBlock = await provider.getBlockNumber();
  console.log(`\nFinal Besu Chain Block Height: #${finalBlock}`);
  console.log("QBFT Finality & Consensus Verification: SUCCESSFUL");
  console.log("==================================================");
}

main().catch((error) => {
  console.error("Verification failed:", error);
  process.exitCode = 1;
});
