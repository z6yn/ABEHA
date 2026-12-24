# Phase 5.6B-2 — local Supabase port diagnosis

28 October 2026. Project: `D:\ABEHA`. **Restoration is blocked; not complete.**

## Confirmed blocker

Windows excludes TCP ports **54281–54380**, which includes **54321**.
A direct Node TCP listener probe on `127.0.0.1:54321` fails with
`EACCES`, errno `-4092`, syscall `listen`. No existing TCP listener was found
on that port. This is a Windows port-reservation blocker, not an ordinary
process occupying the port or an inconsistent application port setting.

Docker also reports no active mapping despite retaining the configured
binding. The exact event that caused Docker's mapping state is not established;
no Docker-version bug or specific reservation-owning service is asserted.
The Windows exclusion must be resolved before this host endpoint can bind.

The execution shell is **not a Windows administrator**. No Windows exclusions,
host networking services, firewall rules, WSL settings or dynamic port ranges
were changed. Broad host/WSL restarts were not used as a workaround.

## Actual discovered configuration

- Docker context: `desktop-linux`; Docker CLI 29.9.2.
- Existing Supabase CLI: 2.122.0. `supabase status -o json` completed with
  exit 0; its credential-bearing output was captured and withheld. CLI/container
  health is not proof of host TCP publication.
- Gateway: `supabase_kong_ABEHA`, discovered from active container output.
- Image: `public.ecr.aws/supabase/kong:2.8.1`.
- Project labels identify Supabase CLI project `ABEHA`, workdir `D:\ABEHA`.
- `supabase/config.toml`: project `ABEHA`, API port **54321**, TLS disabled.
- Existing `.env.development.local`: local Supabase at `127.0.0.1:54321`.
- Gateway target port: **8000/tcp**.
- Network: `supabase_network_ABEHA`, bridge, `Internal=false`;
  no routed gateway mode configured. Aliases: `kong`, `api.supabase.internal`.
- Gateway has no mounts; generated configuration resides under `/home/kong`.

Before and after the attempted repair preflight:

```text
Gateway ID:
0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582

Configured exposed ports:
8000/tcp, 8001/tcp, 8088/tcp, 8443/tcp, 8444/tcp

HostConfig.PortBindings:
{"8000/tcp":[{"HostIp":"","HostPort":"54321"}]}

NetworkSettings.Ports:
{"8000/tcp":[]}

docker port supabase_kong_ABEHA:
(no published mappings)

Test-NetConnection:
TcpTestSucceeded: False

Node host bind probe:
{ code: 'EACCES', errno: -4092, syscall: 'listen' }

netsh excluded TCP range containing the requested port:
54281   54380
```

## Actions and their scope

1. Inspected the actual context, running containers, volume, gateway, bridge,
   management labels, CLI version/status, API configuration and host listeners.
2. Refreshed only the gateway's bridge attachment, preserving both existing
   aliases. No container was recreated; active mapping remained empty.
3. Prepared a guarded gateway-only recovery helper. Its read-only preflight
   explicitly identified the gateway as the only possible replacement and
   excluded the database. Proposed binding: `127.0.0.1:54321 -> 8000/tcp`.
4. Invoked that helper's repair mode. **It stopped at the Windows bind probe,
   before stopping/renaming/replacing any container or copying configuration.**
5. Investigated the bind denial and found the Windows exclusion. No gateway
   replacement was then attempted; recreating a container cannot remove that
   Windows reservation.

`scripts/repair_supabase_gateway.cjs` uses documented Docker Engine APIs and
retains an original gateway for rollback if replacement is ever performed.
Its inspection and bind preflight were exercised; **its replacement/rollback
path was not exercised**. Do not run replacement as a substitute for resolving
the host reservation. First retry the existing gateway after the host port is
available; recreation may not be necessary.

## Exact commands used

The installed Docker binary is outside the execution shell's PATH. These
PowerShell commands use the actual executable:

```powershell
$docker = 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'
cd D:\ABEHA
& $docker context show
& $docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
& $docker volume ls
Test-NetConnection 127.0.0.1 -Port 54321
& $docker port supabase_kong_ABEHA
& $docker inspect supabase_kong_ABEHA --format 'Configured={{json .Config.ExposedPorts}} Bindings={{json .HostConfig.PortBindings}} Active={{json .NetworkSettings.Ports}}'
& $docker network inspect supabase_network_ABEHA --format 'Driver={{.Driver}} Internal={{.Internal}} Options={{json .Options}}'
npx --no-install supabase --version
# Credential-bearing status output was captured in memory, not printed:
$statusOutput = & npx --no-install supabase status -o json 2>&1
$statusExit = $LASTEXITCODE
```

