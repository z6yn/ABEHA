# ABEHA — Final Presentation Speaker Notes

Companion to `docs/ABEHA_FINAL_PRESENTATION.pptx` (Phase 6E). Slide text and notes are generated from one source, so they match the deck.
Every figure is taken from the Phase 5.8 and 6A–6D reports. Academic prototype; synthetic data only; not clinical decision support.

Suggested timing: about 1 minute per slide (14–16 minutes), plus the 5–8 minute live demo (`docs/ABEHA_FINAL_DEMO_RUNBOOK.md`).

## Slide 1 — ABEHA — AI-Assisted Blockchain-Enabled Emergency Healthcare Access & Consent Management Framework

**Section:** Introduction

**Speaker notes**

Good morning. This is ABEHA, our academic prototype for consent-based and auditable access to medical records, inspired by India's Ayushman Bharat Digital Mission (ABDM).
Three things to keep in mind throughout: everything runs on synthetic data, nothing here is connected to real ABDM, Aadhaar or ABHA systems, and the AI parts are decision support for a human, never a diagnosis.
In the next few minutes I will cover the problem, how the system is built, what we verified and how, and, just as importantly, what is not finished yet.

## Slide 2 — Problem and motivation

**Section:** Introduction

**Speaker notes**

Healthcare data is spread across facilities. When a patient arrives somewhere new, especially in an emergency, the clinician may not have the history they need.
At the same time, the patient should stay in control. Consent means the patient decides who may see which record and for how long. ABDM's consent-manager idea inspired this.
Files must stay private even if they are stored on shared infrastructure, and access must be auditable afterwards.
We do not quote outside statistics here; the point of the slide is the design problem we chose to explore.

## Slide 3 — Project objectives

**Section:** Introduction

**Speaker notes**

These are the six objectives. The first five are implemented and tested to different degrees, which I will show with evidence later.
The sixth, emergency break-glass access, has database and API code, but it is deliberately switched off: its endpoints return 503. It is not part of today's demo, and I will explain why at the end.

## Slide 4 — High-level architecture

**Section:** Solution

**Speaker notes**

Here is how the parts talk to each other.
The browser only talks to our Next.js server. The server checks who you are through Supabase Auth, then calls the right service.
Supabase gives us authentication, PostgreSQL with row-level security, and database functions (RPCs) that check consent and write audit logs in the same transaction.
The FastAPI AI service runs on the same machine and is reachable only over loopback. The browser can never call it directly.
Medical files are encrypted on the server and only the ciphertext goes to Pinata's public IPFS network.
Hyperledger Besu is a private Ethereum-compatible blockchain with four validators. Audit events are first written to an outbox table in PostgreSQL. The step that relays them to Besu has not been run end to end, so that arrow is dashed.
The dashed grey box is future work: a medical-history highlights service based on a document-understanding model such as MedGemma. It is not built; I describe it on its own slide.

## Slide 5 — Technology stack and roles

**Section:** Solution

**Speaker notes**

Why these choices:
Next.js lets one TypeScript codebase serve both pages and server-side API routes, so keys and decryption never reach the browser.
Supabase gives managed authentication plus real PostgreSQL. Row-level security and database functions let us enforce consent close to the data.
AES-256-GCM is authenticated encryption: it hides the content and detects tampering.
IPFS addresses files by content (a CID). Pinata is a hosted IPFS pinning service, and we use its V3 API.
FastAPI and scikit-learn are standard, lightweight Python tools for a small, explainable model. RapidFuzz computes fast string similarity.
Besu is an enterprise Ethereum client that supports permissioned QBFT consensus, which suits a private hospital network.

## Slide 6 — Identity matching with human review

**Section:** Core features

**Speaker notes**

In an emergency, staff may have partial details: a misspelled name or part of a phone number. The AI ranks synthetic candidates by how similar their details are. It is a weighted string-similarity method, not a trained model.
Then a separate, stricter step, the confirmation assessment, asks: did the request include an exact and unique strong identifier, such as the simulated ABHA ID or a complete mobile number, with no conflicting fields? Only then is it 'strongly supported'. Everything else says 'human review required' and lists the reasons.
Even 'strongly supported' is not identity verification. A person still confirms, and no result ever unlocks a record.
On our synthetic benchmark, the first-ranked candidate was right 92% of the time, and the right person was in the top three 99% of the time. Every strongly supported result was correct. These are synthetic results, not real-world accuracy.

## Slide 7 — Emergency urgency assessment (prototype)

**Section:** Core features

**Speaker notes**

