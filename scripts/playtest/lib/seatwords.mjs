// The words of the Claude player's seat (scripts/playtest/seat.mjs): the names a person reads on the page's buttons, and
// the short commands the player types, turned into the Match Port's own orders. PURE.
import { NATION_NAMES } from './record.mjs';

export const RESOURCE = Object.freeze(['food', 'wood', 'stone', 'ore', 'horses', 'gold', 'science', 'influence']);
export const BUILDING = Object.freeze(['farm', 'woodcutter', 'quarry', 'ore mine', 'mint', 'library', 'walls', 'town']);
export const UNIT = Object.freeze(['spearmen', 'archers', 'horsemen', 'pikemen', 'crossbowmen', 'knights', 'scouts', 'settlers']);
export const TECH = Object.freeze(['agriculture', 'masonry', 'bronze', 'roads']);
export const PATH = Object.freeze({ territory: 'Castles', science: 'Science', economy: 'Great Work', exploration: 'Expedition', diplomacy: 'Council' });
export const RULER = Object.freeze(['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']);
export const TIER = Object.freeze(['hamlet', 'town', 'city', 'stronghold']);
export const NOTE = Object.freeze(['stuck', 'bored', 'cheated', 'confused', 'fun', 'idea']);

/** Why an order was refused, in the page's sense (liveworld REFUSED_TEXT, demopact WHY, the paths' own codes). */
export const WHY = Object.freeze({
  Insufficient: 'your stores (or your reserve) do not hold that much', QueueFull: 'the building queue is full', Cooldown: 'that army is resting: it has not the stamina for a march yet',
  HostBusy: 'that army is already doing something', HostInTransit: 'that army is on the march', NotResident: 'that army is not standing there (a new army takes orders two turns after it was formed)', TransitState: 'four armies are already on the march',
  ArrivalBell: 'it cannot arrive in that time', Path: 'one march cannot reach that place (32 tiles and 4 provinces at most)', ArrivalTaken: 'only one army of yours can arrive in a province on a turn; send this one a turn later', ProvinceFull: 'no room for another army there',
  Shielded: 'that village is protected: no army can fight there', OwnShielded: 'while your own village is protected, it cannot march on another nation\'s village', Explored: 'explored already', PlotRule: 'it cannot stand there',
  NoPlot: 'no free tile for it', Kernel: 'the rules refuse it', BadData: 'that is not a choice here', NoVillage: 'you have no village', TooEarly: 'not open yet', LastBell: 'the last bell has rung: no more pacts', Traitor: 'you carry the traitor\'s mark',
  TheirMark: 'they carry the traitor\'s mark', Already: 'you already have this pact', Pending: 'an offer is already waiting', NoOffer: 'that offer is gone', Expired: 'that offer has lapsed', NotYours: 'not yours to answer', NoPact: 'you have no such pact',
  NotAlly: 'only allies attack together', NotDue: 'it can only be extended just before it ends', Asked: 'you already said yes', TooSoon: 'the armies need more time to get there', TooLate: 'that is after the match ends', BadCastle: 'pick a rival flag castle',
  JointBusy: 'one joint attack at a time', GiftWait: 'too soon after your last gift', GiftSize: 'too large a gift', NoTroops: 'not enough troops at home', NoGoods: 'not enough food in the village', Self: 'that is your own nation', VoteClosed: 'the exile vote is over',
  OrderCap: 'no orders left this turn', MatchEnded: 'the match is over', StaleTurn: 'the turn has moved on', BadRequest: 'the game did not understand that', NotAvailable: 'not possible here', OnRoad: 'two caravans are on the road already', Empty: 'you have nothing it needs',
  NoPath: 'no road there', NotStarted: 'not open yet', Done: 'it is finished already', Known: 'known already', UnknownTech: 'no such tech', NoRequest: 'that request is gone', Favour: 'not enough favour', TooMany: 'that is more than one session allows', NoWar: 'they are not at war',
  Party: 'you are one side of that war', Recent: 'mediated just now', Refused: 'they will not hear of it', Busy: 'busy', PinLocked: 'guesses are locked', SelfPin: 'that is you',
});
/** A refusal in words. */
export function refusedText(r) {
  const c = [r?.detail, r?.code].find(x => WHY[x]);
  return `${WHY[c] ?? 'refused'}${r?.left !== undefined ? ` (${r.left} turns)` : ''} [${[r?.code, r?.detail, r?.hint].filter(Boolean).join('/')}]`;
}

