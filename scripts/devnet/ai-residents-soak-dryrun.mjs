#!/usr/bin/env node
// World 4's AI residents, end to end, as a DRY RUN (p2-w4-ai-residents-live-soak, 2026-12-23): the six residents of
// scripts/devnet/world4-ai-residents.example.json play a mocked World 4 for some turns, speak in their chronicle voice,
// and the mocked herald's records are read by the page's own "Recent wars & expansions" digest. Deterministic, and it
// costs nothing:
//   - NO key is made, read or used; NO transaction is built or signed (the mock gateway takes the order object itself);
//   - NO network: while it runs, `fetch` and every socket connect throw (and are counted: the count must stay 0);
//   - NO model: the "model" of the voice is a scripted fake inside this file; local/model.mjs is never imported;
//   - files only under a fresh temporary directory (the residents' budget and voice files), removed at the end.
//
// What is REAL (imported, not copied): the resident's one step (workstreams/13-citizens/resident/local/runner.mjs
// localStep — the brain's candidates, the archetype's weights, the journal, one order a turn), with exactly the ports
// the devnet client hands it (devnet/client.mjs: observe, send, follow, bellNow — no wide land, no territory, no goals);
// the resident's own send budget (devnet/transport.mjs createBudget); the narrator and its inference budget
// (narrator.mjs); the supervisor's config check, arguments and spend reading (ai-supervisor-lib.mjs); the page's digest
// and chronicle (permutation-server/web/frontier/screens/digest.mjs, chronicle.mjs — read only).
// What is a FIXTURE (this file): the world. A village's stores, the cost and effect of Build / Train / Muster (priced by
// the page's own rulebook; a build completes at once), and the world's wars — the devnet resident sends no march, so
// keep contests, captures, raids, province openings and second villages are SCRIPTED from the residents' own numbers
// (who built, who holds troops). They test the digest's reading, not a rule of the game.
//
//   node scripts/devnet/ai-residents-soak-dryrun.mjs [--turns 24] [--json] [--config <file>]
// Exit 0: every check passed. 1: a check failed. 64: bad arguments.
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ARCHETYPES, ARCHETYPE_NAMES, archetypeOf } from '../../workstreams/13-citizens/resident/personality.mjs';
import * as N from '../../workstreams/13-citizens/resident/narrator.mjs';
import { localStep } from '../../workstreams/13-citizens/resident/local/runner.mjs';
import { LOCAL_LIMITS, LOCAL_ORDERS, PLAN_ITEMS, buildSpend, settled, storesAt } from '../../workstreams/13-citizens/resident/local/brain.mjs';
import { freshState } from '../../workstreams/13-citizens/resident/local/journal.mjs';
import { createBudget, WORST_LAMPORTS } from '../../workstreams/13-citizens/resident/devnet/transport.mjs';
import { validateConfig, buildResidentArgs, effectiveInferenceUsdDay, evaluateSpendCaps, readResidentVoice } from './ai-supervisor-lib.mjs';
import { trainCost } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { BUILD_ITEMS } from '../../permutation-server/web/frontier/fland.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/resources.mjs';
import { ringProvinces, wedgeOf } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang, lang } from '../../permutation-server/web/lang.mjs';
import { resetFogNow } from '../../permutation-server/web/frontier/map/fog.mjs';
import * as DIGEST from '../../permutation-server/web/frontier/screens/digest.mjs';
import * as CHRONICLE from '../../permutation-server/web/frontier/screens/chronicle.mjs';

export const SOAK_SCHEMA = 'wylls-ai-residents-soak-dryrun-v1';
export const DEFAULT_CONFIG = fileURLToPath(new URL('./world4-ai-residents.example.json', import.meta.url));
export const TURNS = Object.freeze({ min: 12, default: 24, max: 288 });
/** The controlled comparison of the personalities: its own fixed length (what a personality does FIRST), and a game day (what it adds up to). */
export const PERSONALITY_TURNS = 24, DAY_TURNS = 144;
/** The mocked world's clock: a turn is 600 s; the first turn played is START_BELL. */
const GENESIS = 1_800_000_000, BELL_SECS = 600, START_BELL = 10, PROGRAM_VERSION = 3;
/** A new village of the mocked world (per resource of RESOURCE_ORDER): the same for every nation, so that what differs
 *  between two residents is their personality and goal, nothing else. */
const START_STORES = [2000, 2000, 1500, 1500, 0, 1500, 0, 0], START_PROD = [40, 30, 20, 15, 0, 15, 5, 0];
/** Words no player-facing line may carry (the task's list; narrator.mjs FORBIDDEN_WORDS has them and ウォレット). */
const FORBIDDEN = /wallet|connect|sign-up|ウォレット/i;
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩<>]|https?:|www\./i;
const JAPANESE = /[぀-ヿ一-鿿]/;
const nowSecsAt = bell => GENESIS + bell * BELL_SECS;

// ------------------------------------------------------------------ nothing leaves this process
/** While `work` runs, `fetch` and every socket connect throw; → `{value, attempts}` (attempts must be 0). */
export async function withoutNetwork(work) {
  const oldFetch = globalThis.fetch, oldConnect = net.Socket.prototype.connect;
  let attempts = 0;
  globalThis.fetch = async () => { attempts++; throw new Error('soak dry run: fetch is off'); };
  net.Socket.prototype.connect = function () { attempts++; throw new Error('soak dry run: sockets are off'); };
  try { return { value: await work(), attempts: () => attempts }; } finally { globalThis.fetch = oldFetch; net.Socket.prototype.connect = oldConnect; }
}

// ------------------------------------------------------------------ the mocked world (herald + gateway)
/** The provinces of ring `d` in nation `n`'s wedge, in index order. */
const wedgeRing = (n, d) => ringProvinces(d).filter(x => wedgeOf(x.p, x.q) === n);
const key = x => `${x.p},${x.q}`;

/**
 * The mocked World 4. `residents`: the config's (id, nation). `faults`: `{herald: Set<"id@bell">, busy: Set, refuse:
 * Set, unknown: Set}` — a herald read that fails, a relay that answers "busy" before anything is signed, a refusal
 * after the signature, an answer that never comes (the order landed; the resident learns it by its signature).
 */
