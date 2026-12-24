import assert from "node:assert/strict";
import { ethers, network } from "hardhat";

async function main() {
  assert.equal(network.name, "besu_local", "Use --network besu_local");
  assert.equal((await ethers.provider.getNetwork()).chainId, 1337n);
  const address = process.env.ABEHA_SMOKE_CONTRACT_ADDRESS;
  assert.ok(address && ethers.isAddress(address), "Set ABEHA_SMOKE_CONTRACT_ADDRESS to the deployed address");
  const [deployer] = await ethers.getSigners();
  assert.ok(deployer, "Missing local deployer");
  const ledger = await ethers.getContractAt("ABEHAuditLedger", address, deployer);
  const artifact = await (await import("hardhat")).artifacts.readArtifact("ABEHAuditLedger");
  assert.equal((await ethers.provider.getCode(address)).toLowerCase(), artifact.deployedBytecode.toLowerCase());
  assert.equal(await ledger.isAuditWriter(deployer.address), true);
  const ref = () => ethers.hexlify(ethers.randomBytes(32));
  const eventId = ref(), subjectHash = ref(), actorHash = ref(), scopeHash = ref();
  const latest = await ethers.provider.getBlock("latest");
  assert.ok(latest);
  const expiresAt = BigInt(latest.timestamp + 3600);
  const countBefore = await ledger.totalEventsRecorded();
  const tx = await ledger.recordConsentGranted(eventId, subjectHash, actorHash, scopeHash, expiresAt);
  const receipt = await tx.wait();
  assert.ok(receipt);
  assert.equal(receipt.status, 1);
  const events = receipt.logs.filter(log => log.address.toLowerCase() === address.toLowerCase())
    .map(log => ledger.interface.parseLog(log)).filter(event => event?.name === "ConsentGranted");
  assert.equal(events.length, 1);
  const block = await ethers.provider.getBlock(receipt.blockNumber);
  assert.ok(block);
  assert.deepEqual(Array.from(events[0]!.args), [eventId, subjectHash, actorHash, scopeHash, expiresAt, BigInt(block.timestamp)]);
  assert.equal(await ledger.isEventRegistered(eventId), true);
  assert.equal(await ledger.totalEventsRecorded(), countBefore + 1n);
  console.log("Consent verified:", tx.hash, "status:", receipt.status, "block:", receipt.blockNumber);

  // Fresh ephemeral account: no stored key, role, or public-network wallet.
  const outsider = ethers.Wallet.createRandom().connect(ethers.provider);
  assert.equal(await ledger.isAuditWriter(outsider.address), false);
  const deniedId = ref();
  const denied = ledger.connect(outsider);
  let deniedByRole = false;
  try {
    await denied.recordConsentGranted.staticCall(deniedId, subjectHash, actorHash, scopeHash, expiresAt);
  } catch (error) {
    // Hardhat's HTTP provider can return a ProviderError rather than ethers' CALL_EXCEPTION.
    const data = (error as { data?: unknown }).data;
    if (typeof data === "string" && ethers.isHexString(data)) {
      const parsed = ledger.interface.parseError(data);
      deniedByRole = parsed?.name === "AccessControlUnauthorizedAccount"
        && parsed.args[0].toLowerCase() === outsider.address.toLowerCase()
        && parsed.args[1] === await ledger.AUDIT_WRITER_ROLE();
    }
    if (!deniedByRole) console.error("Authorization revert diagnostic:", JSON.stringify({
      name: (error as Error).name, code: (error as { code?: unknown }).code,
      data, message: (error as Error).message,
    }));
  }
  assert.equal(deniedByRole, true, "Expected exact AccessControl rejection");
  // Explicit gas bypasses estimation so rejection is also proven by a mined receipt.
  const deniedTx = await denied.recordConsentGranted(deniedId, subjectHash, actorHash, scopeHash, expiresAt,
    { gasLimit: 150000, gasPrice: 0 });
  // Hardhat's provider does not implement waitForTransaction. Poll its supported receipt API.
  const deadline = Date.now() + 60000;
  let deniedReceipt = await ethers.provider.getTransactionReceipt(deniedTx.hash);
  while (!deniedReceipt && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    deniedReceipt = await ethers.provider.getTransactionReceipt(deniedTx.hash);
  }
  assert.ok(deniedReceipt);
  assert.equal(deniedReceipt.status, 0);
  assert.equal(deniedReceipt.logs.length, 0);
  assert.equal(await ledger.isEventRegistered(deniedId), false);
  assert.equal(await ledger.totalEventsRecorded(), countBefore + 1n);
  console.log(JSON.stringify({ chainId: 1337, contractAddress: address,
    bytecodeMatchesCompiledArtifact: true, consentTransaction: tx.hash, consentStatus: receipt.status,
    consentBlock: receipt.blockNumber, inputs: { eventId, subjectHash, actorHash, scopeHash,
      expiresAt: expiresAt.toString(), timestamp: block.timestamp }, allEventParametersVerified: true,
    unauthorizedTransaction: deniedTx.hash, unauthorizedStatus: deniedReceipt.status,
    unauthorizedCustomErrorVerified: deniedByRole, unauthorizedEventAbsent: true }, null, 2));
}

main().catch(error => {
  // Provider errors can contain signed transactions; print only the safe message.
  console.error(error instanceof Error ? error.message : "Besu smoke test failed");
  process.exitCode = 1;
});
