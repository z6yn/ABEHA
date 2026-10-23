// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title ABEHAuditLedger
 * @notice Immutable blockchain audit trail ledger for ABEHA (AI-Assisted Blockchain-Enabled
 * Emergency Healthcare Access and Consent Management Framework).
 * @dev Records non-repudiable audit events for consent decisions, break-glass emergency access,
 * and encrypted medical record access sessions.
 *
 * CRITICAL ARCHITECTURAL CONSTRAINTS:
 * 1. ZERO PII ON-CHAIN: Never stores patient names, phone numbers, ABHA IDs, diagnoses,
 *    or raw medical data on-chain. All subjects, actors, and scopes are opaque bytes32 references/hashes.
 * 2. AUDIT LOGGING ONLY: This contract records audit events. It does not replace or grant
 *    authorization; access control and clinical validation remain the responsibility of the application backend.
 * 3. IMMUTABILITY: Events emitted on this ledger provide tamper-proof forensic traceability.
 */
contract ABEHAuditLedger is AccessControl {
    /// @notice Role identifier for authorized audit record submitters (e.g. ABEHA backend relayer)
    bytes32 public constant AUDIT_WRITER_ROLE = keccak256("AUDIT_WRITER_ROLE");

    /// @notice Total count of audit events recorded across all categories
    uint256 public totalEventsRecorded;

    /// @notice Registry tracking unique event IDs to prevent duplicate recording
    mapping(bytes32 => bool) public isEventRecorded;

    // --- CUSTOM ERRORS ---
    error ZeroAdminAddress();
    error InvalidEventReference();
    error InvalidSubjectReference();
    error InvalidActorReference();
    error InvalidScopeOrReason();
    error InvalidRecordReference();
    error InvalidExpiryTimestamp();
    error EventAlreadyRecorded(bytes32 eventId);

    // --- EVENTS (All 7 required lifecycle audit types) ---

    /**
     * @notice Emitted when a patient grants consent to a practitioner or hospital.
     */
    event ConsentGranted(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 scopeHash,
        uint64 expiresAt,
        uint256 timestamp
    );

    /**
     * @notice Emitted when a consent request is rejected by the patient or proxy.
     */
    event ConsentRejected(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 reasonHash,
        uint256 timestamp
    );

    /**
     * @notice Emitted when an active consent is explicitly revoked before expiry.
     */
    event ConsentRevoked(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 reasonHash,
        uint256 timestamp
    );

    /**
     * @notice Emitted when emergency personnel initiate a break-glass access request.
     */
    event EmergencyAccessRequested(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 reasonHash,
        uint256 timestamp
    );

    /**
     * @notice Emitted when emergency override access is validated and granted.
     */
    event EmergencyAccessGranted(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 reasonHash,
        uint64 expiresAt,
        uint256 timestamp
    );

    /**
     * @notice Emitted when a break-glass emergency session reaches its expiration or is terminated.
     */
    event EmergencyAccessExpired(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        uint256 timestamp
    );

    /**
     * @notice Emitted when a medical record decryption session is performed under valid consent or emergency override.
     */
    event MedicalRecordAccessed(
        bytes32 indexed eventId,
        bytes32 indexed subjectHash,
        bytes32 indexed actorHash,
        bytes32 recordHash,
        uint256 timestamp
    );

    /**
     * @notice Initializes the contract and assigns default admin and audit-writer roles.
     * @param initialAdmin Address to receive DEFAULT_ADMIN_ROLE and AUDIT_WRITER_ROLE.
     */
    constructor(address initialAdmin) {
        if (initialAdmin == address(0)) {
            revert ZeroAdminAddress();
        }

        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(AUDIT_WRITER_ROLE, initialAdmin);
    }

    // --- INTERNAL VALIDATION HELPERS ---

    function _validateBaseParameters(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash
    ) internal {
        if (eventId == bytes32(0)) revert InvalidEventReference();
        if (subjectHash == bytes32(0)) revert InvalidSubjectReference();
        if (actorHash == bytes32(0)) revert InvalidActorReference();
        if (isEventRecorded[eventId]) revert EventAlreadyRecorded(eventId);

        isEventRecorded[eventId] = true;
        unchecked {
            totalEventsRecorded++;
        }
    }

    // --- AUDIT RECORDING FUNCTIONS ---

    /**
     * @notice Records a consent grant transaction.
     * @param eventId Opaque unique event UUID/hash.
     * @param subjectHash Opaque hash of the patient identity.
     * @param actorHash Opaque hash of the authorized requester/practitioner.
     * @param scopeHash Opaque hash describing granted permission scope/record category.
     * @param expiresAt Unix epoch timestamp when consent automatically expires.
     */
    function recordConsentGranted(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 scopeHash,
        uint64 expiresAt
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (scopeHash == bytes32(0)) revert InvalidScopeOrReason();
        if (expiresAt <= block.timestamp) revert InvalidExpiryTimestamp();

        emit ConsentGranted(
            eventId,
            subjectHash,
            actorHash,
            scopeHash,
            expiresAt,
            block.timestamp
        );
    }

    /**
     * @notice Records a consent rejection decision.
     */
    function recordConsentRejected(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 reasonHash
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (reasonHash == bytes32(0)) revert InvalidScopeOrReason();

        emit ConsentRejected(
            eventId,
            subjectHash,
            actorHash,
            reasonHash,
            block.timestamp
        );
    }

    /**
     * @notice Records the premature revocation of previously granted consent.
     */
    function recordConsentRevoked(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 reasonHash
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (reasonHash == bytes32(0)) revert InvalidScopeOrReason();

        emit ConsentRevoked(
            eventId,
            subjectHash,
            actorHash,
            reasonHash,
            block.timestamp
        );
    }

    /**
     * @notice Records an intake break-glass emergency access request.
     */
    function recordEmergencyAccessRequested(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 reasonHash
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (reasonHash == bytes32(0)) revert InvalidScopeOrReason();

        emit EmergencyAccessRequested(
            eventId,
            subjectHash,
            actorHash,
            reasonHash,
            block.timestamp
        );
    }

    /**
     * @notice Records break-glass emergency access authorization and time-window grant.
     */
    function recordEmergencyAccessGranted(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 reasonHash,
        uint64 expiresAt
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (reasonHash == bytes32(0)) revert InvalidScopeOrReason();
        if (expiresAt <= block.timestamp) revert InvalidExpiryTimestamp();

        emit EmergencyAccessGranted(
            eventId,
            subjectHash,
            actorHash,
            reasonHash,
            expiresAt,
            block.timestamp
        );
    }

    /**
     * @notice Records expiration or formal closure of an emergency override session.
     */
    function recordEmergencyAccessExpired(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);

        emit EmergencyAccessExpired(
            eventId,
            subjectHash,
            actorHash,
            block.timestamp
        );
    }

    /**
     * @notice Records diagnostic medical record retrieval/decryption audit receipt.
     */
    function recordMedicalRecordAccessed(
        bytes32 eventId,
        bytes32 subjectHash,
        bytes32 actorHash,
        bytes32 recordHash
    ) external onlyRole(AUDIT_WRITER_ROLE) {
        _validateBaseParameters(eventId, subjectHash, actorHash);
        if (recordHash == bytes32(0)) revert InvalidRecordReference();

        emit MedicalRecordAccessed(
            eventId,
            subjectHash,
            actorHash,
            recordHash,
            block.timestamp
        );
    }

    // --- VIEW / QUERY HELPERS ---

    /**
     * @notice Checks if an address is authorized as an audit writer.
     */
    function isAuditWriter(address account) external view returns (bool) {
        return hasRole(AUDIT_WRITER_ROLE, account);
    }

    /**
     * @notice Checks if a specific event ID has already been logged.
     */
    function isEventRegistered(bytes32 eventId) external view returns (bool) {
        return isEventRecorded[eventId];
    }
}
