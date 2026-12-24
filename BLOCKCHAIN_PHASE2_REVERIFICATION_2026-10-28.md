# ABEHA Phase 2 re-verification — 28 October 2026

This report records commands actually executed in the resumed session. Earlier
Phase 0/2 reports are historical and have been preserved. No application
integration was implemented in this session.

## Git and preserved work

- HEAD: `8e45870cc009784408efc6188423047813d8cbbd`
  (`feat: configure and verify ABEHA Besu QBFT network`).
- Previous contract commit: `7c3f4cd`.
- Working branch: `dev/besu-phase2-verification`, created from `main` without
  resetting, stashing, staging, or committing existing changes.
- Final observed status: **30 modified tracked paths and 53 untracked status
  entries** (Git collapses untracked directories). No staged changes or new
  commit. This includes the substantial pre-existing work described below.
- The checkout was already substantially dirty, including later application
  integration, emergency, authentication, storage, database, tests, root
  dependency changes, and modifications to the blockchain test and tsconfig.
  All of that pre-existing work was retained. Root packages and application
  source/settings were not changed by this session.
- `blockchain/.env` already existed, is ignored, and is not tracked. It was
  not overwritten. Required variable: `DEPLOYER_PRIVATE_KEY`; optional
  `EVM_RPC_URL` defaults to `http://127.0.0.1:8545`.
- Public deployer address: `0x1E66ACC04389ca17721f49749f47a1d6DF18dF74`.
  It matches the existing genesis allocation. All balances are private-chain
  test balances. No replacement account or validator key was generated.

## Verified environment

- Windows Node.js: `v24.22.1`; npm: `11.6.2`.
- Ubuntu Node.js: `v22.22.1`; npm: `9.2.0`; architecture: `x86_64`.
- Git: `2.51.0.windows.2`.
- WSL: `3.0.3.0`, kernel `6.18.54.1-1`, Ubuntu executable access works.
- Besu: `besu/v26.7.1/linux-x86_64/openjdk-java-25`, at
  `/home/ubuntu/tools/besu-26.7.1/bin/besu`.
- Java: Temurin `25.0.5+8`, OpenJDK 64-bit Server VM.
- Installed Hardhat: **2.29.1**, ethers **6.17.0**, TypeScript **5.9.3**.
  The historical Hardhat 2.22.19 report is not the installed version.
  No dependencies were upgraded by this session.
- Actual compiled Solidity: **0.8.24+commit.e11b9ed9**, Shanghai target.
  The package's transitive `solc` module reports 0.8.26; Hardhat build info
  confirms that the configured downloaded compiler actually used is 0.8.24.
- Installed Next.js: **15.5.25**.
- Docker CLI is present in WSL through the Windows Docker Desktop path:
  **29.9.2**, build `a82e528`. Engine health was not tested; Docker was not used.
- Windows Java/Besu/Docker commands were not discoverable in the execution
  shell's PATH; the required Besu and Java runtimes are verified in Ubuntu.

WSL and Hardhat initially hit sandbox restrictions. Commands were rerun through
approved elevated execution. Hardhat's compiler-cache access then worked.
Ubuntu loopback RPC was not reachable from Windows loopback (`ECONNREFUSED`),
so deployment and live tests ran inside Ubuntu using the compiled artifacts.
No public RPC binding or port-forwarding change was introduced.

## Changes made in this session

- `blockchain/.gitignore`: additional environment, key, and runtime exclusions.
- `blockchain/README.md`: correct `.env` instructions and native WSL runbook link.
- `blockchain/scripts/deploy.ts`: local-chain guard, required signer check,
  successful receipt/code verification, role assertions, corrected env instructions.
- `blockchain/scripts/smoke-besu.ts`: synthetic ConsentGranted verification,
  exact runtime-bytecode comparison and unauthorized-account denial checks.
- `blockchain/besu/config/qbft.json`: public four-validator operator template.
- `blockchain/besu/scripts/network.py`: preserved-network preflight, guarded
  lifecycle, localhost networking, static peering and RPC/consensus checks.
- `blockchain/besu/README.md`: commands, resource limits, sources and limitations.
- This report.

Runtime writes are outside Git in `/home/ubuntu/abeha-besu`: managed PID file,
logs, static peer files and public validator-address exports. Validator private
key permissions were restricted to owner read/write. Existing genesis, private
key contents, node databases, root environment files and blockchain environment
file were preserved.

## Network evidence

The actual preserved **four-validator QBFT** network was started successfully.
All four processes were alive, each reported three peers, and each produced/
imported advancing blocks. All four RPC responses matched the genesis chain ID
and validator set. Besu-derived node addresses matched genesis RLP extra data.

