// The walletless demo's WAR-mode PACTS (solo MVP PR 2, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3
// "PR 2"): alliance, truce, joint attack, gift, betrayal — every one two clicks on the page. PURE, as demodiplo.mjs and
// demowar.mjs: no world, no clock, no DOM. liveworld.mjs (option `war`) owns the state object, sets the provinces'
// relations bits from `peaceBits`, walks the arrivals for a joint attack, moves a gift's troops and goods and asks the
// AI nations; these functions judge and keep the log.
//
// Prior art looked at (the 09:45 rule): Unciv's DiplomacyManager (github.com/yairm210/Unciv, core/.../diplomacy/:
// treaties with turn counters — DeclarationOfFriendship —, a "betrayed" opinion modifier that decays over turns,
// DeclareWar.kt adds BetrayedDeclarationOfFriendship to every nation that knew), freeciv's diplstate (github.com/freeciv/
// freeciv common/player.h: DS_CEASEFIRE with `turns_left` that runs out back to war, DS_ARMISTICE → DS_PEACE, and
// `has_reason_to_cancel` — breaking a treaty without a reason angers the senate), and the board game Diplomacy (no rule
// enforces a promise: a betrayal is just a move). Taken here: pacts with an END turn that run out by themselves
// (freeciv's ceasefire counter), a public, timed MARK on the betrayer instead of a hidden opinion (Unciv's modifier made
// visible — the solo MVP wants the betrayal read in one second), and no rule that stops the betrayal itself (Diplomacy).
//
// The rule (war mode only; nothing of it is in the program):
//   T            the match turn, bell − posted (demowar.mjs matchTurn).
//   offer        a nation offers another an ALLIANCE (`allyBells` turns), a TRUCE (`truceBells`) or a JOINT ATTACK on a
//                flag castle; the offer stands `offerLife` turns, then it lapses. Pacts open at T = allyFrom (10) and
//                none is made from T = lastBell (60) on. A nation with the traitor's mark makes no new pact and is
//                offered none. One open offer of a kind a pair.
//   pact         accepted: both nations' relations bits are set in every province (the kernel's Relations::hostile
//                then keeps their hosts from fighting). An alliance asks both sides "extend?" `extendAsk` turns
//                before its end: both yes → `allyBells` more. A truce does not extend. An alliance over a truce
//                replaces it.
//   last bell    at T = lastBell every pact and every open offer ends at once — no betrayal, no mark.
//   betray       a member ends a pact at once: the bits drop, so the betrayer's hosts on the partner's land fight in
//                the next resolve. The betrayer carries the TRAITOR'S MARK `traitorBells` turns: no new pacts, and its
//                defence × traitorDefBps (liveworld.mjs: its resident hosts' losses in a battle × 1/0.7). Breaking a
//                pact with an EXILED nation leaves no mark (the T45 exile vote: PR 3, screens/personaworld.mjs with
//                demodiplo.mjs exileTally, writes `exiled` through exile()).
//   joint        two ALLIES name a flag castle and an arrival turn at least `jointMinLead` turns ahead; at most
//                `jointMax` joint attacks of a nation at once. At its turn the world looks whether the partner (the
//                nation that accepted) had a host arrive at that castle by then: came / missed.
//   gift         up to `giftTroopsMax` troops and/or `giftGoodsMax` goods (food) to any other nation, once every
//                `giftEvery` turns a giver.
//   say          a set phrase (PR 3's twelve) or an emoji to a nation, only logged.

export const NATIONS = 6;

/** The pact numbers (handoff PR 2, starting values). `allyFrom` / `lastBell` are the war's own (demowar.mjs DEMO_WAR). */
export const DEMO_PACT = Object.freeze({
  /** An alliance lasts 20 turns; both sides are asked to extend it 3 turns before its end. */
  allyBells: 20, extendAsk: 3,
  /** A truce lasts 10 turns. */
  truceBells: 10,
  /** A joint attack arrives at least 3 turns after it is offered; at most 1 of a nation at once. */
  jointMinLead: 3, jointMax: 1,
  /** A gift: once every 5 turns a giver, at most 100 troops and 200 goods. */
  giftEvery: 5, giftTroopsMax: 100, giftGoodsMax: 200,
  /** The traitor's mark: 10 turns, defence × 0.7, no new pacts. */
  traitorBells: 10, traitorDefBps: 7_000,
  /** Exile (the T45 vote, PR 3): 10 turns, defence × 0.8, a pact with the exile ends without a mark. */
  exileBells: 10, exileDefBps: 8_000,
  /** An offer stands 3 turns. */
  offerLife: 3,
});

