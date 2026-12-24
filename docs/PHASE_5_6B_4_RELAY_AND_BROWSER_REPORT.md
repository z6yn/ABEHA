# Phase 5.6B-4 — Local Supabase relay and browser verification

28 October 2026. Project `D:\ABEHA`. Branch `dev/besu-phase2-verification`;
HEAD `8e45870cc009784408efc6188423047813d8cbbd`. No commit or push.

## Result

Local Supabase is reachable at **http://127.0.0.1:44321** through exactly one
temporary relay. Authentication and synthetic AI browser interactions work.
**Database preservation was verified.** Existing gateway, database, and network
were not stopped, restarted, replaced, removed, or recreated.

The full application suite passed: **431 passed, 0 failed, 22 suites, exit 0**.
The signed-in walkthrough passed using the existing synthetic administrator.
An existing doctor page/API role-policy discrepancy remains, described below.

## Inspection and relay configuration

Docker context: `desktop-linux`. Inspection established:

- Gateway `supabase_kong_ABEHA` was running, healthy, and listening on internal
  TCP 8000. A request inside the existing container to
  `http://kong:8000/auth/v1/health` returned HTTP **200**.
- Existing network: `supabase_network_ABEHA`, bridge.
- Gateway aliases: `kong`, `api.supabase.internal`. The existing network contained
  five Supabase services; no competing gateway was found. The relay uses `kong`,
  not a hardcoded container IP.
- Configured old gateway binding remained host 54321 to container 8000;
  active mapping remained empty. No attempt was made to repair that container.
- A direct Windows listener probe successfully bound 44321 and closed. No probe
  was left running.

Image **`alpine/socat:1.8.0.3` had to be pulled**. Local image inspection confirmed
entrypoint `["socat"]`. The container was created using the pulled immutable digest:

```text
alpine/socat@sha256:beb4a68d9e4fe6b0f21ea774a0fde6c31f580dde6368939ed70100c5385b015e
```

