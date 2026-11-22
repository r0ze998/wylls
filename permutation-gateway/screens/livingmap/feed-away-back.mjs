// Living map (workstream 07): the page's notices when the page leaves its world and comes back to it — the REAL
// controller (controller.mjs refresh, applyMeResult, readMarches, refreshConquest, refreshChronicle,
// adoptPinnedWorld) and the REAL pin (fchainio.mjs setPin) taken through it in node, against a herald that is a
// plain object in memory: no server, no network (a fetch is refused below), no key (the wallet is a name; run under
// the guard that refuses key operations, as always). It prints what four revisions of web/frontier/hud/feed.mjs
// tell at every look, side by side — it asserts nothing and changes nothing.
//
// Made in the sixth round of the notices' mending (2026-11-22), after the probe that round 5's independent reader
// wrote for its reading (a scratch file, not kept): that probe found case 1; cases 2–5 were found with this one.
//
// A "look" is what app.mjs tickFeed does: a snapshot of the page's state compared with the snapshot before it,
// not taken while the page has no Citizen or no chronicle. Here a look is taken at EVERY read the controller asks
// of the herald, and after each refresh — a page looks when it draws, so these are the moments it may. app.mjs
// loadSeason cannot be loaded without a page: its three steps that matter here — setPin, adoptPinnedWorld, a
// redraw (a look) — are done by `pin()`.
//
// World A: the viewer's village in province 2,0; its chronicle holds four CLASH records of 2,0 (turns 41, 43, 44,
// 46) and one of 5,1 (turn 47, nobody fought). World B: the viewer's village in 2,0 or in 5,1; its chronicle holds
// one CLASH record of 2,0 (turn 46).
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-away-back.mjs [case]
//   (from the worktree's root. Each case runs in a process of its own: the controller and the pin keep state)
//
// The columns: `r0` 18082d410, before the rounds; `r4` 1429d8142; `r5` 38408efc9; `now` the file as it stands —
// the earlier files are served in memory by the loader hook (git show: a read; no file is changed, no checkout).
// A line: its id, its kind, `quiet` (nobody fought), `play` (a battle the page plays) or `again`.
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const CASES = [
  [1, 'Nothing of world B is read (/h/me fails there): A (generation 1) → B → A (generation 3). MENDED in round 6: round 5 told the four records of 2,0 again'],
  [2, 'World B\'s villages are read — in the SAME province, 2,0 — and the pin turns back to A inside that refresh\'s refreshConquest (a season with keeps), before B\'s chronicle is asked for. MENDED in round 6: round 5 told the four records again'],
  [3, 'As 2, world B\'s village in ANOTHER province, 5,1. MENDED in round 6: before the rounds and in round 4 the stale line of 5,1 and then the four records again; in round 5 the four records'],
  [4, 'World B\'s villages are read — in the SAME province — and its chronicle is asked for and not served: the chronicle the page held is forgotten when that reading begins, and the page takes no look without one. MENDED in round 6: round 5 told the four records again'],
  [5, 'As 4, world B\'s village in ANOTHER province, 5,1. MENDED in round 6'],
  [6, 'World B is read whole (its village in the SAME province), then A is pinned again. NOT MENDED, the page\'s own: a world\'s records are news when its chronicle is read, and world A\'s are told again'],
  [7, 'One world, the page just opened: its chronicle is served in pages of two records, and the page looks between them. NOT MENDED, as old as the page: the records of the later pages are news'],
  [8, 'As 1, and back in A its chronicle is served in pages of two records: the later pages\' records are news, as in 7 (round 5 told the first page\'s as well)'],
];
const ONLY = process.argv[2] ?? null;
if (!ONLY) {
  // (one process a case)
  for (const [n] of CASES) { const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), String(n)], { stdio: 'inherit' }); if (r.status) process.exit(r.status); }
  process.exit(0);
}
const chosen = CASES.find(([n]) => String(n) === ONLY);
if (!chosen) { console.error(`no case ${ONLY} (1–${CASES.length})`); process.exit(2); }

// (no network: a fetch the controller would make past the herald object is refused before a socket is opened)
globalThis.fetch = async () => { throw new Error('feed-away-back: no network'); };
const root = process.cwd(), web = p => pathToFileURL(path.resolve(root, 'permutation-server/web', p)).href;
const { setLang } = await import(web('lang.mjs')); setLang('ja');
const C = await import(web('frontier/controller.mjs'));
const { FS } = await import(web('frontier/fstate.mjs'));
const io = await import(web('frontier/fchainio.mjs'));
const { encode: b58 } = await import(web('sdk/base58.mjs'));
const { toBase64 } = await import(web('sdk/bytes.mjs'));
const feedOf = rev => import(`${web('frontier/hud/feed.mjs')}${rev ? `?rev=${rev}` : ''}`);
const FEEDS = { r0: await feedOf('18082d410'), r4: await feedOf('1429d8142'), r5: await feedOf('38408efc9'), now: await feedOf(null) };

