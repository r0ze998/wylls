// The walletless demo's world, in the page (build.mjs bundles this file as
// frontier/demo-world.js and puts it before app.mjs in every page of the
// static bundle). It plays the screens SAMPLE WORLD (screens/liveworld.mjs:
// the M1 rules in the real herald and relay shapes, clashes by the page's own
// frontier.wasm, other nations by a seeded script) and answers the page's
// herald (/h/*), relay (/gw/*) and cooperation (/coop/*) reads through a
// `fetch` shim, exactly as screens/server.mjs answers them over HTTP. Nothing
// leaves the browser: a request to another origin is refused and logged.
// The world is saved in this browser and made again at the next load (save.mjs: its inputs are replayed); without a
// save, or with an old or damaged one, it is a new world (the same seed) and the demo's page storage is cleared at
// load, keeping only the language. "Start over" (the demo tag) clears both. (demo-polish-2: Q-WD-6, Q-WD-8)
// (online-match) FIRST: a room's page gets its own storage in memory before any module reads localStorage (onlinestore.mjs)
import { ONLINE_ROOM } from './onlinestore.mjs';
import * as W from '../../screens/world.mjs';
import { createLive as makeLive } from '../../screens/liveworld.mjs';
import { keyFromSeed, verify } from '../../../permutation-server/web/session.mjs';
import { initKernel } from './kernel.mjs';
import { WAR_SAVE_KEY, adoptLegacy, createClock, createRecorder, dropFormer, followPlayer, openSlot, ordered, playedAt, readSave, replay, slotKey, worldOf } from './save.mjs';
import { createGuest } from './guest.mjs';
import { loadBook, revealMaterial } from '../../../permutation-server/web/frontier/marchbook.mjs';
import { pageMode, parseSeed, newSeed, rematchUrl } from './warmode.mjs';
import { DEMO } from 'demo:config';

// the world's clock is the save's (save.mjs): held while a POST is taken, set by the replay
const CLOCK = createClock();
// (a browser without Ed25519: the world is made keyless — it shows the nation picker and its notice, and signs nothing)
let NO_KEYS = false, AGAIN = null;
// (econ-levers, owner Q-FRWP-1 (b): a measurement only — `?econ-lever=escort,share` turns player-only economy levers on
//  for a browser smoke (screens/demoeconomy.mjs LEVERS); without it the page plays with PLAYER_LEVERS (escort:200, owner
//  Q-EL-1/2, econ-escort); `?econ-lever=none` turns them all off)
// <world-rules> (build.mjs: what stands between these marks makes the world; it is in the number a save is known by, and
//  a change of it starts every saved game over. The rest of this file is the page's own and is not)
const ECON_LEVERS = new URL(globalThis.location.href).searchParams.get('econ-lever') || null;
const ECON_OPT = ECON_LEVERS ? { economy: { levers: ECON_LEVERS } } : {};
// (water-rules, owner Q-TW-1 (b), r0ze 2026-12-09 00:44: the walletless demo plays the water rules — fplots.mjs WATER_RULES,
//  liveworld option `water`, off in every other world. `?water=off` plays without them (the compare sheet, a measurement);
//  its save is kept apart — WORLD_ID — so a game is never replayed under the other rules)
const WATER_ON = new URL(globalThis.location.href).searchParams.get('water') !== 'off';
const createLive = opts => makeLive({ ...opts, wall: CLOCK.wall, ...(NO_KEYS ? { keyless: true } : {}) });
// </world-rules>

