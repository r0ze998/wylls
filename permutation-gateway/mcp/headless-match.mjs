// A HEADLESS WAR MATCH for the Match Port (MCP PR 7A, handoff §6 "mcp/headless-match.mjs"): the very world the page's
// ?war=1 plays and demo/goal-playtest.mjs --war measures — createLive with the war, its pacts and personas, the five win
// paths, buildings on tiles, the small start, the water rules and the path map changes — made in Node with no browser,
// no server, no key (the keyless viewer), the seat joined on the page's own home site, and a Port on it.
//
// goal-playtest.mjs game()'s opening as a function: createLive(…, wall) → live.seen() → +4 s → testPlay.join(nation,
// PAGE_HOMES[nation]) → +6 s (the turn's middle, after its opening resolved: where the scripted players look).
//
// Clocks: 'lockstep' (the local default, handoff D2 ★): the world's wall moves only when the Port commits a turn
// (+turnSecs) — an agent may think as long as it likes; not a parity match. 'realtime': the wall is the real clock
// (`realNow`, injected; Date.now by default — the only real-time read, and it lives here, not in the Port).
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { attachMapChanges } from '../screens/demomapchanges-world.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import { createWarPort } from '../screens/warport.mjs';
import { digest } from '../demo/src/save.mjs';

/** The world's wall when a headless match starts (goal-playtest.mjs's own: any fixed number, the same every match). */
export const WALL0 = 1_000_000;
export const TURN_SECS = 12;

/** The world's options for a war match of `seed` (goal-playtest --war: what the page's ?war=1 boot makes). */
export function warWorldOptions({ seed, wall }) {
  return { keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN_SECS, delay: 3, landMs: 400, wall, goal: true, plots: true, seed, science: true, economy: true, exploration: true, diplomacy: true,
    water: true, smallStart: true, war: true, pacts: attachPacts, mapChanges: { attach: attachMapChanges } };
}

/**
 * A lockstep clock: `now()` the wall, `advance(ms)` (the Port's commit), `set(w)` (a replay). Deterministic.
 */
export function lockstepClock(w0 = WALL0) {
  let w = w0;
  return { kind: 'lockstep', now: () => w, advance(ms) { w += ms; }, set(x) { w = x; } };
}
/**
 * A realtime clock: `real()` runs with `realNow()` (ms) from WALL0. `sleep(ms)` waits (get_match_events waitForTurn).
 * Before the match is joined, `advance` moves it on too (the opening's +4 s / +6 s), as an offset.
 *
 * `now()` is the WORLD's wall: `real()` until a Port takes it over, then the reading the Port last pinned (`pin(w)`: the
 * Port brings the world up to the real clock itself, a turn at a time, so that it sees the match end where it ends), and
 * for good the reading the match ended at (`stop(w)`; `stopped()`): a world that is over does not run on with the real
 * clock (Q-VMCP7B-1, owner r0ze 2026-12-13 22:56). One clock, one world: every Port on it shares the pin and the stop.
 */
export function realtimeClock(realNow = () => Date.now(), w0 = WALL0) {
  const start = realNow();
  let off = 0, pinned = null, over = false;
  const real = () => w0 + off + (realNow() - start);
  return { kind: 'realtime', real, now: () => pinned ?? real(), advance(ms) { off += ms; }, set(x) { off = x - w0 - (realNow() - start); },
    pin(w) { if (!over) pinned = w; }, stop(w) { if (!over) { pinned = w; over = true; } }, stopped: () => over,
    sleep: ms => new Promise(r => setTimeout(r, ms)) };
}

/**
 * createHeadlessMatch({seed, nation, clock, realNow, caps}) → `{live, port, clock, seed, nation, step(ms)}`.
 * `clock`: 'lockstep' (default) | 'realtime' | a clock object (lockstepClock / realtimeClock shape).
 */
export async function createHeadlessMatch({ seed = 1, nation = 0, clock = 'lockstep', realNow, caps = {}, world = 'war-port' } = {}) {
  if (!(Number.isInteger(nation) && nation >= 0 && nation < 6)) throw new Error(`headless-match: nation ${nation} is not 0..5`);
  if (!Number.isInteger(seed)) throw new Error(`headless-match: seed ${seed} is not an integer`);
  const C = typeof clock === 'object' ? clock : clock === 'realtime' ? realtimeClock(realNow) : lockstepClock();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => C.now() }) });
  const log = [];
  const step = ms => { C.advance(ms); live.clock(); };
  log.push({ w: Math.floor(C.now()), k: 'seen' });
  live.seen();
  step(4_000);
  const at = PAGE_HOMES[nation];
  const w = Math.floor(C.now());
  const j = live.testPlay.join(nation, { p: at.p, q: at.q, site: at.site });
  log.push({ w, k: 'join', nation, at: { p: at.p, q: at.q, site: at.site }, r: digest(j) });
  if (!j?.ok) throw new Error(`headless-match: join ${JSON.stringify(j)}`);
  step(6_000);
  const port = createWarPort({ live, seat: nation, clock: C, caps, match: { id: `solo-local-${seed}-${nation}`, mode: 'solo-local', seed, world }, log });
  return { live, port, clock: C, seed, nation, step };
}

/** A fresh world for replayPort (the same options, its wall on a settable lockstep clock). */
export async function replayWorld(seed) {
  const C = lockstepClock();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => C.now() }) });
  return { live, clock: C };
}
