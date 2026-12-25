// What the page tells a person between two looks, for the Claude player's seat (scripts/playtest/seat.mjs): its notices
// about the five ways to win (demo/src/goalhud.mjs goalAlerts), the lines its chronicle writes about the player's caravans
// and technologies (demo/src/pathchron.mjs), and the reports of the player's own battles and arrivals, read as the page
// reads them (map/ownclash.mjs recordScene: the world's clash record with that record's own outcome laid over it) — the
// page's own functions and, where it has them, its own words. READ ONLY. PURE of files and network: the tree's modules are
// handed in (`M`).
//
// (An army that lost its fight and went home is in no list of the province after the turn. Read from that province alone it
// seemed to have fallen: the chair said "destroyed" of armies whose soldiers were back in the reserve, and "0 left" of the
// other side's. What was left of everyone, and what became of them, is the record's to say.)
import { NATION_NAMES as N } from './record.mjs';
import { RESOURCE, UNIT } from './seatwords.mjs';

/** The world's records of a turn's battle or arrivals in one province (its log's kind 41, CLASH), and of how a march ended (kind 34, TRANSIT_SETTLED; outcome 6: turned back before any battle). */
const CLASH = 41, SETTLED = 34, ROUTED = 6;
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * `{live, seat, M, armies, placeAt}` → `since()`: `[{text, stop}]`, what happened since the last call (or since this was
 * made), oldest first; `stop`: something a person would stop at. `armies`: host id → its number; `going`: host id →
 * `{p, q, tile, arriveTurn}`, its march; `placeAt(p, q, tile)`: a place in words.
 */