const realFetch = globalThis.fetch.bind(globalThis);
const page = new URL(globalThis.location.href);
// (file:// pages have the origin "null": the page then asks for "null/h/…" relative to itself)
const WORLD = /^(?:.*\/null)?\/(h|gw|coop)\/.*$/;
const log = { requests: [], blocked: [], errors: [] };
// (path-map-changes, owner r0ze 2026-12-08 07:02: each win path's lasting map change — screens/demomapchanges.mjs.
//  pmc-enable, owner r0ze 2026-12-08 10:07: ON by default, the highway at 1.5x. `?mapchanges=0` turns it off for a
//  comparison; such a page keeps its own save — WORLD_ID below — so a save never replays in the other world.)
// <world-rules>
const MAP_CHANGES = page.searchParams.get('mapchanges') !== '0';
// </world-rules>
// (solo-war-p1, owner r0ze 2026-12-12 18:03, wylls-solo-mvp-handoff.md PR 1: `?war=1` plays the WAR mode — a 75-turn match with
//  the five win paths compressed (screens/demowar.mjs), no bandit camps, no travelers, no castle waves. Its save is kept apart
//  — SAVE_WORLD ':war' —: a war save never replays in the classic world, nor a classic save in the war (war-save-split: each
//  mode has its own save key, so opening the other mode leaves this one's game where it was; ?water=off and ?mapchanges=0
//  still find an 'old' save in their mode's slot and start fresh))
// (solo-war-p6, PR 6: the war is the DEFAULT — build.mjs --default-mode, DEMO.defaultMode, one switch —; the old demo is
//  `?classic=1`; the war's seed is `?seed=N` (the challenge link; PR 4's `?war-seed=N` kept as its alias) or the saved war's;
//  warmode.mjs. WAR is set below, once the save's world id is known)
let WAR = false;
// (solo-war-p1: `?war-rules=<JSON>` — a measurement only, as ?econ-lever: numbers over DEMO_WAR, e.g. a match no path can
//  finish to see the time-up screen; its save is kept apart too)
let WAR_RULES = null;
// ------------------------------------------------------------------ storage: the saved guest, or a fresh one
function chooseLang() {
  const asked = page.searchParams.get('lang');
  if (asked === 'ja' || asked === 'en') return asked;
  const kept = globalThis.localStorage?.getItem('ps-lang');
  if (kept === 'ja' || kept === 'en') return kept;
  return /^ja\b/i.test(globalThis.navigator?.language ?? '') ? 'ja' : 'en';
}
/** A short note for the next load ("your save could not be restored"), read and removed once. */
const NOTE_KEY = 'wylls-demo-save-note';
const WORLD_ID = String(DEMO.worldId ?? 'dev') + (MAP_CHANGES ? '' : ':mapchanges0') + (WATER_ON ? '' : ':water-off');
let LS = null;
try { LS = globalThis.localStorage ?? null; } catch { LS = null; }
// (war-save-split, owner Q-VSW6-3 (b): the war and the classic demo keep separate saves — save.mjs slotKey. A browser from
//  before the slots has its one save put in its own slot first)
const SLOT = pageMode(page.searchParams, { defaultMode: DEMO.defaultMode ?? 'war' }).war ? 'war' : 'classic';
adoptLegacy(LS, SLOT, String(DEMO.worldId ?? 'dev'));
/** A War of the page before this one stood here (save.mjs WAR_KEY_BEFORE). */
let BEFORE = SLOT === 'war' && dropFormer(LS);
/** (solo-war-p6) The world id of the WAR saved in this browser, before it is read (a bare address resumes the saved war's seed). */
const SAVED_WORLD = worldOf(LS, WAR_SAVE_KEY);
/** (solo-war-p6) The page's mode and the war's seed (warmode.mjs pageMode): `{war, mode, seed, seedFrom, challenge}`. */
const MODE = pageMode(page.searchParams, { defaultMode: DEMO.defaultMode ?? 'war', saved: SAVED_WORLD, base: WORLD_ID });
WAR = MODE.war;
WAR_RULES = (() => { if (!WAR) return null; try { const o = JSON.parse(page.searchParams.get('war-rules') ?? 'null'); return o && typeof o === 'object' ? o : null; } catch { return null; } })();
/** (solo-war-p1) The save's world id: WORLD_ID, and the war's (with its measurement rules) kept apart; (solo-war-p6) with its seed. */
const SAVE_WORLD = WORLD_ID + (WAR ? ':war' : '') + (WAR_RULES ? `:${JSON.stringify(WAR_RULES)}` : '') + (WAR ? `:s${MODE.seed}` : '');
/** (solo-war-p1) The war's world options (none in the classic world): the five paths compressed, no camps, no travelers, its seed. */
/** (war-save-split) This page's save: the war's or the classic world's, each under its own key. */
const KEY = slotKey(SLOT);
// <world-rules>
const WAR_OPT = WAR ? { war: WAR_RULES ?? true, camps: false, travelers: false, seed: MODE.seed } : {};
// </world-rules>
/**
 * The page's own `ps-` keys a fresh world keeps: the language, and the UI sound's mute (`ps-ffx:v1`, fx/audio.mjs
 * MUTE_KEY: r0ze 2026-11-30 17:17 Q-BGM-3, the mute is the player's choice on this device, not the world's). Every
 * other `ps-` key is the old guest's (its wallet, session, seal book) and goes.
 */