The performed network refresh, with the actual discovered network and aliases:

```powershell
& $docker network disconnect supabase_network_ABEHA supabase_kong_ABEHA
& $docker network connect --alias kong --alias api.supabase.internal supabase_network_ABEHA supabase_kong_ABEHA
```

Recovery-helper commands executed:

```powershell
node scripts/repair_supabase_gateway.cjs --inspect
# The following attempt aborted before container changes, exit 1:
node scripts/repair_supabase_gateway.cjs --repair
node --check scripts/repair_supabase_gateway.cjs
```

Host diagnosis and final reachability commands:

```powershell
Get-NetTCPConnection -LocalPort 54321 -ErrorAction SilentlyContinue
netsh interface ipv4 show excludedportrange protocol=tcp
node -e 'const net=require("net");const s=net.createServer();s.once("error",e=>console.log({code:e.code,errno:e.errno,syscall:e.syscall}));s.listen(54321,"127.0.0.1",()=>s.close(()=>console.log("port available")));'
curl.exe --max-time 5 -i http://127.0.0.1:54321/
curl.exe --max-time 3 -sS -o NUL -w 'auth health HTTP %{http_code}\n' http://127.0.0.1:54321/auth/v1/health
```

## Database preservation evidence

Database ID is unchanged:
`42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115`.

- Original start time remains `2026-10-28T14:52:14.150403323Z`.
- Original volume remains `supabase_db_ABEHA:/var/lib/postgresql/data`.
- Migration history remains exactly `001`, `002`, `003`, `004`, `005`.
- Existing profile counts remain patient 2, doctor 3, hospital staff 1, admin 1.
- Database checks used read-only SQL. No schema or database-content repair ran.
- No database/container/volume reset, deletion, recreation, pruning, migration
  application, broad teardown, or database restart occurred.

Verification commands:

```powershell
& $docker inspect supabase_db_ABEHA --format 'DatabaseId={{.Id}} StartedAt={{.State.StartedAt}} Volume={{range .Mounts}}{{.Name}}:{{.Destination}} {{end}}'
& $docker exec supabase_db_ABEHA psql -U postgres -d postgres -At -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version; SELECT role,count(*) FROM public.users_profile GROUP BY role ORDER BY role;'
```

## Current service/browser/test results

- Supabase gateway root: TCP refused, curl exit **7**, HTTP **000**.
- Supabase auth health: TCP refused, curl exit **7**, HTTP **000**.
- FastAPI `http://127.0.0.1:8000/health`: **HTTP 200**.
- Next.js `http://localhost:3000/login`: **HTTP 200**.
- Latest actual Edge sign-in attempt in Phase 5.6B failed at local
  `/auth/v1/token` with `net::ERR_CONNECTION_REFUSED`.
- Signed-in `/emergency/identify`, authorized model interactions and live role
  restrictions remain **unverified**. They were not retried after the failed
  preflight because this task explicitly gates them on restored connectivity.
- Full application suite was **not rerun in 5.6B-2**: connectivity is still
  blocked. No reduced suite is described as a full-suite pass.
- Earlier Phase 5.6B targeted Supabase suites: **6 passed, 14 failed**, exit 1.
- Earlier last full application run in Phase 5.6A: **417 passed, 14 failed**,
  431 tests, exit 1. These are historical results, not new 5.6B-2 verification.
- Recovery helper syntax check: **exit 0**.

## Required next step

A Windows administrator must identify and resolve/reassign the system-managed
reservation covering **54281–54380**, retaining the requested API port **54321**.
The reservation-owning component has not been established; deleting the range
blindly or resetting host/WSL networking is not part of this repair.

After a host bind to 54321 succeeds, recheck/restart only the existing gateway
if necessary. Verify TCP, gateway HTTP, auth health, then real Edge sign-in,
the AI walkthrough, role/access restrictions and service-error behavior.
Only then rerun the full application suite and record fresh counts/exit code.

Emergency access stays disabled. No hosted Supabase fallback, environment-file
rewrite, Pinata upload, blockchain operation, login change, commit or push occurred.

Reference: [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)
and [gateway network attachment](https://docs.docker.com/reference/cli/docker/network/connect/).
The root-cause evidence above comes from actual local Windows/Docker checks.