The goal of this part is to help a doctor see which incoming case may need attention first. The decision always stays with the doctor.
It analyses current structured information: vital signs, consciousness, injury severity and a few context fields. It produces an experimental score, an urgency band and the points each input contributed, so the reasoning is visible.
The screenshot is a real capture from our browser verification. The current demo scores one synthetic case at a time; a ranked worklist of several patients is future work.
Be clear on the limitation: we generated 2,048 synthetic cases and labelled them with a formula we wrote ourselves. The model learns that formula, which is why the held-out R-squared is exactly 1. That is not clinical accuracy, and this is not a validated triage score.
A separate input assessment flags limits. For example, the heart-rate reference is a fixed 80 beats per minute at every age, while published resting ranges differ for children under 10 (MedlinePlus). We don't record whether the measurement was taken at rest, so we flag it instead of inventing a rule.
In the browser test, a critical score did not unlock a record: the download still returned 404.

## Slide 8 — Medical-history highlights (future enhancement)

**Section:** Core features

**Speaker notes**

This slide is a design for future work. Nothing on it is implemented or tested, and we have no results or screenshots for it.
The idea: in an emergency a doctor has little time to read old records. A document-understanding model, for example Google's MedGemma family, could read the records the doctor is already authorized to see and produce short highlights: previous conditions, diagnoses, medications and important findings.
Two design rules matter. First, it would sit behind the existing consent check, so it can never see more than the doctor could. Second, every highlight must point to its source document and date, and it must flag missing or conflicting information, because a summary can be wrong.
The doctor verifies everything. Before any real use, this would need evaluation on properly governed clinical data.

## Slide 9 — Consent and medical-record access

**Section:** Core features

**Speaker notes**

Consent matters because it keeps the patient in control and limits each person to what they need.
Authorization happens inside the database in one transaction: the function checks the caller is the owner or holds an active, unexpired consent, writes an access-log row, and for a doctor's access stages a blockchain audit event. If any step fails, nothing is disclosed.
In our Phase 5.8 browser walkthrough with synthetic accounts, the owner and a doctor with valid consent could download. Inactive, expired or missing consent, and staff or admin without consent, all got 404. We return 404 rather than 403 so outsiders can't confirm a record exists.
Live testing also found a real bug: owner downloads failed in the database function. We fixed it in migration 006 and re-verified.

## Slide 10 — Encrypted files on public IPFS

**Section:** Core features

**Speaker notes**

IPFS 'public' means anyone with the content ID can download the stored bytes. That is why we encrypt first: what goes to IPFS is only ciphertext. Without the key, which never leaves our server, it is unreadable.
AES-GCM also detects tampering. We bind the record's identity into the encryption, so a file swapped onto another record fails to decrypt. We also check a SHA-256 of the exact bytes we uploaded.
We chose public IPFS because Pinata's private IPFS needs an enterprise plan we could not verify.
Live evidence: one synthetic file was uploaded, fetched through the gateway, verified, decrypted and then deleted.
An honest limitation: after deletion the public gateway still served a cached copy. It is ciphertext, but deleting a pin does not erase public copies. We have not tested any AI interpretation of these files; only secure handling is tested.

## Slide 11 — Blockchain audit trail

**Section:** Core features

**Speaker notes**

The blockchain is our tamper-evident audit layer, not a database for records.
It stores only opaque references: hashed identifiers, event types and times. Never files, names or keys. Personal data on a blockchain could never be deleted, and that would break privacy rules.
Four Besu validators use QBFT consensus, so no single node can rewrite history alone. They currently run on one machine, so this is not real fault isolation.
The contract uses role-based access control: only authorized writer accounts can record events. In the Phase 2 re-verification on 28 October, a live smoke test on a separate test deployment showed an authorized ConsentGranted event succeeded and an unauthorized account was rejected. The read-only check in Phase 5.8 confirmed that the contract address the app is configured with holds exactly the compiled bytecode.
What is not done: the app writes audit events to an outbox table first, and the worker that relays them to Besu has not been run end to end. So database audit logs are verified, and on-chain anchoring of application events is not.

## Slide 12 — Security and privacy design

**Section:** Assurance

**Speaker notes**

The principle is defence in depth: each layer assumes the others might fail.
Authorization lives in the database, not only in the UI. Even if a page check were bypassed, row-level security and the consent function still apply.
Secrets such as the master encryption key and the Pinata token exist only in server environment variables. They are never sent to the browser.
The AI layer is advisory. Its responses are schema-checked on both sides. If an upstream response claims a verified identity, authorized access or clinical validation, it is rejected and the user sees a safe error instead.
The screenshot is our sign-in page with four role entry points: patient, doctor, hospital staff and admin. For the demo there is an optional quick login. It works only in local development with an explicit flag, uses existing synthetic accounts whose credentials stay on the server, and signs the session out again if the account's stored role doesn't match the chosen role. It can never raise anyone's permissions.
If asked about emergency-contact verification: the demo has a contact-verification step where a doctor enters a six-digit code. Disclose that delivery is simulated locally. No SMS or email is sent; the code is preset by the project owner on the server, and the feature exists only in local development. A correct code verifies the contact only. It does not authorize emergency access or open any record, and emergency break-glass authorization itself remains disabled.