const KEEP_PS = new Set(['ps-lang', 'ps-ffx:v1']);
const pageKey = k => k.startsWith('ps-') && !KEEP_PS.has(k);
function freshStorage() {
  const lang = chooseLang(), ls = GUEST.store();
  for (const k of Object.keys(ls)) if (isGuest(k)) ls.removeItem(k);
  // stage none: no Citizen yet (the page shows the nation picker); W.storageFor reads the viewer only for later stages
  for (const [k, v] of Object.entries(W.storageFor(null, { stage: 'none', lang, live: true }))) ls.setItem(k, v);
}
// (war-save-split: the page keys of the mode that is not open wait in its stash, this mode's come back — a resumed world
//  is played with its own guest; the first-village notes `wylls-home:` go with them, freshstart.mjs)
const isGuest = k => pageKey(k) || k.startsWith('wylls-home:'), GUEST = createGuest(LS, SLOT, isGuest);
openSlot(LS, SLOT, isGuest);
// A director take (?trailer=1 or ?director=) is always a new world of the fixed seed. A saved
// game would move the villages, and the shot would not match the last one. Any other load is unchanged.
if ((page.searchParams.has('trailer') || page.searchParams.has('director')) && LS) {
  BEFORE = false;
  try { LS.removeItem(KEY); } catch { /* the load below still starts fresh when the save cannot be read */ }
}
const FOUND = readSave(LS, SAVE_WORLD, KEY);
/**
 * (war-save-split) The seed of the war that stands in the save where this page plays another: this build's war under ANOTHER seed (a
 * challenge link, a typed ?seed=) — not an older version, and the page says so (join.mjs demoRestoreNote 'beside').
 */
const seedOf = world => { const pre = SAVE_WORLD.slice(0, SAVE_WORLD.lastIndexOf(':s') + 2); return world?.startsWith(pre) ? parseSeed(world.slice(pre.length)) : null; };   // (only a war's world id ends in a seed)
const WAS = (() => {
  const was = FOUND.status === 'old' ? seedOf(SAVED_WORLD) : null;
  // (the same seed: the save's FORMAT is another — an old save, not another war)
  return was === MODE.seed ? null : was;
})();
/**
 * (verify-war-save-split F-1) Was that war PLAYED? A war that was only looked at — the picker opened, no nation
 * joined: its save holds no input — is no "war you were playing": it is replaced, and nothing is said ('none').
 * (A save that cannot be read here counts as played: the note is the safe side.)
 * (lane6, verify 2026-12-30: a war that was played stays where it is, its page keys too, until the first order in this page's
 *  (save.mjs createRecorder `away`): a link that is only opened takes nothing away)
 */
