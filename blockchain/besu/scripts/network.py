#!/usr/bin/env python3
"""Native WSL lifecycle; never prints or replaces private keys or existing genesis."""
import argparse
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BESU = Path(os.environ.get("BESU_BIN", str(Path.home() / "tools/besu-26.7.1/bin/besu")))


def rlp(data, offset=0):
    prefix = data[offset]
    if prefix < 128:
        return data[offset:offset + 1], offset + 1
    if prefix <= 183:
        length, start = prefix - 128, offset + 1
        return data[start:start + length], start + length
    if prefix <= 191:
        count = prefix - 183
        length = int.from_bytes(data[offset + 1:offset + 1 + count], "big")
        start = offset + 1 + count
        return data[start:start + length], start + length
    if prefix <= 247:
        length, start = prefix - 192, offset + 1
    else:
        count = prefix - 247
        length = int.from_bytes(data[offset + 1:offset + 1 + count], "big")
        start = offset + 1 + count
    end, values = start + length, []
    while start < end:
        value, start = rlp(data, start)
        values.append(value)
    return values, end


def genesis_validators(directory):
    genesis = json.loads((directory / "genesis.json").read_text())
    extra, _ = rlp(bytes.fromhex(genesis["extraData"].removeprefix("0x")))
    return sorted("0x" + address.hex() for address in extra[1])


def rpc(port, method, params=None):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or []}).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}", body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=3) as response:
        result = json.load(response)
    if "error" in result:
        raise RuntimeError(f"{method}: {result['error']}")
    return result["result"]


def owned(pid, directory):
    try:
        args = Path(f"/proc/{pid}/cmdline").read_bytes().split(b"\0")
        return any(a.startswith(f"--data-path={directory}/node".encode()) for a in args)
    except OSError:
        return False


def pids(directory):
    path = directory / "managed-pids.json"
    return json.loads(path.read_text()) if path.exists() else []


def stop(directory):
    targets = [pid for pid in pids(directory) if owned(pid, directory)]
    for pid in targets:
        os.kill(pid, signal.SIGTERM)
    deadline = time.monotonic() + 45
    while any(owned(pid, directory) for pid in targets) and time.monotonic() < deadline:
        time.sleep(1)
    if any(owned(pid, directory) for pid in targets):
        raise RuntimeError("Graceful stop timed out; inspect processes. No force kill issued.")
    (directory / "managed-pids.json").unlink(missing_ok=True)
    print("Managed validators stopped; all keys and chain data preserved.")


def snapshot(directory):
    nodes = []
    for n in range(1, 5):
        port = 8544 + n
        nodes.append({"node": n, "chainId": rpc(port, "eth_chainId"),
                      "height": int(rpc(port, "eth_blockNumber"), 16),
                      "peers": int(rpc(port, "net_peerCount"), 16),
                      "validators": rpc(port, "qbft_getValidatorsByBlockNumber", ["latest"])})
    genesis = json.loads((directory / "genesis.json").read_text())
    for node in nodes:
        if int(node["chainId"], 16) != genesis["config"]["chainId"] or node["peers"] != 3:
            raise RuntimeError("Chain ID or full local peering mismatch")
        if len(node["validators"]) != 4 or sorted(a.lower() for a in node["validators"]) != genesis_validators(directory):
            raise RuntimeError("Validator sets disagree")
    return nodes


def initialize(directory, address):
    if directory.exists():
        raise RuntimeError("Directory exists; initialization refuses to overwrite it")
    if not address or len(address) != 42 or not address.startswith("0x"):
        raise RuntimeError("init requires --deployer with the existing local account's public address")
    int(address[2:], 16)
    config = json.loads((ROOT / "config/qbft.json").read_text())
    config["genesis"]["alloc"] = {address[2:].lower(): {"balance": "0x3635c9adc5dea00000"}}
    directory.mkdir(mode=0o700, parents=True)
    source = directory / "operator-config.json"
    source.write_text(json.dumps(config, indent=2))
    subprocess.run([str(BESU), "operator", "generate-blockchain-config", f"--config-file={source}",
                    f"--to={directory / 'networkFiles'}", "--private-key-file-name=key"], check=True)
    shutil.copyfile(directory / "networkFiles/genesis.json", directory / "genesis.json")
    for n, keydir in enumerate(sorted((directory / "networkFiles/keys").iterdir()), 1):
        data = directory / f"node{n}/data"
        data.mkdir(parents=True, mode=0o700)
        for name in ("key", "key.pub"):
            shutil.copyfile(keydir / name, data / name)
            (data / name).chmod(0o600)
    print("Initialized four validators outside repository. No deployer key generated or changed.")