## Slide 13 — Testing, results and limitations

**Section:** Assurance

**Speaker notes**

These are the current counts from Phase 6D and earlier reports. The full Jest suite has 586 tests. 572 pass; the 14 failures are two suites that need the local Supabase database, which was offline because Docker was not running. In Phase 5.8, with Docker running, the suite passed 507 of 507. We report the failures rather than hide them.
The left column was seen working in a browser or live run with synthetic accounts and data.
The right column is the honest list of what is not done. Emergency access is disabled on purpose: break-glass access overrides consent, so it needs a reviewed policy, an authorized emergency role, supervisory approval and expiry, and none of that has been demonstrated. The AI has no clinical validity; it was trained and tested on synthetic data with authored labels.

## Slide 14 — Future work and conclusion

**Section:** Conclusion

**Speaker notes**

To conclude: the core path works and is evidenced. A patient's consent controls a doctor's access, files are encrypted before storage, every access is logged, and the AI only advises.
The future work list is the honest backlog. The two AI items are medical-history highlights from consented records with cited sources, and a worklist that orders several patients by urgency for a doctor to review. On the infrastructure side, the key items are running the blockchain relay end to end and the safety work needed before emergency access could ever be enabled.
Thank you. I am happy to take questions, or to go into the live demo.

## Key explanations (beginner-friendly)

### Why each technology was selected

Next.js keeps secrets and decryption on the server while sharing one TypeScript codebase with the UI. Supabase provides managed authentication and real PostgreSQL, so consent checks and audit logs run as one database transaction protected by row-level security. AES-256-GCM is a standard authenticated cipher that also detects tampering. Pinata offers a documented V3 API for IPFS. FastAPI, scikit-learn and RapidFuzz are lightweight and explainable. Besu supports permissioned QBFT consensus suited to a private consortium.

### How the systems communicate

The browser calls only Next.js API routes over HTTPS. The server talks to Supabase (Auth, PostgREST and RPCs), to the FastAPI AI service over loopback HTTP on the same machine, and to Pinata over HTTPS using a server-only token. Audit events are written to a PostgreSQL outbox table. A relay worker is meant to submit them to Besu over JSON-RPC, but that relay has not been run end to end.

### Why consent is important

Consent keeps the patient in control and limits each clinician to the specific record and time window the patient approved. In ABEHA it is enforced in the database: without an active, unexpired consent the download returns 404, which also hides whether the record exists.

### Why files are encrypted before public IPFS upload

Public IPFS content can be fetched by anyone who knows its CID, and copies may persist after deletion. Encrypting first with a key that never leaves the server means only unreadable ciphertext is ever public. GCM authentication and a stored SHA-256 digest detect any tampering.

### What the blockchain stores, and what it does not

It stores opaque references: event type, event ID, hashed subject and actor references, and timestamps. It never stores medical files, names, phone numbers, ABHA identifiers or keys. Ledger data cannot be erased, so personal data must never go there.

### What AI identity similarity means

It measures how closely submitted synthetic details match each candidate's details, as a weighted percentage. It is not a probability that the person is that patient, and it is not identity verification. A separate confirmation assessment states whether an exact, unique strong identifier supports the top candidate; otherwise human review is required.

### Why the risk score is synthetic and not a diagnosis

The model was trained on 2,048 generated cases whose labels come from a formula the team wrote. Its perfect held-out fit only shows it learned that formula. It has never been validated on real patients, so it cannot diagnose, predict outcomes or recommend treatment.

### Why human review is necessary

Similarity can be fooled by shared names or data-entry errors, and the risk formula has known gaps, such as a fixed heart-rate reference for every age. A trained person must confirm identity and assess the patient. The software therefore marks human review as required and never authorizes anything.

### What the medical-history highlights enhancement would do (not implemented)

In future, a medical document-understanding model such as MedGemma could read only the records a doctor is already authorized to open, and list prior conditions, diagnoses, medications and findings, each linked to its source document and date. It would flag missing or conflicting information, and a doctor would verify every highlight. It is not installed, built or tested in ABEHA today, and it would need evaluation on governed clinical data before any real use.

### What the emergency-contact verification step is (local simulation)

In the demo, a doctor can verify a synthetic patient's registered emergency contact by entering a six-digit code. Delivery is simulated: no SMS or email is sent, and no messaging provider is connected. The project owner sets the code in a server-only local setting, it is checked on the server, and the step only exists in local development. Each attempt window lasts five minutes, allows five tries and can be used once. A correct code verifies the contact only. It does not grant emergency access or open any medical record; emergency authorization remains disabled.

### Why emergency access is disabled

Break-glass access deliberately overrides consent, so it carries the highest risk. ABEHA's design needs an authorized emergency-personnel role, supervisory approval, expiry and auditing. No such account exists and the flow has not been demonstrated, so the feature stays off (its APIs return 503) until it can be reviewed and tested properly.
