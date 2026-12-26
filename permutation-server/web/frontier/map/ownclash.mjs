// The clashes of the viewer's own host where it STANDS (a conquest season).
//
// A march on a keep of 100 defenders is fought over two turns on chain (the
// local test chain, 2026-10-11: the keep's troops 100 → 8 in the arrival
// turn's clash record, 8 → 0 in the next turn's). The page's notifications
// (hud/feed.mjs) tell the first, by the march that arrived, and tell the
// clashes of the provinces the viewer has a village in. The second record is
// of neither kind: the host is a resident of another nation's province by
// then. So the second turn passed unseen, and a viewer could not tell who won
// before the hold began.
//
// This module gives every such record its place among the turn's own
// results: a CLASH record with an engagement, in a province the page's own
// notifications do not tell, in which a host of the viewer's fought as a
// resident. It reads that record's own report, stages the scene from it
// (people/battle.mjs, in the turn's order: fx/stage.mjs `feed` → `turn:scene`
// → the page's playBattle) and says the result in the turn's card and in the
// notifications, with the record's own 見る and 報告. Nothing is staged for a
// record without an engagement, and nothing the report does not say is said.
//
// A scene of this kind has ONE start: its cue. The page also starts, on its
// own and without the camera, the clash of any province it has loaded when
// that clash is new (app.mjs autoBattles); for these scenes that start is
// called off here (`battle:ask`), or the scene would play twice.
//
// It is mounted with the keeps (map/keepmount.mjs), so it runs only where a map is, on a conquest season and (fix-loop32)
// in a sample world's arrival-control territory (the walletless demo: map/keepmount.mjs ownClashOn). It sends no order.
import { FS, invalidate } from '../fstate.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { hostParts, hostId } from '../faddr.mjs';
import { decode } from '../fcodec.mjs';
import { fromBase64 } from '../../sdk/bytes.mjs';
import { createHerald } from '../herald.mjs';
import { config } from '../config.mjs';
import { bus as pageBus } from '../fx/bus.mjs';
import { battleScene, BATTLE_SPEEDS, PHASE } from '../people/battle.mjs';
import { troopsOf } from '../fmarch.mjs';
import { noticeProvince } from '../hud/place.mjs';
import { said } from '../hud/words.mjs';
import { decodeClashOut, fromInputsRequest, outcomeDigest } from '../screens/report.mjs';

const int = Number.isInteger;
/** The notifications kept (hud/feed.mjs FEED_MAX). */
const FEED_KEEP = 60;
/** How often, and how many times, a record's report is asked for before it is given up (the report is written a moment after the record). */
const RETRY_MS = 1500, RETRIES = 20;
/** A scene the turn's order has just cued is the page's to start for this long (the page reads the report first). */
const CUE_SECS = 20;

/** Whether host `id` is one of the viewer's: its home is one of the viewer's villages. */
export function ownHost(fs, id) {
  try { const h = hostParts(id); return !!h && (fs?.holdings ?? []).some(o => o.p === h.p && o.q === h.q && o.site === h.site); } catch { return false; }
}

/**
 * Whether the page's own notifications tell the clash of (p, q) at `bell` (hud/feed.mjs): a province the viewer has a
 * village in (the `cl:` line), or the destination of a march of this browser that arrives at that very turn (`rs:`).
 */
export function feedTells(fs, p, q, bell) {
  return (fs?.holdings ?? []).some(h => h.p === p && h.q === q)
    || (fs?.marches ?? []).some(m => m.dest && m.dest.p === p && m.dest.q === q && (m.entry?.arriveBell ?? m.transit?.arriveBell) === bell);
}

const sidesOf = t => [...(t?.attackers ?? []), ...(t?.defenders ?? [])];

/**
 * The viewer's own part in a scene (people/battle.mjs battleScene), or null: `{tile, me, foes, keep}`. `me`: the rows
 * of the viewer's hosts on the first tile where one of them stood as a RESIDENT (a host that arrived in this very
 * turn is the march's own line, and is left to it); `foes`: the rows of the other side there; `keep`: the keep's own
 * defenders among them, or null.
 */