/** The kinds of a pact, of an offer, and every kind of the log (handoff PR 2's list). */
export const PACT_KINDS = Object.freeze(['ally', 'truce']);
export const OFFER_KINDS = Object.freeze(['ally', 'truce', 'joint']);
export const LOG_KINDS = Object.freeze(['offer', 'accept', 'decline', 'pact', 'extend', 'expire', 'truce', 'joint', 'joint-came', 'joint-missed',
  'gift', 'betray', 'exile-vote', 'exiled', 'last-bell', 'say']);
/** The ops of POST /gw/f/sample/pact ('vote': the T45 exile vote, PR 3 — screens/personaworld.mjs). */
export const OPS = Object.freeze(['offer', 'accept', 'decline', 'extend', 'joint', 'gift', 'betray', 'say', 'vote']);
/** The set phrases (their words: demopersona.mjs PHRASES, PR 3) and the emoji a `say` may carry. */
export const PHRASES = 12;
export const EMOJI = Object.freeze(['👍', '👎', '🤝', '⚔️', '😠', '🙏']);

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const pairOf = (a, b) => (a < b ? [a, b] : [b, a]);
const samePair = (x, a, b) => (x.a === a && x.b === b) || (x.a === b && x.b === a);

/** A fresh state. `rules`: DEMO_PACT with overrides; `allyFrom` / `lastBell` / `matchBells`: the war's. */
export function createPacts(rules = DEMO_PACT, { allyFrom = 10, lastBell = 60, matchBells = 75 } = {}) {
  return { rules: { ...DEMO_PACT, ...rules }, allyFrom, lastBell, matchBells, posted: null, seq: 0,
    pacts: [], offers: [], joints: [], traitor: new Map(), exiled: null, gifts: new Map(), ended: false, log: [] };
}

/** The match turn T of bell b (null before the posting). */
export const turnOf = (st, b) => (st.posted === null || !Number.isInteger(b) ? null : b - st.posted);

/** The pact between a and b at bell b (one at most), or null. */
export function pactOf(st, a, b, bell) {
  return st.pacts.find(p => samePair(p, a, b) && bell < p.end) ?? null;
}
/** Turns of the traitor's mark nation n still carries at `bell` (0: none). */
export function traitorLeft(st, n, bell) {
  const until = st.traitor.get(n);
  return Number.isInteger(until) && bell < until ? until - bell : 0;
}
/** Turns of exile nation n still has at `bell` (0: none). */
export function exileLeft(st, n, bell) {
  return st.exiled && st.exiled.nation === n && bell < st.exiled.until ? st.exiled.until - bell : 0;
}
/** Nation n's defence multiplier at `bell` in basis points (10 000: none; the lower of the mark's and the exile's). */
export function defenceBps(st, n, bell) {
  let bps = 10_000;
  if (traitorLeft(st, n, bell)) bps = Math.min(bps, st.rules.traitorDefBps);
  if (exileLeft(st, n, bell)) bps = Math.min(bps, st.rules.exileDefBps);
  return bps;
}
/** The provinces' relations bits of every pact standing at `bell`: bit a*8+b and b*8+a (Relations::bit). → BigInt. */
export function peaceBits(st, bell) {
  let bits = 0n;
  for (const p of st.pacts) if (bell < p.end) bits |= (1n << BigInt(p.a * 8 + p.b)) | (1n << BigInt(p.b * 8 + p.a));
  return bits;
}
/** The joint attacks of nation n still pending. */
const jointsOf = (st, n) => st.joints.filter(j => j.state === 'pending' && (j.a === n || j.b === n));