const PLAYED = WAS !== null && playedAt(LS, KEY) !== null;
/** What became of the save at this load: 'none' | 'resume' | 'old' | 'corrupt' | 'failed' (a replay that differed) | 'unavailable'. */
let RESTORE = WAS !== null ? 'none' : FOUND.status;
// (said where the player looks for that war: on the first screen of a war in which no order was given yet)
if (BEFORE && (RESTORE === 'none' || (RESTORE === 'resume' && !ordered(FOUND.save.events)))) RESTORE = 'old';
/** This load was the page's own: it went to the newer War of another tab (followPlayer below). */
let FROM_TAB = false;
/** What the page is told: that, or 'beside' with that war's seed and this one's: another war that is played stands in the save, and the first order in this one deletes it. */
const told = () => { const was = seedOf(SAVER.beside()); return was === null ? { restore: RESTORE } : { restore: 'beside', was, seed: MODE.seed }; };
try {
  const note = LS?.getItem(NOTE_KEY);
  if (note !== null && note !== undefined) { LS.removeItem(NOTE_KEY); if (RESTORE === 'none' && ['old', 'corrupt', 'failed'].includes(note)) RESTORE = note; else if (RESTORE === 'resume' && note === 'tab') FROM_TAB = true; }
  if (FOUND.status === 'resume') {
    const asked = page.searchParams.get('lang');
    if (asked === 'ja' || asked === 'en') LS.setItem('ps-lang', asked);
  } else if (LS) {
    if (PLAYED) GUEST.out(); else if (FOUND.status === 'old' || FOUND.status === 'corrupt') LS.removeItem(KEY);
    freshStorage();
  }
  GUEST.keep();
} catch (e) { log.errors.push(`storage: ${e?.message ?? e}`); }
const atFront = () => globalThis.document?.visibilityState !== 'hidden';
const SAVER = createRecorder({ storage: LS, worldId: SAVE_WORLD, clock: CLOCK, from: FOUND.status === 'resume' ? FOUND.save : null, key: KEY, front: atFront(), away: PLAYED, guest: ONLINE_ROOM ? null : GUEST,
  game: (FOUND.status === 'resume' && FOUND.save.game) || Math.random().toString(36).slice(2, 10) });   // (a save of before the marks gets one)
// (online-match) A room's page (?room=, the War): no save of its own (the room creator's list of orders is the match; a
// reload asks the room for it again), and its clock stands pinned at 0 until the match starts — then the room creator's
// clock runs it (matchplay.mjs). Its storage is a memory copy (onlinestore.mjs): the solo war's save is never touched, and
// its page keys are the match's all along (`guest` above: a War saved in another tab put them away as they were at its load).
const ONLINE = ONLINE_ROOM && WAR ? ONLINE_ROOM : null;
let ONLINE_GATE = null;
if (ONLINE) { SAVER.disable('online'); CLOCK.pin(0); }

/** The data-demo-reset control whose press is being answered (the click handler below), or null (a start-over of the page's own). */
let resetBy = null;
/** Start over: the save and the demo's page storage go, then the page loads a new world (`note`: said at that load). */
function startOver(note = null) {
  // (live-playtest-1215, owner Q-LPT-6 (a), r0ze 2026-12-15 19:34: in a war, a pressed "Play again" / "Start over" plays a NEW
  //  war — a new seed into the address (warmode.mjs newSeed / rematchUrl) once the start-over is confirmed. The bare address
  //  and a challenge link keep their seed (1 by default; with it every war ended the same way); "Same war again" / "New war"
  //  on the result screen set their own seed first (warresult-hud.mjs); a start-over of the page's own (a save that cannot
  //  be replayed) keeps the war's seed.)
  if (WAR && resetBy && !resetBy.dataset?.warNew && !resetBy.dataset?.warSame) {
    try { globalThis.history.replaceState(globalThis.history.state, '', rematchUrl(globalThis.location.href, newSeed(), { defaultMode: DEMO.defaultMode ?? 'war' })); } catch { /* the same war, then */ }
  }
  SAVER.clear();
  try {
    const ls = GUEST.store();
    for (const k of Object.keys(ls ?? {})) if (pageKey(k)) ls.removeItem(k);
    if (note) LS?.setItem(NOTE_KEY, note);
  } catch { /* the reload starts fresh anyway: there is no save */ }
  globalThis.location.reload();
}
globalThis.document?.addEventListener('click', e => {
  const b = e.target?.closest?.('[data-demo-reset]');
  if (!b) return;
  e.preventDefault();
  // ("Play again" on the goal's result screen: data-demo-reset="now", the game is over — nothing to ask)
  resetBy = b;
  if (b.getAttribute('data-demo-reset') === 'now' || globalThis.confirm(b.getAttribute('data-confirm') || 'Start over?')) startOver();
  resetBy = null;
});
// (lane6, verify 2026-12-28) The player is back at a tab whose War was played on in another: it loads itself again, shows that one, and says so once
followPlayer(SAVER, () => { try { LS?.setItem(NOTE_KEY, 'tab'); } catch { /* without a word, then */ } globalThis.location.reload(); });