export function ownPart(fs, scene) {
  for (const t of scene?.tiles ?? []) {
    const inA = (t.attackers ?? []).some(s => ownHost(fs, s.id)), list = inA ? t.attackers : t.defenders ?? [];
    const me = list.filter(s => ownHost(fs, s.id));
    if (!me.length || me.some(s => s.kind === 'arrival')) continue;
    const foes = inA ? t.defenders ?? [] : t.attackers ?? [];
    // (a host of the viewer's own nation that arrives on the tile is no foe: an ally's march to the keep the viewer holds)
    if (!foes.some(s => s.faction !== me[0].faction)) continue;
    return { tile: t.idx, me, foes, keep: foes.find(s => s.keep) ?? null, attacking: inA };
  }
  return null;
}

/**
 * The line that tells such a clash, from the scene's rows alone. A keep's last defenders beaten is said plainly, with
 * who holds the keep's tile now: this is where the hold of the keep begins.
 */
export function ownClashText(fs, { p, q, bell }, part) {
  const lost = part.me.every(s => Number.isFinite(s.before) && Number.isFinite(s.after)) ? part.me.reduce((n, s) => n + Math.max(0, s.before - s.after), 0) : null;
  const stays = part.me.some(s => s.fate === 'Stays' && s.after !== 0);
  if (part.keep && part.keep.after === 0 && stays) return L`州 ${p},${q} の砦の守備兵を、あなたの軍勢が破りました。軍勢は砦のマスを押さえています（ターン ${fmtNum(bell)}）`;
  if (part.keep && Number.isFinite(part.keep.after)) return L`州 ${p},${q} の砦の守備兵と、あなたの軍勢が戦いました。守備兵は残り ${fmtNum(part.keep.after)}（ターン ${fmtNum(bell)}）`;
  // (verify-pr270: a notice — the feed's `cl:` line — says a province one way, 「州 x,y」 / "Province x,y": hud/place.mjs noticeProvince)
  const where = noticeProvince(p, q);
  // (demo-design-batch, owner r0ze 2026-11-29 Q-FL33-2 "yes": a host pushed out of the tile — retreated, troops left — is
  //  told with the rest that went home; "30 troops lost" alone read as the whole host. verify-pr346: a Withdrew host is NOT
  //  home — it fell back to an adjacent friendly hex of the same province (rules clash.rs Fate::Withdrew, fi18n 「隣へ退いた」),
  //  so it keeps the plain line)
  const home = lost !== null ? part.me.filter(s => s.fate === 'Retreated' && s.after > 0).reduce((n, s) => n + s.after, 0) : 0;
  const withdrew = part.me.some(s => s.fate === 'Withdrew' && s.after > 0);
  if (home > 0 && !stays && !withdrew) return L`${where}で、あなたの軍勢が戦いました（ターン ${fmtNum(bell)}・${fmtNum(lost)} 兵を失いました）。軍勢はマスから押し出され、残りの ${fmtNum(home)} 兵は村へ戻りました`;
  return lost !== null ? L`${where}で、あなたの軍勢が戦いました（ターン ${fmtNum(bell)}・${fmtNum(lost)} 兵を失いました）` : L`${where}で、あなたの軍勢が戦いました（ターン ${fmtNum(bell)}）`;
}

/**
 * (fix-loop31, LP31 BREAK-3) What was left of one of the viewer's own rows `s` of a scene: the herald's recomputed fate
 * of that fighter where the report has one (`fighters`: the report's `decoded.fighters`, given only when its
 * `heraldCheck` is "match" — the chain's own outcome), else the scene's. A host that RETREATED from the tile is not in
 * the roster of a Province read a few turns later (it went home: OP_LEAVE, its troops back in the village's reserve),
 * and the scene counts it as fallen: the defender's notice read 「452 兵を失いました」 for a retreat whose report says
 * 68 / 452. Without the herald's fates, a row the scene says fell in a Province read later than the turn right after
 * the clash is not known (no number is said).
 */
