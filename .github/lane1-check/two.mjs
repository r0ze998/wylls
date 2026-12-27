// Two real heralds on one data directory, many times over. A made-up RPC on this machine hands out transfers without a
// signature, some more every second, so that the running herald is writing all the time. No key, no network, no world.
//
//   node two.mjs HERALD [rounds=20] [lanes=5] [first port=41701]
//   node two.mjs HERALD scenes          the rarer cases, each one once (they are described where they stand)
//
// One round, always in a new folder:
//   1. herald A starts and archives what the RPC has.
//   2. A is frozen (SIGSTOP), so nothing but the second herald can change the folder; every file is noted (bytes, times,
//      inode); a second herald is started on the same folder and ends (or is ended after 4 s); every file is noted again.
//      Three times: the same command line, another spelling of the folder with a port of its own, a link to the folder.
//   3. Twice more while A is running at full speed.
//   4. A has to be the same process, and to have archived more after each of them.
//   5. A gets SIGKILL in the middle of its work; herald C is started in the same moment and has to serve.
//   6. C is stopped with SIGINT; every record of the archive is read: 1, 2, 3 … without a gap, each transaction once.
// Exit 0: every round was as it has to be.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const [bin, rounds = '20', lanes = '5', firstPort = '41701'] = process.argv.slice(2);
if (!bin || !fs.existsSync(bin)) { console.error('usage: node two.mjs HERALD [rounds] [lanes] [first port]'); process.exit(2); }
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const HOME = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'two-heralds-'));
const mine = new Set(); // every process that this script started
process.on('exit', () => { for (const c of mine) { try { c.kill('SIGKILL'); } catch { /* gone */ } } });

const A58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (b) => { let n = 0n, s = ''; for (const x of b) n = n * 256n + BigInt(x); while (n) { s = A58[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = `1${s}`; } return s; };
const payer = Buffer.alloc(32, 47), to = Buffer.alloc(32, 48), system = Buffer.alloc(32), PROGRAM = b58(to);

/** A made-up RPC: `add()` puts one more transfer on its chain. */
async function madeUpChain() {
  const all = [], bySig = new Map(); let clock = 1e6;
  const add = () => {
    const i = all.length, sig = Buffer.alloc(64, 0x5a), amount = Buffer.alloc(12);
    sig.writeBigUInt64LE(BigInt(i + 1)); amount.writeUInt32LE(2); amount.writeBigUInt64LE(BigInt(1000 + i), 4);
    const wire = Buffer.concat([Buffer.from([1]), sig, Buffer.from([1, 0, 1, 3]), payer, to, system, Buffer.alloc(32, 49), Buffer.from([1, 2, 2, 0, 1, 12]), amount]);
    const tx = { sig: b58(sig), slot: 4000 + i, wire: wire.toString('base64') }; all.push(tx); bySig.set(tx.sig, tx);
  };
  const answer = (m, p) => {
    if (m === 'getSignaturesForAddress') {
      const c = p[1] ?? {}; let l = [...all].reverse();
      if (c.before) l = l.slice(l.findIndex((x) => x.sig === c.before) + 1);
      if (c.until) { const k = l.findIndex((x) => x.sig === c.until); if (k >= 0) l = l.slice(0, k); }
      return l.slice(0, c.limit ?? 1000).map((x) => ({ signature: x.sig, slot: x.slot, err: null, blockTime: 0 }));
    }
    if (m === 'getTransaction') { const x = bySig.get(p[0]); return x ? { slot: x.slot, blockTime: 7, transaction: [x.wire, 'base64'], meta: { err: null, fee: 5000, logMessages: [], computeUnitsConsumed: 9 } } : null; }
    if (m === 'getMultipleAccounts') return { context: { slot: 2 ** 40 }, value: p[0].map(() => ({ data: ['', 'base64'], lamports: 1000000, owner: b58(system), executable: false })) };
    if (m === 'getAccountInfo') { const s = clock++, d = Buffer.alloc(40); d.writeBigUInt64LE(BigInt(s)); d.writeBigInt64LE(BigInt(1800000000 + s), 32); return { context: { slot: s }, value: { data: [d.toString('base64'), 'base64'], lamports: 1, owner: b58(system), executable: false } }; }
    return null;
  };
  const server = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => {
    const j = JSON.parse(t), one = (x) => ({ jsonrpc: '2.0', id: x.id ?? 1, result: answer(x.method, x.params ?? []) });
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(Array.isArray(j) ? j.map(one) : one(j))); }); });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  return { all, add, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.close(); server.closeAllConnections(); } };
}

