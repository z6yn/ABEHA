import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("==================================================");
  console.log("ABEHA Audit Ledger — Contract Deployment");
  console.log("==================================================");
  console.log("Deployer Address:", deployer.address);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Deployer Balance:", ethers.formatEther(balance), "ETH");

  console.log("\nDeploying ABEHAuditLedger contract...");
  const ABEHAuditLedgerFactory = await ethers.getContractFactory("ABEHAuditLedger");
  const ledger = await ABEHAuditLedgerFactory.deploy(deployer.address);

  await ledger.waitForDeployment();
  const contractAddress = await ledger.getAddress();

  console.log("\n Contract successfully deployed!");
  console.log("Contract Address:", contractAddress);

  const deploymentTx = ledger.deploymentTransaction();
  if (deploymentTx) {
    console.log("Deployment Transaction Hash:", deploymentTx.hash);
  }

  // Verification of initial role assignments
  const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
  const AUDIT_WRITER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("AUDIT_WRITER_ROLE"));

  const isAdmin = await ledger.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
  const isWriter = await ledger.hasRole(AUDIT_WRITER_ROLE, deployer.address);

  console.log("\nInitial Role Verification:");
  console.log("  DEFAULT_ADMIN_ROLE:", isAdmin ? "GRANTER / VERIFIED" : "FAILED");
  console.log("  AUDIT_WRITER_ROLE: ", isWriter ? "GRANTED / VERIFIED" : "FAILED");
  console.log("==================================================");
  console.log("\nTo deploy this contract to your local Hyperledger Besu QBFT network:");
  console.log("  1. Ensure your Besu RPC node is running at http://127.0.0.1:8545");
  console.log("  2. Set DEPLOYER_PRIVATE_KEY in .env.local");
  console.log("  3. Run: npx hardhat run scripts/deploy.ts --network besu_local");
  console.log("==================================================");
}

main().catch((error) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
