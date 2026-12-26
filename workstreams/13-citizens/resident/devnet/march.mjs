// ⑬ RESIDENT on DEVNET, operator-paid: THE MARCH — its eyes, its sender and its memory (launch-lane3, 2026-12-25).
//
// Off by default (client.mjs `--marches`), and shut while the world's operator does not pay marches (its gateway's own
// switch, `marches.sponsored` in the play info; r0ze Q-I25-D-1 (a)): then nothing here reads or sends anything but that
// switch, twice an hour. WHICH march is chosen by the pure rule in ../local/war.mjs; this module is its input and its
// output. Every part of the march itself is the page's own code, so a resident can do nothing a player cannot:
//
//   eyes    the public herald, twice a turn at most (at its start, and once the turn before is finished), and only when
//           there is an army or enough spearmen to form one: the season, the control snapshot, the ring overviews around
//           its armies, the provinces its armies stand in. The castles are then put under the page's own fog of war
//           (map/fog.mjs, through the war residents' `residentSeenKeeps`): a resident chooses among the castles its
//           nation's page would show it, last-known ones as last known. An army seen standing on a castle counts in its
//           guard.
//   route   the page's planner over the page's rules kernel for this Season (the open centre included), around every
//           province that is not there
//   send    the page's march flow (fmarch.mjs `sendMarch`: check, seal once, KEEP, send, follow) over the transport of a
//           player without a wallet (fguest-march.mjs): the session key signs, a payer of the operator's pays, ONE POST,
//           never repeated; an answer that was lost holds the army until the chain says what became of it
//   reveal  nothing: the seal opens by itself at the arrival turn and the world's keeper does the rest
//
// How often: at most `perDay` marches in one day of the operator's book (JST), one every MARCH_LIMITS.gapTurns turns, the
// day's last one only for a defence (war.mjs). Each is counted before its bytes leave, here and in the resident's own
// budget (transport.mjs), and given back only when the gateway says that nothing was sent. The operator's limits for
// marches stop the marches until its next day and nothing else the resident does.
//
// Kept in `<dir>/devnet-marches.json` (0600, written by rename): the march book (what a lost answer is found by), the
// day's count, and where its marches went. It holds what the seals hold, so it is never logged; a place is written to the
// log only in the lines that tell how a march ended. (`places()` hands them to whoever runs this port for a PLAYER of its
// own — the local bridge of the public MCP —; a resident never asks for it.)
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { loadKernel, centreKernel } from '../../../../permutation-server/web/frontier/wasm.mjs';
import { kernelRulesetFor } from '../../../../permutation-server/web/frontier/flocalplay-lane.mjs';
import { conquestEnabled, kernelFile, keepFromProvince } from '../../../../permutation-server/web/frontier/fconquest.mjs';
import { reachableKeeps } from '../../../../permutation-server/web/frontier/fkeepreach.mjs';
import { planRoute, sendMarch, earliestBell, arrivalWindow, tipOptions, marchCosts, departMargin, freeTransitSlot, troopsOf, TRANSIENT_DEPART } from '../../../../permutation-server/web/frontier/fmarch.mjs';
import { pacingOf, minLeadOf } from '../../../../permutation-server/web/frontier/fpacing.mjs';
import { withRoads, holdingTechs } from '../../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { sealMarch, checkBeacon } from '../../../../permutation-server/web/frontier/seal.mjs';
import { againPart } from '../../../../permutation-server/web/frontier/fagain.mjs';
import { seasonClock, bellAt } from '../../../../permutation-server/web/frontier/clock.mjs';
import { hostsIn } from '../../../../permutation-server/web/frontier/fland.mjs';
import { centreIsLand } from '../../../../permutation-server/web/frontier/map/world.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { devnetMarchLane } from '../../../../permutation-server/web/frontier/flocalplay-march.mjs';
import { createSponsoredMarchSender, use } from '../../../../permutation-server/web/frontier/fguest-march.mjs';
import { SPONSORED_MARCH_PARTS } from '../../../../permutation-server/web/frontier/fguest-act.mjs';
import { devnetPlayOf } from '../../../../permutation-server/web/frontier/fdevnetplay.mjs';
import { SPONSORED_ACT_FEE, DEVNET_SPONSORED_MARCH_PATH } from '../../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { bookKey, loadBook, saveBook, mark } from '../../../../permutation-server/web/frontier/marchbook.mjs';
import { TRANSIT_OUTCOMES } from '../../../../permutation-server/web/frontier/flog.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { fileFetch, keepsOf, absentHexes, residentSeenKeeps, createResidentFog, provinceDistance, REACH_PROVINCES } from '../../../../permutation-gateway/src/frontier/local-play-operator-march.mjs';
import { orderableHosts, chooseMarch, strongEnough, MUSTER_MIN, MAX_HOSTS } from '../../../../permutation-gateway/src/frontier/local-play-operator-war.mjs';
import { MARCH_ORDER, MARCH_LIMITS } from '../local/war.mjs';
import { gatewayJson, operatorDay, operatorsReason, txWord, PATHS, DEVNET_INFO_SCHEMA } from './transport.mjs';