// ------------------------------------------------------------------ why (the player-readable refusals)
/** A refusal's words by code, English and Japanese: `{code: (args) → string}`. Zero crypto words. */
export const WHY = {
  en: {
    BadData: () => 'That is not a choice here',
    NotStarted: () => 'Place your first village first',
    Self: () => 'That is your own nation',
    // (solo-war-p4, D-verify-solo-war-p2-4: the Truce and Joint attack buttons said "Alliances open…" too)
    TooEarly: a => `${a.kind === 'truce' ? 'Truces' : a.kind === 'joint' ? 'Joint attacks' : 'Alliances'} open at turn ${a.from}`,
    LastBell: () => 'The last bell has rung: no more pacts',
    Traitor: a => `Traitor's mark: ${a.left} turn${a.left === 1 ? '' : 's'} left`,
    TheirMark: a => `${a.name ?? 'They'} carry the traitor's mark (${a.left} turn${a.left === 1 ? '' : 's'} left)`,
    Already: () => 'You already have this pact',
    Pending: () => 'An offer is already waiting',
    NoOffer: () => 'That offer is gone',
    Expired: () => 'That offer has lapsed',
    NotYours: () => 'That offer is not addressed to you',
    NoPact: () => 'You have no pact with them',
    NotAlly: () => 'Only allies attack together',
    NotDue: a => `Extension opens ${a.left} turn${a.left === 1 ? '' : 's'} before the end`,
    Asked: () => 'You already said yes',
    TooSoon: a => `The army must arrive at least ${a.lead} turns ahead`,
    TooLate: () => 'That turn is after the match ends',
    BadCastle: () => 'Pick a rival flag castle',
    JointBusy: () => 'One joint attack at a time',
    GiftWait: a => `Next gift in ${a.left} turn${a.left === 1 ? '' : 's'}`,
    GiftSize: a => `Up to ${a.troops} troops or ${a.goods} goods`,
    NoTroops: () => 'Not enough troops at home',
    NoGoods: () => 'Not enough food in the village',
    BadPhrase: () => 'Pick a phrase',
    Over: () => 'The match is over',
    VoteClosed: () => 'The exile vote is over',
  },
  ja: {
    BadData: () => 'ここでは選べません',
    NotStarted: () => '先に最初の村を置いてください',
    Self: () => 'あなた自身の国です',
    TooEarly: a => `${a.kind === 'truce' ? '停戦' : a.kind === 'joint' ? '共同攻撃' : '同盟'}は${a.from}ターン目から`,
    LastBell: () => '最後の鐘が鳴りました。もう協定は結べません',
    Traitor: a => `裏切り者の印があと${a.left}ターン`,
    TheirMark: a => `${a.name ?? '相手'}は裏切り者の印があと${a.left}ターン`,
    Already: () => 'この協定はもう結んでいます',
    Pending: () => '申し込みが返事を待っています',
    NoOffer: () => 'その申し込みはもうありません',
    Expired: () => 'その申し込みは期限が切れました',
    NotYours: () => 'あなたあての申し込みではありません',
    NoPact: () => 'この国とは協定がありません',
    NotAlly: () => '共同攻撃は同盟国とだけ',
    NotDue: a => `延長は終わりの${a.left}ターン前から`,
    Asked: () => 'もう延長に賛成しています',
    TooSoon: a => `到着は${a.lead}ターン以上先に`,
    TooLate: () => 'その時には試合が終わっています',
    BadCastle: () => 'ほかの国の旗城を選んでください',
    JointBusy: () => '共同攻撃は同時に1つまで',
    GiftWait: a => `次に贈れるのは${a.left}ターン後`,
    GiftSize: a => `兵は${a.troops}まで、品は${a.goods}まで`,
    NoTroops: () => '村の兵が足りません',
    NoGoods: () => '村の食料が足りません',
    BadPhrase: () => '定型句を選んでください',
    Over: () => '試合は終わりました',
    VoteClosed: () => '追放投票は終わりました',
  },
};
/** A refusal `{ok: false, code, why: {en, ja}, ...args}`. */
function refuse(code, args = {}) {
  return { ok: false, code, why: { en: WHY.en[code](args), ja: WHY.ja[code](args) }, ...args };
}

/**
 * Why nation `from` may not offer `kind` to `to` at `bell` (or form that pact on an accept): a refusal, or null.
 * `{name}`: the other nation's name for the words (optional).
 */
