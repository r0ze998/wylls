#!/usr/bin/env node
// edge-check: are the edge files right? Its own rules first (edge-lint.mjs), then the real programs, each on a filled copy.
//
//   node scripts/devnet/production/edge/edge-check.mjs                      the templates, with made-up names
//   node scripts/devnet/production/edge/edge-check.mjs --nginx /etc/nginx/conf.d/wylls.conf --cloudflared /etc/wylls/cloudflared.yml
//   … --world 3            the ports of world 3's profile and env files (default 4)
//   … --require nginx,cloudflared      a program that is not installed is then a FAIL, not a SKIP
//
// Read-only: it writes into a temporary directory of its own, opens no port (nginx -t would: its copy listens on a socket file
// there) and asks no network. Exit 0 = nothing wrong, 2 = something is, or a wrong argument.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lintCloudflared, lintNames, lintNginx, parseIngress } from './edge-lint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILES = { nginx: 'nginx-wylls.conf.example', caddy: 'Caddyfile.example', cloudflared: 'cloudflared.yml.example' };
export const EDGE_PORT = 41170;

/** The loopback ports of one world: the herald's from its profile, the MCP's from the env file its unit reads. */
export function portsOf(world) {
  const profile = JSON.parse(fs.readFileSync(path.join(HERE, '../../', world === 3 ? 'devnet-new-world-profile.json' : 'devnet-world4-profile.json'), 'utf8'));
  const env = fs.readFileSync(path.join(HERE, '../env', world === 4 ? 'world4' : '', 'world.env.example'), 'utf8');
  return { herald: Number(profile.services.herald.listen.split(':')[1]), mcp: Number(/^MCP_PUBLIC_PORT=(\d+)$/m.exec(env)[1]) };
}
/** A template with made-up names in it, and world `n`'s ports. */
export function fill(text, world = 4) {
  const [from, to] = [portsOf(4), portsOf(world)];
  return text.replaceAll('CHANGE-ME-TUNNEL-UUID', '00000000-0000-4000-8000-000000000000').replaceAll('CHANGE-ME.example', 'staging.example').replaceAll(`127.0.0.1:${from.herald}`, `127.0.0.1:${to.herald}`).replaceAll(`127.0.0.1:${from.mcp}`, `127.0.0.1:${to.mcp}`);
}

/**
 * Where to look besides PATH (/usr/sbin is not on a plain user's). install.sh puts the tunnel's program into the release and nowhere else: into the
 * one this file is part of, or, when this is started out of the stage directory, into the one that is being installed there (`release`) or runs.
 */
export const programDirs = (here = HERE, { root = '/', release = '' } = {}) => [...(/\/releases\/[0-9a-f]{40}\/src\/scripts\/devnet\/production\/edge$/.test(here) ? [path.resolve(here, '../../../../../bin')] : []),
  ...(/^[0-9a-f]{40}$/.test(release) ? [`releases/${release}`] : []).concat('current').map((r) => path.join(root, 'opt/wylls', r, 'bin')), '/usr/sbin', '/usr/local/sbin'];