export function ownRowAfter(s, { bell, after = null, fighters = null } = {}) {
  const f = (fighters ?? []).find(x => String(x?.id) === String(s.id) && !!x.arrival === (s.kind === 'arrival'));
  if (f && Number.isFinite(Number(f.troops))) return { ...s, after: Math.min(troopsOf(Number(f.troops)), s.before), fate: f.fate ?? s.fate };
  const late = !!after && int(after.resolvedNext) && int(bell) && after.resolvedNext > bell + 1;
  return late && s.after === 0 && s.kind !== 'arrival' ? { ...s, after: null, fate: null } : s;
}

/**
 * (fix-loop33, loop-play33 BREAK-3) The fighters' fates of a clash from the record's own bytes, resolved by this page's
 * kernel (`resolve_from_inputs`, the call of "Verify in this browser"), in the shape of the herald's `decoded.fighters`
 * — only when the outcome hashes to the record's own outcome digest; null otherwise (no kernel, no bytes, another digest).
 * The sample world's report names no fighters: a host pushed out of a castle's province, which the page then stops
 * reading, had a notice without a number, and only after every retry had passed.
 */
export function recomputedFighters(kernel, report, bell) {
  const out = recordOutcome(kernel, report, bell);
  return out ? out.fighters.map(f => ({ id: String(f.id), arrival: !!f.arrival, troops: f.troops, fate: f.fate.kind, engaged: !!f.engaged })) : null;
}

/**
 * (fix-577) The whole outcome of a clash from the record's own bytes, resolved by this page's kernel and held to the
 * record's outcome digest (as recomputedFighters): `{fighters, garrisons, engagements}`, or null.
 */
export function recordOutcome(kernel, report, bell) {
  try {
    const want = report?.outcomeDigest, seedHex = report?.seed;
    if (!kernel || typeof want !== 'string' || typeof seedHex !== 'string' || !/^[0-9a-f]{64}$/i.test(seedHex) || !report.province_before_b64 || !report.inputs_b64) return null;
    const seed = Uint8Array.from(seedHex.match(/../g), x => parseInt(x, 16));
    const r = kernel.call('resolve_from_inputs', fromInputsRequest({ provinceBytes: fromBase64(report.province_before_b64), inputsBytes: fromBase64(report.inputs_b64), bell, seed }));
    if (!r.ok || r.status !== undefined) return null;
    const out = decodeClashOut(r.value);
    if (out.digest !== want.toLowerCase() || outcomeDigest(out.outcome) !== out.digest) return null;
    return out.outcome;
  } catch { return null; }
}

/**
 * (fix-577) The Province right after turn `bell` as far as the page holds it: `now` only when it has resolved that turn
 * and no later clash has been resolved there since (the report's own rule, app.mjs openReport); else null. A reading
 * after a later clash has that clash's losses in it, not this one's.
 */
export function provinceAfterTurn(now, bell) {
  return now && int(now.resolvedNext) && now.resolvedNext > bell && (now.resolveSummary?.bell ?? bell) <= bell ? now : null;
}

/** A keep's garrison id in a clash's outcome (screens/report.mjs KEEP_GARRISON_ID_BASE) and a camp's (CAMP_ID_BASE). */
const KEEP_ID_BASE = 0xFFFF_FFFF_FFFE_FFFFn, CAMP_ID_BASE = 0xFFFF_FFFF_FFFF_FFFFn;
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };

/**
 * (fix-577) The Province right after turn `bell`, made from the Province before it (the report's own copy) and the
 * record's outcome (recordOutcome): each host of the outcome with the troops it had left (gone when Destroyed), each
 * village's garrison, the camp (cleared when nothing is left or the attackers hold its tile) and a keep's defenders
 * with theirs. Only what fought is changed; null without both.
 */