export function offerWhy(st, { from, to, kind, bell, name = null, accepting = false }) {
  if (!isNation(from) || !isNation(to) || !OFFER_KINDS.includes(kind) || !Number.isInteger(bell)) return refuse('BadData');
  if (st.ended) return refuse('Over');
  const T = turnOf(st, bell);
  if (T === null) return refuse('NotStarted');
  if (from === to) return refuse('Self');
  if (T >= st.lastBell) return refuse('LastBell');
  if (T < st.allyFrom) return refuse('TooEarly', { from: st.allyFrom, kind });
  const mine = traitorLeft(st, from, bell), theirs = traitorLeft(st, to, bell);
  if (kind !== 'joint' && mine) return refuse('Traitor', { left: mine });
  if (kind !== 'joint' && theirs) return refuse('TheirMark', { left: theirs, name });
  const p = pactOf(st, from, to, bell);
  if (kind === 'ally' && p?.kind === 'ally') return refuse('Already');
  if (kind === 'truce' && p) return refuse('Already');
  if (kind === 'joint') {
    if (p?.kind !== 'ally') return refuse('NotAlly');
    if (jointsOf(st, from).length >= st.rules.jointMax || jointsOf(st, to).length >= st.rules.jointMax) return refuse('JointBusy');
  }
  if (!accepting && st.offers.some(o => o.kind === kind && samePair({ a: o.from, b: o.to }, from, to) && bell < o.expires)) return refuse('Pending');
  return null;
}

/** Why a joint attack on `castle` (the nation whose flag castle it is) arriving at `arrive` is refused, or null. */
export function jointWhy(st, { from, to, castle, arrive, bell, castles = null }) {
  if (!isNation(castle) || castle === from || castle === to || (Array.isArray(castles) && !castles.includes(castle))) return refuse('BadCastle');
  if (!Number.isInteger(arrive) || arrive < bell + st.rules.jointMinLead) return refuse('TooSoon', { lead: st.rules.jointMinLead });
  if (st.posted !== null && arrive >= st.posted + st.matchBells) return refuse('TooLate');
  return null;
}

/**
 * An offer (POST op 'offer' / 'joint'): `{from, to, kind, bell, castle?, arrive?, castles?, name?}` → `{ok: true, offer}`
 * or a refusal. The offer stands `offerLife` turns.
 */
export function offer(st, { from, to, kind, bell, castle = null, arrive = null, castles = null, name = null }) {
  const why = offerWhy(st, { from, to, kind, bell, name }) ?? (kind === 'joint' ? jointWhy(st, { from, to, castle, arrive, bell, castles }) : null);
  if (why) return why;
  const o = { id: ++st.seq, from, to, kind, bell, expires: bell + st.rules.offerLife, ...(kind === 'joint' ? { castle, arrive } : {}) };
  st.offers.push(o);
  st.log.push({ kind: 'offer', bell, a: from, b: to, offer: o.id, what: kind, ...(kind === 'joint' ? { castle, arrive } : {}) });
  return { ok: true, offer: { ...o } };
}

/** The open offer `id` (or null). */
export const offerById = (st, id) => st.offers.find(o => o.id === id) ?? null;

/**
 * An answer to offer `id` by nation `by` (POST op 'accept' / 'decline'). Accept: the pact (or the joint attack) starts now.
 * → `{ok: true, pact?, joint?}` or a refusal.
 */
export function answer(st, { id, by, yes, bell, name = null }) {
  const o = offerById(st, Number(id));
  if (!o) return refuse('NoOffer');
  if (o.to !== by) return refuse('NotYours');
  if (bell >= o.expires) return refuse('Expired');
  st.offers.splice(st.offers.indexOf(o), 1);
  if (!yes) { st.log.push({ kind: 'decline', bell, a: o.to, b: o.from, offer: o.id, what: o.kind }); return { ok: true, declined: o.id }; }
  const why = offerWhy(st, { from: o.from, to: o.to, kind: o.kind, bell, name, accepting: true }) ?? (o.kind === 'joint' ? jointWhy(st, { from: o.from, to: o.to, castle: o.castle, arrive: o.arrive, bell: Math.min(bell, o.arrive - st.rules.jointMinLead) }) : null);
  if (why) return why;
  st.log.push({ kind: 'accept', bell, a: o.to, b: o.from, offer: o.id, what: o.kind });
  if (o.kind === 'joint') {
    const j = { id: o.id, a: o.from, b: o.to, castle: o.castle, arrive: o.arrive, bell, state: 'pending' };
    st.joints.push(j);
    st.log.push({ kind: 'joint', bell, a: j.a, b: j.b, joint: j.id, castle: j.castle, arrive: j.arrive });
    return { ok: true, joint: { ...j } };
  }
  return { ok: true, pact: { ...makePact(st, o.from, o.to, o.kind, bell) } };
}