- Chain ID: **1337 / 0x539**, retained to preserve the existing private chain.
- Shanghai at genesis: `shanghaiTime: 0`; `londonBlock: 0`; `zeroBaseFee: true`.
- QBFT: 5-second blocks, 30,000-block epoch, 10-second request timeout.
- RPC: **http://127.0.0.1:8545 inside Ubuntu** (node 1).
- Verification RPC ports: 8546–8548; P2P ports: 30303–30306.
- Actual `ss` output confirms all eight TCP sockets use IPv4 loopback
  (`[::ffff:127.0.0.1]`), with no wildcard listeners for those services.
- HTTP APIs: `ETH,NET,QBFT`; localhost host allowlist; no CORS allowance.
- Discovery disabled; no public bootnodes; only the four static local peers.
- Node 1 serves both RPC and validation to avoid a fifth JVM.

Verified validators:

```text
0x17d26a2af51d55e8fb56e460fb8dad1aee947348
0x85169fb918b519815b76f81a122df115861aa62d
0xa1868b398723656b1dd17ae391ff5ea0993d50e8
0xd462c5afe64f1c93d9c74000a2841d8a1d738e50
```

At startup all nodes reached block 3234. A subsequent status check passed at
block 3258, and logs continued at five-second intervals beyond that point.
This is four-validator consensus on one machine. Independent-host fault
isolation and deliberate validator-outage recovery were not tested.

## Actual deployment

- Contract: `ABEHAuditLedger`, original Solidity source retained.
- Address: **`0xA9A91dAF6D83Ba35bF3C3f0D84156DB61D6543B8`**.
- Deployment transaction:
  **`0x8b86e0f005b8dbfe9c01d07b179849b66943d1699a85f95531c8597e42ae45f8`**.
- Receipt: **status 1**, block **3294**, chain **1337**.
- Deployed bytecode exists; deployer admin and audit-writer roles both verified.
- Compilation was forced: six Solidity source files compiled successfully.

## Live synthetic event verification

The final `smoke-besu.ts` command completed with **exit code 0**:

- Runtime bytecode exactly matches the Solidity compiler artifact.
- ConsentGranted transaction:
  **`0xe7f1d6f320dc3af012ea2a900052e22177b1aa244a98f110e9401c41701a2444`**.
- Consent receipt: **status 1**, block **3489**.
- Exactly one ConsentGranted log from this contract; all six parameters
  (four opaque references, expiry, block timestamp) matched. Event registry
  returned true and count increased by exactly one.
- Unauthorized transaction:
  **`0xc202dcb7c6db2f9d92280225406e20a5679e55119aa5fa53ca7acfe8efda082d`**.
- Unauthorized receipt: **status 0**; zero logs; denied event unregistered;
  event count unchanged. Static call also decoded the exact
  `AccessControlUnauthorizedAccount` error with the correct account and role.

Verified ConsentGranted input/log values:

```json
{
  "eventId": "0xd0e3d2392d61763e7248a653b01811ceb7955b2a2de8100d6df5d82a1c336237",
  "subjectHash": "0xd490bcf97c58a3dc7ce9a8ffa5f2ed9dd8f354ad8389c483a6a09b328b57fde1",
  "actorHash": "0x6cfadf2545850f74065369cb0f1f124ecc1a35f32827db5c4bd725b7d711e56b",
  "scopeHash": "0x3d5b7aa86b6eb893f61ad86ed263f585ad3e09d43931c42a6f148ab380eab993",
  "expiresAt": "1793184260",
  "timestamp": 1793180665
}
```

Two earlier harness runs stopped after submitting valid synthetic consent
events: the first needed Hardhat ProviderError decoding; the second reached
the unauthorized transaction but used an unimplemented Hardhat provider wait
method. The final script uses the supported receipt API with a 60-second
timeout and passed the complete smoke test. No contract change was needed.

After verification, the new stop command completed with exit code 0 and
confirmed graceful termination of its validators. **Final running validators:
0 (intentionally stopped for the application build and host memory).** Four
validators were running and verified during deployment/testing. All chain
data and the deployed contract remain available on restart.

## Checks

- Blockchain `npm run compile -- --force`: PASS; six files, Shanghai target.
- Blockchain `npm test`: PASS, **21/21** tests.
- Blockchain `npx --no-install tsc --noEmit`: PASS.
- Application `npm run type-check`: PASS.
- Application `npm run lint`: PASS, zero errors and three pre-existing warnings
  (two unused variables in RecordUploadForm, one `<img>` in avatar).