// ------------------------------------------------------------------ the browser's Ed25519 (Q-WD-8): the page signs with it
// (session.mjs `preflight`'s test, without its text tables in the world bundle: a secure page, and a WebCrypto that
//  really signs and verifies Ed25519. 'ok', 'InsecureContext' or 'NoEd25519')
export async function cryptoCheck(g = globalThis) {
  if (!g.isSecureContext || !g.crypto?.subtle) return 'InsecureContext';
  try {
    const k = await keyFromSeed(new Uint8Array(32).fill(7));
    const msg = new TextEncoder().encode('Wylls demo preflight');
    return (await verify(k.publicKey, msg, await k.sign(msg))) ? 'ok' : 'NoEd25519';
  } catch { return 'NoEd25519'; }
}
const CRYPTO = cryptoCheck();

// ------------------------------------------------------------------ the world (made at the page's first read)
let made = null;
// <world-rules>
function world() {
  made ??= (async () => {
    await initKernel(new URL('wasm/frontier.wasm', import.meta.url).href, realFetch);
    const v = await W.viewer({ keyless: NO_KEYS });
    // (path-map-changes: the world side of the map changes is its own file — build.mjs bundles it as
    //  frontier/demo-mapchanges.js —, fetched beside the kernel; pmc-enable: on every page but ?mapchanges=0)
    const mc = MAP_CHANGES ? await import('./demo-mapchanges.js') : null, mapChanges = mc ? { attach: mc.attachMapChanges } : false;
    // (solo-war-p2: the war's pacts — screens/pactworld.mjs, built as frontier/demo-pacts.js — fetched only in the war)
    if (WAR) WAR_OPT.pacts = (await import('./demo-pacts.js')).attachPacts;
    W.setLiveStorage(true);
    const live = createLive({ viewer: v, stage: 'none', opening: true, water: WATER_ON, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, quota: false, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, turn: DEMO.turnSecs, delay: DEMO.delaySecs, smallStart: true, mapChanges, ...WAR_OPT, landMs: DEMO.landMs, ...ECON_OPT });
    return { v, live };
  })();
  return made;
}
// </world-rules>

const json = (status, body) => ({ status, body });
// what screens/server.mjs answers when the live world does not (the still fixture's files)
function stillHerald(v, path, url) {
  let m;
  if (path === '/h/season') return json(200, W.seasonRecord());
  if ((m = /^\/h\/overview\/(\d+)\/(?:latest|\d+)\.bin$/.exec(path))) return Number(m[1]) < 3 ? { status: 200, bytes: W.overview(Number(m[1])) } : json(404, { code: 'NotFound' });
  if ((m = /^\/h\/roster\/(\d+)\/latest\.bin$/.exec(path))) return Number(m[1]) < 3 ? { status: 200, bytes: W.roster(Number(m[1])) } : json(404, { code: 'NotFound' });
  if ((m = /^\/h\/province\/(-?\d+),(-?\d+)\/(latest|\d+)$/.exec(path))) return json(200, W.provinceEnvelope(Number(m[1]), Number(m[2]), m[3] === 'latest' ? W.BELL : Number(m[3]), 'none'));
  if ((m = /^\/h\/bell\/(\d+)\/region\/(\d+)$/.exec(path))) return json(200, W.bellRegion(Number(m[1]), Number(m[2])));
  if ((m = /^\/h\/me\/(\w+)$/.exec(path))) return json(200, W.meRecord({ ...v, wallet: m[1] }, 'none'));   // (stage 'none': a record without an allowance)
  if (path === '/h/events') {
    let after = 0n;
    try { after = BigInt(url.searchParams.get('after') ?? '0'); } catch { after = 0n; }
    const list = W.events().filter(e => BigInt(e.seq) > after);
    return json(200, { v: 1, events: list, next: list.length ? list[list.length - 1].seq : String(after), full: false });
  }
  return json(404, { code: 'NotFound' });
}
function stillRelay(v, path, method) {
  const quota = { lamportsLeft: '400000000' };   // (no `left`: the demo counts no orders — liveworld.mjs QUOTA)
  if (method === 'GET' && path === '/gw/f/quota') return json(200, { ok: true, ...quota });
  if (method === 'GET' && path === '/gw/f/relay') return json(200, { ok: true, feePayer: v.A.season, blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 1000, programId: W.PROGRAM, quota });
  return json(200, { ok: false, code: 'Unavailable', error: 'not part of this demo' });
}