/** A pact of `kind` between a and b from `bell` (an alliance replaces a truce). Logged 'pact' (alliance) / 'truce'. */
export function makePact(st, a, b, kind, bell) {
  const old = pactOf(st, a, b, bell);
  if (old) st.pacts.splice(st.pacts.indexOf(old), 1);
  const [x, y] = pairOf(a, b);
  const p = { id: ++st.seq, a: x, b: y, kind, from: bell, end: Math.min(bell + (kind === 'ally' ? st.rules.allyBells : st.rules.truceBells), st.posted + st.lastBell), askedExtend: false, extend: [] };
  st.pacts.push(p);
  st.log.push({ kind: kind === 'ally' ? 'pact' : 'truce', bell, a: x, b: y, pact: p.id, end: p.end });
  return p;
}

/** The pact `id` standing at `bell` (or null). */
export const pactById = (st, id, bell) => st.pacts.find(p => p.id === Number(id) && bell < p.end) ?? null;

/**
 * Nation `by` says yes to extending alliance `id` (POST op 'extend'): only from `extendAsk` turns before its end; both
 * yes → `allyBells` more (never past the last bell). → `{ok: true, pact, extended}` or a refusal.
 */
export function extend(st, { id, by, bell }) {
  const p = pactById(st, id, bell);
  if (!p || (p.a !== by && p.b !== by)) return refuse('NoPact');
  if (p.kind !== 'ally') return refuse('BadData');
  if (turnOf(st, bell) >= st.lastBell) return refuse('LastBell');
  if (p.end - bell > st.rules.extendAsk) return refuse('NotDue', { left: st.rules.extendAsk });
  if (p.extend.includes(by)) return refuse('Asked');
  p.extend.push(by);
  let extended = false;
  if (p.extend.includes(p.a) && p.extend.includes(p.b)) {
    p.end = Math.min(p.end + st.rules.allyBells, st.posted + st.lastBell);
    p.extend = []; p.askedExtend = false; extended = true;
  }
  st.log.push({ kind: 'extend', bell, a: by, b: by === p.a ? p.b : p.a, pact: p.id, done: extended, end: p.end });
  return { ok: true, pact: { ...p, extend: [...p.extend] }, extended };
}

/**
 * Nation `by` betrays pact `id` (POST op 'betray'): it ends now; the traitor's mark `traitorBells` turns unless the partner
 * is exiled. Pending joint attacks of the pair and the betrayer's open offers to the partner end with it.
 * → `{ok: true, pact, mark}` or a refusal.
 */
export function betray(st, { id, by, bell }) {
  const p = pactById(st, id, bell);
  if (!p || (p.a !== by && p.b !== by)) return refuse('NoPact');
  const partner = by === p.a ? p.b : p.a;
  st.pacts.splice(st.pacts.indexOf(p), 1);
  const mark = exileLeft(st, partner, bell) ? 0 : st.rules.traitorBells;
  if (mark) st.traitor.set(by, bell + mark);
  for (const j of st.joints) if (j.state === 'pending' && samePair(j, by, partner)) { j.state = 'missed'; j.betrayed = true; st.log.push({ kind: 'joint-missed', bell, a: j.a, b: j.b, joint: j.id, castle: j.castle, betrayed: true }); }
  st.offers = st.offers.filter(o => !samePair({ a: o.from, b: o.to }, by, partner));
  st.log.push({ kind: 'betray', bell, a: by, b: partner, pact: p.id, what: p.kind, mark, until: mark ? bell + mark : null });
  return { ok: true, pact: { ...p, end: bell }, mark };
}

/**
 * Why a gift of `troops` / `goods` from `from` to `to` is refused (before the village's stores are looked at), or null.
 */