- Application `npm test -- --runInBand`: **FAIL**, **387 passed / 14 failed**,
  18 suites passed / 2 failed. Reproduced outside the sandbox. Failures are
  in `supabase-auth-flow.test.ts` and `outbox-postgres-persistence.test.ts`,
  involving fetch failures/timeouts to local Supabase. An independent TCP
  check confirms `127.0.0.1:54321` is unavailable. No application source,
  test expectations, credentials or database schema were modified to hide this.
- Application `npm run build`: **PASS, exit code 0**, Next.js 15.5.25;
  compilation, type/lint validation, static generation and build tracing
  completed. Existing lint and Webpack cache-performance warnings remain.
- After the successful live smoke test, blockchain compilation, all 21 tests,
  and blockchain TypeScript checks were rerun successfully. Then application
  type checking, lint, tests and production build were rerun. Application test
  failures remain as documented; the passing build does not make those tests pass.
- Graceful network stop: **PASS, exit code 0**; independent process listing
  confirmed no Java validator processes remained.

## Resources

- WSL: **3770 MiB total**, initially **2905 MiB available**, 1024 MiB swap unused.
- Four JVM heaps capped at **384 MiB each**, initial heap 128 MiB,
  metaspace capped at 128 MiB; G1, two active processors per JVM.
- Measured validator RSS: 355252 + 354124 + 355552 + 353716 KiB =
  approximately **1.35 GiB total**.
- During the four-node run: WSL **1015 MiB available**, about **6 MiB swap used**;
  another snapshot showed 933 MiB available and 13 MiB swap used.
- Windows reports 8,086,008 KiB visible RAM and only 383,992 KiB free in the
  observed snapshot. Host memory is tight; avoid simultaneous heavy builds
  and four-validator operation. No OOM or validator death was observed.
- After graceful shutdown: no Java processes remained; WSL available memory
  recovered to **2341 MiB**, with **67 MiB swap used** at that snapshot.

## Exact lifecycle and deployment commands

Run in Ubuntu:

```bash
cd /mnt/d/ABEHA/blockchain
python3 besu/scripts/network.py start --network-dir "$HOME/abeha-besu"
python3 besu/scripts/network.py status --network-dir "$HOME/abeha-besu"
python3 besu/scripts/network.py stop --network-dir "$HOME/abeha-besu"
```

From Windows PowerShell, the equivalent start/stop commands are:

```powershell
wsl -d Ubuntu -- python3 /mnt/d/ABEHA/blockchain/besu/scripts/network.py start --network-dir /home/ubuntu/abeha-besu
wsl -d Ubuntu -- python3 /mnt/d/ABEHA/blockchain/besu/scripts/network.py stop --network-dir /home/ubuntu/abeha-besu
```

Compile/test from Windows `D:\ABEHA\blockchain`, then deploy/smoke from Ubuntu:

```bash
cd /mnt/d/ABEHA/blockchain
node node_modules/hardhat/internal/cli/cli.js run scripts/deploy.ts --network besu_local --no-compile
ABEHA_SMOKE_CONTRACT_ADDRESS=0xA9A91dAF6D83Ba35bF3C3f0D84156DB61D6543B8 node node_modules/hardhat/internal/cli/cli.js run scripts/smoke-besu.ts --network besu_local --no-compile
```

Do not redeploy just to restart the network; existing chain data retains this
contract. Re-running the smoke test records another synthetic event.

## Remaining limitations and next phase

- Application tests cannot all pass until the existing local Supabase stack
  and synthetic fixtures are available; starting/migrating that stack is
  outside this blockchain-only task.
- Windows-to-Ubuntu localhost forwarding is unavailable. Use Ubuntu for
  blockchain clients now; choose a private server-side connectivity method
  during integration without exposing RPC publicly.
- The optional fresh-network `init` path was not exercised: preserving the
  existing network avoided creating unrelated validator/deployer identities.
- Follow-up consent integration should first inspect the substantial existing
  uncommitted integration work. Reconcile that work before adding server-side
  receipt-verified ConsentGranted submission, least-privilege writer account,
  opaque-reference construction and durable retry/reconciliation with the
  existing database. Never treat an audit receipt as file-access authorization.
  Do not put keys in browser code or medical data on chain.

Sources checked: official [QBFT tutorial](https://docs.besu-eth.org/private-networks/tutorials/qbft),
[QBFT configuration](https://docs.besu-eth.org/private-networks/how-to/configure/consensus/qbft),
[free gas guide](https://docs.besu-eth.org/private-networks/how-to/configure/free-gas),
and installed Besu 26.7.1 CLI help. Live startup and transactions, rather than
historical reports or printed success banners, establish the verified results.
