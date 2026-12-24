# Phase 5.6B-3 — API port prepared; restart blocked by preservation constraints

28 October 2026. Project `D:\ABEHA`, branch `dev/besu-phase2-verification`,
HEAD `8e45870cc009784408efc6188423047813d8cbbd`.
Existing unrelated modified/untracked work was retained. No commit or push.

## Outcome

The local configuration now selects **44321** instead of **54321**, but the
running gateway has **not** adopted that port. Connectivity is **not restored**.
No containers or volumes were stopped, removed, recreated, or pruned in this phase.

The requested CLI restart conflicts with the explicit requirement to preserve
the existing database container and avoid Docker pruning. Inspection of the
installed CLI version's official source established this before restarting.
The task stops at that boundary, as requested when safe adoption is unavailable.

## Baseline and configuration changes

- Installed Supabase CLI: **2.122.0**, invoked with `npx --no-install supabase`.
- Actual Docker context: **desktop-linux**.
- Five existing services: pg-meta, REST, Auth, Kong and PostgreSQL for ABEHA.
- Container labels identify CLI project `ABEHA`, workdir `D:\ABEHA`.
- Before edit: `[api] port = 54321`, `[db] port = 54322`.
- After edit: `[api] port = 44321`, `[db] port = 54322`.
- All other TOML settings and service ports retained.
- Windows direct bind probe on `127.0.0.1:44321`: **succeeded**, then closed.
- No existing listener was returned for port 44321.

Changed files in this phase:

1. `supabase/config.toml`: API port only.
2. `.env.development.local` (ignored): local `NEXT_PUBLIC_SUPABASE_URL` only.
3. `.env.example`: local API example URL/comment.
4. `scripts/seed_local_integration.ts`: local default API URL only; script not run.
5. `scripts/verify_local_browser_auth.ts`: local API URL/comment; script not run.
6. `tests/integration/supabase-auth-flow.test.ts`: local API URL/comment.
7. `tests/integration/outbox-postgres-persistence.test.ts`: local API URL/comment.
8. This report.

Credentials were unchanged. `.env.local` was inspected without displaying
credentials and left unchanged: it contains a hosted URL. Existing ignored
`.env.development.local` overrides that URL in Next.js development. Use `npm run
dev` for the local demonstration; do not treat the unchanged production env as
the local configuration. Emergency access flags remain false.

Server/browser Supabase clients read the environment and contain no active
hardcoded old API URL requiring edits. The AI runtime has no Supabase dependency.
Old URLs in historical reports, mocked unit-test examples, and an earlier guarded
gateway-repair helper were retained intentionally. That helper was not invoked.

## Restart compatibility evidence

