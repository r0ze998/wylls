#!/usr/bin/env node
// AI General arena, Phase 1 — the LIVE-CHECKABLE walkthrough (resume-pr703, r0ze 2026-12-18 item 4: "make it
// live-checkable"). It runs the arena end to end with four sample Generals of four creators, every step through the
// REAL code the operator and a third party use — scripts/ai-general.mjs (register / list / card / smoke-pass / admit /
// showcase / check-card / hall), arena-world.mjs (arena.json + caps files as the launcher writes them) and
// relay-caps.mjs (each General's relay gate counting its actions, 20 s staleness window, 40 a day across worlds) —
// over scripted worlds served by a JSON-RPC node + herald stand-in (the chain records a card rests on: Citizen,
// Holding, Province accounts, CONQUEST / TRANSIT_SETTLED log records). So every record card is re-derived line by line
// from "the world's node" (tier A), a third party re-checks it, an edited copy is caught (C, ID mismatch), and the
// leaderboard + 戦績ホール come out of the real rating and hall code. What is NOT real: the worlds are scripted (no
// validator, no program run, no AI deciding anything) — the page says so.
//
// Output: the hall file + `walk` (the steps, as data; the page words them from hall/hall-text.json), deterministic:
//   node scripts/ai-general-walkthrough.mjs                 write permutation-server/web/frontier/hall/arena-walk.json
//   node scripts/ai-general-walkthrough.mjs --check         exit 1 when the file in the tree differs
//   node scripts/ai-general-walkthrough.mjs --serve 41825   run it NOW (fresh temp dir) and serve web/ read-only on
//                                                           127.0.0.1:41825 with that fresh result; open
//                                                           http://127.0.0.1:41825/frontier/hall.html?data=hall/arena-walk.json
// No key, no chain, no network but the one loopback port of --serve.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode, decode } from '../../permutation-server/web/sdk/base58.mjs';
import { concat, toBase64, u32le, u64le } from '../client/src/bytes.mjs';
import { FrontierAddresses, hostId } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';
import { KEEP_SITE, KEEP_TAKEN } from '../src/frontier/achievements.mjs';
import { main as cli } from './ai-general.mjs';
import { startArenaWorld } from '../src/frontier/arena/arena-world.mjs';
import { createRelayArenaGate, readArenaCaps } from '../src/frontier/arena/relay-caps.mjs';
import { surfaceProblems } from '../src/frontier/arena/hall.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url));
export const WALK_FILE = path.join(WEB, 'frontier/hall/arena-walk.json');
export const WALK_SCHEMA = 'wylls-arena-walk-v1';
const SEASON_ID = 7n;
const T0 = Date.UTC(2026, 11, 14, 1), H = 3_600_000, DAY = 86_400_000, S = 1000;
const seed = s => createHash('sha256').update(`wylls-arena-walk:${s}`).digest();
// (F-D2, fix-703-fd) The relay gate counts a submit only when it is the General's own signed order. This walkthrough has
// no keys (scripted worlds), so its orders are SCRIPTED: `{scripted: playKey, n}` and the gate's scriptedOwner accepts
// exactly those of the relay's own General (a real relay checks the ed25519 signature: arena/order-owner.mjs).
let orderN = 0;
const scriptedOwnerOf = playKey => body => (body?.scripted === playKey && Number.isSafeInteger(body.n)
  ? { ok: true, digest: createHash('sha256').update(`order:${playKey}:${body.n}`).digest('hex') } : { ok: false, why: 'scripted' });
/** One submit of the General's own (scripted) order through its relay gate; the route accepts it. → the refusal or null. */
const act = (gate, playKey) => {
  const r = gate.before('/f/local-play/act/submit', { scripted: playKey, n: orderN++ });
  if (r?.ticket) { gate.settle(r.ticket, true); return null; }
  return r;
};

// ---- a scripted world: the chain records of one match, and a JSON-RPC node + herald over them ----------------------
const log = body => `Program data: UFMy ${toBase64(body)}`;
const i32 = v => u32le(v < 0 ? v + 2 ** 32 : v);
function conquest({ p, q, bell, donor, holder, from, troops = 400 }) {
  const ev = new Uint8Array(56); ev.set([KEEP_SITE, KEEP_TAKEN, holder, from], 0);
  return concat([1, 82], u32le(bell), i32(p), i32(q), u32le(bell), [1], ev, new Uint8Array(32), [holder, 255, 0], u32le(troops), u64le(donor), [0], new Uint8Array(14), [0]);
}
const settled = ({ host, bell, troops }) => concat([1, 34], u32le(bell), u64le(host), [1, 0], u32le(troops), new Uint8Array(8 * 8 + 64), [0]);
const KEEPS = [[4, -1], [-4, 1], [1, -4], [-1, 4]];
const HOMES = [[3, 0], [-3, 0]];
const NEUTRAL = 5;

