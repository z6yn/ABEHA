# ABEHA local Besu QBFT network

Academic prototype using native Besu **26.7.1**, four validators, Shanghai,
chain ID **1337** (`0x539`), and zero gas price. This chain ID deliberately
preserves the existing development chain, deployed application references,
genesis allocation, and Hardhat configuration. Never use these keys on a public network.

## Preserved network on this machine

Runtime: `/home/ubuntu/abeha-besu` in Ubuntu WSL2. Existing genesis, keys,
funded deployer, and blockchain history are reused. No existing environment
file is overwritten. The tracked operator template is for **new** networks only.

Run in Ubuntu:

```bash
cd /mnt/d/ABEHA/blockchain
python3 besu/scripts/network.py start --network-dir "$HOME/abeha-besu"
python3 besu/scripts/network.py status --network-dir "$HOME/abeha-besu"
python3 besu/scripts/network.py stop --network-dir "$HOME/abeha-besu"
```

`start` returns only after all four nodes have three peers, the expected chain
ID and genesis validator set, and advancing blocks. `status` repeats these
checks and reports RSS/memory. `stop` sends SIGTERM only to saved PIDs whose
process command lines match this network's data directories, waits for exit,
and retains all keys/data. It never issues a broad `pkill` or force kill.
Do not run the older scripts under `~/abeha-besu/scripts/` concurrently.

The Besu executable defaults to `~/tools/besu-26.7.1/bin/besu`; override
`BESU_BIN` if the same release is installed elsewhere. Python 3.9+ is required.

## Local networking and resources

- Node 1 provides the deployment RPC at **http://127.0.0.1:8545 inside Ubuntu**.
- Nodes 2–4 have loopback RPC ports 8546–8548 for verification.
- P2P TCP ports 30303–30306 also bind to loopback. Static peers connect only
  these four keys; discovery is disabled and public bootnodes are removed.
- Only `ETH,NET,QBFT` HTTP APIs are enabled. No wildcard host allowlist,
  browser CORS allowance, or public RPC binding is configured.
- Four nodes share one host. This demonstrates a four-validator QBFT topology;
  independent-host resilience and deliberate validator outage recovery are not tested.
- To avoid a fifth JVM, node 1 serves both validator and RPC duties.
- Each JVM uses `-Xms128m -Xmx384m -XX:MaxMetaspaceSize=128m`, G1 GC,
  and two active processors. Four heaps total at most 1.5 GiB; native memory,
  thread stacks, database caches, and other WSL services need additional RAM.
- Startup requires at least 2200 MiB `MemAvailable`; this is a conservative
  trial threshold, not a guarantee against OOM. Monitor `status` and stop
  the network before a heavy application build on this 8 GB Windows host.

The current Windows environment cannot reach Ubuntu's loopback RPC through
Windows `127.0.0.1:8545`. Keep RPC private and deploy from Ubuntu instead.
No Docker installation or Windows port proxy is required.

## Compile, deploy, and verify

`hardhat.config.ts` reads **blockchain/.env**, not root `.env.local`.
Required: `DEPLOYER_PRIVATE_KEY` (existing development account).
Optional: `EVM_RPC_URL` (defaults to `http://127.0.0.1:8545`).
This machine already has both variables and a funded genesis allocation.
Never print the key or overwrite that file.

Compile and run the 21 contract tests in Windows PowerShell from
`D:\ABEHA\blockchain` using its installed dependencies:

```powershell
npm run compile -- --force
npm test
npx --no-install tsc --noEmit
```

Then run in Ubuntu, using those actual compiler artifacts:

```bash
cd /mnt/d/ABEHA/blockchain
node node_modules/hardhat/internal/cli/cli.js run scripts/deploy.ts --network besu_local --no-compile
# Set the PUBLIC address printed by deployment, then run:
ABEHA_SMOKE_CONTRACT_ADDRESS=<deployed-address> node node_modules/hardhat/internal/cli/cli.js run scripts/smoke-besu.ts --network besu_local --no-compile
```

The smoke script compares on-chain runtime bytecode to the compiled artifact,
writes random synthetic opaque references, checks the successful receipt and
every `ConsentGranted` parameter including block timestamp, and checks the
event registry and count. A fresh ephemeral unauthorized account must produce
the exact AccessControl custom error and a mined status-0 transaction with
no event or state change. Zero gas fees mean no funding transfer is needed
for this denial test. The ephemeral private key is never printed or stored.

These scripts do not modify ABEHA consent APIs, authentication, database,
emergency workflows, or IPFS logic. `verify-besu-network.ts` is retained as
historical code; its printed success text alone is not sufficient verification.

## A separate new network, only when needed

Use a fresh development-only deployer account stored in an ignored local
environment file; fund its **public address** in genesis. Do not reuse a
public-network wallet. Account generation is not needed for the preserved network.

```bash
python3 besu/scripts/network.py init --deployer <local-public-address>
python3 besu/scripts/network.py start
python3 besu/scripts/network.py status
python3 besu/scripts/network.py stop
```

These default to `~/.abeha-besu/`, outside the repository. Initialization
refuses an existing directory, fills the public allocation, runs Besu's
`operator generate-blockchain-config`, and copies generated validator keys
into dedicated data directories with restrictive permissions. It never
generates or replaces a deployer account. Do not start the preserved and
new networks simultaneously: they intentionally use the same local ports.
The `init` path is prepared but was not exercised on this machine because
the existing network and accounts were preserved.

## Sources and verification scope

Configuration follows the official [four-validator QBFT tutorial](https://docs.besu-eth.org/private-networks/tutorials/qbft),
[QBFT configuration](https://docs.besu-eth.org/private-networks/how-to/configure/consensus/qbft),
and [free gas guide](https://docs.besu-eth.org/private-networks/how-to/configure/free-gas).
The installed 26.7.1 `--help` and `public-key export-address --help` were also
checked; actual startup and transactions establish compatibility of used flags.
Current online docs may include newer features; none of those require upgrading this network.