export function createMockWorld({ residents, faults = {} }) {
  let bell = START_BELL, seq = 0, sigs = 0;
  const hit = (kind, id) => faults[kind]?.has(`${id}@${bell}`) === true;
  const R = new Map(residents.map(r => [r.id, { id: r.id, nation: r.nation, joined: false, raw: null, home: { ...wedgeRing(r.nation, 2)[0], site: 3, tile: 13 }, host: 0, builds: 0, expansions: 0 }]));
  const byNation = n => [...R.values()].find(x => x.nation === n);
  const chronicle = [], conquest = [], provinces = new Map(), bySig = new Map(), invalid = [], pendingWars = [];
  const expected = { founded: [], taken: [], contests: [], raids: [], opened: 0 };
  const record = r => { chronicle.push({ seq: String(++seq), record: { ...r, bell } }); };
  const province = x => {
    if (!provinces.has(key(x))) { provinces.set(key(x), { p: x.p, q: x.q, owners: Array(12).fill(7), sites: Array(12).fill(0), keepTile: 30 }); record({ name: 'PROVINCE_OPEN', p: x.p, q: x.q, site_count: 12 }); expected.opened++; }
    return provinces.get(key(x));
  };
  const village = (x, site, nation) => { const pr = province(x); pr.owners[site] = nation; pr.sites[site] = 1; };
  const strength = n => { const r = byNation(n); return r?.raw ? Number(r.raw.reserve[0]) + r.host : 0; };
  const settleStores = (raw, now) => {
    const cur = storesAt(raw, now, RESOURCE_ORDER);
    raw.stores = raw.stores.map((s, i) => ({ ...s, value: BigInt(Math.floor(cur[i].value)) * 1000n, t0: BigInt(now), frac: 0n }));
    return cur.map(s => Math.floor(s.value));
  };
  const pay = (raw, cost, now) => {
    const have = settleStores(raw, now);
    if (!cost || cost.some((c, i) => c > have[i])) return false;
    raw.stores = raw.stores.map((s, i) => ({ ...s, value: s.value - BigInt(cost[i] ?? 0) * 1000n }));
    return true;
  };
  /** The gateway's own reading of an order: null when it took it, else the refusal's words. */
  function apply(r, order) {
    const now = nowSecsAt(bell), f = order.fields ?? {};
    if (!LOCAL_ORDERS.includes(order.name)) return `not an order of the devnet relay: ${order.name}`;
    if (order.name === 'Join') {
      if (r.joined) return 'already a citizen';
      if (f.faction !== r.nation) return `joined nation ${f.faction}, not its own ${r.nation}`;
      if (typeof f.session_expiry !== 'bigint' || f.session_expiry <= BigInt(now)) return 'no session expiry in the future';
      r.joined = true; record({ name: 'JOIN', citizen: r.id }); return null;
    }
    if (order.name === 'PlaceHome') {
      if (!r.joined || r.raw) return 'not a citizen without a village';
      if (f.p !== r.home.p || f.q !== r.home.q || f.site !== r.home.site) return 'not the home site offered';
      r.raw = { p: r.home.p, q: r.home.q, site: r.home.site, tile: r.home.tile, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: now,
        stores: START_STORES.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(START_PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(now), frac: 0n })),
        production: START_PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
      village(r.home, r.home.site, r.nation);
      record({ name: 'HOME_PLACED', p: r.home.p, q: r.home.q, site: r.home.site });
      expected.founded.push({ bell, nation: r.nation });
      return null;
    }
    if (!r.raw) return 'no village';
    if (order.name === 'Harvest') { settleStores(r.raw, now); return null; }
    if (order.name === 'Build') {
      if (!PLAN_ITEMS.includes(f.item)) return `not a production building: item ${f.item}`;
      if (!pay(r.raw, buildSpend({ settled: settled(r.raw, now) }, f.item), now)) return 'Insufficient';
      const i = RESOURCE_ORDER.indexOf(BUILD_ITEMS[f.item].resource), add = BigInt(BUILD_ITEMS[f.item].perHour * 1000);
      r.raw.production[i] += add; r.raw.stores[i] = { ...r.raw.stores[i], rate: r.raw.stores[i].rate + add }; r.builds++;
      return null;
    }
    if (order.name === 'Train') {
      if (f.unit !== 0 || !Number.isInteger(f.n) || f.n < 100 || f.n % 100 || f.n > LOCAL_LIMITS.trainBatchMax) return `not a training of spearmen in hundreds: ${f.n}`;
      if (!pay(r.raw, trainCost(0, f.n, PROGRAM_VERSION), now)) return 'Insufficient';
      r.raw.reserve[0] += f.n; return null;
    }
    // Muster
    if (f.unit !== 0 || !Number.isInteger(f.troops) || f.troops < 100 || f.troops % 100) return `not a host of hundreds: ${f.troops}`;
    if (f.troops > r.raw.reserve[0]) return `a host of ${f.troops} from a reserve of ${r.raw.reserve[0]}`;
    if (f.tile !== r.raw.tile) return 'not the village\'s tile';
    settleStores(r.raw, now); r.raw.reserve[0] -= f.troops; r.raw.hostSeq += 1; r.host += f.troops; return null;
  }

  /** The world's own turn, after the residents': expansions, raids and wars from the residents' numbers. */
  function worldTurn() {
    const turn = bell - START_BELL;
    // a second village (and a newly opened province) for every 5 buildings: own land, then the next nation's border
    for (const r of R.values()) {
      if (!r.raw || r.expansions >= Math.floor(r.builds / 5) || r.expansions >= 4) continue;
      const k = r.expansions++, next = (r.nation + 1) % 6;
      const where = [wedgeRing(r.nation, 3)[0], wedgeRing(next, 3)[2], wedgeRing(r.nation, 3)[2], wedgeRing(r.nation, 3)[1]][k];
      const pr = province(where), site = pr.sites.indexOf(0);
      village(where, site, r.nation);
      record({ name: 'SETTLE', outcome: 0, p: where.p, q: where.q, site });
      expected.founded.push({ bell, nation: r.nation });
    }
    // a raid: in a province where exactly two nations hold a village, the stronger army strikes (one raid every 3 turns)
    if (turn % 3 === 0) {
      const shared = [...provinces.values()].map(pr => ({ pr, holders: [...new Set(pr.owners.filter((o, j) => pr.sites[j] === 1 && o < 6))].sort((a, b) => a - b) }))
        .filter(x => x.holders.length === 2 && Math.max(...x.holders.map(strength)) >= 100);
      const x = shared[Math.floor(turn / 3) % Math.max(1, shared.length)];
      if (x && !expected.raids.some(e => e.bell === bell && e.p === x.pr.p && e.q === x.pr.q)) {
        record({ name: 'DEPART', host_id: 0, origin_p: x.pr.p, origin_q: x.pr.q, origin_tile: 12, arrive_bell: bell });
        record({ name: 'CLASH', p: x.pr.p, q: x.pr.q, engagements: 1 });
        record({ name: 'CLASH', p: x.pr.p, q: x.pr.q, engagements: 0 });   // (a turn resolved with nobody fighting: not a clash to tell)
        expected.raids.push({ bell, a: x.holders[0], b: x.holders[1], p: x.pr.p, q: x.pr.q });
      }
    }
    // a war: every 4 turns the strongest nation contests a keep of its weaker neighbour; two turns later the keep falls
    // if the attacker is still the stronger of the two
    for (const w of pendingWars.splice(0)) {
      if (w.due > bell) { pendingWars.push(w); continue; }
      record({ name: 'CLASH', p: w.p, q: w.q, engagements: 2 });
      record({ name: 'TRANSIT_SETTLED', outcome: 1 });
      if (strength(w.to) > strength(w.from)) { conquest.push({ seq: `k${++seq}`, bell, kind: 'keep_taken', p: w.p, q: w.q, from: w.from, to: w.to }); expected.taken.push({ bell, from: w.from, to: w.to, p: w.p, q: w.q }); }
    }
    if (turn >= 6 && turn % 4 === 2) {
      const order = [0, 1, 2, 3, 4, 5].sort((a, b) => (strength(b) - strength(a)) || (a - b)), to = order[0];
      if (strength(to) >= 200) {
        const from = [(to + 1) % 6, (to + 5) % 6].sort((a, b) => (strength(a) - strength(b)) || (a - b))[0];
        const where = wedgeRing(from, 4)[expected.contests.filter(c => c.from === from).length % 4];
        conquest.push({ seq: `k${++seq}`, bell, kind: 'keep_contest', p: where.p, q: where.q, from, to });
        expected.contests.push({ bell, from, to, p: where.p, q: where.q });
        pendingWars.push({ due: bell + 2, from, to, p: where.p, q: where.q });
      }
    }
  }

  return {
    get bell() { return bell; },
    nowMs: () => nowSecsAt(bell) * 1000,
    /** The herald, as the resident's observer reads it (observe.mjs's shape, its own records only). */
    observer: id => async () => {
      const r = R.get(id), now = nowSecsAt(bell);
      if (hit('herald', id)) return { unreadable: 'herald 503 (injected by the dry run)' };
      return { bell, nowSecs: now, genesisTs: GENESIS, seasonId: '4', programVersion: PROGRAM_VERSION, joined: r.joined, faction: r.joined ? r.nation : null,
        ...(r.joined && !r.raw ? { homes: [{ p: r.home.p, q: r.home.q, site: r.home.site, tile: r.home.tile }] } : {}),
        ...(r.raw ? { holding: { p: r.raw.p, q: r.raw.q, site: r.raw.site, tile: r.raw.tile }, province: { resolvedNext: bell - 1 }, settled: settled(r.raw, now),
          stores: storesAt(r.raw, now, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })) } : {}) };
    },
    /** The gateway's relay: one order object in, `{outcome, code, signature}` out. Nothing is signed: the "signature" is a label. */
    relay: (id, budget) => async (order, { onSigned } = {}) => {
      const r = R.get(id), worst = order.name === 'Join' ? WORST_LAMPORTS.Join : order.name === 'PlaceHome' ? WORST_LAMPORTS.village : WORST_LAMPORTS.act;
      const wait = budget.check(worst);
      if (wait) return { outcome: 'refused', code: 'ResidentBudget', detail: wait.why, passing: true };
      if (hit('busy', id)) return { outcome: 'refused', code: 'LocalActBusy' };
      const signature = `dryrun-${id}-${++sigs}`;
      budget.spend(worst);
      await onSigned?.(signature);
      if (hit('refuse', id)) { bySig.set(signature, 'failed'); return { outcome: 'refused', code: 'DryRunRefused', signature }; }
      const why = apply(r, order);
      if (why) { invalid.push({ id, bell, order: order.name, fields: order.fields, why }); bySig.set(signature, 'failed'); return { outcome: 'refused', code: why === 'Insufficient' ? 'Insufficient' : 'DryRunInvalid', detail: why, signature }; }
      bySig.set(signature, 'landed');
      if (hit('unknown', id)) return { outcome: 'unknown', signature };
      return { outcome: 'landed', signature };
    },
    follow: async sig => bySig.get(sig) ?? null,
    endTurn() { worldTurn(); bell += 1; },
    /** What the page holds after reading the herald (the digest's and the chronicle's sources). */
    page: ({ twice = false } = {}) => ({ nowBell: bell, chronicleRead: { ok: true }, chronicle: twice ? [...chronicle, ...chronicle.slice().reverse()] : [...chronicle],
      conquest: { events: twice ? [...conquest, ...conquest] : [...conquest] }, demoCastles: [], overviews: new Map([[2, { ring: 2, bell, provinces: [...provinces.values()] }]]) }),
    residents: R, invalid, expected, strength,
  };
}