export function provinceFromOutcome(before, outcome, bell) {
  if (!before || !outcome) return null;
  const hosts = new Map((outcome.fighters ?? []).filter(f => !f.arrival).map(f => [String(f.id), f]));
  const garrisons = new Map((outcome.garrisons ?? []).map(g => [String(g.id), g]));
  let destroyed = 0;
  const entries = (before.entries ?? []).map(e => {
    const f = e.state === 1 ? hosts.get(String(e.id)) : null;
    if (!f) return e;
    if (f.fate?.kind === 'Destroyed') { destroyed += 1; return { ...e, state: 0, troops: 0 }; }
    return { ...e, troops: Math.min(Number(f.troops), Number(e.troops)) };
  });
  destroyed += (outcome.fighters ?? []).filter(f => f.arrival && f.fate?.kind === 'Destroyed').length;
  const siteMirror = (before.siteMirror ?? []).map((m, j) => {
    if (!m || m.state !== 1) return m;
    const g = garrisons.get(String(hostId({ p: before.p, q: before.q, site: j, gen: m.gen, seq: 0 })));
    return g ? { ...m, garrison: Math.min(Number(g.troops), Number(m.garrison)) } : m;
  });
  let camp = before.camp;
  if (camp?.state === 1) {
    const g = garrisons.get(String(CAMP_ID_BASE - big(camp.gen)));
    if (g) camp = Number(g.troops) === 0 || g.attackersHold ? { ...camp, state: 0, troops: 0 } : { ...camp, troops: Math.min(troopsOf(Number(g.troops)), Number(camp.troops)) };
  }
  let keep = before.keep;
  if (keep) {
    const g = garrisons.get(String(KEEP_ID_BASE - big(keep.gen)));
    if (g) keep = { ...keep, troops: Math.min(troopsOf(Number(g.troops)), Number(keep.troops)) };
  }
  return { ...before, entries, siteMirror, camp, keep, resolvedNext: bell + 1, resolveSummary: { ...(before.resolveSummary ?? {}), bell, destroyed } };
}

/**
 * (fix-577, verify-pr577b F-1) The scene of a clash for a replay, every side's "after" the record's own: the Province
 * after the turn made from the record (provinceFromOutcome) where this page's kernel recomputes the record's outcome,
 * else the page's reading of the province only while it is still the one right after that turn (provinceAfterTurn).
 * The hosts are then laid over with the record's fates (the herald's `decoded.fighters` when its check matched, else
 * the recompute's) — ownRowAfter, which also leaves a host gone from a later reading unknown rather than fallen.
 * (The demo, turn 73: Ember's arrival 120 → 95 against Borealis 110 → 86, "Ember held the field". A replay pressed once
 *  the province had been read at turn 76 took that reading as the turn's "after": the Borealis host had left, so it
 *  read −110, Destroyed, "Ember wins".)
 * `now`: the page's own reading of the province (or null); `report`: the herald's clash report; `kernel`: the page's.
 */
export function recordScene({ p, q, bell, inputs, before = null, now = null, report = null, kernel = null, ownTiles = null }) {
  const outcome = recordOutcome(kernel, report, bell);
  const after = provinceFromOutcome(before, outcome, bell) ?? provinceAfterTurn(now, bell);
  const scene = battleScene({ p, q, bell, inputs, before, after, ownTiles });
  if (!scene) return null;
  const named = report?.heraldCheck === 'match' && Array.isArray(report?.decoded?.fighters) && report.decoded.fighters.length ? report.decoded.fighters : null;
  const fighters = outcome ? outcome.fighters.map(f => ({ id: String(f.id), arrival: !!f.arrival, troops: f.troops, fate: f.fate.kind })) : named;
  // (without the record's outcome: a host gone from the roster of the page's reading fell in the clash only as far as that
  //  reading's own count of the destroyed covers it — a host bounced or retreated off the tile is gone from it too; the
  //  report's rule, screens/report.mjs recordRows. Otherwise what was left of it is not known, and nothing is said)
  if (!outcome && after) {
    const all = scene.tiles.flatMap(t => [...(t.attackers ?? []), ...(t.defenders ?? [])]);
    const gone = all.filter(s => s.kind === 'resident' && s.after === 0), fell = all.filter(s => s.kind === 'arrival' && s.fate === 'Destroyed').length;
    const d = after.resolveSummary?.bell === bell ? Number(after.resolveSummary.destroyed ?? NaN) : NaN;
    if (gone.length && !(Number.isInteger(d) && d >= fell + gone.length)) for (const s of gone) { s.after = null; s.fate = null; }
  }
  const host = s => s.kind === 'arrival' || s.kind === 'resident' ? ownRowAfter(s, { bell, after, fighters }) : s;
  for (const t of scene.tiles) { t.attackers = (t.attackers ?? []).map(host); t.defenders = (t.defenders ?? []).map(host); }
  return scene;
}