const WASM_DIR = new URL('../../../../permutation-server/web/frontier/wasm/', import.meta.url);
/**
 * The most lamports one march may cost the operator; a Season that asks more is not marched in (World 4: about 54,700 —
 * two signatures, the least tip, the march fee and the seal's bond).
 */
export const MARCH_WORST_LAMPORTS = 60_000;
/** How often a closed switch is asked again, and how long nothing is read after a read of the world that failed. */
export const SWITCH_EVERY_MS = 30 * 60_000, LOOK_RETRY_MS = 60_000;
/** The program's refusals of a turn that changed between the look and the send: the same march may go in the next turn. */
const TURN_CHANGED = Object.freeze(Object.values(TRANSIENT_DEPART));
const MEMORY_SCHEMA = 'ws13-devnet-marches-v1', KEEP_MARCHES = 32;

const ring = x => Math.max(Math.abs(x.p), Math.abs(x.q), Math.abs(x.p + x.q));
const key = x => `${x.p},${x.q}`;
const place = x => `${x.p},${x.q},${x.tile}`;

/** `<dir>/devnet-marches.json`. A file of another wallet is refused; one of another Season begins again. */
export function openMarchMemory({ dir, wallet, season, now = () => Date.now() }) {
  const file = path.join(dir, 'devnet-marches.json');
  let m = null;
  if (existsSync(file)) {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    if (j?.schema !== MEMORY_SCHEMA) throw new Error(`devnet-marches.json is not a ${MEMORY_SCHEMA}`);
    if (j.wallet !== wallet) throw new Error('devnet-marches.json belongs to another wallet');
    if (j.season === season) m = j;
  }
  m ??= { schema: MEMORY_SCHEMA, wallet, season, day: null, sent: 0, lastTurn: null, pausedUntilMs: 0, why: null, marches: [], book: {} };
  const save = () => { const tmp = `${file}.tmp`; writeFileSync(tmp, `${JSON.stringify(m)}\n`, { mode: 0o600 }); renameSync(tmp, file); };
  const today = () => { const { day, endsAtMs } = operatorDay(now()); if (m.day !== day) { m.day = day; m.sent = 0; } return endsAtMs; };
  return Object.freeze({
    file,
    storage: Object.freeze({ get: k => m.book[k] ?? null, set: (k, v) => { const was = m.book[k]; m.book[k] = v; try { save(); return true; } catch { if (was === undefined) delete m.book[k]; else m.book[k] = was; return false; } } }),
    get marches() { return m.marches; },
    get lastTurn() { return m.lastTurn; },
    /** Marches of the operator's day so far. */
    sentToday() { today(); return m.sent; },
    paused() { return m.pausedUntilMs > now() ? { untilMs: m.pausedUntilMs, why: m.why } : null; },
    pause(untilMs, why) { m.pausedUntilMs = Math.max(m.pausedUntilMs, untilMs); m.why = why; save(); },
    dayEndsMs: today,
    /** Counted before the bytes leave (a crash after this over-counts: the safe direction). */
    spend(turn) { today(); m.sent += 1; m.lastTurn = turn; save(); },
    /** Given back when nothing was sent; `nextTurn`: the next turn may already try again. */
    refund({ nextTurn = false } = {}) { today(); m.sent = Math.max(0, m.sent - 1); if (nextTurn) m.lastTurn += 1 - MARCH_LIMITS.gapTurns; save(); },
    add(march) { m.marches = [...m.marches, march].slice(-KEEP_MARCHES); save(); },
    drop(own) { m.marches = m.marches.filter(x => x.own !== own); save(); },
    patch(march, p) { Object.assign(march, p); save(); },
  });
}

