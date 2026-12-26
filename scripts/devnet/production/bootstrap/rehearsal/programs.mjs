// Stand-ins for the three programs that are not Node: frontier-herald, frontier-keeper (Linux programs, built by CI) and
// `cloudflared tunnel run` (it needs an account). The first argument is the name of the one that is meant; each refuses a wrong command line.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [me, ...argv] = process.argv.slice(2);
const arg = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const need = (ok, why) => { if (!ok) { console.error(`${me}: ${why}`); process.exit(2); } };
const ROOT = process.env.WYLLS_REHEARSAL_ROOT, TEST = process.env.WYLLS_REHEARSAL_FIXTURES;
const stop = () => process.exit(0); process.on('SIGTERM', stop);

if (me === 'frontier-herald') {
  const { freezeWorld, heraldFetch, GENESIS, PROGRAM } = await import(pathToFileURL(path.join(TEST, 'freeze-world.mjs')).href);
  // the world's record as the chain would hold it, by the repository's own encoder (the MCP server reads it byte for byte)
  const G = '../../../../../permutation-gateway/client/src/frontier/', { encodeAccount } = await import(`${G}codec.mjs`), { PRESETS } = await import(`${G}abi-v2-presets.mjs`);
  const record = (genesis) => Buffer.from(encodeAccount('Season', { SEASON_ID: 4n, LAYOUT_VERSION: 2, RULESET_HASH: Buffer.from(PRESETS.ruleset_hash_v3, 'hex'), PROGRAM_VERSION: 4, GENESIS_TS: BigInt(genesis), STATUS: 2 }, { profile: 2 })).toString('base64');
  need(arg('--program') === PROGRAM && arg('--season') === '4' && arg('--cluster') === 'devnet', 'not world 4 on devnet');
  need(/^https:/.test(arg('--rpc') ?? '') && fs.existsSync(path.join(arg('--web'), 'frontier')), 'no RPC, or no page to serve');
  need(!/CHANGE-ME/.test(argv.join(' ')), 'a setting is not filled');
  fs.mkdirSync(arg('--data'), { recursive: true });
  // a healthy world, its clock set so that it is some hours old now
  const world = freezeWorld({ minutes: 1000, stopAt: Infinity }), begun = Date.now(), get = heraldFetch(world, { get now() { return GENESIS + 600 * 60 + Math.floor((Date.now() - begun) / 1000); } });
  const late = Number(process.env.WYLLS_REHEARSAL_HERALD_READS_MS ?? 0);
  http.createServer(async (q, r) => {
    if (q.url.startsWith('/gw/')) { const p = http.request({ host: '127.0.0.1', port: Number(arg('--relay').split(':')[1]), path: q.url.slice(3), method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); p.on('error', () => { r.writeHead(502); r.end(); }); q.pipe(p); return; }
    // (the wide land, not opened yet: what the judges read first)
    if (q.url.startsWith('/h/world/wide')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ season: '4', program: PROGRAM, world: 'made-up', entries: [], next: null })); return; }
    const a = await get(`http://herald${q.url}`), body = await a.json();
    if (q.url === '/h/season') { body.genesisTs = Math.floor(begun / 1000) - 600 * 60; body.latestUnix = Math.floor(Date.now() / 1000) - 2; body.bytes_b64 = record(body.genesisTs); } // (its turns are of today)
    if (q.url === '/h/status' && Date.now() - begun < late) body.ingest.state = 'catching-up';
    r.writeHead(a.status, { 'content-type': 'application/json' }); r.end(JSON.stringify(body));
  }).listen(Number(arg('--listen').split(':')[1]), '127.0.0.1');
} else if (me === 'frontier-keeper') {
  const toml = fs.readFileSync(arg('--config'), 'utf8'), val = (k) => new RegExp(`^${k} = "?([^"\\n]*)"?$`, 'm').exec(toml)?.[1];
  for (const k of ['token_file', 'master_seed_file', 'journal']) { const f = path.join(ROOT, val(k)); need(fs.existsSync(f) && fs.statSync(f).size > 0, `${k} is not there`); if (k === 'journal') fs.accessSync(f, fs.constants.W_OK); }
  need(val('cluster') === 'devnet' && !/CHANGE-ME/.test(toml.replace(/^\s*#.*$/gm, '')), 'keeper.toml is not filled');
  http.createServer((q, r) => { r.writeHead(q.headers.authorization ? 200 : 401); r.end('{}'); }).listen(Number(val('api').split(':')[1]), '127.0.0.1');
} else if (me === 'cloudflared') {
  const text = fs.readFileSync(arg('--config'), 'utf8');
  if (argv.includes('validate')) { const real = process.env.WYLLS_REHEARSAL_CLOUDFLARED; if (real) process.exit(spawnSync(real, argv, { stdio: 'inherit' }).status ?? 1); process.exit(0); }
  const cred = /^credentials-file:\s*(\S+)/m.exec(text)?.[1]; need(cred && fs.existsSync(cred), 'no tunnel credentials');
  http.createServer((q, r) => { r.writeHead(q.url === '/ready' ? 200 : 404); r.end('{}'); }).listen(Number(process.env.TUNNEL_METRICS.split(':')[1]), '127.0.0.1');
} else need(false, 'unknown program');