def start(directory):
    version = subprocess.check_output([str(BESU), "--version"], text=True)
    if "v26.7.1/" not in version:
        raise RuntimeError("Expected Besu 26.7.1; inspect compatibility before continuing")
    genesis = json.loads((directory / "genesis.json").read_text())
    config = genesis["config"]
    if config.get("chainId") != 1337 or config.get("shanghaiTime") != 0 or not config.get("zeroBaseFee"):
        raise RuntimeError("Existing genesis does not match Hardhat/Shanghai/free-gas configuration")
    if "qbft" not in config:
        raise RuntimeError("Not a QBFT network")
    if any(owned(int(p.name), directory) for p in Path("/proc").iterdir() if p.name.isdigit()):
        raise RuntimeError("Existing validators detected; inspect status before starting")
    available = next(int(line.split()[1]) for line in Path("/proc/meminfo").read_text().splitlines()
                     if line.startswith("MemAvailable:")) // 1024
    if available < 2200:
        raise RuntimeError(f"Only {available} MiB available; at least 2200 MiB required for this four-node trial")
    public_keys = []
    addresses = []
    for n in range(1, 5):
        data = directory / f"node{n}/data"
        if not (data / "key").is_file():
            raise RuntimeError(f"Missing validator {n} key; refusing automatic replacement")
        (data / "key").chmod(0o600)
        public_keys.append((data / "key.pub").read_text().strip().removeprefix("0x"))
        address_file = directory / f"node{n}/validator-address.txt"
        subprocess.run([str(BESU), "public-key", "export-address", f"--to={address_file}",
                        f"--node-private-key-file={data / 'key'}"], stdout=subprocess.DEVNULL, check=True)
        address = address_file.read_text().strip()
        addresses.append(address.lower())
    if sorted(addresses) != genesis_validators(directory):
        raise RuntimeError("Validator keys do not match the four genesis validators")
    # Fixed loopback peer set: no discovery or public bootnodes needed.
    enodes = [f"enode://{key}@127.0.0.1:{30303 + i}" for i, key in enumerate(public_keys)]
    for port in list(range(8545, 8549)) + list(range(30303, 30307)):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", port))
    env = os.environ.copy()
    # preferIPv4Stack makes the JVM bind RPC as plain IPv4 127.0.0.1 (not ::ffff:127.0.0.1),
    # which WSL localhost forwarding relays to Windows. The bind stays loopback-only.
    env["BESU_OPTS"] = ("-Xms128m -Xmx384m -XX:MaxMetaspaceSize=128m -XX:+UseG1GC -XX:ActiveProcessorCount=2"
                        " -Djava.net.preferIPv4Stack=true")
    logs = directory / "logs"
    logs.mkdir(exist_ok=True)
    started = []
    try:
        for n in range(1, 5):
            peers = directory / f"node{n}/static-nodes.json"
            peers.write_text(json.dumps([e for i, e in enumerate(enodes, 1) if i != n]))
            args = [str(BESU), f"--data-path={directory}/node{n}/data", f"--genesis-file={directory}/genesis.json",
                    f"--static-nodes-file={peers}", "--discovery-enabled=false", "--bootnodes=",
                    "--p2p-host=127.0.0.1", "--p2p-interface=127.0.0.1", f"--p2p-port={30302+n}",
                    "--rpc-http-enabled", "--rpc-http-host=127.0.0.1", f"--rpc-http-port={8544+n}",
                    "--rpc-http-api=ETH,NET,QBFT", "--host-allowlist=localhost,127.0.0.1",
                    "--min-gas-price=0", "--profile=ENTERPRISE"]
            with (logs / f"managed-node{n}.log").open("ab") as log:
                process = subprocess.Popen(args, env=env, stdout=log, stderr=log, start_new_session=True)
            started.append(process.pid)
            (directory / "managed-pids.json").write_text(json.dumps(started))
        deadline = time.monotonic() + 150
        before = None
        while time.monotonic() < deadline:
            if not all(owned(pid, directory) for pid in started):
                # Launch script briefly execs Java; allow its initial transition.
                if time.monotonic() > deadline - 140:
                    raise RuntimeError("Validator exited; inspect managed-node logs")
            try:
                current = snapshot(directory)
                if before and all(c["height"] > b["height"] for c, b in zip(current, before)):
                    print(json.dumps({"verified": current, "pids": started}, indent=2))
                    return
                before = current
            except (OSError, RuntimeError, ValueError):
                pass
            time.sleep(6)
        raise RuntimeError("RPC, validator agreement, peering or block progression timed out")
    except BaseException:
        stop(directory)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["init", "start", "status", "stop"])
    parser.add_argument("--network-dir", default=str(Path.home() / ".abeha-besu"))
    parser.add_argument("--deployer")
    args = parser.parse_args()
    directory = Path(args.network_dir).expanduser().resolve()
    # Runtime secrets must be outside this checkout and in the user's home.
    if not directory.is_relative_to(Path.home()) or directory == Path.home() or directory.is_relative_to(ROOT.parents[1]):
        raise RuntimeError("Network directory must be a dedicated directory in WSL home, outside the repository")
    os.umask(0o077)
    if args.command == "init":
        initialize(directory, args.deployer)
    elif args.command == "start":
        start(directory)
    elif args.command == "stop":
        stop(directory)
    else:
        before = snapshot(directory)
        time.sleep(7)
        after = snapshot(directory)
        if not all(a["height"] > b["height"] for a, b in zip(after, before)):
            raise RuntimeError("Blocks did not advance on every node")
        print(json.dumps({"nodes": after, "managedPids": pids(directory)}, indent=2))
        subprocess.run(["ps", "-p", ",".join(map(str, pids(directory))), "-o", "pid,rss,etime,comm"], check=True)
        subprocess.run(["free", "-m"], check=True)


if __name__ == "__main__":
    main()
