// WHAT BECAME OF THE SEAT'S OWN — for the seat at the Match Port (screens/warport.mjs): its armies' arrivals and battles,
// its caravans and its aid, the marker, the council's count, what lies near the marker. The page raises a notice for each
// of these and opens the report of a battle with both sides' troops; the Port named the kind `battle` and never made one: an
// army was in the state one turn and gone the next, and nothing said why.
//
// It reads the world's own records: a turn's battle in a province (the CLASH record with the province before it and the
// file of the province after it, the very bytes the page's report is drawn from) and the logs behind the page's goal card.
// Of a battle only the tiles where the seat has troops are told, with everyone who was there. Every value is a number, an
// id or a word of a closed list; nothing is written. PURE of files, clock and network.
import { lootOf } from './demoeconomy.mjs';
import * as R from './rules.mjs';
import { homeOf, named } from './warport-paths.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { hostParts } from '../../permutation-server/web/frontier/faddr.mjs';
import { locate } from '../../permutation-server/web/frontier/fgeo.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';

/** The world's record of a turn's battle in one province (its log's kind 41, CLASH). */
const CLASH = 41;
/**
 * What became of an army: it stands there; it came, was thrown back and comes home, still an army (into the reserve when
 * the village's province has no room for one more); it stood there, lost, and stepped to a tile beside it where another
 * army of its nation stands (`to`); it stood there, was thrown off (or was sent home that turn) and what is
 * left of it is in the reserve; it had its orders to leave and is on its march; nothing is left of it.
 */
export const FATES = Object.freeze(['stays', 'goes-home', 'steps-aside', 'reserve', 'marches', 'destroyed']);
const whole = milli => Math.floor(milli / R.MILLI);
const same = (a, b) => a.p === b.p && a.q === b.q && a.tile === b.tile;
const atHex = h => { const l = locate(h.q, h.r); return { p: l.p, q: l.q, tile: l.idx }; };