/**
 * `players`: [{playKey, nation (0|1), captures: [keep index], reinforce: {keep, troops} | null}] → the world's
 * records (a keep a player captured is held by its nation at the end; the others stay with nation 5) + `fetch`.
 */
export function scriptedWorld(name, players) {
  const program = encode(seed(`program:${name}`));
  const A = new FrontierAddresses({ programId: program, seasonId: SEASON_ID });
  const accounts = new Map(), txs = new Map(), history = new Map(), keeps = new Map();
  const holder = KEEPS.map(() => NEUTRAL), since = KEEPS.map(() => 1), entries = KEEPS.map(() => [{}]);
  players.forEach((pl, i) => {
    const [p, q] = HOMES[i], site = 2, citizen = A.citizen(pl.playKey), holding = A.holding(p, q, site);
    accounts.set(citizen, encodeAccount('Citizen', { SEASON_ID, WALLET: decode(pl.playKey), FACTION: pl.nation }, { profile: 2 }));
    accounts.set(holding, encodeAccount('Holding', { SEASON_ID, P: p, Q: q, SITE: site, GEN: 0, OWNER_CITIZEN: decode(citizen) }, { profile: 2 }));
    history.set(holding, []);
    pl.captures.forEach((k, j) => {
      const [kp, kq] = KEEPS[k], bell = 120 + 40 * j + 7 * i, sig = `${name}-cap-${i}-${k}`;
      txs.set(sig, { err: null, slot: bell, logs: [log(conquest({ p: kp, q: kq, bell, donor: hostId(p, q, site, 0, j), holder: pl.nation, from: holder[k] }))] });
      keeps.set(`${kp},${kq}`, { captures: [...(keeps.get(`${kp},${kq}`)?.captures ?? []), { bell, from: holder[k], to: pl.nation, donor: String(hostId(p, q, site, 0, j)), sig }] });
      holder[k] = pl.nation; since[k] = bell + 1;
    });
    if (pl.reinforce) {
      const { keep: k, troops } = pl.reinforce, id = hostId(p, q, site, 0, 9), bell = 200 + i, sig = `${name}-arr-${i}`;
      txs.set(sig, { err: null, slot: bell, logs: [log(settled({ host: id, bell, troops: troops * 1000 }))] });
      history.get(holding).push(sig);
      entries[k].push({ ID: id, FACTION: pl.nation, TILE: 10, STATE: 1, TROOPS: troops * 1000 });
    }
  });
  KEEPS.forEach(([p, q], k) => accounts.set(A.province(p, q), encodeAccount('Province', { SEASON_ID, P: p, Q: q, N_ENTRIES: entries[k].length - 1,
    KEEP: [{ TILE: 10, HOLDER: holder[k], CONTENDER: 255, TROOPS: 500, SINCE_BELL: since[k] }], ENTRIES: entries[k] }, { profile: 2 })));
  const fr = new Uint8Array(80); fr[64] = 5; accounts.set(A.frontier, fr);
  const fetch = async (url, init = {}) => {
    const reply = (v, status = 200) => ({ ok: status === 200, status, json: async () => v });
    const u = new URL(url);
    if (u.pathname.startsWith('/h/keep/')) { const kf = keeps.get(decodeURIComponent(u.pathname.slice(8, -5))); return kf ? reply(kf) : reply({}, 404); }
    const { id, method, params } = JSON.parse(init.body);
    const ok = result => reply({ jsonrpc: '2.0', id, result });
    if (method === 'getAccountInfo') { const b = accounts.get(params[0]); return ok({ context: { slot: 9 }, value: b ? { data: [toBase64(b), 'base64'], owner: program } : null }); }
    if (method === 'getTransaction') { const t = txs.get(params[0]); return ok(t ? { slot: t.slot, meta: { err: t.err, logMessages: t.logs } } : null); }
    if (method === 'getSignaturesForAddress') return ok((history.get(params[0]) ?? []).map(signature => ({ signature })));
    return reply({ jsonrpc: '2.0', id, error: { message: `no ${method}` } });
  };
  return { program, fetch, keepsHeld: nation => holder.filter(h => h === nation).length };
}