/** Whether the notice of this clash can be written whole without the province after the turn: every own row has its fate in `fighters`, and no keep's defenders (told from that province) are among the foes. */
export function toldByFates(fs, { p, q, bell, inputs, before, fighters }) {
  if (!fighters?.length) return false;
  const scene = battleScene({ p, q, bell, inputs, before, after: null }), part = scene ? ownPart(fs, scene) : null;
  return !!part && !part.keep && part.me.every(s => fighters.some(f => String(f?.id) === String(s.id) && !!f.arrival === (s.kind === 'arrival') && Number.isFinite(Number(f.troops))));
}

/**
 * The notification of such a clash, or null when the record is not one of them: `{id: 'cl:P,Q,bell', kind: 'battle',
 * bell, p, q, tile, battle: {p, q, bell}, text, residents}` (the id and the shape of hud/feed.mjs's own `cl:` line, so
 * that the two are one line wherever both are made). `report`: the herald's clash report (`inputs_b64`,
 * `province_before_b64`); `after`: the Province after that turn, or null when the page does not have it yet.
 */
export function ownClashItem(fs, { p, q, bell, inputs, before, after, fighters = null }) {
  const scene = battleScene({ p, q, bell, inputs, before, after });
  const found = scene ? ownPart(fs, scene) : null;
  if (!found) return null;
  const part = { ...found, me: found.me.map(s => ownRowAfter(s, { bell, after, fighters })) };
  return { id: `cl:${p},${q},${bell}`, kind: 'battle', bell: fs?.nowBell ?? bell, p, q, tile: part.tile, battle: { p, q, bell }, ...said(() => ownClashText(fs, { p, q, bell }, part)), residents: !!scene.residents };
}

/** How many of the viewer's own clashes the page keeps (hud/feed.mjs OWN_CLASHES_MAX). */
const OWN_CLASHES_KEEP = 24;
/** `list` (the page's `ownClashes`, newest first) with clash `c` `{p, q, tile, bell}` — once. */
export function withOwnClash(list, c) {
  const out = [...(list ?? [])];
  if (!out.some(x => x.p === c.p && x.q === c.q && x.bell === c.bell)) out.push(c);
  return out.sort((a, b) => b.bell - a.bell).slice(0, OWN_CLASHES_KEEP);
}

/** The CLASH records of the log the page has read that had an engagement: `[{p, q, bell}]`. */
export function foughtClashes(chronicle) {
  const out = [];
  for (const x of chronicle ?? []) {
    const r = x?.record ?? x;
    if (r?.name !== 'CLASH' || !(Number(r.engagements ?? 1) > 0)) continue;
    const c = { p: Number(r.p), q: Number(r.q), bell: Number(r.bell) };
    if (int(c.p) && int(c.q) && int(c.bell)) out.push(c);
  }
  return out;
}

/** The tiles of a scene that would be staged as a fight: both sides have somebody (people/battle.mjs battlePlan). */
const fightTiles = scene => (scene?.tiles ?? []).filter(t => (t.attackers ?? []).length > 0 && (t.defenders ?? []).length > 0);
/** Whether every tile a scene would stage as a fight has one nation alone on it: nobody there is anybody's foe. */
export function noFight(scene) {
  const fights = fightTiles(scene);
  return fights.length > 0 && fights.every(t => new Set(sidesOf(t).map(s => s.faction)).size < 2);
}

/**
 * Whether the clash of (p, q) at `bell` had an engagement: the log's own CLASH record where the page has read it,
 * else the count in the herald's report of it; null while neither says. A turn in which hosts only stood on a tile,
 * or an ally arrived on it, is logged as a clash with no engagement, and is no battle.
 */
export function engagedIn(chronicle, { p, q, bell }, report = null) {
  for (const x of chronicle ?? []) {
    const r = x?.record ?? x;
    if (r?.name === 'CLASH' && Number(r.p) === p && Number(r.q) === q && Number(r.bell) === bell) return Number(r.engagements ?? 1) > 0;
  }
  const n = report?.decoded?.engagements;
  return int(n) ? n > 0 : null;
}