/** Starts a herald. `up`: resolves with the milliseconds until it serves, or null when it ended before. */
function herald(chain, data, listen, cwd, extra = []) {
  const t0 = Date.now(), log = [];
  const child = spawn(bin, ['--data', data, '--program', PROGRAM, '--season', '4', '--rpc', chain.url, '--source', 'rpc', '--cluster', 'localnet',
    '--rpc-min-gap-ms', '0', '--poll-ms', '100', '--pull-max', '50', '--clock-ms', '1000', '--listen', listen, ...extra], { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
  mine.add(child);
  const h = { child, log, port: null };
  h.ended = new Promise((ok) => { child.on('close', (code, signal) => { mine.delete(child); h.code = code ?? signal; ok(h.code); }); });
  h.up = new Promise((ok) => {
    let rest = '';
    child.stderr.on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) { log.push(l); const m = / on http:\/\/127\.0\.0\.1:(\d+)/.exec(l); if (m) { h.port = Number(m[1]); ok(Date.now() - t0); } } });
    h.ended.then(() => ok(null));
  });
  h.alive = () => h.code === undefined && child.exitCode === null && child.signalCode === null;
  return h;
}
const archived = async (h) => { try { return (await (await fetch(`http://127.0.0.1:${h.port}/h/status`, { signal: AbortSignal.timeout(3000) })).json()).ingest?.lastArchivedSlot ?? 0; } catch { return -1; } };

/** Every file under `dir`: name → size, times, inode, sha256. (Not the time of the last reading.) */
const note = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().map((f) => {
  const s = fs.statSync(path.join(dir, f), { bigint: true });
  return [f, [s.ino, s.size, s.mtimeNs, s.ctimeNs, s.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex') : 'dir'].join(' ')];
}));
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);

/** Reads every record that the manifest names: → { records, sigs } or { bad }. */
function readArchive(data) {
  const dir = path.join(data, 'findex/archive');
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), sigs = []; let seq = 1;
    for (const s of m.segments) {
      const b = fs.readFileSync(path.join(dir, s.name)); let at = 0, n = 0;
      if (b.length !== s.bytes) return { bad: `${s.name}: ${b.length} B, the manifest says ${s.bytes}` };
      while (at < b.length) {
        const len = b.readUInt32LE(at), p = b.subarray(at + 12, at + 12 + len);
        if (p.length !== len || !crypto.createHash('sha256').update(p).digest().subarray(0, 8).equals(b.subarray(at + 4, at + 12))) return { bad: `${s.name}: frame ${n + 1} does not read` };
        const r = JSON.parse(p.toString('utf8')); if (Number(r.seq) !== seq) return { bad: `record ${seq} has the number ${r.seq}` };
        sigs.push(r.sig ?? r.signature); seq++; n++; at += 12 + len;
      }
      if (n !== s.records) return { bad: `${s.name}: ${n} records, the manifest says ${s.records}` };
    }
    return { records: seq - 1, sigs };
  } catch (e) { return { bad: String(e.message ?? e) }; }
}

async function round(n, port) {
  const dir = path.join(HOME, `round-${n}`), data = path.join(dir, 'herald-4'), link = path.join(dir, 'link'), same = `127.0.0.1:${port}`, wrong = [], took = [];
  const say = (ok, what) => { if (!ok) wrong.push(what); };
  fs.mkdirSync(dir); fs.symlinkSync(data, link);
  const chain = await madeUpChain(); for (let i = 0; i < 40; i++) chain.add();
  const more = setInterval(chain.add, 40);
  const a = herald(chain, data, same); let c = null;
  try {
    if ((await a.up) === null) { say(false, `A did not start: ${a.log.at(-1)}`); return { n, wrong, took }; }
    await sleep(1200 + 137 * (n % 7)); // (another moment of its work in every round)
    const second = async (how, dataArg, listen, frozen, cwd) => {
      if (!a.alive()) return;
      let before; if (frozen) { a.child.kill('SIGSTOP'); await sleep(30); before = note(data); }
      const t0 = Date.now(), b = herald(chain, dataArg, listen, cwd);
      const code = await Promise.race([b.ended, sleep(4000).then(() => 'still running')]); took.push(Date.now() - t0);
      if (code === 'still running') { b.child.kill('SIGKILL'); await b.ended; }
      const at = frozen ? changed(before, note(data)) : []; if (frozen) a.child.kill('SIGCONT');
      say(code === 2, `${how}: the second one: ${code}`);
      say(b.log.length === 1 && LINE.test(b.log[0]), `${how}: it said ${b.log.length} lines, the last: ${b.log.at(-1)}`);
      say(at.length === 0, `${how}: it changed ${at.join(', ')}`);
      if (!told) told = b.log.join(' | ').replaceAll(HOME, '…');
      const was = await archived(a); let now = was; for (let i = 0; i < 40 && now <= was && a.alive(); i++) { await sleep(100); now = await archived(a); }
      say(a.alive(), `${how}: A ended (${a.code}): ${a.log.filter((l) => !/clock read/.test(l)).at(-1)}`);
      if (a.alive()) say(now > was && was > 0, `${how}: A archives no more (${was} → ${now})`);
    };
    await second('the same line', data, same, true);
    await second('another spelling, its own port', './herald-4/.', '127.0.0.1:0', true, dir);
    await second('a link', link, same, true);
    await second('while A works', data, same, false);
    await second('while A works, its own port', data, '127.0.0.1:0', false);
    // SIGKILL in the middle of its work, and the next one in the same moment
    if (a.alive()) { a.child.kill('SIGKILL'); await a.ended; }
    c = herald(chain, data, same); const up = await c.up;
    say(up !== null, `after kill -9: the next one ended (${c.code}): ${c.log.at(-1)}`);
    if (up !== null) {
      const was = await archived(c); let now = was; for (let i = 0; i < 60 && now <= was; i++) { await sleep(100); now = await archived(c); }
      say(now > was, `after kill -9: the next one archives nothing (${was} → ${now})`);
      clearInterval(more); await sleep(700); c.child.kill('SIGINT'); say((await c.ended) === 0, `the stop of the last one: ${c.code}`);
      const r = readArchive(data), want = chain.all.map((x) => x.sig);
      say(!r.bad, `the archive: ${r.bad}`);
      if (!r.bad) say(r.records === want.length && r.sigs.every((s, i) => s === want[i]), `the archive: ${r.records} records, the chain has ${want.length}${r.sigs.length ? '' : ', none has a signature'}`);
      return { n, wrong, took, up, records: r.records };
    }
    return { n, wrong, took };
  } finally { clearInterval(more); for (const h of [a, c]) if (h?.alive()) { h.child.kill('SIGKILL'); await h.ended; } chain.close(); }
}