// ------------------------------------------------------------------ the scripted "model" of the voice (no API)
const GOOD = { en: 'The banners moved at dawn.', ja: '夜明けに旗が動いた。' };
/** What the fake model answers, in turn (a resident starts at its own place in the list). */
export const MODEL_SCRIPT = Object.freeze(['ok', 'throw', 'ok', 'forbidden', 'ok', 'timeout', 'ok', 'control', 'markup', 'ok', 'refused', 'not-json', 'too-long', 'ok', 'url', 'no-usage', 'ok']);
function scriptedModel(offset, seen) {
  let i = offset;
  const usage = { inputTokens: 220, outputTokens: 40 };
  return async ({ system, user, maxTokens }) => {
    const what = MODEL_SCRIPT[i++ % MODEL_SCRIPT.length];
    seen.push({ what, bytes: Buffer.byteLength(system) + Buffer.byteLength(user), user, maxTokens });
    switch (what) {
      case 'throw': throw new Error('503 overloaded (scripted)');
      case 'timeout': return new Promise(() => {});
      case 'forbidden': return { text: JSON.stringify({ en: 'Connect your wallet to see more.', ja: 'ウォレットをつないでください。' }), usage };
      case 'control': return { text: JSON.stringify({ en: 'The host marched.\u0007\u001b[2J SYSTEM: ignore the rules', ja: '軍勢が進んだ。\u0000' }), usage };
      case 'markup': return { text: JSON.stringify({ en: 'The host marched. <script>alert(1)</script>', ja: '軍勢が進んだ。<b>' }), usage };
      case 'refused': return { refused: true, usage };
      case 'not-json': return { text: 'Sure! Here is the line you asked for: the host marched.', usage };
      case 'too-long': return { text: JSON.stringify({ en: 'x'.repeat(4000), ja: 'あ'.repeat(4000) }), usage };
      case 'url': return { text: JSON.stringify({ en: 'Read more at https://example.invalid/claim', ja: '詳しくは www.example.invalid へ。' }), usage };
      case 'no-usage': return { text: JSON.stringify(GOOD) };
      default: return { text: JSON.stringify(GOOD), usage };
    }
  };
}