export function check({ world = 4, files = {}, require: need = [], env = process.env, dirs = programDirs() } = {}) {
  const out = [], say = (level, key, detail) => out.push({ level, key, detail });
  const text = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, files[k] ? fs.readFileSync(files[k], 'utf8') : fill(fs.readFileSync(path.join(HERE, f), 'utf8'), world)]));
  const list = (key, bad, good) => { if (bad.length) for (const b of bad) say('FAIL', key, b); else say('OK', key, good); };
  list('nginx.rules', lintNginx(text.nginx, portsOf(world)), 'loopback only, X-Forwarded-For replaced, HSTS, and a limit, a size and a time on every way in');
  list('cloudflared.rules', lintCloudflared(text.cloudflared, { edgePort: EDGE_PORT }), 'two hosts through the edge, one MCP path, 404 for all else');
  if (!files.nginx !== !files.cloudflared) say('SKIP', 'names', 'host names NOT compared: give both --nginx and --cloudflared');
  else { let bad; try { bad = lintNames(text.nginx, text.cloudflared); } catch (e) { bad = [e.message]; } list('names', bad, 'the tunnel and nginx name the same hosts'); }
  for (const [k, t] of Object.entries(text)) if (t.split('\n').some((l) => !/^\s*#/.test(l) && l.includes('CHANGE-ME'))) say('FAIL', `${k}.filled`, 'a CHANGE-ME is left');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-check-'));
  try {
    const put = (name, t) => { const f = path.join(dir, name); fs.writeFileSync(f, t, { mode: 0o600 }); return f; };
    const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 20_000, env: { PATH: [env.PATH, ...dirs].filter(Boolean).join(':'), HOME: dir, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir } }); return { missing: r.error?.code === 'ENOENT', ok: r.status === 0, text: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() || String(r.error?.code ?? `exit ${r.status}`) }; };
    const real = (key, r, good) => { if (r.missing) say(need.includes(key) ? 'FAIL' : 'SKIP', key, `${key} is not installed here: the real parser was NOT asked`); else say(r.ok ? 'OK' : 'FAIL', key, r.ok ? good : r.text.split('\n').slice(-6).join(' | ')); return r; };
    put('wylls.conf', text.nginx.replace(/listen 127\.0\.0\.1:\d+/g, `listen unix:${dir}/edge.sock`));
    const main = put('nginx.conf', `pid ${dir}/nginx.pid;\nerror_log stderr;\nevents { worker_connections 64; }\nhttp { access_log off; ${['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'].map((t) => `${t}_temp_path ${dir}/${t};`).join(' ')} include ${dir}/wylls.conf; }\n`);
    real('nginx', run('nginx', ['-t', '-p', dir, '-c', main]), 'nginx -t accepts it');
    real('caddy', run('caddy', ['validate', '--adapter', 'caddyfile', '--config', put('Caddyfile', text.caddy)]), 'caddy validate accepts it');
    const cf = put('cloudflared.yml', text.cloudflared);
    if (real('cloudflared', run('cloudflared', ['tunnel', '--config', cf, 'ingress', 'validate']), 'cloudflared accepts it').ok) {
      const [w, m] = parseIngress(text.cloudflared);
      // rule 0 = the world, 1 = the MCP, 2 = 404
      for (const [url, n] of [[`https://${w.hostname}/frontier/frontier/`, 0], [`https://${w.hostname}/gw/f/quota`, 0], [`https://${m.hostname}/public/mcp`, 1], [`https://${m.hostname}/public/mcp/x`, 2], [`https://${m.hostname}/`, 2], ['https://other.example/public/mcp', 2]]) {
        const r = run('cloudflared', ['tunnel', '--config', cf, 'ingress', 'rule', url]), got = /Matched rule #(\d+)/.exec(r.text)?.[1];
        say(got === String(n) ? 'OK' : 'FAIL', 'cloudflared.rule', `${url} → rule ${got ?? '?'}${got === String(n) ? '' : `, must be ${n}`}`);
      }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return out;
}

// realpath: on a server the tool is started through the link /opt/wylls/current
if (process.argv[1] && fs.existsSync(process.argv[1]) && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const o = { files: {}, require: [] };
  try {
    for (let i = 2; i < process.argv.length; i += 2) {
      const [a, v] = process.argv.slice(i, i + 2);
      if (v === undefined) throw new Error(`${a} needs a value`);
      if (a === '--world' && /^[34]$/.test(v)) o.world = Number(v);
      else if (['--nginx', '--caddy', '--cloudflared'].includes(a)) o.files[a.slice(2)] = v;
      else if (a === '--require' && v.split(',').every((k) => k in FILES)) o.require = v.split(',');
      else throw new Error(`unknown argument or value: ${a} ${v}`);
    }
    const out = check(o);
    for (const l of out) console.log(`${l.level.padEnd(4)} ${l.key}  ${l.detail}`);
    process.exitCode = out.some((l) => l.level === 'FAIL') ? 2 : 0;
  } catch (e) { console.error(`edge-check: ${e.message}`); process.exitCode = 2; }
}