export function giftWhy(st, { from, to, troops = 0, goods = 0, bell }) {
  if (!isNation(from) || !isNation(to) || !Number.isInteger(bell)) return refuse('BadData');
  if (st.ended) return refuse('Over');
  if (turnOf(st, bell) === null) return refuse('NotStarted');
  if (from === to) return refuse('Self');
  const t = Number(troops) || 0, g = Number(goods) || 0;
  if (!Number.isInteger(t) || !Number.isInteger(g) || t < 0 || g < 0 || (t === 0 && g === 0) || t > st.rules.giftTroopsMax || g > st.rules.giftGoodsMax) return refuse('GiftSize', { troops: st.rules.giftTroopsMax, goods: st.rules.giftGoodsMax });
  const last = st.gifts.get(from);
  if (Number.isInteger(last) && bell < last + st.rules.giftEvery) return refuse('GiftWait', { left: last + st.rules.giftEvery - bell });
  return null;
}
/** A gift given (the world moved the troops and goods): logged; the giver's next gift waits `giftEvery` turns. */
export function gift(st, { from, to, troops = 0, goods = 0, bell }) {
  const why = giftWhy(st, { from, to, troops, goods, bell });
  if (why) return why;
  st.gifts.set(from, bell);
  st.log.push({ kind: 'gift', bell, a: from, b: to, troops: Number(troops) || 0, goods: Number(goods) || 0 });
  return { ok: true, troops: Number(troops) || 0, goods: Number(goods) || 0 };
}

/** A set phrase (1..PHRASES) or an emoji (EMOJI) to `to` (or everyone: null) — only logged. */
export function say(st, { from, to = null, phrase, bell }) {
  if (!isNation(from) || (to !== null && (!isNation(to) || to === from))) return refuse('BadData');
  const ok = (Number.isInteger(phrase) && phrase >= 1 && phrase <= PHRASES) || EMOJI.includes(phrase);
  if (!ok) return refuse('BadPhrase');
  st.log.push({ kind: 'say', bell, a: from, b: to, phrase });
  return { ok: true, phrase };
}

/** (PR 3's T45 vote writes this) Nation n is exiled from `bell` for `exileBells` turns. */
export function exile(st, { nation, bell, votes = null }) {
  if (!isNation(nation)) return refuse('BadData');
  st.exiled = { nation, from: bell, until: bell + st.rules.exileBells };
  st.log.push({ kind: 'exiled', bell, a: nation, b: null, until: st.exiled.until, ...(votes ? { votes } : {}) });
  return { ok: true, exiled: { ...st.exiled } };
}

/**
 * The turn's housekeeping at `bell` (the world's npc step): open offers lapse, pacts at their end expire, alliances
 * `extendAsk` turns before their end ask both sides, the last bell ends everything (no mark). Pending joint attacks whose
 * turn has come are judged by `arrived(joint)` (→ true / false, or null: not known yet — the castle's turn is not
 * resolved). → `{expired: [pacts], lapsed: [offers], asks: [pacts], judged: [joints], lastBell: bool}`.
 */
export function step(st, bell, { arrived = () => null } = {}) {
  const out = { expired: [], lapsed: [], asks: [], judged: [], lastBell: false };
  if (st.posted === null) return out;
  const T = turnOf(st, bell);
  for (const o of [...st.offers]) if (bell >= o.expires) { st.offers.splice(st.offers.indexOf(o), 1); out.lapsed.push(o); st.log.push({ kind: 'expire', bell, a: o.from, b: o.to, offer: o.id, what: o.kind }); }
  if (T >= st.lastBell && !st.lastBellRung) {
    st.lastBellRung = bell;
    const ended = st.pacts.filter(p => bell <= p.end);
    for (const o of st.offers) st.log.push({ kind: 'expire', bell, a: o.from, b: o.to, offer: o.id, what: o.kind, lastBell: true });
    st.offers = [];
    st.pacts = [];
    st.log.push({ kind: 'last-bell', bell, a: null, b: null, ended: ended.map(p => ({ pact: p.id, a: p.a, b: p.b, what: p.kind })) });
    out.lastBell = true;
  }
  for (const p of [...st.pacts]) {
    if (bell >= p.end) { st.pacts.splice(st.pacts.indexOf(p), 1); out.expired.push(p); st.log.push({ kind: 'expire', bell, a: p.a, b: p.b, pact: p.id, what: p.kind }); continue; }
    if (p.kind === 'ally' && !p.askedExtend && p.end - bell <= st.rules.extendAsk && p.end < st.posted + st.lastBell) { p.askedExtend = true; out.asks.push(p); }
  }
  for (const j of st.joints) {
    if (j.state !== 'pending' || bell < j.arrive) continue;
    const came = arrived(j);
    if (came === null || came === undefined) continue;
    j.state = came ? 'came' : 'missed'; j.judged = bell;
    st.log.push({ kind: came ? 'joint-came' : 'joint-missed', bell, a: j.a, b: j.b, joint: j.id, castle: j.castle, arrive: j.arrive });
    out.judged.push(j);
  }
  return out;
}

