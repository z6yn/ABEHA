/** Gateway-only recovery. Standard Docker Engine API; no database mutations. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const docker = process.env.ABEHA_DOCKER_BIN || 'C:/Users/ACER/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
const root = path.resolve(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'supabase/config.toml'), 'utf8');
const project = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
const port = Number(config.match(/\[api\]([\s\S]*?)(?=\n\[|$)/)?.[1].match(/^port\s*=\s*(\d+)/m)?.[1]);
const run = (...args) => execFileSync(docker, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
let socketPath;

function engine(method, uri, body, raw = false) {
  return new Promise((resolve, reject) => {
    const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const request = http.request({ socketPath, path: uri, method, headers: bytes ? {
      'Content-Type': Buffer.isBuffer(body) ? 'application/x-tar' : 'application/json', 'Content-Length': bytes.length,
    } : {} }, response => {
      const chunks = []; let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) { response.destroy(); reject(new Error('Engine response exceeded limit')); }
        else chunks.push(chunk);
      });
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          // Do not print Engine bodies: inspected configuration can contain credentials.
          reject(new Error(`Docker Engine operation failed: HTTP ${response.statusCode}`)); return;
        }
        const data = Buffer.concat(chunks);
        try { resolve(raw ? data : data.length ? JSON.parse(data.toString()) : null); }
        catch { reject(new Error('Unexpected Engine response')); }
      });
      response.on('error', () => reject(new Error('Docker Engine response interrupted')));
    });
    request.setTimeout(45000, () => request.destroy(new Error('Docker Engine timeout')));
    request.on('error', () => reject(new Error('Docker Engine connection failed')));
    request.end(bytes);
  });
}

async function main() {
  if (!project || port !== 54321) throw new Error('Unexpected project API configuration; stopping');
  const context = run('context', 'show');
  const host = run('context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}');
  if (!host.startsWith('npipe:////./pipe/')) throw new Error('Expected a local named-pipe Docker context');
  socketPath = '\\\\.\\pipe\\' + host.slice('npipe:////./pipe/'.length);
  const version = await engine('GET', '/version');
  const api = `/v${version.ApiVersion}`;
  const summaries = await engine('GET', `${api}/containers/json?all=1&filters=${encodeURIComponent(JSON.stringify({label:[`com.supabase.cli.project=${project}`]}))}`);
  const containers = await Promise.all(summaries.map(c => engine('GET', `${api}/containers/${c.Id}/json`)));
  const gateways = containers.filter(c => c.Config.Env?.some(e => e.startsWith('KONG_DECLARATIVE_CONFIG=')) && !c.Name.includes('_gateway_backup_'));
  const databases = containers.filter(c => c.Mounts.some(m => m.Destination === '/var/lib/postgresql/data'));
  if (gateways.length !== 1 || databases.length !== 1) throw new Error('Gateway/database discovery is ambiguous');
  const old = gateways[0], db = databases[0];
  const name = old.Name.replace(/^\//, '');
  const networks = Object.entries(old.NetworkSettings.Networks);
  const bindings = old.HostConfig.PortBindings;
  if (old.Id === db.Id || old.Mounts.length || old.HostConfig.Binds?.length || old.HostConfig.VolumesFrom?.length
      || old.Config.Volumes && Object.keys(old.Config.Volumes).length || networks.length !== 1
      || bindings?.['8000/tcp']?.length !== 1 || Number(bindings['8000/tcp'][0].HostPort) !== port) {
    throw new Error('Gateway-only, stateless recovery preflight failed');
  }
  const [network, endpoint] = networks[0];
  const backupName = `${name}_gateway_backup_${Date.now()}`;
  console.log(JSON.stringify({ context, gateway:name, gatewayId:old.Id, databaseId:db.Id,
    databaseVolumes:db.Mounts.map(m=>m.Name), configuredBindings:bindings, activeBindings:old.NetworkSettings.Ports,
    plan:{ containersRecreated:[name], databaseRecreated:false, databaseRestarted:false,
      network, aliases:endpoint.Aliases, proposedBinding:`127.0.0.1:${port}->8000/tcp`, backupName,
      retainedConfiguration:'/home/kong (including generated config and local TLS files)' } }, null, 2));
  if (!process.argv.includes('--repair')) return;
  // Require the Windows port to be free before making any changes.
  await new Promise((resolve,reject) => {
    const probe = net.createServer();
    probe.once('error',error=>reject(new Error(error.code==='EACCES'
      ? 'Windows denied the local API bind (EACCES). Check excluded TCP port ranges; no containers changed.'
      : `Local API bind failed (${error.code}); no containers changed.`)));
    probe.listen(port,'127.0.0.1',()=>probe.close(resolve));
  });
  // Copy the generated configuration in memory; never write credentials into the repository.
  const archive = await engine('GET', `${api}/containers/${old.Id}/archive?path=${encodeURIComponent('/home/kong')}`, undefined, true);
  const hostConfig = structuredClone(old.HostConfig);
  hostConfig.PortBindings = { ...bindings, '8000/tcp':[{HostIp:'127.0.0.1',HostPort:String(port)}] };
  const create = {...old.Config, Image:old.Image, Hostname:'', HostConfig:hostConfig,
    NetworkingConfig:{EndpointsConfig:{[network]:{Aliases:endpoint.Aliases, ...(endpoint.IPAMConfig ? {IPAMConfig:endpoint.IPAMConfig}:{})}}}};
  let newId, renamed = false, stopped = false;
  try {
    await engine('POST',`${api}/containers/${old.Id}/stop?t=15`); stopped = true;
    await engine('POST',`${api}/containers/${old.Id}/rename?name=${encodeURIComponent(backupName)}`); renamed = true;
    newId = (await engine('POST',`${api}/containers/create?name=${encodeURIComponent(name)}`,create)).Id;
    if (newId === db.Id || newId === old.Id) throw new Error('Unexpected replacement identity');
    await engine('PUT',`${api}/containers/${newId}/archive?path=${encodeURIComponent('/home')}`,archive);
    await engine('POST',`${api}/containers/${newId}/start`);
    let updated;
    for (let attempt=0;attempt<30;attempt++) {
      updated = await engine('GET',`${api}/containers/${newId}/json`);
      if (!updated.State.Running) throw new Error('Replacement gateway stopped; rolling back');
      if (updated.NetworkSettings.Ports?.['8000/tcp']?.some(b=>b.HostIp==='127.0.0.1' && Number(b.HostPort)===port)) break;
      await sleep(1000);
    }
    if (!updated.NetworkSettings.Ports?.['8000/tcp']?.some(b=>b.HostIp==='127.0.0.1' && Number(b.HostPort)===port)) {
      throw new Error('Replacement still has no active port binding; rolling back');
    }
    if (fingerprint(updated.Config.Env)!==fingerprint(old.Config.Env)
        || fingerprint(updated.Config.Cmd)!==fingerprint(old.Config.Cmd)
        || fingerprint(updated.Config.Entrypoint)!==fingerprint(old.Config.Entrypoint)) {
      throw new Error('Gateway configuration preservation check failed; rolling back');
    }
    const afterDb = await engine('GET',`${api}/containers/${db.Id}/json`);
    if (afterDb.Id!==db.Id || afterDb.State.StartedAt!==db.State.StartedAt
        || fingerprint(afterDb.Mounts)!==fingerprint(db.Mounts)) throw new Error('Database identity check failed');
    console.log(JSON.stringify({repaired:true,gatewayId:newId,activeBindings:updated.NetworkSettings.Ports,
      retainedBackup:backupName,configurationPreserved:true,databaseContainerAndStartTimeUnchanged:true},null,2));
  } catch(error) {
    // Delete only this run's replacement gateway, never an existing container or volume.
    if (newId && newId!==db.Id && newId!==old.Id) {
      try { await engine('POST',`${api}/containers/${newId}/stop?t=10`); } catch {}
      await engine('DELETE',`${api}/containers/${newId}?v=false`);
    }
    if (renamed) await engine('POST',`${api}/containers/${old.Id}/rename?name=${encodeURIComponent(name)}`);
    if (stopped) await engine('POST',`${api}/containers/${old.Id}/start`);
    console.error('Original gateway restored; existing database and volumes were not modified.');
    throw error;
  }
}
main().catch(error=>{console.error(error instanceof Error ? error.message : 'Gateway repair failed');process.exitCode=1;});