const le = (n, len) => { const b = new Uint8Array(len); let v = BigInt.asUintN(len * 8, BigInt(n)); for (let i = 0; i < len; i++) { b[i] = Number(v & 0xffn); v >>= 8n; } return b; };
/** A CLASH record's body as flog.mjs decodeRecord reads it (kind 41: the key p, q, turn; two digests, the engagements, the fates). */
const clashRow = (seq, p, q, turn, eng) => ({ seq: String(seq), body_b64: toBase64(Uint8Array.from([1, 41, ...le(turn + 1, 4), ...le(p, 4), ...le(q, 4), ...le(turn, 4), ...new Uint8Array(64), ...le(eng, 4), ...new Uint8Array(9), 0])) });
const G = 1_800_000_000, KEEPS = { layoutVersion: 2, programVersion: 3 };
const WORLDS = {
  A: { programId: b58(new Uint8Array(32).fill(7)), seasonId: '1', village: { p: 2, q: 0, site: 3, tile: 30 }, events: [clashRow(1, 2, 0, 41, 1), clashRow(2, 2, 0, 43, 0), clashRow(3, 2, 0, 44, 2), clashRow(4, 5, 1, 47, 0), clashRow(5, 2, 0, 46, 1)] },
  B: { programId: b58(new Uint8Array(32).fill(9)), seasonId: '2', village: { p: 2, q: 0, site: 3, tile: 30 }, events: [clashRow(1, 2, 0, 46, 2)] },
};
// (what the herald does next: which world it serves; whether /h/me answers; whether the events are served, and in
// pages of how many; a world to pin while refreshConquest waits for the control file)
let serving = 'A', meFails = false, eventsFail = false, pageSize = 0, duringConquest = null;
const prevs = {}, out = [];
let last = '';
const mark = w => (w === undefined ? 'none' : w === null ? 'null' : `generation ${w.split('|')[0]} of ${w.split('|')[2] === WORLDS.A.programId ? 'A' : 'B'}`);