/** `{live, seat, posted, ways}` (`ways`: createPaths' reading) → `since(s)`: the events since the last call, over a summary `s` (live.summary()). */
export function createNews({ live, seat, posted, ways }) {
  const T = b => b - posted;
  const read = { record: -1, economy: 0, exploration: 0, diplomacy: 0, finds: 0 };
  const file = path => live.herald(path)?.body ?? null;

  /** Everyone who fought or stood in province p,q in the turn of bell b: `[{tile, nation (null: barbarians), unit, before, after (thousandths), fate, to? (the tile it stepped to), host?, garrison?, came, ordered? (it had an order of its own nation to leave)}]`. */
  function sides(p, q, b) {
    const report = file(`/h/clash/${p},${q}/${b}`), closed = file(`/h/province/${p},${q}/${b}`);
    if (!report?.province_before_b64 || !closed?.bytes) return { rows: [], report };
    const before = decode('Province', fromBase64(report.province_before_b64)), after = decode('Province', fromBase64(closed.bytes)), rows = [];
    for (const e of before.entries) {
      if (e.state !== R.ES.ROSTER) continue;
      const now = after.entries.find(x => x.state !== R.ES.FREE && String(x.id) === String(e.id)), left = now ? Math.min(now.troops, e.troops) : 0;
      const fate = left < R.DESTROYED_BELOW ? 'destroyed' : now.state === R.ES.DEPARTED ? (now.pendOp === R.OP.LEAVE ? 'reserve' : 'marches') : now.tile !== e.tile ? 'steps-aside' : 'stays';
      rows.push({ tile: e.tile, nation: e.faction, unit: e.unit, before: e.troops, after: left, fate, ...(fate === 'steps-aside' ? { to: now.tile } : {}), host: String(e.id), came: false, ordered: e.pendOp !== R.OP.NONE });
    }
    for (const a of decode('ClashInputs', fromBase64(report.inputs_b64)).arrivals) {
      if (a.present !== 1) continue;
      const fate = a.fate === R.FATE.DESTROYED || a.troopsAfter < R.DESTROYED_BELOW ? 'destroyed' : a.fate === R.FATE.BOUNCED || a.fate === R.FATE.RETREATED ? 'goes-home' : 'stays';
      rows.push({ tile: a.tile, nation: a.faction, unit: a.unit, before: a.troops, after: fate === 'destroyed' ? 0 : a.troopsAfter, fate, host: String(a.hostId), came: true });
    }
    before.siteMirror.forEach((m, i) => {
      if (m?.state !== 1 || !(m.garrison > 0)) return;
      const left = Math.min(m.garrison, after.siteMirror[i]?.garrison ?? 0);
      rows.push({ tile: before.sites[i], nation: m.faction, unit: 0, before: m.garrison, after: left, fate: left > 0 ? 'stays' : 'destroyed', garrison: true, came: false });
    });
    const c = before.camp;
    if (c?.state === 1) { const left = after.camp?.state === 1 ? Math.min(c.troops, after.camp.troops) : 0; rows.push({ tile: c.tile, nation: null, unit: null, before: c.troops * R.MILLI, after: left * R.MILLI, fate: left > 0 ? 'stays' : 'destroyed', came: false }); }
    return { rows, report };
  }

  /** What a place is to the seat, in the words of a march's `to`: `{place: 'castle', nation: 1}`; `{}` for open ground. */
  function placeOf(at, s, camp) {
    const castle = s.goal.castles.find(c => same(c, at)), x = s.goal.exploration;
    return castle ? { place: 'castle', nation: castle.nation } : x?.marker && same(x.marker, at) ? { place: 'marker' } : camp ? { place: 'camp' } : same(homeOf(s), at) ? { place: 'home' }
      : (x?.legs ?? []).some(l => l.last === false && same(l, at)) ? { place: 'stop' } : {};
  }

  /** The seat's battles and arrivals in one CLASH record. */
  function battles({ p, q, bell }, s) {
    const { rows, report } = sides(p, q, bell), out = [];
    // (the seat's own: raised in its village, or its village's garrison)
    const [hp, hq, site] = s.me.village, home = homeOf(s), born = r => { const h = hostParts(r.host); return h?.p === hp && h.q === hq && h.site === site; };
    const own = r => r.nation === seat && (r.garrison ? same({ p, q, tile: r.tile }, home) : born(r));
    const told = r => ({ ...(own(r) && r.host ? { host: r.host } : {}), ...(own(r) ? {} : { nation: r.nation }), ...(r.garrison ? { garrison: true } : {}), ...(r.unit === null ? {} : { unit: r.unit }), troops: whole(r.before), left: whole(r.after), fate: r.fate, ...(r.to === undefined ? {} : { to: { p, q, tile: r.to } }) });
    for (const tile of [...new Set(rows.filter(own).map(r => r.tile))].sort((a, b) => a - b)) {
      const there = rows.filter(r => r.tile === tile), yours = there.filter(own), others = there.filter(r => !own(r)), fought = there.some(r => r.after < r.before);
      // (nobody lost anything: an army of the seat's that came is told, and one that had to leave: six stand on a tile at
      // most, and when another comes the smallest goes home whole. One that only stood there is not, nor one the seat sent off)
      const who = fought ? yours : yours.filter(r => r.came || (r.fate !== 'stays' && !r.ordered));
      if (!who.length) continue;
      const loot = report.demoCamp?.tile === tile && report.demoCamp.winner?.viewer ? Object.fromEntries(Object.entries(report.demoCamp.loot).filter(([, n]) => n > 0)) : null;
      out.push({ turn: T(bell), kind: fought ? 'battle' : 'army-arrived', at: { p, q, tile }, ...placeOf({ p, q, tile }, s, there.some(r => r.nation === null)), yours: who.map(told), ...(others.length ? { others: others.map(told) } : {}), ...(loot ? { loot } : {}) });
    }
    return out;
  }

  /** What an army of the seat's takes from a caravan with the load `cargo`: the rules' share of it, in the War as food (demowar.mjs `lootAs`). */
  const lootNamed = (rules, cargo) => { const k = lootOf(rules, cargo); return rules.lootAs === 'food' ? { food: k.reduce((a, n) => a + n, 0) } : named(k); };
  /** The seat's caravans, and those its armies took (`loot`: lootNamed; the world drops what the stores have no room for and writes that down nowhere). */
  function caravan(x, s) {
    if (x.kind === 'delivered' && x.nation === seat) return { turn: T(x.bell), kind: 'caravan-delivered', goods: named(x.cargo) };
    if (x.kind !== 'taken' || !(x.nation === seat || x.mine)) return null;
    return { turn: T(x.bell), kind: 'caravan-taken', a: x.nation, b: x.by, at: atHex(x.tile), goods: named(x.cargo), ...(x.mine ? { loot: lootNamed(s.goal.economy.rules, x.cargo) } : {}) };
  }
  /** The marker: who lost it and after how many turns, who holds it now. */
  function marker(x, before) {
    if (x.kind === 'lost') return { turn: T(x.bell), kind: 'marker-changed', a: x.nation, held: x.held, ...(x.by === null ? {} : { b: x.by }) };
    return x.kind !== 'planted' || (before?.kind === 'lost' && before.bell === x.bell && before.by === x.nation) ? null : { turn: T(x.bell), kind: 'marker-changed', b: x.nation };
  }
  /** The seat's aid and its mediations, and every meeting of the council (`counts`: the votes counted for each nation, bought and struck ones included). */
  function council(x) {
    const turn = T(x.bell);
    if (x.kind === 'session') return { turn, kind: 'council-session', chosen: x.chosen, counts: [...x.total], inRow: x.streak };
    if (x.kind === 'delivered' && x.from === seat) return { turn, kind: 'aid-delivered', b: x.to, goods: { [ways.aidMaterial(x.mat)]: x.units }, favour: x.favour };
    if (x.kind === 'favour-back' && x.from === seat) return { turn, kind: 'favour-lost', b: x.to, favour: x.favour };
    if (x.kind === 'truce-kept' && x.by === seat) return { turn, kind: 'mediation-kept', a: x.a, b: x.b, favour: x.favour };
    return x.kind === 'truce-broken' && x.by === seat ? { turn, kind: 'mediation-broken', a: x.a, b: x.b } : null;
  }
  /** What appears near the marker once a nation has held it, and what is taken of it; the goods only when the seat got them. */
  function finds(x, s) {
    const f = s.goal.mapChanges?.finds?.find(y => y.id === x.find), at = f && { p: f.p, q: f.q, tile: f.tile };
    if (x.kind === 'finds') return { turn: T(x.bell), kind: 'finds-appeared', finds: x.finds.map(y => ({ what: y.kind, p: y.p, q: y.q, tile: y.tile })) };
    if (x.kind === 'excavated' && at) return { turn: T(x.bell), kind: 'find-taken', what: 'ruin', at, ...(x.nation === seat ? { a: seat, goods: { ...s.goal.mapChanges.rules.ruinCache } } : {}) };
    return x.kind === 'vein' && at ? { turn: T(x.bell), kind: 'find-taken', what: 'vein', at, a: x.nation } : null;
  }

  function since(s) {
    if (!s.me) return [];
    const out = [];
    for (const r of live.records(read.record)) {
      read.record = Math.max(read.record, r.seq);
      if (r.kind === CLASH) out.push(...battles(r.fields, s));
    }
    const log = (key, list, tell) => { for (; read[key] < (list?.length ?? 0); read[key]++) { const e = tell(list[read[key]], s, list[read[key] - 1]); if (e) out.push(e); } };
    log('economy', live.economyLog?.(), caravan);
    log('exploration', live.explorationLog?.(), (x, _, before) => marker(x, before));
    log('diplomacy', live.diplomacyLog?.(), council);
    log('finds', live.mapChangesLog?.(), finds);
    return out.sort((a, b) => a.turn - b.turn);
  }
  return { since };
}