/** The world made again from the save (or a new one), before any read is answered. A replay that differs starts over. */
let readyP = null;
const ready = () => (readyP ??= CRYPTO.then(c => {
  // (without Ed25519 nothing can be joined or replayed: the save is left as it is and nothing is written)
  NO_KEYS = c !== 'ok';
  if (NO_KEYS) SAVER.disable(c);
  // (written at once: a tab this War is still open in sees that another page has it now, and writes nothing over it)
  else if (FOUND.status === 'resume') SAVER.write();
  return world();
}).then(async x => {
  if (FOUND.status !== 'resume' || NO_KEYS || ONLINE) return x;
  try { AGAIN = await replay(x.live, FOUND.save, CLOCK); } catch (e) {
    log.errors.push(`save: ${e?.message ?? e}`);
    startOver('failed');
    return new Promise(() => {});   // the page is reloading
  }
  return x;
}));
ready().catch(e => log.errors.push(`world: ${e?.message ?? e}`));   // (made at once: the kernel and a replay overlap the page's own load)

/**
 * The demo's own field on the season record: the page says "playable demo", links the live world, says whether the
 * world is saved in this browser (and what became of an old save), and whether this browser can sign (Ed25519).
 */
const withDemo = (body, crypto) => (body && typeof body === 'object' && body.sample ? { ...body, sample: { ...body.sample, demo: { live: DEMO.liveUrl, save: { ...SAVER.state(), ...told() }, crypto, war: WAR } } } : body);

/**
 * (lane6-asleep) A march is sealed, and the page opens the seal in the first seconds of its arrival turn. A tab in the
 * back or a locked phone opened nothing, and the player lost half the army without a fight. So right after a march is
 * sent its material — the page's own march book, in this browser's storage — is left with the demo's world, which opens
 * it at the arrival turn if the page has not (screens/liveworld.mjs keepRoute). An input of the world as every POST:
 * the save replays it. Not in a room: there a march is no sealed order of this page.
 */
const KEEP_PATH = '/gw/f/sample/keep';
const LEFT = new Set();
async function leaveMarches(live) {
  if (ONLINE || live.orders.at(-1)?.name !== 'Depart' || !live.orders.at(-1).ok) return;
  const ls = GUEST.store();
  for (const k of Object.keys(ls ?? {}).filter(k => k.startsWith('ps-fmarch:'))) {
    for (const e of loadBook({ get: x => ls.getItem(x) }, k)) {
      if (['revealed', 'settled', 'failed'].includes(e.state) || e.arriveBell < live.turn() || LEFT.has(e.commit_hex)) continue;
      const body = JSON.stringify(revealMaterial(e));
      const r = await SAVER.post('POST', KEEP_PATH, body, () => live.relay('POST', KEEP_PATH, JSON.parse(body)));
      if (r?.body?.ok) LEFT.add(e.commit_hex);
    }
  }
}

async function route(method, url, bodyText) {
  const r = await serve(method, url, bodyText);
  // (a march that could not be left is still opened by the page itself: said in the log, never the player's error)
  if (method === 'POST' && url.pathname.endsWith('/gw/f/relay') && r?.body?.ok) await leaveMarches((await ready()).live).catch(e => log.errors.push(`keep: ${e?.message ?? e}`));
  return r;
}
async function serve(method, url, bodyText) {
  const path = url.pathname.replace(/^.*\/null(?=\/)/, '');
  if (path === '/coop/config') return { status: 204 };
  if (path.startsWith('/coop/')) return json(404, { code: 'NotFound' });
  const { v, live } = await ready();
  SAVER.tick(live.turn());
  if (!SAVER.state().on || FROM_TAB) globalThis.dispatchEvent?.(new Event('wylls:unsaved'));   // (page-app.mjs: said once, in words)
  if (path.startsWith('/h/')) {
    if (path === '/h/season') SAVER.seen(live);
    const r = live.herald(path, url) ?? stillHerald(v, path, url);
    return path === '/h/season' ? { ...r, body: withDemo(r.body, await CRYPTO) } : r;
  }
  let body = null;
  if (method === 'POST') { try { body = JSON.parse(bodyText || '{}'); } catch { body = null; } }
  // (a POST is an input of the world: saved with its clock reading, the clock held for the whole of it)
  if (method === 'POST') return (await SAVER.post(method, path, bodyText ?? null, () => live.relay(method, path, body))) ?? stillRelay(v, path, method);
  return (await live.relay(method, asked(path), body)) ?? stillRelay(v, path, method);
}
/** What the page asks after: an order it was given a signature for before the reload has another one now (save.mjs replay). */
const asked = path => path.replace(/(\/gw\/f\/tx\/)(\w+)$/, (_, at, s) => at + (AGAIN?.get(s) ?? s));