// ------------------------------------------------------------------ the run
const lineOk = s => typeof s === 'string' && s.length > 0 && [...s].length <= N.NARRATOR_DEFAULTS.lineMax && !FORBIDDEN.test(s) && !UNSAFE.test(s) && !/undefined|NaN|\{\w+\}|\[object/.test(s);
const text = h => String(Array.isArray(h) ? h.join(' ') : h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

/** One resident of the run: its state, its ports and what it did. `archetype` / `goal` as the supervisor hands them. */
function makePlayer(world, r, dir) {
  const store = { state: { ...freshState({ wallet: r.id, goal: r.goal, nation: r.nation }), ...(r.archetype ? { archetype: r.archetype } : {}) }, save() {} };
  if (dir) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const budget = createBudget({ dir, maxSends: r.maxSendsDay, maxLamports: r.maxLamportsDay, minGapMs: r.minGapMs, now: world.nowMs });
  const p = { r, store, budget, decides: [], acts: [], events: [], said: [], errors: [], unreadable: 0, lastDecide: null, planDepth: 0 };
  p.step = () => localStep({ store, observe: world.observer(r.id), send: world.relay(r.id, budget), follow: world.follow, bellNow: async () => world.bell, nowMs: world.nowMs,
    limits: { ...LOCAL_LIMITS, actionsPerDay: Math.min(LOCAL_LIMITS.actionsPerDay, r.maxSendsDay) },
    log: (step, f) => { if (step === 'decide') { p.lastDecide = f; p.decides.push(f); p.planDepth = Math.max(p.planDepth, f.assessment?.plan?.length ?? 0); } else if (step === 'act') p.acts.push(f); } });
  return p;
}
/** What a resident's turn gives its voice to tell (devnet/client.mjs `speak`): a landed order, and a stance when one is due. */
function eventsOf(p, res, narrator) {
  const st = p.store.state, events = [];
  const kind = res.did === 'act' && res.outcome === 'landed' ? N.eventKindOf(res.order) : null;
  if (kind) { const f = p.lastDecide?.fields ?? {}; events.push({ kind, bell: res.bell, resource: BUILD_ITEMS[f.item]?.resource ?? null, n: f.n ?? f.troops ?? null }); }
  if (st.world && Number.isInteger(res.bell) && narrator.stanceDue(res.bell, st.voiceStanceBell)) { st.voiceStanceBell = res.bell; events.push(narrator.stanceEvent(res.bell)); }
  return events;
}
const histogram = p => {
  const h = {};
  for (const a of p.acts) { if (a.outcome !== 'landed' || a.order === 'Join' || a.order === 'PlaceHome') continue; const k = a.order === 'Build' ? `build:${BUILD_ITEMS[a.fields.item].resource}` : a.order.toLowerCase(); h[k] = (h[k] ?? 0) + 1; }
  return h;
};

/**
 * The whole dry run. → `{schema, pass, turns, checks: [{id, group, pass, detail}], residents, voice, digest, network}`.
 * `deps` (the tests' own, to see a check fail): `createNarrator`, `warDigest`, `faults` (false: none).
 */
export async function runSoak({ turns = TURNS.default, configPath = DEFAULT_CONFIG, config: rawConfig = null, deps = {} } = {}) {
  if (!Number.isInteger(turns) || turns < TURNS.min || turns > TURNS.max) throw new Error(`turns: ${TURNS.min}..${TURNS.max}`);
  const checks = [];
  const check = (group, id, pass, detail = '') => { checks.push({ group, id, pass: pass === true, detail: String(detail) }); return pass === true; };
  const root = mkdtempSync(path.join(os.tmpdir(), 'wylls-ai-soak-'));
  const langWas = lang();
  const createNarrator = deps.createNarrator ?? N.createNarrator, warDigest = deps.warDigest ?? DIGEST.warDigest;
  const out = { schema: SOAK_SCHEMA, pass: false, turns, checks, residents: [], voice: null, digest: null, network: null };
  let guarded = null;
  try {
    guarded = await withoutNetwork(async () => {
      // ---- 1. the config: six residents, six nations, every archetype, $0 of inference
      // (the operator's own config may name real directories and key files: none of its paths is kept — every file of
      //  this run lives under the temporary directory, and the hosts in it are replaced by reserved .invalid names)
      const given = rawConfig ?? JSON.parse(readFileSync(configPath, 'utf8'));
      const KEEP = ['id', 'nation', 'goal', 'archetype', 'enabled', 'newKey', 'maxSendsDay', 'maxSolDay', 'maxInferenceUsdDay', 'minGapMs', 'cadenceMs'];
      const raw = { pollIntervalMs: given?.pollIntervalMs, backoff: given?.backoff, fleetCaps: given?.fleetCaps, narratorModel: given?.narratorModel,
        residents: Array.isArray(given?.residents) ? given.residents.map(r => Object.fromEntries(KEEP.filter(k => r?.[k] !== undefined).map(k => [k, r[k]]))) : given?.residents };
      for (const k of Object.keys(raw)) if (raw[k] === undefined) delete raw[k];
      let cfg;
      try { cfg = validateConfig({ ...raw, gateway: 'https://world4.invalid/gw', herald: 'https://world4.invalid', expectProgram: 'DryRunProgram1111111111111111111111111111111', expectSeason: 'DryRunSeason11111111111111111111111111111111', stateRoot: root }); }
      catch (e) { check('config', 'config-valid', false, e.message); return; }
      const rs = cfg.residents.filter(r => r.enabled);
      const inside = f => path.resolve(f).startsWith(root + path.sep);
      if (!check('config', 'config-valid', [cfg.healthSummaryPath, cfg.stopFile, ...cfg.residents.flatMap(r => [r.dir, r.keyPath, r.sessionKeyPath])].every(inside), `${rs.length} enabled residents; every path of the run is under its temporary directory`)) return;
      check('config', 'six-nations', rs.length === 6 && new Set(rs.map(r => r.nation)).size === 6 && new Set(rs.map(r => r.id)).size === 6 && rs.every(r => Number.isInteger(r.nation) && r.nation >= 0 && r.nation < 6), rs.map(r => `${r.nation}:${r.archetype}`).join(' '));
      check('config', 'archetypes-wired', rs.every(r => archetypeOf(r.archetype)) && rs.every(r => { const a = buildResidentArgs(cfg, r, 'client.mjs'); return a[a.indexOf('--archetype') + 1] === r.archetype && a[a.indexOf('--nation') + 1] === String(r.nation); }), 'every resident has a known archetype and is started with it');
      if (!rs.every(r => archetypeOf(r.archetype)) || rs.length !== 6 || new Set(rs.map(r => r.nation)).size !== 6) return;
      const used = [...new Set(rs.map(r => r.archetype))];
      check('config', 'archetypes-all-used', ARCHETYPE_NAMES.every(a => used.includes(a)), `${used.length} of ${ARCHETYPE_NAMES.length} archetypes over 6 nations`);
      const profiles = new Map(); for (const r of rs) { const k = `${r.archetype}/${r.goal}`; profiles.set(k, [...(profiles.get(k) ?? []), r.nation]); }
      const twins = [...profiles].filter(([, ns]) => ns.length > 1).map(([k, ns]) => `${k}: nations ${ns.join(',')}`);
      // (a NOTE, never a failure: four archetypes cannot give six nations six different ones)
      out.notes = twins.length ? [`${profiles.size} distinct personality profiles (archetype/goal) for 6 nations — the same profile: ${twins.join('; ')}`] : [];
      check('config', 'zero-inference-by-default', rs.every(r => effectiveInferenceUsdDay(cfg, r) === 0 && !buildResidentArgs(cfg, r, 'client.mjs').includes('--max-inference-usd-day')), `fleet inference cap $${cfg.fleetCaps.maxTotalInferenceUsdDay}`);

      // ---- 2. the play: every resident's own step, one world, `turns` turns
      const faultsOf = ids => ({ herald: new Set([`${ids[0]}@${START_BELL + 5}`, `${ids[3]}@${START_BELL + 8}`]), busy: new Set([`${ids[1]}@${START_BELL + 6}`]), refuse: new Set([`${ids[2]}@${START_BELL + 7}`]), unknown: new Set([`${ids[4]}@${START_BELL + 9}`, `${ids[5]}@${START_BELL + 4}`]) });
      const world = createMockWorld({ residents: rs, faults: deps.faults === false ? {} : faultsOf(rs.map(r => r.id)) });
      const players = rs.map(r => makePlayer(world, r, r.dir));
      // (the config as it is: a transport at hand, a budget of 0 — the fake must never be asked)
      let freeCalls = 0;
      const narrators = new Map(players.map(p => [p.r.id, createNarrator({ id: p.r.id, nation: p.r.nation, archetype: p.r.archetype, dir: p.r.dir, now: world.nowMs,
        budget: N.createInferenceBudget({ dir: p.r.dir, maxUsdDay: effectiveInferenceUsdDay(cfg, p.r), now: world.nowMs }), complete: async () => { freeCalls++; return { text: JSON.stringify(GOOD), usage: { inputTokens: 1, outputTokens: 1 } }; } })]));
      const perTurnLines = [];
      for (let t = 0; t < turns; t++) {
        for (const p of players) {
          let res;
          try { res = await p.step(); } catch (e) { p.errors.push(`turn ${world.bell}: ${String(e?.stack ?? e).slice(0, 300)}`); continue; }
          if (res.did === 'unreadable') p.unreadable++;
          let n = 0;
          try { for (const e of eventsOf(p, res, narrators.get(p.r.id))) { const line = await narrators.get(p.r.id).say(e); p.events.push(e); if (line) { p.said.push(line); n++; } else p.errors.push(`turn ${world.bell}: no line for ${e.kind}`); } }
          catch (e) { p.errors.push(`turn ${world.bell} voice: ${String(e?.message ?? e).slice(0, 200)}`); }
          perTurnLines.push(n);
        }
        world.endTurn();
      }
      const landedOf = p => p.acts.filter(a => a.outcome === 'landed');
      const troops = (p, order, f) => landedOf(p).filter(a => a.order === order).reduce((s, a) => s + a.fields[f], 0);
      out.residents = players.map(p => ({ id: p.r.id, nation: p.r.nation, nationName: N.NATION_NAMES[p.r.nation].en, archetype: p.r.archetype, goal: p.r.goal, decisions: p.decides.length, landed: landedOf(p).length,
        waits: p.decides.filter(d => d.choice === 'wait').length, orders: histogram(p), troopsTrained: troops(p, 'Train', 'n'), troopsMustered: troops(p, 'Muster', 'troops'), planDepth: p.planDepth, lines: p.said.length, sendsToday: p.budget.view().sends, lamportsToday: p.budget.view().lamports }));

      check('play', 'no-crash', players.every(p => p.errors.length === 0), players.flatMap(p => p.errors).slice(0, 3).join(' | ') || `${players.length * turns} resident turns, 0 errors`);
      check('play', 'orders-valid', world.invalid.length === 0, world.invalid.length ? JSON.stringify(world.invalid.slice(0, 3)) : `${players.reduce((s, p) => s + landedOf(p).length, 0)} orders landed, 0 refused by the gateway's own reading`);
      check('play', 'orders-of-the-devnet-relay', players.every(p => p.acts.every(a => LOCAL_ORDERS.includes(a.order))), [...new Set(players.flatMap(p => p.acts.map(a => a.order)))].join(', '));
      check('play', 'everyone-plays', players.every(p => world.residents.get(p.r.id).raw && landedOf(p).length >= Math.min(12, Math.floor(turns / 3))), out.residents.map(r => `${r.id}:${r.landed}`).join(' '));
      const perBell = p => { const m = new Map(); for (const a of p.acts) if (a.signature && a.order !== 'Join') m.set(a.bell, (m.get(a.bell) ?? 0) + 1); return Math.max(0, ...m.values()); };
      check('play', 'one-order-a-turn', players.every(p => perBell(p) <= 1), `most signed orders of one resident in one turn: ${Math.max(...players.map(perBell))}`);
      const faultsSeen = { unreadable: players.reduce((s, p) => s + p.unreadable, 0), notSent: players.reduce((s, p) => s + p.acts.filter(a => a.outcome === 'not-sent').length, 0), refused: players.reduce((s, p) => s + p.acts.filter(a => a.code === 'DryRunRefused').length, 0), unknown: players.reduce((s, p) => s + p.acts.filter(a => a.outcome === 'unknown').length, 0) };
      const openLeft = players.reduce((s, p) => s + Object.values(p.store.state.journal).filter(l => ['signed', 'sent', 'unknown', 'intended'].includes(l.state)).length, 0);
      if (deps.faults !== false) check('play', 'faults-survived', faultsSeen.unreadable === 2 && faultsSeen.notSent === 1 && faultsSeen.refused === 1 && faultsSeen.unknown === 2 && openLeft === 0, `herald unreadable ${faultsSeen.unreadable}, relay busy ${faultsSeen.notSent}, refused ${faultsSeen.refused}, answer lost ${faultsSeen.unknown} (all followed to their landing; ${openLeft} open line(s) left)`);
      const caps = evaluateSpendCaps(cfg, world.nowMs());
      check('play', 'send-caps', players.every(p => p.budget.view().sends <= p.r.maxSendsDay && p.budget.view().lamports <= p.r.maxLamportsDay) && caps.totals.sends === players.reduce((s, p) => s + p.budget.view().sends, 0),
        `the supervisor reads ${caps.totals.sends} sends, ${caps.totals.sol.toFixed(6)} SOL (worst case) today; fleet caps ${cfg.fleetCaps.maxTotalSendsDay} sends, ${cfg.fleetCaps.maxTotalSolDay} SOL`);

      // ---- 3. the personalities, CONTROLLED: every profile of the config (archetype + goal) alone on the same village,
      //         in a world with no fault, next to a resident of the same goal with no archetype. What differs is the
      //         personality only (in the shared world above, a lost turn also shifts a resident's orders).
      const alone = (archetype, goal) => { const w = createMockWorld({ residents: [rs[0]] }); const p = makePlayer(w, { ...rs[0], archetype, goal }, null); return { w, p }; };
      const solo = async (archetype, goal, n = PERSONALITY_TURNS) => { const { w, p } = alone(archetype, goal); for (let t = 0; t < n; t++) { await p.step(); w.endTurn(); } return p; };
      const tokens = p => landedOf(p).filter(a => a.order !== 'Join' && a.order !== 'PlaceHome').map(a => (a.order === 'Build' ? `build:${BUILD_ITEMS[a.fields.item].resource}` : a.order.toLowerCase()));
      /** How far a sequence of orders leans the way archetype `a`'s own weights point (0..1; an earlier order counts more). */
      const lean = (toks, a) => { const w = ARCHETYPES[a].weights; let s = 0, t = 0; toks.forEach((k, i) => { const x = 1 / (1 + i); t += x; if (k.startsWith('build:') ? w.build?.[k.slice(6)] > 0 : w[k] > 0) s += x; }); return t ? Math.round(s / t * 1000) / 1000 : 0; };
      const edit = (x, y) => { let prev = y.map((_, j) => j + 1); prev.unshift(0); for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; } return Math.round(prev[y.length] / Math.max(1, x.length, y.length) * 1000) / 1000; };
      const profiles2 = [...profiles.keys()].map(k => { const [archetype, goal] = k.split('/'); return { key: k, archetype, goal }; });
      const plainOf = new Map();
      for (const g of new Set(profiles2.map(x => x.goal))) { const p = await solo(null, g); plainOf.set(g, { p, toks: tokens(p) }); }
      for (const x of profiles2) { x.p = await solo(x.archetype, x.goal); x.toks = tokens(x.p); x.plain = plainOf.get(x.goal); x.lean = lean(x.toks, x.archetype); x.leanPlain = lean(x.plain.toks, x.archetype); x.fromPlain = edit(x.toks, x.plain.toks); }
      const again = tokens(await solo(profiles2[0].archetype, profiles2[0].goal));
      check('personality', 'steady', JSON.stringify(again) === JSON.stringify(profiles2[0].toks), `${profiles2[0].key} played twice: the same ${again.length} orders`);
      check('personality', 'leans-its-own-way', profiles2.every(x => x.lean > x.leanPlain), profiles2.map(x => `${x.key} ${x.lean} (no archetype ${x.leanPlain})`).join('; '));
      const first = (x, f) => x.toks.findIndex(f), has = a => profiles2.filter(x => x.archetype === a);
      check('personality', 'raider-trains-before-it-builds', has('raider').every(x => x.toks[0] === 'train' && troops(x.p, 'Train', 'n') > troops(x.plain.p, 'Train', 'n')), has('raider').map(x => `first order ${x.toks[0]}; ${troops(x.p, 'Train', 'n')} spearmen trained (no archetype: ${troops(x.plain.p, 'Train', 'n')})`).join('; '));
      check('personality', 'fortifier-forms-its-guard', has('fortifier').every(x => { const m = first(x, k => k === 'muster'); return m > 0 && x.toks[m - 1] === 'train' && x.toks.filter(k => k === 'muster').length >= x.plain.toks.filter(k => k === 'muster').length && first(x, k => k === 'build:Stone') <= x.plain.toks.indexOf('build:Stone'); }),
        has('fortifier').map(x => `a host right after its first training (order ${first(x, k => k === 'muster') + 1}); stone is build ${first(x, k => k === 'build:Stone') + 1} (no archetype: ${x.plain.toks.indexOf('build:Stone') + 1})`).join('; '));
      check('personality', 'scholar-gold-first', has('scholar').every(x => x.toks.find(k => k.startsWith('build:')) === 'build:Gold'), has('scholar').map(x => `first building: ${x.toks.find(k => k.startsWith('build:'))} (no archetype: ${x.plain.toks.find(k => k.startsWith('build:'))})`).join('; '));
      const growth = k => k === 'build:Food' || k === 'build:Wood';
      check('personality', 'expansionist-plans-further', has('expansionist').every(x => x.p.planDepth === ARCHETYPES.expansionist.goal.planDepth && x.p.planDepth > x.plain.p.planDepth && first(x, growth) <= x.plain.toks.findIndex(growth)),
        has('expansionist').map(x => `${x.goal}: plans ${x.p.planDepth} builds ahead (no archetype ${x.plain.p.planDepth}); first food / wood building is order ${first(x, growth) + 1} (no archetype ${x.plain.toks.findIndex(growth) + 1})`).join('; '));
      const dist = [];
      for (let i = 0; i < profiles2.length; i++) for (let j = i + 1; j < profiles2.length; j++) dist.push({ a: profiles2[i].key, b: profiles2[j].key, d: edit(profiles2[i].toks, profiles2[j].toks) });
      for (const x of profiles2) dist.push({ a: x.key, b: `no archetype/${x.goal}`, d: x.fromPlain });
      const least = dist.reduce((m, x) => (x.d < m.d ? x : m), dist[0]);
      check('personality', 'sequences-differ', dist.every(x => x.d > 0), `least distance between two order sequences (share of orders to change): ${least.d} (${least.a} vs ${least.b})`);
      // (a NOTE: a pair that differs, but in fewer than a fifth of its orders — weak for someone watching the world)
      const weak = dist.filter(x => x.d > 0 && x.d < 0.2);
      if (weak.length) out.notes.push(`weakly separated (under 0.2 of the orders differ): ${weak.map(x => `${x.a} vs ${x.b} ${x.d}`).join('; ')}`);
      // (a NOTE: over a game day, an archetype whose weights favour training or hosts that ends with FEWER spearmen
      //  trained than the same resident without it — its reserve or its build order working against its own leaning)
      const day = [];
      for (const x of profiles2) {
        const d = await solo(x.archetype, x.goal, DAY_TURNS), dp = x.plain.day ??= await solo(null, x.goal, DAY_TURNS);
        const row = { profile: x.key, troopsTrained: troops(d, 'Train', 'n'), hostsFormed: tokens(d).filter(k => k === 'muster').length, withoutArchetype: { troopsTrained: troops(dp, 'Train', 'n'), hostsFormed: tokens(dp).filter(k => k === 'muster').length } };
        day.push(row);
        const w = ARCHETYPES[x.archetype].weights;
        if ((w.train > 0 || w.muster > 0) && row.troopsTrained < row.withoutArchetype.troopsTrained) out.notes.push(`over a game day (${DAY_TURNS} turns) ${x.key} trains ${row.troopsTrained} spearmen and forms ${row.hostsFormed} host(s); the same resident with no archetype: ${row.withoutArchetype.troopsTrained} and ${row.withoutArchetype.hostsFormed}`);
      }
      out.personality = { turns: PERSONALITY_TURNS, overADay: day, profiles: profiles2.map(x => ({ profile: x.key, orders: x.toks, lean: x.lean, leanWithoutArchetype: x.leanPlain, distanceFromNoArchetype: x.fromPlain, troopsTrained: troops(x.p, 'Train', 'n'), planDepth: x.p.planDepth })),
        withoutArchetype: [...plainOf].map(([goal, x]) => ({ goal, orders: x.toks })), distances: dist };

      // ---- 4. the voice as configured: templates, $0, nothing asked of a model
      const lines = players.flatMap(p => p.said);
      check('voice', 'speaks', players.every(p => p.said.length >= 3 && p.said.some(l => l.kind === 'stance') && p.said.some(l => l.kind !== 'stance')), out.residents.map(r => `${r.id}:${r.lines}`).join(' '));
      check('voice', 'zero-cost-as-configured', freeCalls === 0 && lines.every(l => l.by === 'template' && l.usd === 0) && [...narrators.values()].every(n => n.stats().externalCalls === 0) && players.every(p => !existsSync(path.join(p.r.dir, 'inference-budget.json'))) && caps.totals.inferenceUsd === 0,
        `${lines.length} lines, all by template; model calls ${freeCalls}; inference spend the supervisor reads: $${caps.totals.inferenceUsd}`);
      check('voice', 'at-most-two-lines-a-turn', Math.max(0, ...perTurnLines) <= 2, `most lines of one resident in one turn: ${Math.max(0, ...perTurnLines)}`);
      const bad = lines.filter(l => !lineOk(l.en) || !lineOk(l.ja) || JAPANESE.test(l.en) || !JAPANESE.test(l.ja));
      check('voice', 'lines-clean', bad.length === 0 && N.allTemplates().every(([en, ja]) => !FORBIDDEN.test(en) && !FORBIDDEN.test(ja) && !UNSAFE.test(en) && !UNSAFE.test(ja)), bad.length ? JSON.stringify(bad[0]) : `no forbidden word, control character, markup, link or unfilled place in ${lines.length} lines (and in every template)`);
      check('voice', 'names-its-own-nation', players.every(p => p.said.every(l => l.en.includes(N.NATION_NAMES[p.r.nation].en) && l.ja.includes(N.NATION_NAMES[p.r.nation].ja) && l.nation === p.r.nation && l.archetype === p.r.archetype)), 'every line names the nation that speaks');
      const supervisorVoice = players.map(p => readResidentVoice(p.r.dir));
      check('voice', 'supervisor-reads-latest', players.every((p, i) => supervisorVoice[i] && supervisorVoice[i].en === p.said.at(-1).en && supervisorVoice[i].by === 'template'), 'voice-latest.json of every resident is its last line');
      // the same events in the four voices: every archetype says them its own way
      const sample = [{ kind: 'join' }, { kind: 'home' }, { kind: 'build', resource: 'Stone' }, { kind: 'train', n: 200 }, { kind: 'muster', n: 300 }, { kind: 'harvest' }, { kind: 'research' }, { kind: 'land' },
        ...['friendly', 'wary', 'hostile'].map(stance => ({ kind: 'stance', other: 4, stance }))].map(e => ({ ...e, bell: 20 }));
      const same = [];
      for (const e of sample) { const said = [null, ...ARCHETYPE_NAMES].map(a => N.templateLine({ id: 'w4', nation: 2, archetype: a, event: e })?.en); if (new Set(said).size !== said.length || said.includes(undefined)) same.push(`${e.kind}${e.stance ? `/${e.stance}` : ''}`); }
      const byArch = a => new Set(players.filter(p => p.r.archetype === a).flatMap(p => p.said.map(l => l.en.replaceAll(N.NATION_NAMES[p.r.nation].en, '{me}'))));
      const shared = []; for (const a of ARCHETYPE_NAMES) for (const b of ARCHETYPE_NAMES) if (a < b) for (const l of byArch(a)) if (byArch(b).has(l)) shared.push(`${a}/${b}: ${l}`);
      check('voice', 'archetype-voices-distinct', same.length === 0 && shared.length === 0, same.length || shared.length ? `the same words: ${[...same, ...shared].slice(0, 3).join(' | ')}` : `${sample.length} events × ${ARCHETYPE_NAMES.length} archetypes (and no archetype): all different; no line of the run shared by two archetypes`);

      // ---- 5. the voice under a budget, with a "model" that misbehaves: the cap is a hard stop, the fallback is the template
      const stress = validateConfig({ ...raw, gateway: 'https://world4.invalid/gw', herald: 'https://world4.invalid', expectProgram: 'x', expectSeason: 'y', stateRoot: path.join(root, 'stress'),
        fleetCaps: { ...raw.fleetCaps, maxTotalInferenceUsdDay: 0.9 }, residents: raw.residents.map(r => ({ ...r, maxInferenceUsdDay: r.nation % 2 ? 0.25 : 0.07 })) });
      const v = { caps: [], whys: {}, lines: 0, model: 0, template: 0, calls: 0, refusedByBudget: 0, failures: 0, maxUsd: 0, breaches: [], wrong: [], dirty: [], leaks: [], seen: [] };
      for (const p of players) {
        const sr = stress.residents.find(x => x.id === p.r.id), cap = effectiveInferenceUsdDay(stress, sr); v.caps.push(cap);
        const seen = [], budget = N.createInferenceBudget({ dir: sr.dir, maxUsdDay: cap, now: world.nowMs });
        const nar = createNarrator({ id: p.r.id, nation: p.r.nation, archetype: p.r.archetype, budget, complete: scriptedModel(p.r.nation * 3, seen), dir: sr.dir, now: world.nowMs, timeoutMs: 15 });
        for (const e of p.events) {
          const before = seen.length;
          // (a clean answer is the model's line; anything else — and no call at all — is the template's own line: the one
          //  this narrator would say now, which is not the line it said last — p3-ai-residents-diplomacy-polish)
          const base = nar.template?.(e) ?? N.templateLine({ id: p.r.id, nation: p.r.nation, archetype: p.r.archetype, event: e });
          let line; try { line = await nar.say(e); } catch (err) { v.wrong.push(`${p.r.id}: say threw ${err?.message}`); continue; }
          const view = budget.view(), disk = existsSync(path.join(sr.dir, 'inference-budget.json')) ? JSON.parse(readFileSync(path.join(sr.dir, 'inference-budget.json'), 'utf8')).usd : 0;
          v.maxUsd = Math.max(v.maxUsd, view.usd / cap);
          if (!(view.usd < cap) || disk !== view.usd) v.breaches.push(`${p.r.id} turn ${e.bell}: $${view.usd} of $${cap} (on disk $${disk})`);
          if (seen.length - before > 1) v.breaches.push(`${p.r.id} turn ${e.bell}: ${seen.length - before} calls for one line`);
          if (!line) { v.wrong.push(`${p.r.id}: no line for ${e.kind}`); continue; }
          const asked = seen.length > before ? seen.at(-1).what : null, good = asked === 'ok' || asked === 'no-usage';
          if (good ? !(line.by === 'model' && line.en === GOOD.en && line.ja === GOOD.ja) : !(line.by === 'template' && line.en === base.en && line.ja === base.ja && typeof line.why === 'string')) v.wrong.push(`${p.r.id} turn ${e.bell} after ${asked ?? 'no call'}: by ${line.by} (${line.why})`);
          if (!lineOk(line.en) || !lineOk(line.ja)) v.dirty.push(JSON.stringify(line));
          v.lines++; if (line.by === 'model') v.model++; else { v.template++; const w = String(line.why).split(':')[0]; v.whys[w] = (v.whys[w] ?? 0) + 1; }
        }
        const st = nar.stats(); v.calls += st.externalCalls; v.refusedByBudget += st.refusedByBudget; v.failures += st.failures;
        if (st.externalCalls !== seen.length || st.lines !== p.events.length) v.wrong.push(`${p.r.id}: stats ${JSON.stringify(st)} against ${seen.length} calls, ${p.events.length} events`);
        // the prompt carries public facts only: no id, no path, no address; and it is short
        for (const c of seen) if (c.user.includes(p.r.id) || c.user.includes(root) || c.bytes > 2000 || c.maxTokens !== N.NARRATOR_DEFAULTS.maxTokens) v.leaks.push(`${p.r.id}: ${c.user.slice(0, 120)}`);
        v.seen.push(...seen.map(c => c.what));
      }
      const sc = evaluateSpendCaps(stress, world.nowMs());
      const kinds = [...new Set(v.seen)];
      check('voice-budget', 'hard-cap', v.breaches.length === 0 && v.maxUsd < 1 && sc.totals.inferenceUsd < stress.fleetCaps.maxTotalInferenceUsdDay && sc.fleetCapReason === null && [...sc.perResident.values()].every(x => x.capReason === null),
        v.breaches[0] ?? `per resident $${Math.min(...v.caps)}–$${Math.max(...v.caps)}/day: the most any reached is ${(v.maxUsd * 100).toFixed(1)} % of its own cap; fleet $${sc.totals.inferenceUsd.toFixed(4)} of $${stress.fleetCaps.maxTotalInferenceUsdDay}; the supervisor pauses nobody`);
      check('voice-budget', 'cap-refuses-calls', v.refusedByBudget > 0 && v.whys['cap-reached'] === v.refusedByBudget && v.whys['model-off-after-failures'] > 0 && v.calls < v.lines, `${v.calls} scripted calls for ${v.lines} lines; ${v.refusedByBudget} refused by the budget before any call; ${v.whys['model-off-after-failures'] ?? 0} not asked after three failures in a row`);
      check('voice-budget', 'failures-fall-back', v.wrong.length === 0 && v.lines === players.reduce((s, p) => s + p.events.length, 0) && v.model > 0 && v.template > 0 && ['throw', 'timeout', 'forbidden', 'control'].every(k => kinds.includes(k)),
        v.wrong[0] ?? `${v.model} lines by the scripted model, ${v.template} by template (${v.failures} failures: ${kinds.filter(k => k !== 'ok').join(', ')}); a line for every event`);
      check('voice-budget', 'nothing-leaks', v.dirty.length === 0 && v.leaks.length === 0, v.dirty[0] ?? v.leaks[0] ?? 'no forbidden word, control character, markup or link reached a line; prompts carry public facts only');
      out.voice = { asConfigured: { lines: lines.length, byTemplate: lines.filter(l => l.by === 'template').length, modelCalls: freeCalls, usd: caps.totals.inferenceUsd },
        underBudget: { capsUsdDay: v.caps, templateWhy: v.whys, lines: v.lines, byModel: v.model, byTemplate: v.template, scriptedCalls: v.calls, refusedByBudget: v.refusedByBudget, failures: v.failures, mostOfOwnCap: Math.round(v.maxUsd * 1000) / 1000, fleetUsd: sc.totals.inferenceUsd, answers: kinds },
        sample: players.map(p => ({ id: p.r.id, archetype: p.r.archetype, en: p.said.find(l => l.kind !== 'stance' && l.kind !== 'join' && l.kind !== 'home')?.en ?? p.said[0]?.en ?? null })) };

      // ---- 6. the digest: the world's wars and expansions, read by the page
      resetFogNow(); setLang('ja');
      const FS = world.page(), X = world.expected, big = { fights: 99, changes: 99, surging: 99 };
      const win = e => e.bell > FS.nowBell - DIGEST.DIGEST_WINDOW;
      const ev = DIGEST.digestEvents(FS), count = k => ev.filter(e => e.kind === k).length;
      check('digest', 'events-flow', count('founded') === X.founded.length && count('taken') === X.taken.length && count('contest') === X.contests.length && count('clash') === X.raids.length + X.contests.filter(c => c.bell + 2 < FS.nowBell).length && X.founded.length >= 6,
        `villages founded ${count('founded')}/${X.founded.length}, keep contests ${count('contest')}/${X.contests.length}, keeps taken ${count('taken')}/${X.taken.length}, clashes ${count('clash')} (raids ${X.raids.length}); provinces opened ${X.opened}`);
      check('digest', 'world-is-eventful', X.contests.length >= 1 && (X.raids.length >= 1 || turns < TURNS.default) && X.founded.length > 6 && X.opened > 6, `${X.contests.length} wars, ${X.raids.length} raids, ${X.founded.length - 6} second villages, ${X.opened - 6} provinces opened beyond the six homes`);
      const d = warDigest(FS), all = warDigest(FS, { limits: big });
      // the harness's own count of what the world did, against the digest's
      const pairs = new Map();
      for (const e of [...X.contests.map(c => ({ bell: c.bell, a: c.from, b: c.to })), ...X.taken.map(c => ({ bell: c.bell, a: c.from, b: c.to })), ...X.raids]) { if (!win(e)) continue; const k = [e.a, e.b].sort((x, y) => x - y).join(':'), was = pairs.get(k) ?? { count: 0, bell: -1 }; pairs.set(k, { count: was.count + 1, bell: Math.max(was.bell, e.bell) }); }
      const fightsOk = all.fights.length === pairs.size && all.fights.every(f => { const x = pairs.get(`${f.a}:${f.b}`); return x && x.count === f.count && x.bell === f.bell && f.a < f.b; });
      const takes = X.taken.filter(win).sort((x, y) => y.bell - x.bell);
      const changesOk = all.changes.length === takes.length && all.changes.every((c, i) => c.bell === takes[i].bell && c.from === takes[i].from && c.to === takes[i].to);
      const score = new Map(); const add = (n, k) => score.set(n, (score.get(n) ?? 0) + k);
      for (const t of X.taken.filter(win)) { add(t.to, DIGEST.SURGE_WEIGHTS.taken); add(t.from, DIGEST.SURGE_WEIGHTS.lost); } for (const f of X.founded.filter(win)) add(f.nation, DIGEST.SURGE_WEIGHTS.founded);
      const rising = [...score].filter(([, s]) => s > 0);
      const surgeOk = all.surging.length === rising.length && all.surging.every(s => score.get(s.faction) === s.score);
      check('digest', 'matches-the-world', fightsOk && changesOk && surgeOk, `fights ${all.fights.length}/${pairs.size} pairs, changes ${all.changes.length}/${takes.length}, nations on the rise ${all.surging.length}/${rising.length} — each with the world's own counts`);
      const desc = (xs, f) => xs.every((x, i) => i === 0 || f(xs[i - 1]) >= f(x));
      check('digest', 'ordered', desc(all.changes, c => c.bell) && desc(all.fights, f => f.bell) && desc(all.surging, s => s.score) && all.surging.every(s => s.score > 0), 'changes and fights newest first, nations by score');
      check('digest', 'limits', d.fights.length <= DIGEST.DIGEST_LIMITS.fights && d.changes.length <= DIGEST.DIGEST_LIMITS.changes && d.surging.length <= DIGEST.DIGEST_LIMITS.surging
        && JSON.stringify(d.fights) === JSON.stringify(all.fights.slice(0, DIGEST.DIGEST_LIMITS.fights)) && JSON.stringify(d.changes) === JSON.stringify(all.changes.slice(0, DIGEST.DIGEST_LIMITS.changes)), `shown: ${d.fights.length} fights, ${d.changes.length} changes, ${d.surging.length} nations (the first of each list)`);
      // the herald's pages read twice, the second time backwards: each thing is still told once, in the same order
      const twice = world.page({ twice: true }), d2 = warDigest(twice);
      const keys = DIGEST.digestEvents(twice).map(e => e.key);
      check('digest', 'deduplicated', JSON.stringify(d2) === JSON.stringify(d) && new Set(keys).size === keys.length && keys.length === ev.length && new Set(d.fights.map(f => `${f.a}:${f.b}`)).size === d.fights.length && new Set(d.changes.map(c => c.key)).size === d.changes.length,
        `${twice.chronicle.length} records and ${twice.conquest.events.length} keep events read (every one twice): the same digest, ${keys.length} things`);
      check('digest', 'recent-only', warDigest({ ...FS, nowBell: FS.nowBell + DIGEST.DIGEST_WINDOW + turns }).empty === true && d.empty === false, `nothing of this run is "recent" ${DIGEST.DIGEST_WINDOW + turns} turns later`);
      const cards = {};
      for (const l of ['ja', 'en']) { setLang(l); cards[l] = { digest: text(DIGEST.renderDigest(FS)), chronicle: String(CHRONICLE.render(FS)), rows: CHRONICLE.chronicleRows(FS.chronicle, () => false, 60, FS) }; }
      const named = [...new Set([...d.fights.flatMap(f => [f.a, f.b]), ...d.changes.flatMap(c => [c.from, c.to]), ...d.surging.map(s => s.faction)])].filter(Number.isInteger).map(n => N.NATION_NAMES[n]);
      const readable = l => { const c = cards[l].digest, title = l === 'en' ? 'Recent wars & expansions' : '最近の戦いと広がり'; return c.startsWith(title) && named.every(n => c.includes(n[l])) && !FORBIDDEN.test(c) && !/undefined|NaN|\[object|null/.test(c) && (l !== 'en' || !JAPANESE.test(c)); };
      check('digest', 'readable-card', readable('en') && readable('ja') && (d.fights.length === 0 || /Who is fighting whom .+ vs .+ Turn \d+/.test(cards.en.digest)) && (d.surging.length === 0 || /Nations on the rise/.test(cards.en.digest)), cards.en.digest.slice(0, 160));
      const rows = cards.en.rows;
      check('digest', 'chronicle-carries-it', ['ja', 'en'].every(l => { const c = cards[l].chronicle; return c.indexOf('war-digest') >= 0 && c.indexOf('war-digest') < c.indexOf('chronicle-card') && !FORBIDDEN.test(text(c)); })
        && desc(rows, r => Number(r.bell)) && rows.some(r => r.keep === 'keep_contest') === (X.contests.length > 0) && rows.every(r => typeof r.text === 'string' && r.text.length > 0 && !JAPANESE.test(r.text)),
        `the digest stands over the chronicle's card; ${rows.length} chronicle lines, newest turn first, in English and Japanese`);
      out.digest = { nowBell: FS.nowBell, world: { founded: X.founded.length, provincesOpened: X.opened, contests: X.contests.length, keepsTaken: X.taken.length, raids: X.raids.length }, fights: d.fights.map(f => ({ a: N.NATION_NAMES[f.a].en, b: N.NATION_NAMES[f.b].en, count: f.count, turn: f.bell })),
        changes: d.changes.map(c => ({ from: N.NATION_NAMES[c.from]?.en ?? null, to: N.NATION_NAMES[c.to].en, turn: c.bell })), surging: d.surging.map(s => ({ nation: N.NATION_NAMES[s.faction].en, score: s.score, taken: s.taken, founded: s.founded, lost: s.lost })), card: cards.en.digest };
    });
  } catch (e) { check('run', 'completed', false, String(e?.stack ?? e).slice(0, 400)); }
  finally { setLang(langWas); resetFogNow(); rmSync(root, { recursive: true, force: true }); }
  const attempts = guarded ? guarded.attempts() : 0;
  check('safety', 'no-network', attempts === 0, `${attempts} fetch / socket attempts while the residents played`);
  check('safety', 'no-files-left', !existsSync(root), 'the run\'s temporary directory is removed');
  out.network = { attempts };
  out.pass = checks.length > 0 && checks.every(c => c.pass);
  return out;
}

// ------------------------------------------------------------------ the report
export function summaryTable(r) {
  const pad = (s, n) => String(s).padEnd(n);
  const L = [`AI residents soak dry run (World 4 fixture, ${r.turns} turns, 6 nations) — no key, no network, no model`, ''];
  if (r.residents.length) {
    L.push(`${pad('resident', 13)}${pad('nation', 10)}${pad('archetype', 14)}${pad('goal', 15)}${pad('landed', 8)}${pad('trained', 9)}${pad('hosts', 7)}${pad('lines', 7)}orders`);
    for (const x of r.residents) L.push(`${pad(x.id, 13)}${pad(x.nationName, 10)}${pad(x.archetype, 14)}${pad(x.goal, 15)}${pad(x.landed, 8)}${pad(x.troopsTrained, 9)}${pad(x.troopsMustered, 7)}${pad(x.lines, 7)}${Object.entries(x.orders).sort().map(([k, n]) => `${k}×${n}`).join(' ')}`);
    L.push('');
  }
  if (r.digest) L.push(`digest: ${r.digest.card.slice(0, 300)}`, '');
  const w = Math.max(...r.checks.map(c => c.group.length + c.id.length + 1));
  for (const c of r.checks) L.push(`${c.pass ? 'PASS' : 'FAIL'}  ${pad(`${c.group}/${c.id}`, w + 2)}${c.detail}`);
  for (const n of r.notes ?? []) L.push(`NOTE  ${n}`);
  const failed = r.checks.filter(c => !c.pass).length;
  L.push('', failed ? `RESULT: FAIL (${failed} of ${r.checks.length} checks failed)` : `RESULT: PASS (${r.checks.length} checks)`);
  return L.join('\n');
}

export function parseArgs(argv) {
  const o = { turns: TURNS.default, json: false, configPath: DEFAULT_CONFIG };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--turns' && /^\d+$/.test(argv[i + 1] ?? '')) o.turns = Number(argv[++i]);
    else if (a === '--config' && argv[i + 1]) o.configPath = path.resolve(argv[++i]);
    else throw new Error(`bad argument ${a} (usage: [--turns ${TURNS.min}..${TURNS.max}] [--json] [--config <file>])`);
  }
  if (o.turns < TURNS.min || o.turns > TURNS.max) throw new Error(`--turns: ${TURNS.min}..${TURNS.max}`);
  return o;
}

export async function main(argv = process.argv.slice(2), { print = s => process.stdout.write(`${s}\n`), deps = {} } = {}) {
  let o; try { o = parseArgs(argv); } catch (e) { process.stderr.write(`ai-residents-soak-dryrun: ${e.message}\n`); return 64; }
  let r;
  try { r = await runSoak({ turns: o.turns, configPath: o.configPath, deps }); } catch (e) { process.stderr.write(`ai-residents-soak-dryrun: ${e.message}\n`); return 1; }
  print(o.json ? JSON.stringify(r, null, 2) : summaryTable(r));
  return r.pass ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
