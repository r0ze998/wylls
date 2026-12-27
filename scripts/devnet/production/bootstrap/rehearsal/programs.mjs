// Stand-ins for the three programs that are not Node: frontier-herald, frontier-keeper (Linux programs, built by CI) and
// `cloudflared tunnel run` (it needs an account). The first argument is the name of the one that is meant; each refuses a wrong command line.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KEEPER_REPORT } from '../../release-files.mjs';
import { parseIngress } from '../../edge/edge-lint.mjs';
import { storeProblem } from '../move-lib.mjs';
import { madeUpHistory, ORIGIN } from './made-up-state.mjs';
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
  // what it knows of the world lies in its store (findex/src/archive.rs), and it goes on from there. With an empty one it reads the chain from
  // the beginning, as far back as its RPC goes: the file `.rpc-begins-at` holds the slot of an RPC that has forgotten what was before. Then a
  // herald that was given the world's first transaction (--origin) stays empty and says so (ingest.rs, check_origin); one that was not begins there
  const store = path.join(arg('--data'), 'findex/archive'), first = !fs.existsSync(path.join(store, 'manifest.json')), file = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return undefined; } };
  need(!argv.includes('--origin') || arg('--origin') === ORIGIN.signature, '--origin is not the first transaction of world 4');
  const begins = file('.rpc-begins-at') ?? ORIGIN.slot, gap = first && begins > ORIGIN.slot && argv.includes('--origin');
  if (first && !gap) madeUpHistory(store, { begins });
  const list = gap ? null : JSON.parse(fs.readFileSync(path.join(store, 'manifest.json'), 'utf8')), known = list ? list.next_seq - 1 : 0;
  console.log(gap ? 'it has no history and gets none' : first ? `it reads the chain from slot ${begins} on` : `it goes on after transaction ${known}`);
  /** `keeper` of /h/status from the file that the keeper writes, as frontier-herald's settling.rs gives it on. */
  const report = () => { let v; try { const f = arg('--keeper-health'); if (!(fs.statSync(f).mode & 0o004)) throw new Error('the keeper is another user'); v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return { report: 'none' }; } const age = Math.floor(Date.now() / 1000) - v.at, f = v.funding, w = f.wallets; return { report: age > 900 ? 'silent' : 'fresh', ageSecs: age, funding: { level: f.level, unpaidWrites: f.unpaid_writes, daysLeft: f.days_left, solPerDay: f.sol_per_day, basis: f.basis, solUsable: f.sol_usable, solShort: f.sol_short, wallets: { funders: w.funders, delay: w.delay, delayCanPay: w.delay_can_pay, reveal: w.reveal, revealCanPay: w.reveal_can_pay } } }; };
  // a healthy world, its clock set so that it is some hours old now
  const world = freezeWorld({ minutes: 1000, stopAt: Infinity }), begun = Date.now(), get = heraldFetch(world, { get now() { return GENESIS + 600 * 60 + Math.floor((Date.now() - begun) / 1000); } });
  // it still reads the chain, and says so in the real one's words (fold.rs): for a while after each start it does not know how much is left,
  // then it is a number; the file `.herald-reads` holds another answer. With an empty store it has no season yet at first
  const late = Number(process.env.WYLLS_REHEARSAL_HERALD_READS_MS ?? 0), age = () => Date.now() - begun;
  const left = () => file('.herald-reads') ?? (gap ? 'unknown' : age() >= late ? 0 : age() < late / 2 ? 'unknown' : 37);
  // (`.herald-knows`: other numbers than its store has, for a herald that knows less)
  const knows = () => { const { firstSlot = list?.cursor.rpc_coverage.first_slot, ...more } = file('.herald-knows') ?? {}; return { ingest: { coverage: list && { state: 'unverifiable', range: { firstSlot, lastSlot: firstSlot + known } }, ...(gap ? { state: 'failing', failures: 1, error: `Port(Unavailable("history gap: the first pull does not reach the origin anchor ${ORIGIN.signature}: the node's history starts at made-up (slot ${begins}); an older range is missing"))` } : {}) }, status: { foldedThrough: known, provinces: list ? 67 : 0, events: '9', ...more } }; };
  const server = http.createServer(async (q, r) => {
    if (q.url.startsWith('/gw/')) { const p = http.request({ host: '127.0.0.1', port: Number(arg('--relay').split(':')[1]), path: q.url.slice(3), method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); p.on('error', () => { r.writeHead(502); r.end(); }); q.pipe(p); return; }
    // (the wide land, not opened yet: what the judges read first)
    if (q.url.startsWith('/h/world/wide')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ season: '4', program: PROGRAM, world: 'made-up', entries: [], next: null })); return; }
    if (q.url === '/h/season' && (gap || (first && age() < late / 4))) { r.writeHead(503, { 'content-type': 'application/json' }); r.end('{"ok":false,"code":"NoSeasonYet"}'); return; }
    const a = await get(`http://herald${q.url}`), body = await a.json();
    if (q.url === '/h/season') { body.genesisTs = Math.floor(begun / 1000) - 600 * 60; body.latestUnix = Math.floor(Date.now() / 1000) - 2; body.bytes_b64 = record(body.genesisTs); } // (its turns are of today)
    if (q.url === '/h/status') { body.keeper = report(); const k = knows(); Object.assign(body, k.status); Object.assign(body.ingest, k.ingest, { backlog: left() }); }
    r.writeHead(a.status, { 'content-type': 'application/json' }); r.end(JSON.stringify(body));
  });
  // (it opens its port when it has gone through its whole store: the file `.herald-opens-after` says how long that takes, in ms)
  setTimeout(() => server.listen(Number(arg('--listen').split(':')[1]), '127.0.0.1'), file('.herald-opens-after') ?? 0);
} else if (me === 'frontier-keeper') {
  const toml = fs.readFileSync(arg('--config'), 'utf8'), val = (k) => new RegExp(`^${k} = "?([^"\\n]*)"?$`, 'm').exec(toml)?.[1];
  for (const k of ['token_file', 'master_seed_file', 'journal']) { const f = path.join(ROOT, val(k)); need(fs.existsSync(f) && fs.statSync(f).size > 0, `${k} is not there`); if (k === 'journal') fs.accessSync(f, fs.constants.W_OK); }
  need(val('cluster') === 'devnet' && !/CHANGE-ME/.test(toml.replace(/^\s*#.*$/gm, '')), 'keeper.toml is not filled');
  // what it has read of the chain lies beside its journal (config.rs, feed_store_dir): it goes on from there, and what is new it writes into the file first, then into the list
  const store = `${path.join(ROOT, val('journal'))}.feed`, list = path.join(store, 'manifest.json'), text = fs.existsSync(list) ? fs.readFileSync(list, 'utf8') : '';
  const none = storeProblem(text, (f) => fs.statSync(path.join(store, f), { throwIfNoEntry: false })?.size);
  if (none) console.log(`it reads the whole history again: ${none}`);
  else { const m = JSON.parse(text), s = m.segments.at(-1), f = path.join(store, s.name); console.log(`it goes on after record ${m.next_seq - 1}`); fs.appendFileSync(f, 'one more record\n'); Object.assign(s, { bytes: fs.statSync(f).size, last_seq: m.next_seq, records: s.records + 1 }); m.next_seq += 1; fs.writeFileSync(`${list}.tmp`, JSON.stringify(m)); fs.renameSync(`${list}.tmp`, list); }
  // its report for the herald: into the directory that its unit makes, by rename, readable for everybody whatever the unit's UMask is (the
  // real one sets 0644 since lane 1's 3764ce16c, frontier-node/crates/keeper/src/health.rs; one that leaves it to the umask is unreadable)
  need(val('health_file') === KEEPER_REPORT, 'no health_file'); const file = path.join(ROOT, KEEPER_REPORT);
  const write = () => { fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, at: Math.floor(Date.now() / 1000), turn: 60, funding: { level: 'ok', unpaid_writes: 0, unpaid_kinds: {}, unpaid_since: null, days_left: 21.4, sol_per_day: 1.1, basis: 'estimate', sol_usable: 23.5, sol_short: 0, sol: { funders: 20, delay: 2.5, reveal: 1 }, wallets: { funders: 4, delay: 32, delay_can_pay: 32, reveal: 150, reveal_can_pay: 150 } }, settling: {} })); fs.chmodSync(`${file}.tmp`, 0o644); fs.renameSync(`${file}.tmp`, file); };
  write(); setInterval(write, 2000).unref();
  // (the file `.keeper-mute`: it runs, and its API gives no right answer)
  http.createServer((q, r) => { r.writeHead(fs.existsSync(path.join(ROOT, '.keeper-mute')) ? 500 : q.headers.authorization ? 200 : 401); r.end('{}'); }).listen(Number(val('api').split(':')[1]), '127.0.0.1');
} else if (me === 'cloudflared') {
  const text = fs.readFileSync(arg('--config'), 'utf8');
  if (argv.includes('validate')) { const real = process.env.WYLLS_REHEARSAL_CLOUDFLARED; if (real) process.exit(spawnSync(real, argv, { stdio: 'inherit' }).status ?? 1); process.exit(0); }
  if (argv.includes('rule')) { const u = new URL(argv.at(-1)); console.log(`Matched rule #${parseIngress(text).findIndex((r) => (r.hostname ?? u.hostname) === u.hostname && new RegExp(r.path ?? '').test(u.pathname))}`); process.exit(0); }
  const cred = /^credentials-file:\s*(\S+)/m.exec(text)?.[1]; need(cred && fs.existsSync(cred), 'no tunnel credentials');
  http.createServer((q, r) => { r.writeHead(q.url === '/ready' ? 200 : 404); r.end('{}'); }).listen(Number(process.env.TUNNEL_METRICS.split(':')[1]), '127.0.0.1');
} else need(false, 'unknown program');