/**
 * The march port of ONE devnet resident: `look(obs)` → `obs.war` (../local/war.mjs), and for transport.mjs `worst()`,
 * `check()`, `send(order, {onSigned, onSent})`, `follow(own)`, `pause(untilMs, why)`; `view()` without a place in it, and
 * `places()` for the player itself.
 * `world`: discoverDevnet's answer; `wallet` `{address}`, `session` `{address, signMessage}`; `herald` and `gateway`:
 * their bases. `deps` (tests): `{herald, seal, kernel, tries, every, sign}` (`sign(bytes)`: a stand-in for the session key).
 */
export function createDevnetMarches({ herald: base, gateway, world, wallet, session, dir, perDay = MARCH_LIMITS.perDay, log = () => {}, now = () => Date.now(), fetch: f = (...a) => globalThis.fetch(...a), deps = {} }) {
  const herald = deps.herald ?? createHerald({ base, fetch: f, seasonId: world.lane.seasonId });
  const memory = openMarchMemory({ dir, wallet: wallet.address, season: world.identity.seasonAddress, now });
  const lane = devnetMarchLane(world.lane.seasonId);
  const book = bookKey({ cluster: 'devnet', programId: world.identity.programId, seasonId: world.lane.seasonId }, wallet.address);
  const readBook = () => loadBook(memory.storage, book);
  const entryOf = own => readBook().find(e => e.posted?.by === own) ?? null;

  /** Whether the operator pays the ordinary march, by its gateway's answer about exactly this world (the page's own reading of it). */
  const pays = info => devnetPlayOf(info, { origin: gateway, programId: world.identity.programId, season: world.identity.seasonAddress, seasonId: world.lane.seasonId, rulesetHash: world.rulesetHash })?.sponsoredMarches.includes(MARCH_ORDER) === true;
  let open = pays(world.info), askedAt = now();
  /** The operator's switch, asked again while it is closed (an answer that does not come leaves it closed). */
  async function askSwitch() {
    if (open || now() - askedAt < SWITCH_EVERY_MS) return;
    askedAt = now();
    try {
      open = pays(await gatewayJson(gateway, PATHS.context, { method: 'POST', body: { schema: DEVNET_INFO_SCHEMA }, fetch: f, now }));
    } catch { open = false; }
    if (open) log('march', { what: 'open', why: 'the operator pays marches in this world now' });
  }

  // ---------------------------------------------------------------- the sender (the page's, over this resident's gateway)
  // (the page asks its world's own origin for `/gw/f/…`; a resident is given the gateway itself)
  const at = p => p.replace(/^\/gw(?=\/)/, '');
  let onSignedNow = null;
  const face = Object.freeze({ address: wallet.address, destroyed: false });
  const actor = Object.freeze({ address: session.address, sign: async bytes => {
    if (!onSignedNow) throw Object.assign(new Error('nothing is being sent'), { code: 'LocalMarchSigner' });
    const sig = deps.sign ? deps.sign(bytes) : session.signMessage(bytes);
    await onSignedNow(encode(sig));   // (the journal keeps the signature before anything leaves; a throw stops the send)
    return sig;
  } });
  use(SPONSORED_MARCH_PARTS);
  const sender = createSponsoredMarchSender({
    allowed: () => ({ ok: true, relay: gateway }), on: () => open, identity: () => world.identity, rulesetHash: () => world.rulesetHash, signer: () => face, session: () => actor,
    lane, storage: memory.storage, bookKey: book, now, tries: deps.tries ?? 12, every: deps.every ?? 2500,
    // (the landing is asked of the chain, as for every other order of a resident; the rest is the gateway's)
    post: async (_origin, p, body) => {
      if (p !== lane.status) return gatewayJson(gateway, at(p), { method: 'POST', body, fetch: f, now });
      const word = await txWord(body.signature);
      return { signature: body.signature, status: word === 'landed' ? 'finalized' : word ?? 'pending' };
    },
    postMarch: (_origin, body) => gatewayJson(gateway, at(DEVNET_SPONSORED_MARCH_PATH), { method: 'POST', body, fetch: f, now }),
  });

  // ---------------------------------------------------------------- what the world shows
  const fog = createResidentFog();
  const kernels = new Map(), provinces = new Map();
  let season = null, view = null, failedAt = -Infinity, planned = null, plans = 0;

  async function readSeason() {
    const s = await herald.season();
    if (!s.ok) throw new Error(`season: ${s.code}`);
    if (!conquestEnabled(s.season)) throw new Error('this Season has no castles');
    const beacon = checkBeacon({ drand: s.record.drand, seasonPkHash: s.season.quicknetPkHash, cluster: s.record.cluster, seasonNetwork: s.season.network });
    if (!beacon.ok) throw new Error(`the Season's beacon: ${beacon.code}`);
    const file = kernelFile(s.season);
    if (!kernels.has(file)) kernels.set(file, deps.kernel ?? await loadKernel({ url: new URL(file, WASM_DIR), fetch: fileFetch, ruleset: kernelRulesetFor(Buffer.from(s.season.rulesetHash).toString('hex')) }));
    const seeds = (s.record.rings ?? []).filter(r => r?.seed).map(r => ({ ring: r.d, seed: r.seed })), tip = tipOptions(s.season)[0].lamports;
    season = { season: s.season, clock: seasonClock(s.season), publicKey: beacon.publicKey, seeds, ringsOpen: Math.max(0, ...seeds.map(x => Number(x.ring))) + 1, tip,
      kernel: centreKernel(kernels.get(file), centreIsLand(s.season)), stamina: pacingOf(s.season).departStamina, cost: SPONSORED_ACT_FEE + Number(marchCosts(s.season, tip).total) };
  }
  /** The castles around `centres` (the village, and wherever an army stands), read for this turn and again once the turn before is finished. */
  async function readCastles(bell, centres, settled) {
    const near = centres.map(key).sort().join(';');
    if (view?.bell === bell && view.near === near && (view.settled || !settled)) return view;
    await readSeason();
    const c = await herald.control();
    if (!c.ok) throw new Error(`control: ${c.code}`);
    const rings = [...new Set(c.control.provinces.map(ring))].filter(r => (r > 0 || centreIsLand(season.season)) && centres.some(x => Math.abs(ring(x) - r) <= REACH_PROVINCES + 1)).sort((a, b) => a - b);
    const overviews = new Map();
    for (const r of rings) { const o = await herald.overview2(r); if (o.ok) overviews.set(r, o); }
    // (a castle just taken is protected for a while; the snapshot says that it is, not until when: kept out this turn)
    const keeps = new Map([...keepsOf(c.control, overviews)].map(([k, x]) => [k, x.consolidatedUntil === null ? x : { ...x, consolidatedUntil: bell + 1 }]));
    return (view = { bell, near, settled, control: c.control, keeps, blocked: absentHexes(overviews, centres), armies: new Map(), reach: new Map() });
  }
  /** A province's record where an army of mine stands, read as often as the castles; and at every look while it is late (no army leaves it until then). */
  async function provinceAt(x, bell, settled) {
    const was = provinces.get(key(x));
    if (was?.bell === bell && (was.settled || !settled) && was.province.resolvedNext + 1 >= bell) return was.province;
    const r = await herald.province(x.p, x.q);
    if (!r.ok) throw new Error(`province: ${r.code}`);
    provinces.set(key(x), { bell, settled, province: r.province });
    return r.province;
  }
  /** The troops of other nations' armies standing on a castle in sight (they fight beside its guard); 0 for one that is only remembered. */
  async function armiesOn(v, castle, faction) {
    if (castle.fog) return 0;
    const k = key(castle);
    if (!v.armies.has(k)) {
      const r = await herald.province(castle.p, castle.q);
      if (!r.ok) throw new Error(`province: ${r.code}`);
      v.armies.set(k, r.province.entries.filter(e => e.state === 1 && e.tile === castle.tile && e.faction !== faction).reduce((n, e) => n + troopsOf(e.troops), 0));
    }
    return v.armies.get(k);
  }
  /** The castles ONE army reaches: the ones to defend, and the ones it is strong enough for (each with its whole guard). */
  async function castlesFor(v, keeps, army, faction, bell) {
    const near = new Map([...keeps].filter(([, x]) => provinceDistance(army, x) <= REACH_PROVINCES));
    const k = JSON.stringify([place(army), army.unit, army.host, army.troops, [...near.values()].map(x => [key(x), x.holder, x.troops, x.contender])]);
    if (v.reach.has(k)) return v.reach.get(k);
    const r = reachableKeeps({ kernel: season.kernel, keeps: near, origins: [army], seeds: season.seeds, faction, nowBell: bell, blocked: v.blocked });
    if (!r.ok) throw new Error(`routes: ${r.code}`);
    const rows = [];
    for (const row of r.rows) {
      if (row.defend) { rows.push(row); continue; }
      if (!strongEnough(army.troops, row.troops)) continue;
      const guard = row.troops + await armiesOn(v, near.get(key(row)), faction);
      if (strongEnough(army.troops, guard)) rows.push({ ...row, troops: guard });
    }
    v.reach.set(k, rows);
    return rows;
  }

  // ---------------------------------------------------------------- marches on their way
  const unanswered = () => sender.held(null).length;
  /** What became of the marches whose answer was lost, by a `/h/me` record just read and the gateway's word. */
  async function findLost(record, bell) {
    if (!unanswered()) return;
    const over = readBook().filter(e => e.state === 'sent').map(e => e.posted?.over?.slot).filter(Number.isSafeInteger);
    const behind = Number.isSafeInteger(record.latestSlot) && over.some(slot => record.latestSlot < slot);
    for (const a of await sender.look(record, { nowBell: bell, behind })) log('march', { what: 'answered', turn: bell, host: a.host, state: a.state });
    for (const m of [...memory.marches]) if (!m.end && entryOf(m.own)?.state === 'failed') memory.drop(m.own);
  }
  /** How the marches that arrived ended, and what became of the castles they are taking. */
  async function tellResults({ record, holding }, bell) {
    for (const m of memory.marches) {
      if (m.end || bell <= m.arriveBell) continue;
      const settled = (record.seals ?? []).find(s => String(s?.host) === m.host && Number.isInteger(s.bell) && s.bell >= m.arriveBell);
      if (!settled || (record.transits ?? []).some(t => String(t?.host) === m.host)) continue;
      const host = (record.hosts ?? []).find(h => String(h?.id) === m.host), stands = host ? { p: host.province[0], q: host.province[1], tile: host.tile } : null;
      const castle = await castleAt(m.to), end = TRANSIT_OUTCOMES[settled.outcome - 1] ?? `outcome ${settled.outcome}`, e = entryOf(m.own);
      memory.patch(m, { end, taking: m.kind === 'march' && end === 'Stays' });
      if (e) saveBook(memory.storage, book, mark(readBook(), e, { state: 'settled' }));   // (a finished entry may be dropped when the book is full)
      log('march', { what: 'ended', turn: bell, kind: m.kind, host: m.host, to: place(m.to), arrived: m.arriveBell, end, sent: m.troops, left: host ? troopsOf(host.troops) : 0,
        stands: stands ? (key(stands) === key(holding) ? 'home' : place(stands)) : null, ...(castle ? { castle } : {}) });
    }
    for (const m of memory.marches) {
      if (!m.taking || m.watched === bell) continue;
      const castle = await castleAt(m.to);
      if (!castle) continue;
      const ours = castle.holder === m.nation, there = (record.hosts ?? []).some(h => String(h?.id) === m.host && h.province[0] === m.to.p && h.province[1] === m.to.q);
      memory.patch(m, { watched: bell, taking: !ours && there });
      if (ours || !there) log('march', { what: ours ? 'taken' : 'not-taken', turn: bell, host: m.host, to: place(m.to), castle });
    }
  }
  async function castleAt(to) {
    const r = await herald.province(to.p, to.q).catch(() => null), k = r?.ok ? keepFromProvince(r.province) : null;
    return k ? { holder: k.holder, guard: k.troops, contender: k.contender > 5 ? null : k.contender, progress: k.progress, of: k.requiredBells } : null;
  }

  // ---------------------------------------------------------------- the look
  async function look(obs) {
    const me = obs?.me, bell = obs?.bell, readAtMs = now();
    planned = null;
    if (!me?.record || !me.holding || !Number.isInteger(bell)) return { on: false, why: 'my own record is not read' };
    await findLost(me.record, bell);
    await tellResults(me, bell);
    await askSwitch();
    const paused = memory.paused();
    if (!open || paused) return { on: false, why: paused?.why ?? 'the operator pays no march in this world now' };
    const { record, holding } = me, faction = obs.faction, home = { p: Number(holding.p), q: Number(holding.q), tile: Number(holding.tile) };
    const reserve = Number(holding.reserve?.[0] ?? 0), moving = new Set((record.transits ?? []).map(t => String(t.host)));
    const armies = new Set([...(record.hosts ?? []).map(h => String(h.id)), ...moving]).size;
    const out = { on: true, hosts: armies, ready: 0, reserve, targets: 0, threatened: false, muster: null, marching: moving.size, march: null, perDay, left: Math.max(0, perDay - memory.sentToday()),
      nextBell: Number.isInteger(memory.lastTurn) ? memory.lastTurn + MARCH_LIMITS.gapTurns : null, unanswered: unanswered(), fullTransit: freeTransitSlot(holding) === null };
    if (!armies && reserve < MUSTER_MIN) return { ...out, why: 'no army, and too few spearmen to form one' };
    if (now() - failedAt < LOOK_RETRY_MS) return { ...out, why: 'the world was not readable a moment ago' };
    try {
      const where = new Map([[key(home), home]]);
      for (const h of record.hosts ?? []) where.set(`${h.province[0]},${h.province[1]}`, { p: h.province[0], q: h.province[1] });
      const settled = (me.province?.resolvedNext ?? -1) >= bell, v = await readCastles(bell, [...where.values()], settled), hosts = [];   // (settled: my village's province has finished the turn before this one)
      if (season.cost > MARCH_WORST_LAMPORTS) return { on: false, why: `a march costs the operator ${season.cost} lamports here: more than mine may` };
      for (const [k, x] of where) {
        const province = k === key(home) && me.province ? me.province : await provinceAt(x, bell, settled);
        for (const h of hostsIn(province, holding, bell)) hosts.push({ ...h, p: x.p, q: x.q, province });
      }
      const taking = h => { const c = v.keeps.get(key(h)); return !!c && c.tile === h.tile && c.holder !== faction && c.contender === faction; };
      const ready = orderableHosts(hosts, { nowBell: bell, departStamina: season.stamina, holdingKey: taking });
      const keeps = residentSeenKeeps(v.keeps, { villages: [{ ...home, tier: Number(holding.tier ?? 0) }], hosts: hosts.filter(h => h.state === 1 && !h.inTransit).map(h => ({ p: h.p, q: h.q, tile: h.tile, unit: h.unit })),
        territory: v.control.provinces.filter(c => c.control === faction).map(c => ({ p: c.p, q: c.q })), faction, fog, ringsOpen: season.ringsOpen });
      // (one of my armies stands there, or is on its way: never two to one castle)
      const taken = r => hosts.some(h => !h.inTransit && key(h) === key(r) && h.tile === r.tile) || memory.marches.some(m => !m.end && m.to.p === r.p && m.to.q === r.q);
      const seen = rows => { const free = rows.filter(r => !taken(r)); out.targets = new Set(free.filter(r => !r.defend).map(key)).size; out.threatened = free.some(r => r.defend); return free; };
      out.ready = ready.length;
      // (each army is asked for by itself: the nearest one may be too weak for a castle that another could take)
      const rows = [];
      for (const h of ready) rows.push(...await castlesFor(v, keeps, { p: h.p, q: h.q, tile: h.tile, unit: h.unit, host: String(h.id), troops: h.troops }, faction, bell));
      const best = chooseMarch(seen(rows));
      if (!best) {
        // (what an army formed from the reserve would have to do, from home)
        if (reserve >= MUSTER_MIN && armies < MAX_HOSTS) {
          const next = chooseMarch(seen(await castlesFor(v, keeps, { ...home, unit: 0, host: null, troops: Math.floor(reserve / 100) * 100 }, faction, bell)));
          out.muster = next?.kind ?? null;
        }
        return out;
      }
      const host = ready.find(h => String(h.id) === best.row.origin.host), to = { p: best.row.p, q: best.row.q, tile: best.row.tile };
      const route = planRoute(season.kernel, { from: { p: host.p, q: host.q, tile: host.tile }, to, unit: host.unit, seeds: season.seeds, blocked: v.blocked });
      if (!route.ok) return out;
      const p = { id: `m${++plans}`, kind: best.kind === 'defend' ? 'defend' : 'march', to, host, holding, faction, route: withRoads(route.route, holdingTechs(holding)), nowSecs: obs.nowSecs, readAtMs };
      p.arriveBell = arrivalWindow(season.season, bell, earliest(p)).min;
      planned = p;
      out.march = { id: p.id, kind: p.kind, host: String(host.id), troops: host.troops, guard: best.row.troops, holder: best.row.holder, arriveBell: p.arriveBell, turns: p.arriveBell - bell,
        lag: Math.max(0, bell - 1 - host.province.resolvedNext) };
      return out;
    } catch (e) { failedAt = now(); view = null; return { ...out, march: null, muster: null, why: `the world is not readable now (${String(e?.message ?? e).slice(0, 120)})` }; }
  }
  /** The chain's clock now, from the observation the plan was made on. */
  const chainNow = p => p.nowSecs + Math.max(0, now() - p.readAtMs) / 1000;
  const earliest = p => earliestBell(season.kernel, { lead: minLeadOf(season.season), genesisTs: season.clock.genesisTs, departTs: chainNow(p) + departMargin(1), secs: p.route.secs });

  // ---------------------------------------------------------------- the send
  /** What one march costs the operator at most, by the Season's own numbers; null while this resident may send none. */
  const worst = () => (open && season && season.cost <= MARCH_WORST_LAMPORTS ? season.cost : null);
  /** null when one more march may be sent today; else why not, and until when. Asked again at the send, whatever was chosen. */
  function check() {
    const p = memory.paused();
    if (p) return p;
    return memory.sentToday() < perDay ? null : { untilMs: memory.dayEndsMs(), why: `my own limit of ${perDay} marches today is used` };
  }
  /**
   * ONE march, the one `look` planned → the runner's answer. `onSigned(own)` before anything leaves; `onSent(own, tx)` once
   * the gateway named the transaction, before its landing is followed.
   */
  async function send(order, { onSigned, onSent = () => {} }) {
    const p = planned;
    planned = null;
    if (!p || order?.v?.plan !== p.id) return { outcome: 'refused', code: 'ResidentMarchStale', signature: null, detail: 'the march I looked at is not the one asked for', notSent: true, holdNotSent: true };
    const h = p.holding, bell = bellAt(season.clock.genesisTs, Math.floor(chainNow(p)));
    const m = { season: season.season, nowBell: bell, resolvedNext: p.host.province.resolvedNext, province: p.host.province, now: Math.floor(chainNow(p)), holding: h, host: p.host.entry, dest: p.to,
      route: p.route, earliest: earliest(p), arriveBell: Math.max(p.arriveBell, arrivalWindow(season.season, bell, earliest(p)).min), stance: 0, retreat: { choice: 'never', ratio: null }, tip: season.tip,
      holdingAddress: seasonAddresses(world.identity.programId, world.lane.seasonId).of('Holding', { p: h.p, q: h.q, site: h.site }) };
    const to = sender.depsFor({ holding: { p: h.p, q: h.q, site: h.site }, province: { p: p.host.p, q: p.host.q } });
    let own = null, said = null, out;
    onSignedNow = async sig => {
      await onSigned(sig);
      own = sig;
      memory.add({ own, host: String(p.host.id), kind: p.kind, nation: p.faction, to: p.to, troops: p.host.troops, turn: bell, arriveBell: m.arriveBell });
    };
    const submit = async req => {
      said = await to.submit(req);
      if (said.ok) { try { onSent(own, said.signature); } catch { /* the march book has the name too */ } }
      return said;
    };
    memory.spend(bell);
    try {
      out = await sendMarch(m, { seal: deps.seal ?? (req => sealMarch(req, { inline: true })), clock: season.clock, publicKey: season.publicKey, accounts: null, session: null, ...to, submit, earliestAtSend: () => earliest(p) });
    } finally { onSignedNow = null; }
    if (out.ok || said?.landed === 'landed') return { outcome: 'landed', code: null, signature: own, detail: said.signature ? `transaction ${said.signature}` : null };
    if (out.step === 'onChain' && out.code === 'TransactionFailed') { memory.drop(own); return { outcome: 'failed', code: out.code, signature: own, detail: `transaction ${out.signature}` }; }
    if (out.step === 'onChain') return { outcome: 'unknown', code: out.code, signature: own, detail: `transaction ${out.signature}` };
    if (out.step === 'sent' && out.code === 'network') return { outcome: 'unknown', code: said.relayCode ?? 'GatewayNoAnswer', signature: own, detail: 'whether it was sent is not known: it is looked for, never sent again' };
    // (refused before anything was sent: by the page's own check, the seal, the book, or the gateway)
    if (own) memory.drop(own);
    if (out.code === 'SponsorMarchOff') { open = false; askedAt = now(); }
    const turned = TURN_CHANGED.includes(said?.programCode) || Object.hasOwn(TRANSIENT_DEPART, out.code), again = turned || said?.tooOld === true || operatorsReason(out.code);   // (no word on the march itself)
    memory.refund({ nextTurn: again });
    return { outcome: 'refused', code: out.code, signature: own, notSent: true, holdNotSent: !own && !again,
      detail: out.step !== 'sent' ? `my own check before the send (${out.step})${out.problems ? `: ${out.problems.join(', ')}` : ''}` : Number.isInteger(said?.programCode) ? `the program would refuse it (${said.programCode})` : null,
      ...(Number.isInteger(said?.programCode) ? { programCode: said.programCode } : {}), ...againPart(said),
      ...(again || out.code === 'SponsorMarchOff' ? { passing: true } : {}) };
  }
  /** A march by this resident's own signature: `'landed' | 'failed' | null` (not known), looked for when it is not. */
  async function follow(own) {
    if (entryOf(own)?.state === 'sent') { const me = await herald.me(wallet.address); if (me.ok) await findLost(me.record, null); }
    const state = entryOf(own)?.state ?? null;
    return state === null || state === 'sent' || state === 'sealed' ? null : state === 'failed' ? 'failed' : 'landed';
  }

  return Object.freeze({ look, worst, check, send, follow, pause: memory.pause, dayEndsMs: memory.dayEndsMs,
    view: () => ({ paidNow: open, perDay, sentToday: memory.sentToday(), onTheWay: memory.marches.filter(m => !m.end).length }),
    /**
     * For the player itself only (a player's bridge shows it to its own player; a resident never writes it down): where the
     * march on offer goes, and this memory's marches with their places. Copies.
     */
    places: () => ({
      next: planned ? { id: planned.id, to: { ...planned.to } } : null,
      marches: memory.marches.map(m => ({ host: m.host, kind: m.kind, to: { ...m.to }, troops: m.troops, turn: m.turn, arriveBell: m.arriveBell, end: m.end ?? null })),
    }) });
}