function look(label) {
  const records = (FS.chronicle ?? []).filter(x => x.record.name === 'CLASH').map(x => `${x.record.p},${x.record.q},t${x.record.bell}=${x.record.engagements}`).join(' ') || '(no CLASH)';
  const state = `villages ${(FS.holdings ?? []).map(h => `${h.p},${h.q}`).join(' ') || '-'} [read for ${mark(FS.holdingsWorld)}] · list ${FS.marchesRead ? `read [for ${mark(FS.marchesRead.world)}]` : 'emptied, not read'} · chronicle ${FS.chronicle ? `${records} [of ${mark(FS.chronicleWorld)}]${FS.chronicleRead ? '' : ' (inside its reading)'}` : `none [${mark(FS.chronicleWorld)}]`}`;
  // (as app.mjs tickFeed: no look in these states)
  if (FS.mode !== 'play' || !FS.citizen || !FS.chronicle) { const s = `   (no look: ${!FS.citizen ? 'no Citizen' : 'no chronicle'})  ${state}`; if (s !== last) { out.push(`  ${label}\n${s}`); last = s; } return; }
  const told = {};
  for (const k of Object.keys(FEEDS)) {
    const snap = FEEDS[k].snapshot(FS, undefined, prevs[k] ?? null);
    told[k] = FEEDS[k].diffFeed(prevs[k] ?? null, snap).filter(x => /^(cl|rs|rq|ex):/.test(x.id)).map(x => `${x.id}[${x.kind}${x.quiet ? ',quiet' : ''}${x.battle ? (x.again ? ',again' : ',play') : ''}]`).join(' ') || '-';
    prevs[k] = snap;
  }
  const s = `   ${state}\n      ${Object.keys(FEEDS).map(k => `${k}: ${told[k]}`).join('   |   ')}`;
  if (s !== last || Object.values(told).some(t => t !== '-')) { out.push(`  ${label}\n${s}`); last = s; }
}
/** app.mjs loadSeason, as far as the notices see it: the pin, the forgetting, a redraw. */
function pin(name) {
  const w = WORLDS[name];
  FS.pin = io.setPin({ programId: w.programId, cluster: 'localnet', seasonId: w.seasonId });
  serving = name;
  const forgot = C.adoptPinnedWorld();
  look(`world ${name} is pinned (generation ${FS.pin.gen}); adoptPinnedWorld ${forgot ? 'forgot the former world\'s reads' : 'forgot nothing'}`);
}
const herald = {
  me: async () => {
    look(`the refresh asks /h/me (the herald serves ${serving})`);
    if (meFails) return { ok: false, code: 'Unavailable' };
    const v = WORLDS[serving].village;
    return { ok: true, record: { hosts: [] }, slots: [], citizen: { ticketEscrow: 0n, holding: [{ p: v.p, q: v.q, site: v.site, gen: 1 }], ticketBell: 0xFFFF_FFFF, ticketSites: [], flags: 0, faction: 0, holdingsN: 1 },
      holdings: [{ p: v.p, q: v.q, site: v.site, tile: v.tile, state: 2, tier: 1, gen: 1, transit: [], queue: [] }] };
  },
  province: async (p, q) => { look(`the refresh asks the province ${p},${q}`); return { ok: true, bell: 50, province: { p, q, resolvedNext: 50, entries: [] }, slots: [] }; },
  bellRegion: async () => ({ ok: false, code: 'NotFound' }),
  season: async () => ({ ok: false, code: 'Unavailable' }),
  standings: async () => ({ ok: false, code: 'Unavailable' }),
  control: async () => { look('refreshConquest asks the control file'); if (duringConquest) { const n = duringConquest; duringConquest = null; pin(n); } return { ok: false, code: 'Unavailable' }; },
  events: async after => {
    look(`refreshChronicle asks the events after ${after} (the herald serves ${serving})`);
    if (eventsFail) return { ok: false, code: 'Unavailable' };
    const all = WORLDS[serving].events.filter(e => BigInt(e.seq) > BigInt(after)), rows = pageSize ? all.slice(0, pageSize) : all;
    return { ok: true, events: rows, next: String(rows.length ? rows.at(-1).seq : after), full: rows.length < all.length };
  },
};
async function refresh(label) { try { await C.refresh(); } catch (e) { out.push(`  THE REFRESH THREW: ${e.stack}`); } look(`${label}: the refresh has ended`); }
/** The page as it stands before its first refresh: playing, a wallet named, nothing read. `season`: the season's record (KEEPS: one with keeps). */
function open(season = {}) {
  Object.assign(FS, { mode: 'play', clock: { genesisTs: G }, chain: { now: () => G + 600 * 50 + 10 }, wallet: { address: b58(new Uint8Array(32).fill(3)) }, session: null, kernel: null, season, record: { headSeq: '0' },
    provinces: new Map(), overviews: new Map(), inviteRequired: false, citizen: null, holdings: [], marches: [], marchesRead: null, proto: null, localPlay: null });
  pin('A'); C.useHerald(herald);
}
/** World A, read twice; then, back in it, read twice more — the second time with a new record of 2,0 (turn 48). */
const inA = async () => { await refresh('a refresh in A'); await refresh('a refresh in A'); };
const backInA = async () => {
  await refresh('the first refresh in A again');
  WORLDS.A.events.push(clashRow(6, 2, 0, 48, 1));
  await refresh('the next refresh in A (A has logged CLASH 2,0 turn 48)');
};
const elsewhere = () => { WORLDS.B.village = { p: 5, q: 1, site: 2, tile: 30 }; };

const RUN = {
  1: async () => { open(); await inA(); pin('B'); meFails = true; await refresh('a refresh in B: /h/me fails'); meFails = false; pin('A'); await backInA(); },
  2: async () => { open(KEEPS); await inA(); pin('B'); duringConquest = 'A'; await refresh('the refresh that began under B (A was pinned again inside its refreshConquest)'); await backInA(); },
  3: async () => { elsewhere(); await RUN[2](); },
  4: async () => { open(); await inA(); pin('B'); eventsFail = true; await refresh('a refresh in B: /h/me answers, the events are not served'); eventsFail = false; pin('A'); await backInA(); },
  5: async () => { elsewhere(); await RUN[4](); },
  6: async () => { open(); await inA(); pin('B'); await refresh('a refresh in B'); await refresh('a refresh in B'); pin('A'); await backInA(); },
  7: async () => { open(); pageSize = 2; await inA(); },
  8: async () => { open(); await inA(); pin('B'); meFails = true; await refresh('a refresh in B: /h/me fails'); meFails = false; pin('A'); pageSize = 2; await refresh('the first refresh in A again'); await refresh('the next refresh in A'); },
};
console.log(`\n=== ${chosen[0]}. ${chosen[1]}`);
await RUN[chosen[0]]();
console.log(out.join('\n'));