const LINE = /^frontier-herald: another herald runs on this directory and holds \/.*\.lock: this one ends, nothing was changed$/;
const refused = (h) => h.code === 2 && h.log.length === 1 && LINE.test(h.log[0]);
const stop = async (h, signal) => { h.child.kill(signal); return h.ended; };
const scenes = {
  'ten at the same moment on a directory that is not there yet (5 times)': async (dir, chain) => {
    for (let i = 0; i < 5; i++) {
      const data = path.join(dir, `new-${i}/herald-4`), all = Array.from({ length: 10 }, () => herald(chain, data, '127.0.0.1:0')), up = await Promise.all(all.map((h) => h.up));
      const run = all.filter((_, k) => up[k] !== null); await Promise.all(all.filter((_, k) => up[k] === null).map((h) => h.ended));
      if (run.length !== 1 || all.filter(refused).length !== 9) return `${run.length} run, ${all.filter(refused).length} were turned away`;
      await sleep(300); if ((await stop(run[0], 'SIGINT')) !== 0) return `the stop: ${run[0].code}`;
      const r = readArchive(data); if (r.bad || !r.records) return `the archive: ${r.bad ?? 'empty'}`;
    }
  },
  'after an ordinary stop the lock file stays, and the next one starts': async (dir, chain) => {
    const data = path.join(dir, 'herald-4'); for (let i = 0; i < 3; i++) { const h = herald(chain, data, '127.0.0.1:0'); if ((await h.up) === null) return h.log.at(-1); await sleep(300); /* (it listens for the signal a moment after it serves) */ if ((await stop(h, 'SIGINT')) !== 0) return `the stop: ${h.code}`; if (!fs.existsSync(`${data}.lock`) || fs.statSync(`${data}.lock`).size) return 'no empty lock file beside the directory'; }
    if (fs.readdirSync(data).some((f) => /lock/.test(f))) return 'a lock file in the directory';
  },
  'the directory that holds it may not be written: one line, with the file and the reason': async (dir, chain) => {
    if (process.getuid() === 0) return; // (root may write everywhere)
    const data = path.join(dir, 'herald-4'), h = herald(chain, data, '127.0.0.1:0'); await h.up; await stop(h, 'SIGINT'); fs.rmSync(`${data}.lock`, { force: true });
    const before = note(data); fs.chmodSync(dir, 0o555); const b = herald(chain, data, '127.0.0.1:0'), up = await b.up; if (up !== null) await stop(b, 'SIGKILL'); fs.chmodSync(dir, 0o755);
    if (b.code !== 2 || b.log.length !== 1 || !/herald-4\.lock: Permission denied/.test(b.log[0])) return `${b.code}: ${b.log.join(' | ')}`; if (changed(before, note(data)).length) return 'the directory changed';
  },
  'a herald that serves only the page (damaged archive) keeps the lock': async (dir, chain) => {
    const data = path.join(dir, 'herald-4'), web = path.join(dir, 'web'), h = herald(chain, data, '127.0.0.1:0'); await h.up; await stop(h, 'SIGINT'); fs.mkdirSync(web); fs.writeFileSync(`${web}/index.html`, 'PAGE'); fs.writeFileSync(`${data}/findex/archive/manifest.json`, '{');
    const a = herald(chain, data, '127.0.0.1:0', undefined, ['--web', web]); if ((await a.up) === null) return a.log.at(-1); const b = herald(chain, data, '127.0.0.1:0'); await b.ended;
    const page = await (await fetch(`http://127.0.0.1:${a.port}/frontier/`)).text(), alone = a.log.some((l) => /only the page is served/.test(l)); await stop(a, 'SIGKILL'); if (!refused(b) || page !== 'PAGE' || !alone) return `${b.code}: ${b.log.at(-1)}, page ${page}, ${alone}`;
  },
  'a first compact start (it wants an empty directory), a second one, and the start after it': async (dir, chain) => {
    const data = path.join(dir, 'herald-4'), c = ['--output', 'compact-v1'], a = herald(chain, data, '127.0.0.1:0', undefined, c); if ((await a.up) === null) return a.log.at(-1);
    const b = herald(chain, data, '127.0.0.1:0', undefined, c); await b.ended; await stop(a, 'SIGINT'); const d = herald(chain, data, '127.0.0.1:0', undefined, c), up = await d.up; if (up !== null) await stop(d, 'SIGINT'); if (!refused(b) || up === null || !fs.existsSync(`${data}/output-mode`)) return `${b.log.at(-1)} | ${d.log.at(-1)}`;
  },
  'the directory is moved away and a copy put in its place, while a herald still runs on it': async (dir, chain) => {
    const data = path.join(dir, 'herald-4'), a = herald(chain, data, '127.0.0.1:0'); if ((await a.up) === null) return a.log.at(-1); await sleep(400); fs.renameSync(data, `${data}.broken`); fs.cpSync(`${data}.broken`, data, { recursive: true });
    const b = herald(chain, data, '127.0.0.1:0'), up = await b.up; if (up !== null) await stop(b, 'SIGKILL'); if (a.alive()) await stop(a, 'SIGKILL'); const d = herald(chain, data, '127.0.0.1:0'), then = await d.up; if (then !== null) await stop(d, 'SIGKILL'); if (up !== null || !refused(b)) return `the second one: ${up === null ? b.log.at(-1) : 'it runs'}`;
  },
};
if (rounds === 'scenes') {
  let bad = 0, i = 0;
  await Promise.all(Object.entries(scenes).map(async ([name, scene]) => { const dir = path.join(HOME, `scene-${++i}`), chain = await madeUpChain(); fs.mkdirSync(dir); for (let k = 0; k < 40; k++) chain.add(); const wrong = await scene(dir, chain).catch((e) => `the check itself: ${e.stack}`); chain.close(); if (wrong) bad++; console.log(`${wrong ? 'WRONG' : 'right'}  ${name}${wrong ? `\n       ${wrong.replaceAll(HOME, '…')}` : ''}`); }));
  for (const c of mine) c.kill('SIGKILL'); await sleep(200); fs.rmSync(HOME, { recursive: true, force: true }); console.log(`${i - bad} of ${i} scenes right, ${os.platform()} ${os.release()}`); process.exit(bad ? 1 : 0);
}