Image reference: [relay image](https://hub.docker.com/r/alpine/socat).

Actual created relay:

```text
Name: abeha-supabase-api-proxy
ID: 58e1f9809fefdc7e1c44f4b7834fcdbc6885d4670f3c854b73b0d2dd36d58d7b
Network: supabase_network_ABEHA
Entrypoint: socat
Arguments: TCP4-LISTEN:8000,fork,reuseaddr TCP4:kong:8000
Only host binding: 127.0.0.1:44321 -> 8000/tcp
Configured and active bindings both: HostIp=127.0.0.1, HostPort=44321
No volumes or credentials provided
Read-only filesystem; user 65534:65534; all capabilities dropped
no-new-privileges; memory limit 32 MiB; PID limit 64
```

One image-inspection formatting attempt encountered a missing image `Config.Cmd`
field. No container had been created then; inspection was repeated using the
actual available entrypoint field. The image pull and relay creation succeeded.

## Windows endpoint checks

- `Test-NetConnection 127.0.0.1 -Port 44321`: **True**.
- `curl.exe -i http://127.0.0.1:44321/`: HTTP **404**, Kong JSON
  `no Route matched with those values`; curl exit **0**. This establishes gateway
  HTTP reachability, not authentication by itself.
- `/auth/v1/health`: HTTP **200**, GoTrue **v2.197.0**; curl exit **0**.
- Auth health was rechecked at the end: HTTP **200**.
- FastAPI `/health`: HTTP **200**, ready with identity/risk modules and
  `synthetic_only=true`; end-of-run recheck HTTP **200**.

Existing `.env.development.local` was checked, not edited: the active local URL
is `http://127.0.0.1:44321`; both emergency-enable flags remain **false**.
Next.js confirmed loading `.env.development.local` and `.env.local`. The former
overrides the latter's hosted Supabase URL in development. No hosted fallback
was used and no credentials were changed or printed.

## Actual browser results

Native Windows Computer Use could not connect to its helper pipe. The fallback
used **installed Microsoft Edge 156.0.4314.50**, automated with Playwright in
**headless mode**, with fresh contexts rather than the user's visible profile.
Interactive visible-window operation remains unverified. Browser routing blocked
non-loopback requests; Supabase access was local only. Synthetic credentials
were read in memory from the existing local verification script and not logged.

1. Existing synthetic doctor sign-in succeeded and opened `/doctor`.
2. Doctor navigation to `/emergency/identify` redirected to `/unauthorized`.
   Existing middleware allows only emergency personnel/admin under `/emergency`,
   while this page and its AI endpoint list doctor/staff as allowed roles.
   **This mismatch remains unresolved; no permissions or login logic were edited.**
3. Existing synthetic administrator sign-in succeeded and opened the protected
   `/emergency/identify` page. All following UI inference checks used that account.
4. Prototype/non-clinical labeling was visibly present. Scores are explicitly
   similarity measures, not identity confirmation or medical certainty.
5. Each case was selected and both buttons clicked in Edge. Actual HTTP 200
   responses from Next.js/FastAPI were checked along with rendered results:

   - Incomplete intake: `SYN-P003`, **75.7%**, not ambiguous;
     **31.71 / moderate**, six contributing factors.
   - Ambiguous name: `SYN-P001` ranked first, **65%**, ambiguous;
     **92.17 / critical**, eight factors. Human-review warning visible.
   - Exact identifiers: `SYN-P004`, **100%**, not ambiguous;
     **5 / low**, no additional factors above the baseline.
   - Conflicting identifiers: `SYN-P001`, **30%**, ambiguous;
     **17.29 / low**, five factors.

   Every identity and risk response had **`access_authorized=false`**. Ranked
   candidates, missing/conflicting fields, score, priority and explanations were
   rendered. No UI result was fabricated or prefilled.
6. Patient sign-in succeeded, but the protected page redirected to `/unauthorized`;
   a real request to `/api/ai/demo` returned **403 FORBIDDEN**.
7. Anonymous AI POST returned **307 -> /login** from middleware. Anonymous page
   navigation was also checked. The middleware redirect is distinguished from
   the endpoint's independently unit-tested unauthenticated 401 behavior.
8. With the doctor session, an exact **100%** synthetic match and a separate
   **92.17** risk result still returned `access_authorized=false`. The existing
   seeded record download returned **404 access denial**, with JSON rather than
   document content. Emergency request returned **503**, feature disabled.
   No access grant, Pinata retrieval/upload, or blockchain broadcast was triggered.
9. An invalid synthetic case submitted from the signed-in browser returned
   **400 INVALID_INPUT**, with a sanitized message.
10. FastAPI alone was temporarily stopped for error checks; no Supabase service
    was touched. UI assessment returned **503**, displayed the unavailable-service
    message, showed no score, and re-enabled the button.
11. A temporary loopback TCP listener on AI port 8000 accepted connections without
    replying. A real Next.js inference timed out after **8,229 ms**, returning
    **503** with the same explicit error and no substituted score. That listener
    and its sockets were closed in a `finally` block.
12. FastAPI was restored. UI retry returned **200**, displayed **5 / low**, and
    cleared the error. The ambiguous case was verified once more, then only the
    owned headless Edge sessions were closed. Application services remain running.

Doctor-page policy consistency, hospital-staff UI access, and an emergency-role
persona walkthrough remain unverified/unresolved; the seeded profiles include
no emergency-personnel account. This is not a claim that every role path passed.

## Preservation evidence: before and after

The following IDs and start times were identical before creating the relay and
after browser/testing work:

```text
Gateway ID:
0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582
Gateway StartedAt: 2026-10-28T15:03:08.823780707Z
Gateway network endpoint:
dbb7c09d64a8202bed75fb920350bca359f6eac053fc31c21f9395498931da22
Gateway aliases: kong, api.supabase.internal
Gateway configured binding: 54321 -> 8000/tcp (unchanged)
Gateway active binding: empty (unchanged; the relay supplies host access)

Database ID:
42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115
Database StartedAt: 2026-10-28T14:52:14.150403323Z
Volume: supabase_db_ABEHA
Mount: /var/lib/postgresql/data
Source: /var/lib/docker/volumes/supabase_db_ABEHA/_data

Existing network ID:
91bc3baf4912ab4501a13983e9c5b9c160276b4af13624932b744c4d9ce12ada
Name: supabase_network_ABEHA
Driver: bridge
```

Only the relay was added as a network member. Migration history still contains
exactly **001–005**. Profile counts still match the recorded baseline: patient 2,
doctor 3, hospital_staff 1, admin 1. Temporary authentication fixtures ending in
088/089 were absent after the suite. Outbox and blockchain-transaction tables
contained **0 rows** after cleanup.

The integration suite legitimately creates/cleans its own synthetic fixtures
and exercises worker lease/state transitions using mocked blockchain transport.
This is not a claim that the full database remained byte-for-byte unchanged:
sign-ins also update normal authentication/session state. No schema migration,
database reset, seed execution, or existing service lifecycle operation occurred.

Resource snapshot: relay **1.605 MiB / 32 MiB**, gateway **96.34 MiB**, database
**116 MiB**. The relay avoids another full Supabase stack.

## Test results and files

From `D:\ABEHA`:

```powershell
npm test -- --runInBand --json --outputFile=scratch/phase5_6b4-jest-results.json *> scratch/phase5_6b4-jest-output.log
```

**Exit 0: 431 passed, 0 failed, 0 pending; 22 suites passed, 0 failed.**
The previously failing two local Supabase suites are included in this full run.

From `D:\ABEHA\ai-service`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

**Exit 0: 55 passed**, one existing Starlette TestClient deprecation warning.

No application source or environment edits in this phase. Newly written files:
this report and the two `scratch/phase5_6b4-jest-*` result/log artifacts. All
pre-existing uncommitted work was retained. Type-check, lint and build were not
repeated in this phase; Phase 5.6B-3 completed all three with exit 0 against the
same application source/configuration. No new dependency was added to the project.

## Exact relay and verification commands

PowerShell, project root:

```powershell
$dockerExe = 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'
& $dockerExe context show
& $dockerExe ps -a --format 'table {{.ID}}\t{{.Names}}\t{{.Status}}\t{{.Ports}}'
& $dockerExe inspect supabase_kong_ABEHA --format 'ID={{.Id}} State={{.State.Status}} Started={{.State.StartedAt}} Exposed={{json .Config.ExposedPorts}} Networks={{json .NetworkSettings.Networks}} Bindings={{json .HostConfig.PortBindings}} Active={{json .NetworkSettings.Ports}}'
& $dockerExe inspect supabase_db_ABEHA --format 'ID={{.Id}} Started={{.State.StartedAt}} Mounts={{json .Mounts}}'
& $dockerExe network inspect supabase_network_ABEHA --format 'ID={{.Id}} Name={{.Name}} Driver={{.Driver}}'
& $dockerExe exec supabase_kong_ABEHA sh -c 'netstat -lnt | grep :8000; wget -S -O /dev/null http://kong:8000/auth/v1/health 2>&1'
Get-NetTCPConnection -LocalPort 44321 -State Listen -ErrorAction SilentlyContinue
node -e 'const s=require("net").createServer();s.once("error",e=>{console.log("bind failed",e.code);process.exitCode=1});s.listen(44321,"127.0.0.1",()=>s.close(()=>console.log("44321 bind available and probe closed")))'
& $dockerExe pull alpine/socat:1.8.0.3
# Inspect the image in memory; output only image ID/digest/entrypoint.
$image = (& $dockerExe image inspect alpine/socat:1.8.0.3 | ConvertFrom-Json)[0]
$image.Id
$image.RepoDigests
$image.Config.Entrypoint
# This exact creation command was run once, after checking the name was absent:
& $dockerExe run -d --name abeha-supabase-api-proxy --network supabase_network_ABEHA --publish 127.0.0.1:44321:8000/tcp --read-only --cap-drop ALL --security-opt no-new-privileges:true --user 65534:65534 --memory 32m --pids-limit 64 --label abeha.temporary-supabase-relay=true alpine/socat@sha256:beb4a68d9e4fe6b0f21ea774a0fde6c31f580dde6368939ed70100c5385b015e TCP4-LISTEN:8000,fork,reuseaddr TCP4:kong:8000
& $dockerExe inspect abeha-supabase-api-proxy --format 'ID={{.Id}} State={{.State.Status}} Entrypoint={{json .Config.Entrypoint}} Cmd={{json .Config.Cmd}} Bindings={{json .HostConfig.PortBindings}} Active={{json .NetworkSettings.Ports}}'
& $dockerExe port abeha-supabase-api-proxy
Test-NetConnection 127.0.0.1 -Port 44321 -InformationLevel Quiet
curl.exe --max-time 8 -i http://127.0.0.1:44321/
curl.exe --max-time 8 -i http://127.0.0.1:44321/auth/v1/health
& $dockerExe exec supabase_db_ABEHA psql -U postgres -d postgres -At -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version; SELECT role,count(*) FROM public.users_profile GROUP BY role ORDER BY role;'
& $dockerExe stats --no-stream --format '{{.Name}} {{.MemUsage}}' abeha-supabase-api-proxy supabase_kong_ABEHA supabase_db_ABEHA
```

Application services were started in separate terminals:

```powershell
cd D:\ABEHA\ai-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
# Separate terminal:
cd D:\ABEHA
npm run dev
```

## Temporary relay lifecycle and presentation path

The proxy remains running for the local demonstration. **Remove it before any
later CLI-managed gateway or stack replacement**, so the host port is released:

```powershell
# Future cleanup only; NOT executed during this phase.
& 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe' rm -f abeha-supabase-api-proxy
```

That command targets only the newly created relay and passes no volume flags.
No CLI-managed services should be stopped as part of relay cleanup.

For the dependable presentation path, keep the existing local stack and relay
running, start FastAPI and Next development, sign in as the existing synthetic
administrator, and open `/emergency/identify` directly. Demonstrate incomplete
and ambiguous cases, explanations, and explicit access denial. The prototype is
decision support using synthetic fixtures; emergency access stays disabled.
Do not promise a doctor page walkthrough until its existing route-policy
discrepancy is addressed in a separately authorized targeted change.

No Supabase stop/start, existing-container replacement, network prune, volume
deletion, remote Supabase operation, migration, Pinata upload, blockchain
transaction/deployment, login workaround, emergency enablement, commit, or push
was performed. Stabilization stops here; no new feature phase was started.