const low = t => String(t ?? '').trim().toLowerCase();
/** The index of the word `t` in `list` (a plural, or the first letters when only one word begins so), or −1. */
function pick(list, t) {
  const x = low(t), bare = x.replace(/s$/, '');
  if (!x) return -1;
  const at = list.findIndex(w => w === x || w === `${x}s` || w === bare);
  if (at >= 0) return at;
  const near = list.map((w, i) => [w, i]).filter(([w]) => x.length >= 3 && (w.startsWith(x) || w.startsWith(bare)));
  return near.length === 1 ? near[0][1] : -1;
}
const NATIONS = NATION_NAMES.map(low);
export const nationOf = t => pick(NATIONS, low(t).replace(/['’]s?$/, ''));
const ALIAS = Object.freeze({ gold: 'mint', 'gold mine': 'mint', ore: 'ore mine', mine: 'ore mine', wall: 'walls', 'tier-up': 'town', promote: 'town', upgrade: 'town', wood: 'woodcutter', 'lumber camp': 'woodcutter', stone: 'quarry', food: 'farm', science: 'library' });
export const buildingOf = t => pick(BUILDING, ALIAS[low(t)] ?? t);
export const unitOf = t => pick(UNIT, { cavalry: 'horsemen', horseman: 'horsemen', spearman: 'spearmen', pikeman: 'pikemen', crossbowman: 'crossbowmen' }[low(t)] ?? t);

export const HELP = `COMMANDS (several in one line, separated by ";"):
  look [village|armies|castles|science|work|expedition|council|nations|rules|all]     open a card (free)
  build <farm|woodcutter|quarry|ore mine|mint|library|walls|town>      on its best free tile ("town" raises your village)
  train <unit> <n>      then   form <unit> <n>      (trained troops wait in reserve; "form" makes an army of them)
  march <army#> to <castle NATION | camp | marker | road | home | p,q,tile>          dissolve <army#>
  research <agriculture|masonry|bronze|roads> <science>
  caravan               (one load for your Great Work)
  aid <request#>        mediate <nation> <nation>       council vote <nation> [buy <n>] [against <nation> <n>]
  offer alliance <nation> <20|35|50>     offer truce <nation>     accept <offer#>     decline <offer#>
  extend <pact#>        betray <pact#>        joint <ally> castle <nation> turn <n>
  gift <nation> <n> <food|troops>        say <1-12> [to <nation>]        vote exile <nation>
  guess <nation> <oathkeeper|opportunist|backstabber|avenger|expander|mediator>
  end [n]               end your turn; with n: let up to n turns pass (it stops when something asks for you, and it is not run when something before it on the line was refused)
  note <stuck|bored|cheated|confused|fun|idea> <what you felt and why, in a sentence or two>`;

const int = t => (/^\d+$/.test(String(t ?? '')) ? Number(t) : null);
/**
 * One command → one of `{end}`, `{note}`, `{look}`, `{help}`, `{order}`, `{form}`, `{march}`, `{dissolve}`, `{action}`,
 * `{pin}`, `{error}`. Orders and actions are the Match Port's (warport-schema.mjs); a march's place and an army's number are
 * looked up by the seat.
 */
export function parse(line) {
  const t = String(line ?? '').trim().replace(/\s+/g, ' '), w = t.split(' '), op = low(w[0]), rest = t.slice(w[0].length).trim();
  const no = why => ({ error: `"${t}": ${why}` });
  let m;
  switch (op) {
    case 'end': case 'wait': { const n = w[1] === undefined ? 1 : int(w[1]); return n && n <= 75 ? { end: n } : no('end takes a number of turns'); }
    case 'look': case 'show': return { look: low(rest) || 'all' };
    case 'note': { const kind = low(w[1]); return NOTE.includes(kind) && w.length > 2 ? { note: { kind, text: rest.slice(w[1].length).trim() } } : no(`note <${NOTE.join('|')}> <text>`); }
    case 'build': { const item = buildingOf(rest); return item >= 0 ? { order: { kind: 'build', item } } : no(`no such building (${BUILDING.join(', ')})`); }
    case 'train': case 'form': case 'muster': {
      m = /^([a-z]+) (\d+)$/i.exec(rest);
      const back = m ? null : /^(\d+)(?: ([a-z]+))?$/i.exec(rest), unit = m ? unitOf(m[1]) : back ? unitOf(back[2] ?? 'spearmen') : -1, n = Number((m ?? [])[2] ?? back?.[1] ?? 0);
      if (unit < 0 || unit > 6 || !n) return no(`${op} <unit> <number> (${UNIT.slice(0, 7).join(', ')})`);
      return op === 'train' ? { order: { kind: 'train', unit, n } } : { form: { unit, troops: n } };
    }
    case 'march': case 'send': { m = /^#?(\d+) (?:to )?(.+)$/i.exec(rest); return m ? { march: { army: Number(m[1]), to: low(m[2]) } } : no('march <army#> to <place>'); }
    case 'dissolve': { const h = rest.replace('#', ''); return int(h) !== null ? { dissolve: Number(h) } : no('dissolve <army#>'); }
    case 'harvest': return { order: { kind: 'harvest' } };
    case 'research': { m = /^([a-z]+) (\d+)$/i.exec(rest); const tech = m ? pick(TECH, m[1]) : -1; return tech >= 0 && Number(m[2]) > 0 ? { order: { kind: 'research', tech, amount: Number(m[2]) } } : no(`research <${TECH.join('|')}> <science>`); }
    case 'caravan': return { order: { kind: 'caravan' } };
    case 'aid': return /^#?\d+$/.test(rest) ? { action: { op: 'aid', request: rest.replace('#', '') } } : no('aid <request#>');
    case 'mediate': { const a = nationOf(w[1]), b = nationOf(w.at(-1)); return a >= 0 && b >= 0 && a !== b ? { action: { op: 'mediate', a, b } } : no('mediate <nation> <nation>'); }
    case 'council': {
      const v = /vote (?:for )?([a-z]+)/i.exec(rest), b = /buy (\d+)/i.exec(rest), c = /(?:against|counter) ([a-z]+) (\d+)/i.exec(rest), a = { op: 'council' };
      if (v && (a.vote = nationOf(v[1])) < 0) return no('no such nation');
      if (b) a.buy = Number(b[1]);
      if (c) { a.counter = nationOf(c[1]); a.counterVotes = Number(c[2]); if (a.counter < 0) return no('no such nation'); }
      // (a word left over would be dropped without a word: "council buy 2 for ember" buys for the nation the vote stands on)
      const over = [v, b, c].filter(Boolean).reduce((x, y) => x.replace(y[0], ' '), rest).replace(/\b(?:votes?|and|with)\b|,/gi, ' ').trim();
      if (over) return no(`council vote <nation> [buy <n>] [against <nation> <n>] (not understood: "${over}")`);
      return v || b || c ? { action: a } : no('council vote <nation> [buy <n>] [against <nation> <n>]');
    }
    case 'offer': {
      m = /^(alliance|ally|truce)(?: to| with)? ([a-z]+)(?: (\d+) ?%?)?$/i.exec(rest);
      const to = m ? nationOf(m[2]) : -1;
      if (to < 0) return no('offer alliance <nation> <20|35|50>, or offer truce <nation>');
      if (/^truce$/i.test(m[1])) return { action: { op: 'offer', to, kind: 'truce' } };
      return [20, 35, 50].includes(Number(m[3])) ? { action: { op: 'offer', to, kind: 'ally', share_pct: Number(m[3]) } } : no('an alliance names the share of the prize: 20, 35 or 50');
    }
    case 'accept': case 'decline': return /^#?\d+$/.test(rest) ? { action: { op, offer: rest.replace('#', '') } } : no(`${op} <offer#>`);
    case 'extend': case 'betray': return /^#?\d+$/.test(rest) ? { action: { op, pact: rest.replace('#', '') } } : no(`${op} <pact#>`);
    case 'joint': { m = /^([a-z]+) castle ([a-z]+) turn (\d+)$/i.exec(rest); const to = m ? nationOf(m[1]) : -1, castle = m ? nationOf(m[2]) : -1; return to >= 0 && castle >= 0 ? { action: { op: 'joint', to, castle, arrive: Number(m[3]) } } : no('joint <ally> castle <nation> turn <n>'); }
    case 'gift': { m = /^([a-z]+) (\d+) ?(food|goods|troops)?$/i.exec(rest); const to = m ? nationOf(m[1]) : -1; return to >= 0 ? { action: { op: 'gift', to, ...(/troops/i.test(m[3] ?? '') ? { troops: Number(m[2]) } : { goods: Number(m[2]) }) } } : no('gift <nation> <n> <food|troops>'); }
    case 'say': { m = /^(\d+)(?: to ([a-z]+))?$/i.exec(rest); const to = m?.[2] ? nationOf(m[2]) : null; return m && to !== -1 ? { action: { op: 'say', phrase: Number(m[1]), ...(to !== null ? { to } : {}) } } : no('say <1-12> [to <nation>]'); }
    case 'vote': { const to = nationOf(w.at(-1)); return to >= 0 ? { action: { op: 'vote', to } } : no('vote exile <nation>'); }
    case 'guess': { const n = nationOf(w[1]), g = low(w[2]); return n >= 0 && RULER.includes(g) ? { pin: { nation: n, guess: g } } : no(`guess <nation> <${RULER.join('|')}>`); }
    case 'help': case '?': return { help: true };
    default: return no('no such command ("help" lists them)');
  }
}
const CARDS = new Set(['village', 'armies', 'castles', 'science', 'work', 'expedition', 'council', 'nations', 'rules', 'all']);
/** Whether a text reads as a whole command (not a sentence that begins with one's word: "look at that", "help is missing"). */
const isCommand = x => { const c = parse(x); return !c.error && !(c.look && !CARDS.has(c.look)) && !(c.help && x.includes(' ')) && !(low(x).startsWith('caravan ') || low(x).startsWith('harvest ')); };
/** A line of commands, split at ";" and line ends; a ";" inside a note stays in the note, unless a command follows it. */
export function split(text) {
  return String(text ?? '').split('\n').flatMap(row => {
    const out = [];
    for (const x of row.split(';').map(y => y.trim()).filter(Boolean)) {
      if (low(out.at(-1)).startsWith('note ') && !isCommand(x)) out[out.length - 1] += `; ${x}`; else out.push(x);
    }
    return out;
  });
}