/** Whether the page's own reading of province (p, q) has a host of the viewer's in it. */
export function ownHostIn(fs, p, q) {
  const pr = fs?.provinces?.get?.(`${p},${q}`)?.province;
  return (pr?.entries ?? []).some(e => e.state !== 0 && ownHost(fs, e.id));
}

/**
 * Mount the watch. `sync()` is called once a frame by the keeps' feed (map/keepmount.mjs) while the season is a
 * conquest season (`enabled`: nothing is told, asked for or called off elsewhere). Returns `{sync, off, told}` (`told`:
 * the records that are settled, told or found to be no battle of the viewer's); tests
 * give their own `state`, `clash`, `bus`, `now` and `later`.
 */
export function mountOwnClash({ state = () => FS, enabled = () => true, bus = pageBus, clash = null, now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000, later = (fn, ms) => globalThis.setTimeout?.(fn, ms), redraw = () => invalidate('panel') } = {}) {
  let herald = null;
  const read = clash ?? ((p, q, bell) => { herald = herald ?? createHerald({ base: config().herald }); return herald.clash(p, q, bell); });
  const keyOf = c => `${c.p},${c.q},${c.bell}`;
  let known = null, lastLog = null;   // the CLASH records already seen ("p,q,bell"); null until the first reading, which is not news
  const told = new Set(), asked = new Set(), cued = new Map(), camera = new Map();   // camera: "p,q,bell" → whether its cue's start comes with the camera
  const live = fs => (fs?.mode ?? 'play') === 'play' && !!fs.citizen && !!enabled(fs);

  /** Read the record's report and, if a host of the viewer's fought in it where it stood, tell it and give its scene a place in the turn's order. */
  async function consider(c, tries = 0) {
    const key = keyOf(c), fs = state();
    if (told.has(key) || !live(fs) || feedTells(fs, c.p, c.q, c.bell)) { asked.delete(key); return false; }
    let item = null, ready = false;
    try {
      const r = await read(c.p, c.q, c.bell);
      // (no scene and no notice for a record with no engagement; one whose engagement is not known yet is asked again)
      const fought = r?.ok !== false && r?.inputs ? engagedIn(state().chronicle, c, r.report) : null;
      if (fought === false) { asked.delete(key); told.add(key); return false; }
      if (fought === true) {
        let before = null;
        try { before = r.report?.province_before_b64 ? decode('Province', fromBase64(r.report.province_before_b64)) : null; } catch { before = null; }
        const now = state().provinces?.get?.(`${c.p},${c.q}`)?.province ?? null, after = now && now.resolvedNext > c.bell ? now : null;
        // (what was lost is told from the province after the turn: asked again until the page has read it. A clash with
        // arrivals can be told without it in the end: who came is in the record's own inputs)
        // (fix-loop31: the herald's fates of the fighters, where its recompute matched the chain's outcome digest;
        //  fix-loop33: where the report names none, this page's own recompute of the same record, held to the same digest)
        const named = r.report?.heraldCheck === 'match' && Array.isArray(r.report?.decoded?.fighters) ? r.report.decoded.fighters : null;
        const fighters = named?.length ? named : recomputedFighters(state().kernel, r.report, c.bell) ?? named;
        ready = !!after || toldByFates(state(), { ...c, inputs: r.inputs, before, fighters }) || (tries >= RETRIES && (r.inputs.arrivals ?? []).some(a => a.present === 1 || a.present === true));
        if (ready) item = ownClashItem(state(), { ...c, inputs: r.inputs, before, after, fighters });
      }
    } catch (e) { globalThis.console?.warn?.('frontier own clash:', e); }
    if (!ready && tries < RETRIES) { later(() => { consider(c, tries + 1); }, RETRY_MS); return false; }
    asked.delete(key);
    if (!item || told.has(key)) return false;
    told.add(key);
    const f = state(), speed = BATTLE_SPEEDS[f.ui?.battleFx ?? 'normal'] || 0;
    // (the notifications' own list, as app.mjs keeps it: newest first, one line an id)
    if (!(f.feed ?? []).some(x => x.id === item.id)) f.feed = [{ ...item, at: Date.now() }, ...(f.feed ?? [])].slice(0, FEED_KEEP);
    // (fix-loop31, LP31 BREAK-3: the clash is the viewer's own — it goes on its list of clash reports too, as a march's
    //  resolved clash does: hud/feed.mjs ownClashesFrom. A host that stood on its own nation's keep and fought there as a
    //  resident had its report only behind this notice's 報告)
    f.ownClashes = withOwnClash(f.ownClashes, { p: c.p, q: c.q, tile: item.tile ?? null, bell: c.bell });
    camera.set(key, speed > 0 && !!f.ui?.autoPan);
    bus.emit('feed', { turn: f.nowBell ?? item.bell, fresh: [{ ...item, faction: f.citizen?.faction ?? null,
      ...(speed > 0 ? { scene: (item.residents ? PHASE.end - PHASE.deploy : PHASE.end) / speed, focus: !!f.ui?.autoPan } : {}) }] });
    redraw();
    return true;
  }
  const ask = c => { const key = keyOf(c); if (told.has(key) || asked.has(key)) return; asked.add(key); consider(c); };

  // the provinces a host of the viewer's has been seen in ("p,q"): a host that fell in a clash is in no roster once the
  // page has read the province after that turn, and its last clash is the viewer's own all the same
  const stoodIn = new Set();
  /** Once a frame: the CLASH records that are new since the last look (the log is read once a poll: nothing is done between polls). */
  function sync() {
    const fs = state();
    if (!live(fs) || !fs.chronicle || fs.chronicle === lastLog) return;
    lastLog = fs.chronicle;
    const list = foughtClashes(fs.chronicle);
    const was = new Set(stoodIn);
    for (const [key, env] of fs.provinces ?? []) if ((env?.province?.entries ?? []).some(e => e.state !== 0 && ownHost(fs, e.id))) stoodIn.add(key);
    if (!known) { known = new Set(list.map(keyOf)); return; }
    for (const c of list) {
      const key = keyOf(c);
      if (known.has(key)) continue;
      known.add(key);
      if (!feedTells(fs, c.p, c.q, c.bell) && (was.has(`${c.p},${c.q}`) || ownHostIn(fs, c.p, c.q))) ask(c);
    }
  }

  const offs = [
    // the turn's order has come to a scene: the page starts it now (a start that follows is that one)
    bus.on('turn:scene', x => { if (x?.battle) cued.set(keyOf(x.battle), now()); }),
    // a scene is about to be staged (fx/stage.mjs asks before it stages): one of these, begun without the camera and
    // not by its cue, is called off and given its place in the turn's order instead. A start WITH the camera is the
    // cue's own where the option sends the camera, or the player's 見る: never called off. Where the option is off the
    // cue's own start comes without the camera too: that one start after the cue is let through (seen on the local
    // test chain, 2026-10-11: the page's own start came 0.4 s after the cue's and began the scene again, small)
    bus.on('battle:ask', a => {
      const fs = state(), sc = a?.play?.scene;
      if (!sc || a.focus || !live(fs) || !int(sc.p) || !int(sc.q) || !int(sc.bell)) return;
      // (no battle at all: the tiles the scene would stage as a fight have one nation alone on them — an ally's host
      // arriving where a host stands, as the film's second wallet does at the keep the first one holds —, or the log
      // says that turn had no engagement. The page's own start staged such a turn as a clash; it is called off)
      if (noFight(sc) || (fightTiles(sc).length > 0 && engagedIn(fs.chronicle, sc) === false)) { a.hold = true; return; }
      if (feedTells(fs, sc.p, sc.q, sc.bell) || !ownPart(fs, sc)) return;
      const key = keyOf(sc), t = cued.get(key);
      if (t !== undefined && now() - t < CUE_SECS && camera.get(key) === false) { cued.delete(key); return; }
      a.hold = true;
      if (known) known.add(keyOf(sc));
      ask({ p: sc.p, q: sc.q, bell: sc.bell });
    }),
  ];
  return { sync, told, off() { for (const f of offs) f(); } };
}