/** A copy of the state for the record (the goal record's `pact` field and pactLog). Display only. */
export function pactRecord(st, bell, player = null) {
  const traitor = {};
  for (const [n, until] of st.traitor) if (bell < until) traitor[n] = until;
  return { v: 1, rules: { ...st.rules }, allyFrom: st.allyFrom, lastBell: st.lastBell, posted: st.posted, T: turnOf(st, bell), lastBellRung: st.lastBellRung ?? null,
    pacts: st.pacts.filter(p => bell < p.end).map(p => ({ ...p, extend: [...p.extend], left: p.end - bell })),
    offers: st.offers.filter(o => bell < o.expires).map(o => ({ ...o, left: o.expires - bell, ...(player !== null ? { mine: o.from === player, forMe: o.to === player } : {}) })),
    joints: st.joints.map(j => ({ ...j })), traitor, exiled: st.exiled && bell < st.exiled.until ? { ...st.exiled } : null,
    gifts: Object.fromEntries(st.gifts), defence: Array.from({ length: NATIONS }, (_, n) => defenceBps(st, n, bell)),
    log: st.log.slice(-40).map(x => ({ ...x })) };
}

/**
 * What the player may do with nation `to` at `bell` — the five buttons' states (the page greys a button with its reason).
 * `{name, castles}`: words and the castles a joint attack may target. → `{ally, truce, joint, gift, betray}` each
 * `{ok, code?, why?, pact?}`.
 */
export function playerOptions(st, { me, to, bell, name = null, castles = null }) {
  const p = Number.isInteger(me) && Number.isInteger(to) ? pactOf(st, me, to, bell) : null;
  const ok = x => (x ? { ok: false, code: x.code, why: x.why } : { ok: true });
  const joint = offerWhy(st, { from: me, to, kind: 'joint', bell, name });
  const castlesLeft = (castles ?? []).filter(c => c !== me && c !== to);
  return {
    ally: ok(offerWhy(st, { from: me, to, kind: 'ally', bell, name })),
    truce: ok(offerWhy(st, { from: me, to, kind: 'truce', bell, name })),
    joint: joint ? ok(joint) : castlesLeft.length ? { ok: true } : ok(refuse('BadCastle')),
    gift: ok(giftWhy(st, { from: me, to, troops: 0, goods: 1, bell })),
    betray: p ? { ok: true, pact: p.id } : ok(refuse('NoPact')),
  };
}

/** (the page) A state the judges can read, made from a record (pactRecord's shape): the page greys its buttons by the same rules. */
export function stateFromRecord(rec, { matchBells = 75, ended = false } = {}) {
  if (!rec) return null;
  return { rules: { ...DEMO_PACT, ...rec.rules }, allyFrom: rec.allyFrom, lastBell: rec.lastBell, matchBells, posted: rec.posted, seq: 0, ended, lastBellRung: rec.lastBellRung ?? null,
    pacts: (rec.pacts ?? []).map(p => ({ ...p, extend: [...(p.extend ?? [])] })), offers: (rec.offers ?? []).map(o => ({ ...o })), joints: (rec.joints ?? []).map(j => ({ ...j })),
    traitor: new Map(Object.entries(rec.traitor ?? {}).map(([n, u]) => [Number(n), u])), exiled: rec.exiled ?? null,
    gifts: new Map(Object.entries(rec.gifts ?? {}).map(([n, b]) => [Number(n), b])), log: [] };
}
