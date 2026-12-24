import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ABEHAuditLedger, ABEHAuditLedger__factory } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("ABEHAuditLedger", function () {
  let ledger: ABEHAuditLedger;
  let admin: SignerWithAddress;
  let relayer: SignerWithAddress;
  let unauthorizedUser: SignerWithAddress;
  let patientSubject: SignerWithAddress;

  const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
  const AUDIT_WRITER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("AUDIT_WRITER_ROLE"));

  // Helper synthetic identifiers
  const sampleEventId = ethers.keccak256(ethers.toUtf8Bytes("event-uuid-001"));
  const sampleSubjectHash = ethers.keccak256(ethers.toUtf8Bytes("patient-arjun-nair"));
  const sampleActorHash = ethers.keccak256(ethers.toUtf8Bytes("dr-priya-sharma"));
  const sampleScopeHash = ethers.keccak256(ethers.toUtf8Bytes("scope:radiology:view"));
  const sampleReasonHash = ethers.keccak256(ethers.toUtf8Bytes("clinical-emergency-trauma-intake"));
  const sampleRecordHash = ethers.keccak256(ethers.toUtf8Bytes("record-mri-scan-ipfs-cid-hash"));

  beforeEach(async function () {
    [admin, relayer, unauthorizedUser, patientSubject] = await ethers.getSigners();

    const ABEHAuditLedgerFactory: ABEHAuditLedger__factory = await ethers.getContractFactory("ABEHAuditLedger");
    ledger = await ABEHAuditLedgerFactory.deploy(admin.address);
    await ledger.waitForDeployment();
  });

  describe("1. Deployment & Role Initialization", function () {
    it("should assign DEFAULT_ADMIN_ROLE and AUDIT_WRITER_ROLE to the initial admin", async function () {
      expect(await ledger.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.be.true;
      expect(await ledger.hasRole(AUDIT_WRITER_ROLE, admin.address)).to.be.true;
      expect(await ledger.isAuditWriter(admin.address)).to.be.true;
    });

    it("should not grant roles to arbitrary addresses by default", async function () {
      expect(await ledger.hasRole(DEFAULT_ADMIN_ROLE, unauthorizedUser.address)).to.be.false;
      expect(await ledger.hasRole(AUDIT_WRITER_ROLE, unauthorizedUser.address)).to.be.false;
      expect(await ledger.isAuditWriter(unauthorizedUser.address)).to.be.false;
    });

    it("should revert if initialized with address(0)", async function () {
      const ABEHAuditLedgerFactory = await ethers.getContractFactory("ABEHAuditLedger");
      await expect(
        ABEHAuditLedgerFactory.deploy(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(ledger, "ZeroAdminAddress");
    });

    it("should start with 0 totalEventsRecorded", async function () {
      expect(await ledger.totalEventsRecorded()).to.equal(0);
    });
  });

  describe("2. Event Emission for All 7 Lifecycle Audit Types", function () {
    it("should emit ConsentGranted with correct parameters", async function () {
      const currentBlockTime = await time.latest();
      const expiresAt = currentBlockTime + 86400; // 24 hours in future

      await expect(
        ledger.recordConsentGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleScopeHash,
          expiresAt
        )
      )
        .to.emit(ledger, "ConsentGranted")
        .withArgs(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleScopeHash,
          expiresAt,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
      expect(await ledger.isEventRegistered(sampleEventId)).to.be.true;
    });

    it("should emit ConsentRejected with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-consent-reject-01"));
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordConsentRejected(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      )
        .to.emit(ledger, "ConsentRejected")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });

    it("should emit ConsentRevoked with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-consent-revoke-01"));
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordConsentRevoked(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      )
        .to.emit(ledger, "ConsentRevoked")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });

    it("should emit EmergencyAccessRequested with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-emergency-req-01"));
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordEmergencyAccessRequested(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      )
        .to.emit(ledger, "EmergencyAccessRequested")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });

    it("should emit EmergencyAccessGranted with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-emergency-grant-01"));
      const currentBlockTime = await time.latest();
      const expiresAt = currentBlockTime + 14400; // 4 hours trauma window

      await expect(
        ledger.recordEmergencyAccessGranted(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          expiresAt
        )
      )
        .to.emit(ledger, "EmergencyAccessGranted")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          expiresAt,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });

    it("should emit EmergencyAccessExpired with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-emergency-expire-01"));
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordEmergencyAccessExpired(
          eventId,
          sampleSubjectHash,
          sampleActorHash
        )
      )
        .to.emit(ledger, "EmergencyAccessExpired")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });

    it("should emit MedicalRecordAccessed with correct parameters", async function () {
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-record-access-01"));
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordMedicalRecordAccessed(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleRecordHash
        )
      )
        .to.emit(ledger, "MedicalRecordAccessed")
        .withArgs(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleRecordHash,
          (ts: bigint) => ts >= BigInt(currentBlockTime)
        );

      expect(await ledger.totalEventsRecorded()).to.equal(1);
    });
  });

  describe("3. Access Control & Permission Enforcement", function () {
    it("should prevent unauthorized accounts from recording events", async function () {
      const currentBlockTime = await time.latest();
      const expiresAt = currentBlockTime + 3600;

      await expect(
        ledger.connect(unauthorizedUser).recordConsentGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleScopeHash,
          expiresAt
        )
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");

      await expect(
        ledger.connect(unauthorizedUser).recordEmergencyAccessRequested(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");

      await expect(
        ledger.connect(unauthorizedUser).recordMedicalRecordAccessed(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleRecordHash
        )
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");
    });

    it("should prevent non-admin from granting or revoking roles", async function () {
      await expect(
        ledger.connect(unauthorizedUser).grantRole(AUDIT_WRITER_ROLE, unauthorizedUser.address)
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");

      await expect(
        ledger.connect(unauthorizedUser).revokeRole(AUDIT_WRITER_ROLE, admin.address)
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");
    });

    it("should allow admin to grant and revoke AUDIT_WRITER_ROLE", async function () {
      // 1. Initially relayer cannot write
      expect(await ledger.isAuditWriter(relayer.address)).to.be.false;

      // 2. Admin grants role
      await expect(ledger.connect(admin).grantRole(AUDIT_WRITER_ROLE, relayer.address))
        .to.emit(ledger, "RoleGranted")
        .withArgs(AUDIT_WRITER_ROLE, relayer.address, admin.address);

      expect(await ledger.isAuditWriter(relayer.address)).to.be.true;

      // 3. Relayer can now successfully record an event
      const eventId = ethers.keccak256(ethers.toUtf8Bytes("event-by-relayer-01"));
      await expect(
        ledger.connect(relayer).recordConsentRejected(
          eventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      ).to.emit(ledger, "ConsentRejected");

      // 4. Admin revokes role
      await expect(ledger.connect(admin).revokeRole(AUDIT_WRITER_ROLE, relayer.address))
        .to.emit(ledger, "RoleRevoked")
        .withArgs(AUDIT_WRITER_ROLE, relayer.address, admin.address);

      expect(await ledger.isAuditWriter(relayer.address)).to.be.false;

      // 5. Relayer can no longer record events
      const eventId2 = ethers.keccak256(ethers.toUtf8Bytes("event-by-relayer-02"));
      await expect(
        ledger.connect(relayer).recordConsentRejected(
          eventId2,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");
    });
  });

  describe("4. Input Validation & Error Handling", function () {
    it("should revert if eventId is zero bytes32", async function () {
      await expect(
        ledger.recordConsentRejected(
          ethers.ZeroHash,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidEventReference");
    });

    it("should revert if subjectHash is zero bytes32", async function () {
      await expect(
        ledger.recordConsentRejected(
          sampleEventId,
          ethers.ZeroHash,
          sampleActorHash,
          sampleReasonHash
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidSubjectReference");
    });

    it("should revert if actorHash is zero bytes32", async function () {
      await expect(
        ledger.recordConsentRejected(
          sampleEventId,
          sampleSubjectHash,
          ethers.ZeroHash,
          sampleReasonHash
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidActorReference");
    });

    it("should revert if scopeHash or reasonHash is zero bytes32", async function () {
      const currentBlockTime = await time.latest();
      await expect(
        ledger.recordConsentGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          ethers.ZeroHash,
          currentBlockTime + 1000
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidScopeOrReason");

      await expect(
        ledger.recordEmergencyAccessRequested(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          ethers.ZeroHash
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidScopeOrReason");
    });

    it("should revert if recordHash is zero bytes32", async function () {
      await expect(
        ledger.recordMedicalRecordAccessed(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          ethers.ZeroHash
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidRecordReference");
    });

    it("should revert if expiry timestamp is in the past or current time", async function () {
      const currentBlockTime = await time.latest();

      await expect(
        ledger.recordConsentGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleScopeHash,
          currentBlockTime - 100 // past
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidExpiryTimestamp");

      await expect(
        ledger.recordEmergencyAccessGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleReasonHash,
          currentBlockTime // current
        )
      ).to.be.revertedWithCustomError(ledger, "InvalidExpiryTimestamp");
    });

    it("should revert if attempting to record duplicate eventId (Replay Protection)", async function () {
      const currentBlockTime = await time.latest();
      const expiresAt = currentBlockTime + 3600;

      // First call succeeds
      await ledger.recordConsentGranted(
        sampleEventId,
        sampleSubjectHash,
        sampleActorHash,
        sampleScopeHash,
        expiresAt
      );

      // Duplicate call with same eventId reverts
      await expect(
        ledger.recordConsentGranted(
          sampleEventId,
          sampleSubjectHash,
          sampleActorHash,
          sampleScopeHash,
          expiresAt
        )
      )
        .to.be.revertedWithCustomError(ledger, "EventAlreadyRecorded")
        .withArgs(sampleEventId);
    });
  });
});