function toResponse(r) {
  const headers = { 'Cache-Control': 'no-store' };
  if (r.status === 204) return new Response(null, { status: 204, headers });
  if (r.bytes) return new Response(r.bytes, { status: r.status, headers: { ...headers, 'Content-Type': 'application/octet-stream' } });
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

globalThis.fetch = async function demoFetch(input, init = {}) {
  const req = typeof Request === 'function' && input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input?.href ?? input), globalThis.location.href);
  const method = String(init.method ?? req?.method ?? 'GET').toUpperCase();
  const local = url.origin === globalThis.location.origin || url.protocol === 'file:';
  if (local && WORLD.test(url.pathname)) {
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    let text = typeof init.body === 'string' ? init.body : null;
    if (text === null && req && method === 'POST') text = await req.text();
    try {
      // (online-match) in a room every POST goes through the room (matchplay.mjs gate: the creator's list of orders) — it is
      // never applied to this browser's world alone; before the match starts there is nothing to post
      const r = ONLINE && method === 'POST' ? await (ONLINE_GATE ? ONLINE_GATE(url.pathname, text) : json(409, { ok: false, code: 'NotStarted' })) : await route(method, url, text);
      log.requests.push({ method, path: url.pathname, status: r.status });
      return toResponse(r);
    } catch (e) {
      log.errors.push(`${method} ${url.pathname}: ${e?.message ?? e}`);
      return toResponse(json(500, { code: 'DemoWorldError', error: String(e?.message ?? e) }));
    }
  }
  if (!local && url.protocol !== 'data:' && url.protocol !== 'blob:') {
    log.blocked.push(url.href);
    throw new TypeError(`walletless demo: no network (${url.origin})`);
  }
  return realFetch(input, init);
};

// (tests and the curious: what the world answered, what was refused; the world itself for a summary)
// (modules: the page bundle's own module instances, filled by src/page-app.mjs for tests; see there)
// (skip: the world's clock goes forward — the save's own clock, so a reload replays it: tests, and the next-step button on to the next event, nextevent.mjs)
// (sections: the page's own parts of the save that are no world input — the travelers' talk (src/travelhud.mjs); save.mjs)
// (online: a room's page only — the lockstep clock and the POST gate for matchplay.mjs; null on every solo page)
globalThis.__wyllsDemo = Object.freeze({ log, world: () => ready().then(x => x.live), config: DEMO, modules: {}, skip: ms => CLOCK.skip(ms),
  online: ONLINE ? Object.freeze({ room: ONLINE, wall: () => CLOCK.wall(), pin: w => CLOCK.pin(w), unpin: () => CLOCK.unpin(), pinned: () => CLOCK.pinned,
    hold: () => CLOCK.freeze(), thaw: () => CLOCK.thaw(), gate: fn => { if (typeof fn === 'function' && !ONLINE_GATE) ONLINE_GATE = fn; }, json }) : null, save: () => ({ ...SAVER.state(), ...told(), ...(FROM_TAB ? { tab: true } : {}), key: KEY, world: SAVE_WORLD }),
  section: Object.freeze({ get: name => SAVER.section(name), set: (name, value) => SAVER.setSection(name, value) }), war: WAR,
  // (solo-war-p6: the war's seed and where it came from — warmode.mjs —, the build's default mode, and the save's inputs as
  //  saved — every event, a copy — for the result's number, warhash.mjs; nothing is sent anywhere)
  mode: Object.freeze({ ...MODE, defaultMode: DEMO.defaultMode ?? 'war', world: SAVE_WORLD }), inputs: () => structuredClone(SAVER.events) });