let told = '', next = 1; const done = [], t0 = Date.now();
await Promise.all(Array.from({ length: Number(lanes) }, async (_, lane) => { while (next <= Number(rounds)) { const r = await round(next++, Number(firstPort) + lane); done.push(r); if (r.wrong.length) console.log(`round ${r.n}:\n   ${r.wrong.join('\n   ').replaceAll(HOME, '…')}`); } }));
const good = done.filter((r) => !r.wrong.length), all = (f) => done.flatMap(f).filter((x) => x !== undefined).sort((x, y) => x - y), span = (l) => (l.length ? `${l[0]} to ${l.at(-1)} (middle ${l[Math.floor(l.length / 2)]})` : 'none');
console.log(`${good.length} of ${done.length} rounds as they have to be, ${Math.round((Date.now() - t0) / 1000)} s, ${os.platform()} ${os.release()}`);
console.log(`second heralds started: ${all((r) => r.took).length}; ms until each ended: ${span(all((r) => r.took))}`);
console.log(`ms from kill -9 until the next one serves: ${span(all((r) => r.up))}; records per archive: ${span(all((r) => r.records))}`);
console.log(`what a second one says: ${told}`);
fs.rmSync(HOME, { recursive: true, force: true });
process.exit(good.length === Number(rounds) ? 0 : 1);