export function createPageNews({ live, seat, M, armies, going = new Map(), placeAt }) {
  const copy = g => JSON.parse(JSON.stringify(g));
  let before = copy(live.goal());
  // (pathEvents gives the last deliveries each time it is asked: those from before this moment are old news)
  const told = new Set(M.pathEvents(before, before).map(e => e.key));
  let seq = Math.max(-1, ...live.records(-1).map(r => r.seq));
  const nation = n => (n === seat ? 'you' : N[n] ?? 'barbarians');
  /**
   * Whether nation n's armies and the player's left each other alone in the battle whose province stood as `land` before it:
   * the world writes the pacts it judged that turn by into the province (`relations`, bit a*8+b). The pact as the page lists
   * it is no answer: on its last turn it is still listed, and the two do fight.
   */
  const partner = (n, land) => n === seat || (Number.isInteger(n) && n >= 0 && n < 6 && ((BigInt(land?.relations ?? 0) >> BigInt(seat * 8 + n)) & 1n) === 1n);

  /** A march of the player's that the world turned back before any battle: all the page says is that the clash there is resolved, and that its report could not be read. */
  function unread(r) {
    const to = r.kind === SETTLED && r.fields.outcome === ROUTED ? going.get(String(r.fields.host_id)) : null;
    return to ? [{ turn: to.arriveTurn, text: `The clash at ${placeAt(to.p, to.q, to.tile)} is resolved (arrivals of turn ${to.arriveTurn}). Its report could not be read. This does not mean there was no clash`, stop: true }] : [];
  }
  /** The turns the world has judged in `records`, province by province, as the page draws its battle report. */
  function scenes(records) {
    const out = [];
    for (const r of records) {
      if (r.kind !== CLASH) continue;
      const { p, q, bell } = r.fields, report = live.herald(`/h/clash/${p},${q}/${bell}`)?.body, after = live.herald(`/h/province/${p},${q}/${bell}`)?.body;
      if (!report?.inputs_b64) continue;
      const province = t => (t ? M.decode('Province', M.bytes(t)) : null);
      const at = { p, q, bell, inputs: M.decode('ClashInputs', M.bytes(report.inputs_b64)), before: province(report.province_before_b64) }, scene = M.recordScene({ ...at, now: province(after?.bytes), report, kernel: M.K });
      // (`arrived`: the scene as the page reads it for its warnings, without the province after the turn: only a turn on which somebody arrived has one)
      if (scene) out.push({ p, q, bell, scene, land: at.before, arrived: M.battleScene({ ...at, after: null }), fought: Number(r.fields.engagements) > 0, camp: report.demoCamp ?? null });
    }
    return out;
  }

  /** What became of an army, in the word of the page's report ("Bounced home"); a garrison and a camp have only their number there. */
  const fateOf = x => (x.fate && x.kind !== 'camp' && x.kind !== 'garrison' ? `, ${String(M.FATE_TEXT[x.fate] ?? x.fate).toLowerCase()}` : '');
  const whose = o => (o.kind === 'camp' ? 'the barbarians' : o.faction === seat ? 'your own guards' : nation(o.faction));

  /** What became of the player's armies on the tiles of one turn's battle. */
  function own({ p, q, bell, scene, land, camp }, posted) {
    const out = [];
    for (const t of scene.tiles) {
      const sides = [...(t.attackers ?? []), ...(t.defenders ?? [])], yours = sides.filter(x => armies.has(x.id)), others = sides.filter(x => !armies.has(x.id)), beside = others.filter(x => x.kind !== 'camp' && partner(x.faction, land)), foes = others.filter(x => !beside.includes(x));
      // (nobody lost anything: an army that came is told, and one that had to leave a full place; one that only stood there is not)
      const gone = x => !!x.fate && x.fate !== 'Stays', fought = sides.some(x => x.after !== null && x.after < x.before), who = fought ? yours : yours.filter(x => x.kind === 'arrival' || gone(x));
      if (!who.length) continue;
      const at = sides.some(x => x.kind === 'camp') ? 'the barbarian camp' : placeAt(p, q, t.idx), turn = bell - posted;
      if (!fought) {
        const stand = others.filter(o => !gone(o)).map(o => (o.kind === 'camp' || o.faction !== seat ? `${o.before} troops of ${nation(o.faction)}` : `${o.before} of your own guards`));
        for (const x of who) out.push({ turn, text: `Your army #${armies.get(x.id)} ${x.kind === 'arrival' ? 'arrived at' : 'was at'} ${at} on turn ${turn}: ${x.before} ${UNIT[x.unit]}${gone(x) ? fateOf(x) : ''}. There was no battle${stand.length ? ` (${stand.join(', ')} stand there)` : ''}`, stop: true });
        continue;
      }
      const mine = who.map(x => `your army #${armies.get(x.id)}, ${x.before} ${UNIT[x.unit]}: ${x.after === null ? 'its losses are not known' : `${x.after} left${fateOf(x)}`}`);
      const loot = camp?.tile === t.idx && camp.winner?.viewer ? Object.entries(camp.loot ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${RESOURCE.includes(k) ? k : RESOURCE[k] ?? k}`) : [];
      const count = o => `${o.before} of ${whose(o)}${o.after === null ? '' : `, ${o.after} left${fateOf(o)}`}`;
      out.push({ turn, text: `Battle at ${at} on turn ${turn} — ${mine.join('; ')}.${beside.length ? ` Beside you ${beside.map(count).join('; ')}.` : ''}${foes.length ? ` Against ${foes.map(count).join('; ')}${loot.length ? '.' : ''}` : ''}${loot.length ? ` Taken from the camp: ${loot.join(', ')}` : ''}`, stop: true });
    }
    return out;
  }

  function since() {
    const g = copy(live.goal()), records = live.records(seq), list = scenes(records), posted = g.posted;
    seq = Math.max(seq, ...records.map(r => r.seq));
    const out = [...list.flatMap(x => own(x, posted)), ...records.flatMap(unread)];
    // (the castles the player holds that were fought on: the page's attackedNow)
    const FS = { provinces: { get: k => { const [p, q] = k.split(',').map(Number); return { bell: Infinity, province: live.province(p, q) }; } } }, attacked = [];
    for (const { p, q, bell, arrived, fought } of list) if (fought && arrived) for (const c of g.castles) {
      if (c.holder === seat && c.p === p && c.q === q && M.castleClashTiles(arrived).includes(c.tile)) attacked.push({ p, q, tile: c.tile, bell, left: M.castleGuards(FS, g, bell).get(c.nation) ?? null, by: M.tileFactions(arrived, c.tile) });
    }
    // (the page names the world's turns; the seat counts the war's)
    const war = b => (Number.isInteger(b) ? b - posted : b), once = key => !told.has(key) && !!told.add(key);
    // (a notice on the page carries a stamp with its turn; its words leave the turn out where the stamp says it)
    const dated = (text, t) => (Number.isInteger(t) && !new RegExp(`\\bturn ${t}\\b`, 'i').test(text) ? `${cap(text)} (turn ${t})` : cap(text));
    for (const a of M.goalAlerts(before, g, attacked)) if (once(a.key)) out.push({ turn: war(a.bell), text: dated(M.alertNotice({ ...a, bell: war(a.bell), ...(a.arrive === undefined ? {} : { arrive: war(a.arrive) }) }, null).words.en, war(a.bell)), stop: M.WARNING(a) || a.kind === 'captured' || a.kind === 'retaken' });
    for (const e of M.pathEvents(before, g)) if (e.mine && !e.key.startsWith('eco:t:') && once(e.key)) out.push({ turn: war(e.bell), text: dated(e.words.en, war(e.bell)), stop: false });
    before = g;
    return out.sort((a, b) => a.turn - b.turn);
  }
  return { since };
}