// ---- the sample arena ---------------------------------------------------------------------------------------------
const GENERALS = [
  { creator: 'kai', name: '風林', motto: '疾きこと風の如し', style: '守りを固めてから一気に攻める', model: 'sample-model 1.0', look: ['--banner', 'laurel', '--village', 'lanterns'], power: 0.8 },
  { creator: 'mio', name: '白鷺', motto: '戦わずして勝つ', style: '同盟と補給で包囲する', model: '', look: ['--host', 'plume'], power: 0.6 },
  { creator: 'ren', name: '鉄壁', motto: '一歩も退かず', style: '砦の増援を最優先', model: 'sample-model 2.1', look: ['--banner', 'gilt'], power: 0.5 },
  { creator: 'sora', name: '迅雷', motto: '先手必勝', style: '開幕から遠征を重ねる', model: '', look: [], power: 0.4 },
];
// 40 matches of two Generals (12 pairings in turn, sides swapped every round), each General twenty times — about the
// number a General needs before its ± range meets the ranked bar (Glicko-2, one opponent a match: RD ≈ 110 after ~15)
const BASE = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [1, 0], [3, 2], [2, 0], [3, 1], [3, 0], [2, 1]];
const PAIRS = Array.from({ length: 40 }, (_, m) => { const [a, b] = BASE[m % 12]; return Math.floor(m / 12) % 2 ? [b, a] : [a, b]; });
function rng(n) { let s = n >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

/** Run the whole walkthrough in `dir` (a fresh empty directory) → the hall file with `walk`. */
export async function runWalkthrough(dir) {
  orderN = 0;
  const reg = path.join(dir, 'generals.json'), steps = [];
  let now = T0, said = [];
  const run = async (args, fetch) => { said = []; await cli(args, { now, out: s => said.push(JSON.parse(s)), fetch }); return said.at(-1); };
  const refused = async (args, fetch) => { try { await run(args, fetch); return null; } catch (e) { return e.code ?? 'Error'; } };
  const keys = GENERALS.map(g => encode(seed(`key:${g.name}`)));
  const ids = [];
  // 1. the General IDs (将軍証): each creator registers one General; its ID is a digest anyone re-computes
  for (const [i, g] of GENERALS.entries()) {
    now += 60 * S;
    const r = await run(['register', '--register', reg, '--creator', g.creator, '--play-key', keys[i], '--name', g.name, '--motto', g.motto, '--style', g.style, ...(g.model ? ['--model', g.model] : [])]);
    ids.push(r.id);
    steps.push({ step: 'register', general: r.id, name: g.name, creator: g.creator, version: r.version, status: r.status, personaDigest: r.personaDigest.slice(0, 12) });
  }
  // 2. refusals by name: a surface word in a persona; admission before a smoke match
  steps.push({ step: 'refusedWord', creator: 'kai', code: await refused(['register', '--register', reg, '--creator', 'kai', '--play-key', encode(seed('key:other')), '--name', 'NFT将軍']) });
  steps.push({ step: 'refusedAdmit', general: ids[0], name: GENERALS[0].name, code: await refused(['admit', '--register', reg, '--id', ids[0]]) });
  // 3. smoke matches (Q-AIM-17): the next world's free slots, two Generals a world, then each card is re-checked against
  //    that world's node and the pass recorded; the operator admits after both smoke worlds (nobody is admitted yet, so
  //    both slots are trial slots; once Generals are admitted, arenaLineup still keeps one slot for an eligible
  //    waiting trial — owner Q-R703-2 (a) / Q-F703T-1/2 (a), 2026-12-18: not a creator who already has 3 admitted,
  //    and the admitted partner is the longest idle by last world start)
  const smoked = [];
  for (let w = 0; w < 2; w++) {
    now += H;
    const lineup = (await run(['list', '--register', reg])).nextWorld;
    const name = `smoke-${w + 1}`, wdir = path.join(dir, name); mkdirSync(wdir);
    const world = scriptedWorld(name, lineup.map((x, i) => ({ playKey: x.playKey, nation: i, captures: [], reinforce: null })));
    const arena = startArenaWorld({ dir: wdir, lineup, register: reg, now: () => now });
    for (const [i, x] of lineup.entries()) {
      const gate = createRelayArenaGate(readArenaCaps(arena.capsFileFor(x.playKey)), { now: () => now, scriptedOwner: scriptedOwnerOf(x.playKey) });
      gate.before('/f/local-play/act/context'); act(gate, x.playKey);
      const node = ['--rpc', `http://node.${name}.test/`, '--herald', `http://herald.${name}.test/`, '--program', world.program, '--season-id', String(SEASON_ID)];
      const card = path.join(wdir, `card-${x.id}.json`);
      now += 30 * 60 * S;
      await run(['card', '--register', reg, '--id', x.id, '--world-dir', wdir, '--nation', String(i), '--out', card, ...node], world.fetch);
      const pass = await run(['smoke-pass', '--register', reg, '--card', card, ...node], world.fetch);
      smoked.push({ step: 'smoke', world: name, general: x.id, name: GENERALS[ids.indexOf(x.id)].name, tier: pass.tier, smokeCard: JSON.parse(readFileSync(card, 'utf8')).id });
    }
  }
  now += H;
  for (const s of smoked) steps.push({ ...s, status: (await run(['admit', '--register', reg, '--id', s.general])).status });
  for (const [i, g] of GENERALS.entries()) if (g.look.length) await run(['showcase', '--register', reg, '--id', ids[i], ...g.look]);
  steps.push({ step: 'showcase', generals: GENERALS.filter(g => g.look.length).length });
  // 4. the matches: two admitted Generals a world (the launcher's external slots), each behind its own relay gate
  const rand = rng(20261218), cards = [];
  for (const [m, [a, b]] of PAIRS.entries()) {
    now = T0 + DAY + m * (DAY / 2);
    const name = `match-${String(m + 1).padStart(2, '0')}`, wdir = path.join(dir, name); mkdirSync(wdir);
    const lineup = [a, b].map(i => ({ id: ids[i], playKey: keys[i], creator: GENERALS[i].creator }));
    const arena = startArenaWorld({ dir: wdir, lineup, register: reg, now: () => now });
    const plan = [a, b].map((gi, nation) => {
      const g = GENERALS[gi], captures = [];
      for (const k of nation === 0 ? [0, 2] : [1, 3]) if (rand() < g.power) captures.push(k);
      // one contested keep: the stronger roll takes it from the other nation's side
      if (rand() < g.power * 0.5) captures.push(nation === 0 ? 1 : 0);
      const troops = Math.floor(rand() * 600 * g.power);
      return { gi, nation, playKey: keys[gi], captures, reinforce: troops >= 100 && captures.length ? { keep: captures[0], troops } : null };
    });
    // a keep both sides "captured": the later capture stands (the first side's capture line is then not derivable)
    const taken = new Map(); for (const pl of plan) for (const k of pl.captures) taken.set(k, pl.nation);
    for (const pl of plan) { pl.captures = pl.captures.filter(k => taken.get(k) === pl.nation); if (pl.reinforce && taken.get(pl.reinforce.keep) !== pl.nation) pl.reinforce = null; }
    const world = scriptedWorld(name, plan);
    const node = ['--rpc', `http://node.${name}.test/`, '--herald', `http://herald.${name}.test/`, '--program', world.program, '--season-id', String(SEASON_ID)];
    const fair = [];
    for (const pl of plan) {
      // the General's relay: every action = a context then a submit; 迅雷 holds an old context past 20 s now and then
      const gate = createRelayArenaGate(readArenaCaps(arena.capsFileFor(pl.playKey)), { now: () => now, scriptedOwner: scriptedOwnerOf(pl.playKey) });
      const acts = 10 + Math.floor(rand() * 12);
      let late = 0;
      for (let k = 0; k < acts; k++) {
        gate.before('/f/local-play/act/context');
        const slow = pl.gi === 3 && (m === 1 ? k % 3 === 0 : k % 9 === 4); // (match 2: often late → its card is flagged, never rated)
        now += slow ? 25 * S : 4 * S;
        if (act(gate, pl.playKey)) late++;
        now += 60 * S;
      }
      fair.push({ general: ids[pl.gi], acts, late });
    }
    now += 30 * 60 * S;
    const goalNation = world.keepsHeld(0) >= 3 ? 0 : world.keepsHeld(1) >= 3 ? 1 : null;
    const mcards = [];
    for (const pl of plan) {
      const file = path.join(wdir, `card-${ids[pl.gi]}.json`);
      await run(['card', '--register', reg, '--id', ids[pl.gi], '--world-dir', wdir, '--nation', String(pl.nation), '--goal', goalNation === pl.nation ? 'achieved' : 'missed', '--out', file, ...node], world.fetch);
      // a third party re-checks the card from the world's node (the file the hall takes)
      const re = path.join(wdir, `recheck-${ids[pl.gi]}.json`);
      await run(['check-card', '--card', file, '--out', re, ...node], world.fetch);
      const card = JSON.parse(readFileSync(re, 'utf8'));
      cards.push(re); mcards.push({ general: ids[pl.gi], id: card.id, tier: card.tier, lines: card.lines.length, linesOk: card.checks.lines.filter(x => x.ok).length, nationOk: card.checks.nation?.ok === true, keepsHeld: card.match.result.keepsHeld, keepsTotal: card.match.result.keepsTotal, goal: card.match.result.goal });
    }
    steps.push({ step: 'match', world: name, at: now, fair, cards: mcards });
    if (m === 0) {
      // 5. an edited copy of the first card (one more action written in) is caught by the same re-check
      const first = JSON.parse(readFileSync(cards[0], 'utf8'));
      const edited = path.join(wdir, 'edited.json');
      writeFileSync(edited, JSON.stringify({ ...first, fairPlay: { ...first.fairPlay, acts: first.fairPlay.acts + 30 } }));
      const r = await run(['check-card', '--card', edited, ...node], world.fetch);
      steps.push({ step: 'tamper', card: first.id, tier: r.tier, idOk: r.checks.idOk });
    }
  }
  // 6. the hall file: leaderboard (Glicko-2, provisional rules, anti-farming) + Generals + cards
  now = T0 + DAY + PAIRS.length * (DAY / 2) + H;
  await run(['hall', '--register', reg, '--cards', cards.join(','), '--out', path.join(dir, 'hall.json')]);
  const hall = JSON.parse(readFileSync(path.join(dir, 'hall.json'), 'utf8'));
  steps.push({ step: 'hall', cards: hall.cards.length, generals: hall.generals.length, ranked: hall.leaderboard.filter(r => r.ranked).length });
  const out = { ...hall, walk: { schema: WALK_SCHEMA, scripted: true, steps } };
  const bad = surfaceProblems(out);
  if (bad.length) throw new Error(`walkthrough: surface words ${bad.join('; ')}`);
  return out;
}

export async function walkText() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-walk-'));
  try { return JSON.stringify(await runWalkthrough(dir)) + '\n'; } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---- --serve: web/ read-only on one loopback port, the walk file fresh from this run ---------------------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
export function serveWalk({ port, walk, host = '127.0.0.1' }) {
  const server = createServer(async (req, res) => {
    const send = (code, body, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'GET only');
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(400, 'bad path'); }
    if (p === '/' || p === '/frontier/' || p === '/frontier') { res.writeHead(302, { location: '/frontier/hall.html?data=hall/arena-walk.json' }); return res.end(); }
    if (p === '/frontier/hall/arena-walk.json') return send(200, walk, TYPES['.json']);
    const file = path.join(WEB, p);
    if (!file.startsWith(WEB) || p.includes('\0') || p.split('/').includes('..')) return send(404, 'not found');
    try { if (!(await stat(file)).isFile()) return send(404, 'not found'); send(200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream'); } catch { send(404, 'not found'); }
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server)); });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const text = await walkText();
  if (argv.includes('--check')) {
    let same = false; try { same = readFileSync(WALK_FILE, 'utf8') === text; } catch {}
    console.log(same ? 'arena-walk.json is current' : 'arena-walk.json differs: run node scripts/ai-general-walkthrough.mjs');
    process.exit(same ? 0 : 1);
  }
  const si = argv.indexOf('--serve');
  if (si >= 0) {
    const port = Number(argv[si + 1]);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) { console.error('--serve <port>'); process.exit(64); }
    await serveWalk({ port, walk: text });
    console.log(`arena walkthrough ran just now (${(text.length / 1024).toFixed(1)} KiB); open:\n  http://127.0.0.1:${port}/frontier/hall.html?data=hall/arena-walk.json\n  http://127.0.0.1:${port}/frontier/hall.html?data=hall/arena-walk.json&lang=en\n(Ctrl-C stops it)`);
  } else {
    writeFileSync(WALK_FILE, text);
    console.log(`wrote ${WALK_FILE} (${(text.length / 1024).toFixed(1)} KiB)`);
  }
}