The [official configuration documentation](https://supabase.com/docs/guides/local-development/cli/config)
specifies stop/start after configuration edits. However, the installed version's
[stop handler](https://github.com/supabase/cli/blob/v2.122.0/apps/cli/src/commands/stop/stop.handler.ts)
calls `dockerRemoveAll`; its stages include stopping project containers,
container pruning, and network pruning. Omitting `--no-backup` preserves named
volumes, but does **not** preserve the existing database container.

Consequently neither `supabase stop` nor `supabase start` was run. No flags,
labels, or network tricks were used to circumvent that boundary. A gateway-only
replacement with retained configuration could preserve the database container,
but it is a separate procedure from the requested supported CLI restart and was
not silently substituted.

## Actual endpoint results

Before edit, sanitized `supabase status -o json` reported API URL
`http://127.0.0.1:54321`, exit **0**. After edit, it reported
`http://127.0.0.1:44321`, exit **0**. **This value follows configuration; it does
not prove the running gateway has adopted the change.** Credential fields were
captured in memory and withheld.

Gateway before and after:

```text
Name: supabase_kong_ABEHA
ID: 0abe05fce204393337e49f4a440ae653939703c409ba54ef3a4e4e6268c6c582
Configured binding: {"8000/tcp":[{"HostIp":"","HostPort":"54321"}]}
Active mapping: {"8000/tcp":[]}
docker port: no published mappings
```

- `Test-NetConnection 127.0.0.1 -Port 44321`: **False**.
- Gateway root on 44321: curl exit **7**, connection refused; no HTTP response.
- `/auth/v1/health` on 44321: curl exit **7**, connection refused.
- No reachable gateway 404 or successful Auth health result was obtained.
- Edge sign-in and `/emergency/identify` walkthrough: **not retried**, blocked by
  the failed connectivity prerequisite. No signed-in browser success is claimed.
- Identity/risk UI, live role restrictions, and service-error browser checks:
  **unverified in this phase**.
- Probes also found Next.js 3000 and FastAPI 8000 unavailable. Neither was started
  merely to retry an unreachable authentication dependency.

## Database preservation proof

Read-only checks before and after the edits returned the same:

```text
Database container: supabase_db_ABEHA
ID: 42860ab77d518e47993d950fbccd4bd5610875594aadb7a6acb04212fab91115
StartedAt: 2026-10-28T14:52:14.150403323Z
Volume: supabase_db_ABEHA
Destination: /var/lib/postgresql/data
Source: /var/lib/docker/volumes/supabase_db_ABEHA/_data
Volume CreatedAt: 2026-10-26T14:44:27Z
Migrations: 001, 002, 003, 004, 005
Profile counts: patient 2; doctor 3; hospital_staff 1; admin 1
```

No database writes, schema changes, migrations, seed execution, data reset,
container recreation, or volume removal occurred in this phase.

## Commands executed

From PowerShell in `D:\ABEHA` (Docker is outside this shell's PATH):

```powershell
$dockerExe = 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'
git status --short
git log -1 --oneline
npx --no-install supabase --version
npx --no-install supabase stop --help
npx --no-install supabase start --help
& $dockerExe context show
& $dockerExe ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
& $dockerExe volume ls
& $dockerExe inspect supabase_db_ABEHA --format 'ID={{.Id}} Started={{.State.StartedAt}} Mounts={{json .Mounts}}'
& $dockerExe volume inspect supabase_db_ABEHA --format 'Name={{.Name}} Created={{.CreatedAt}} Mountpoint={{.Mountpoint}}'
& $dockerExe inspect supabase_kong_ABEHA --format 'ID={{.Id}} Labels={{json .Config.Labels}} Bindings={{json .HostConfig.PortBindings}} Active={{json .NetworkSettings.Ports}}'
& $dockerExe port supabase_kong_ABEHA
& $dockerExe exec supabase_db_ABEHA psql -U postgres -d postgres -At -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version; SELECT role,count(*) FROM public.users_profile GROUP BY role ORDER BY role;'
Get-NetTCPConnection -LocalPort 44321 -State Listen -ErrorAction SilentlyContinue
node -e 'const s=require("net").createServer();s.on("error",e=>console.log(e.code));s.listen(44321,"127.0.0.1",()=>s.close(()=>console.log("44321 bind available")))'
# Capture status in memory; print only the non-secret configured API URL and exit.
$statusRaw = & npx --no-install supabase status -o json 2>$null
$statusCode = $LASTEXITCODE
$parsed = ($statusRaw -join "`n") | ConvertFrom-Json
$parsed.API_URL
$statusCode
Test-NetConnection 127.0.0.1 -Port 44321 -InformationLevel Quiet
curl.exe --max-time 3 -i http://127.0.0.1:44321/
curl.exe --max-time 3 -i http://127.0.0.1:44321/auth/v1/health
git check-ignore .env.development.local .env.local
npm run type-check
npm run lint
npm run build
```

Targeted file edits were performed with a Node filesystem script: only the API
port assignment and exact local endpoint references in the seven listed files
were replaced. No environment file was replaced wholesale or credential changed.

## Validation

- `npm run type-check`: **exit 0**.
- `npm run lint`: **exit 0**, three existing warnings (two unused identifiers
  in `RecordUploadForm.tsx`, one image warning in `avatar.tsx`).
- `npm run build`: **exit 0**, compiled successfully and generated 44/44 pages;
  the same three warnings remained. This compile used existing `.env.local`
  according to Next.js output; it is not proof of local runtime connectivity.

Full application suite **not rerun** because the requested connectivity gate
remains unmet. There are no fresh full-suite counts for Phase 5.6B-3.
Historical Phase 5.6A full run: **417 passed, 14 failed, 431 total**, exit **1**.
Historical Phase 5.6B targeted Supabase suites: **6 passed, 14 failed**, exit **1**.
Neither historical run is a new full-suite pass.

## Remaining decision

The prepared configuration cannot take effect through normal CLI stop/start
while retaining the existing database container. Further action needs direction
on a gateway-only replacement procedure, or an explicit relaxation of container
identity preservation for the normal CLI workflow. Named-volume and migration
preservation remain mandatory either way. Do not run the old helper unchanged:
it intentionally accepts only its earlier 54321 configuration.

After that boundary is resolved: verify actual `44321 -> 8000/tcp` publication,
TCP and HTTP, then Auth health; start Next.js development and FastAPI, retry
actual Edge sign-in, perform synthetic AI/access/error checks, and run the full
application suite with actual totals. No remote fallback, emergency enablement,
Pinata operation, blockchain operation, login bypass, commit, or push occurred.
