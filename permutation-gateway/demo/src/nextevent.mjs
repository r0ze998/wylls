// GO ON TO THE NEXT EVENT (lane 6, 2026-12-30): what the golden button does on a turn on which there is nothing to order.
//
// Measured on 2026-12-30: on 44 of 100 turns of a War nothing at all changed for the player, and each of them took its twelve
// seconds. The button then said how long the wait still was, and a press only moved the map. Now a press lets the turns go by
// one after the other, about a second each, until something happens that the player would want to see (whyStop), at most
// MOST_TURNS of them. A second press, or a press anywhere else, stops it on the turn it has reached.
//
// AND AT THE TURN DIAL, a small "»" at all times of a match: a player who does not go by the suggestions always has one standing on
// the golden button, so that button never offered it to them (a newcomer's match, 2026-12-30: on 0 of 67 turns, 39 of them quiet).
// It comes with the player's first order (begun): pressed before it, six turns would go by with nothing built.
//
// ONLY THE CLOCK IS MOVED (`__wyllsDemo.skip`: the save's own clock, so a reload goes on from there). The world runs every
// step that is due, in its order (screens/liveworld.mjs settle), so a turn passed over is a turn played: with the same orders
// the match ends exactly as if the player had waited (web-frontier-demo-next-event.test.mjs). No order is sent from here.
//
// ALONE ONLY: not in a room (the other people's turns are not ours to pass), nor while a rival's seat is lent to somebody's own AI
// (seatbridge.mjs: it thinks in real time). World 3, World 4 and the spectator's pages never load this file.
//
// Its words stand here, as the button's do (nextbtn.mjs): a chunk of its own, no part of the page's first load.
import { threatRows } from './warvisuals.mjs';

const int = Number.isInteger;

/** A march's record of an army that fell where it set out (screens/rules.mjs TS.DESTROYED_AT_ORIGIN). */
const LOST = 3;
/** One press goes on for at most this many turns. */
export const MOST_TURNS = 6;
/** So many world seconds into a turn everything that happens by itself at its start has happened (screens/liveworld.mjs STEPS: the last, the land's upkeep, at 160 of 600). */
export const LANDS_AT = 170;
/** A turn passes in this many ms at the least: the page has drawn it, the goal card has read it (it looks every 0.7 s), and the eye can follow. */
export const BEAT_MS = 1_100;
/** The page is waited for this long to have read a turn before the next one; later than that the run ends where it is. */
export const READ_MS = 6_000;
/**
 * What the button itself says is news only if it says so at two looks, this many ms apart at the least: as a turn begins the page reads the turn, then the village,
 * then the provinces, and in between its first suggestion can be another one (nextbtn.mjs `late`: "Check the army", for an army that stood ready all the while).
 */
export const SURE_MS = 250;
/** An order on its way holds the clock: the next turn is asked for again and again for this long. */
export const HELD_MS = 2_000;
/** The line beside the button that says why it stopped stands this long (ms). */
export const SAID_MS = 6_000;

/**
 * Why a run stops, the weightiest first: the line names the first and counts the others. `marker`: the unexplored marker is the player's no more; `onmarker`: an army
 * sets out for it. `step`: the button has something new to say itself. `most`: the six turns are over — not "nothing happened": a council's session and the turns from
 * which castles and the marker count do not stop a run (left out on purpose: each further stop makes a press worth less), so its line says only that it stops here.
 */
export const WHY = Object.freeze(['result', 'betrayed', 'castle', 'marker', 'inbound', 'onmarker', 'incoming', 'battle', 'back', 'announced', 'check', 'vote', 'voted', 'offer', 'answer', 'ended', 'marched', 'arrived', 'tech', 'built', 'ready', 'changed', 'step', 'most']);

/** The words, English and Japanese. `n`: a nation's name. */
export const EVENT_TEXT = {
  en: {
    go: 'Skip to the next event', skip: 'Skip', halt: 'Stop', going: k => `Moving on (${k} turn${k === 1 ? '' : 's'} left)`, press: 'press to stop',
    wait: (what, k) => `${{ road: 'Arrival', march: 'Next march', build: 'Next build', train: 'Training', guard: 'Guard it' }[what]} ${what === 'guard' ? 'for' : 'in'} ${k} turn${k === 1 ? '' : 's'}`,
    passed: k => `${k} turn${k === 1 ? '' : 's'} later`, more: k => ` (+${k})`,
    betrayed: x => `${x.n} betrayed you`,
    castle: x => (x.lost ? 'you lost a castle' : 'you took a castle'), changed: x => `${x.n} took a castle`,
    marker: () => 'you lost the marker', onmarker: x => `${x.n} marches on your marker`,
    inbound: x => `${x.n} marches on your castle`, incoming: () => 'an army marches on your village',
    battle: () => 'there was a battle', back: () => 'your host was turned back',
    announced: x => (x.mine ? 'your science is announced' : `${x.n} announced its science`), check: x => `${x.n} is close to winning`,
    vote: () => 'the exile vote is next turn', voted: x => (x.n ? `${x.n} was exiled` : 'the exile vote is over'),
    offer: x => `an offer from ${x.n}`, answer: x => (x.yes ? `${x.n} agreed` : `${x.n} said no`), ended: x => `your ${x.what === 'truce' ? 'truce' : 'alliance'} with ${x.n} is over`,
    marched: () => 'your march is over', arrived: () => 'your host has arrived', tech: () => 'a technology is known', built: () => 'a building is done', ready: () => 'a host is ready',
    step: () => 'there is something to do', most: () => 'stopping here',
  },
  ja: {
    go: '次の出来事まで進む', skip: '早送り', halt: '止める', going: k => `進めています（あと${k}ターン）`, press: '押すと止まります',
    wait: (what, k) => (what === 'guard' ? `城を守る：あと${k}ターン` : `${{ road: '到着', march: '進軍', build: '建設', train: '訓練' }[what]}まであと${k}ターン`),
    passed: k => `${k}ターン後`, more: k => `（ほか${k}）`,
    betrayed: x => `${x.n}が裏切りました`,
    castle: x => (x.lost ? '城を取られました' : '城を取りました'), changed: x => `${x.n}が城を取りました`,
    marker: () => '未踏の印を失いました', onmarker: x => `${x.n}の軍が未踏の印へ向かっています`,
    inbound: x => `${x.n}の軍が城へ向かっています`, incoming: () => '敵の軍が村へ向かっています',
    battle: () => '戦いがありました', back: () => '軍勢が入れずに戻りました',
    announced: x => (x.mine ? '科学を発表しました' : `${x.n}が科学を発表しました`), check: x => `${x.n}が勝利目前です`,
    vote: () => '次のターンは追放の投票です', voted: x => (x.n ? `${x.n}が追放されました` : '追放の投票が終わりました'),
    offer: x => `${x.n}から申し出が来ました`, answer: x => (x.yes ? `${x.n}と話がまとまりました` : `${x.n}に断られました`), ended: x => `${x.n}との${x.what === 'truce' ? '停戦' : '同盟'}が終わりました`,
    marched: () => '進軍が終わりました', arrived: () => '軍勢が着きました', tech: () => '技術をひとつ覚えました', built: () => '建設が終わりました', ready: () => '軍勢の用意ができました',
    step: () => '次にやることができました', most: () => 'ここで一度止まります',
  },
};
const words = l => EVENT_TEXT[l] ?? EVENT_TEXT.en;

/** What a run compares from one turn to the next: the world's own records, read and not written. */
export function lookOf(live) {
  const s = live.summary(), g = s.goal ?? live.goal();
  return { turn: s.turn, into: s.into, turnSecs: s.turnSecs, paused: !!s.paused, g, me: s.me ?? null, log: [...(live.pactLog?.() ?? [])] };
}
/** The real ms from this look to the next turn, once what happens at its start has happened. Pure. */
export const restOf = s => Math.ceil(((600 - Math.min(600, Math.max(0, s.into)) + LANDS_AT) / 600) * s.turnSecs * 1000);

/** Whether the turns may be passed at all (pure): a match under way, alone, its clock running. `demo`: `__wyllsDemo`; `orders`: the world's log of orders. */
export const mayRun = ({ g, demo, orders = [], paused = false }) => typeof demo?.skip === 'function' && !demo.online && !paused
  && int(g?.posted) && !g.result && !orders.some(o => o?.name === 'Seat:hold' && o.ok);
/** … and whether the golden button offers it (pure): there is nothing to order, its first step `first` (nextbtn.mjs nextSteps) is a wait. */
export const mayGoOn = ({ first, ...x }) => first?.kind === 'watch' && mayRun(x);
/** What the world's log has before the player orders anything: the nation, the village and its plot (screens/liveworld.mjs), all that is said of a seat lent out (pactworld.mjs). */
const NO_ORDER = /^(Join|SetSession|PlaceHome|PlotChoose|Seat:.*)$/;
/** Whether the world has taken an order of the player's yet (pure): the "»" at the turn dial waits for the first. */
export const begun = orders => (orders ?? []).some(o => o?.ok === true && !NO_ORDER.test(o.name));

/**
 * Where the "»" at the turn dial stands (pure), a `w × h` box: right of the dial, on a line with the top bar's right-hand plaque where there is room between
 * the two, else under that plaque (a phone: beside the map's house key). `edge`: the dial's right edge; `bar`: the plaque's client rectangle. → `{left, top}`.
 */
export const skipPlace = (edge, bar, w, h) => ({ left: Math.round(edge + 7), top: Math.round(!bar || bar.left - edge >= w + 14 ? ((bar?.top ?? 8) + (bar?.bottom ?? 52) - h) / 2 : bar.bottom + 10) });

/** The nations and the ways in which the record says "one step from winning" (warvisuals.mjs threatRows), without those that come too late. */
const checks = g => { try { return threatRows(g).filter(r => r.level === 'check' && int(r.nation) && !r.late).map(r => ({ nation: r.nation, path: r.path })); } catch { return []; } };

/**
 * WHERE A RUN STOPS (pure): what happened between two looks (lookOf) that the player should see, the weightiest first; `[]`: go on.
 * `first`: the button's first step now; `known`: the ids of all that stood on its list as the run began — what was passed over then
 * is not new. → `[{kind, …}]`, kinds of WHY.
 */
export function whyStop(was, now, { first = null, known = new Set() } = {}) {
  const g = now.g, me = g.player, b = now.turn, out = [], add = (kind, x = {}) => { if (!out.some(y => y.kind === kind)) out.push({ kind, ...x }); };
  if (g.result) return [{ kind: 'result' }];
  // ---- castles, and what stood or marched on them (one won and another lost on the same turn: the lost one is told)
  const moved = (g.castles ?? []).map((c, i) => ({ from: was.g.castles?.[i]?.holder, to: c.holder })).filter(x => x.from !== undefined && x.from !== x.to);
  if (moved.some(x => x.from === me)) add('castle', { lost: true });
  for (const x of moved) if (x.to === me) add('castle', { lost: false }); else if (x.from !== me && int(x.to)) add('changed', { nation: x.to });
  const coming = new Set((was.g.inbound ?? []).map(x => x.host)), foe = (g.inbound ?? []).find(x => !coming.has(x.host));
  if (foe) add('inbound', { nation: foe.nation });
  // ---- the unexplored marker while the player holds it: lost, or an army on the road to it that was not before (the goal card's own two notices: goalhud.mjs `expLost`, `expInbound`)
  const [then, mark] = [was.g.exploration ?? null, g.exploration ?? null], onRoad = x => (x?.holder === me ? x.inbound ?? [] : []).filter(i => i.moving !== false);
  if (mark && then?.holder === me && mark.holder !== me) add('marker');
  const seen = new Set(onRoad(then).map(i => i.host)), next = then ? onRoad(mark).find(i => !seen.has(i.host)) : null;
  if (next) add('onmarker', { nation: next.nation });
  if ((g.stood ?? []).some(x => x.told > was.turn)) add('battle');
  if ((g.routs ?? []).some(x => x.told > was.turn)) add('back');
  // ---- a win announced, a win one step away
  const said = new Set((was.g.science?.announced ?? []).map(x => x.nation)), told = (g.science?.announced ?? []).find(x => !said.has(x.nation));
  if (told) add('announced', { nation: told.nation, mine: told.nation === me });
  const before = checks(was.g), near = checks(g).find(x => x.nation !== me && !before.some(y => y.nation === x.nation && y.path === x.path));
  if (near) add('check', { nation: near.nation });
  // ---- pacts and the vote
  const pact = g.pact ?? null, vote = pact?.exileVote ?? null;
  if (vote && !vote.result && int(vote.at) && vote.at - b === 1 && !int(vote.mine)) add('vote');
  const had = new Set((was.g.pact?.offers ?? []).map(x => x.id)), offer = (pact?.offers ?? []).find(x => x.to === me && !had.has(x.id));
  if (offer) add('offer', { nation: offer.from });
  for (const x of now.log.slice(was.log.length)) {
    const ours = x.a === me || x.b === me, other = x.a === me ? x.b : x.a;
    if (x.kind === 'betray' && x.b === me) add('betrayed', { nation: x.a });
    else if (x.kind === 'exile-vote') add('voted', { nation: int(x.b) ? x.b : null });
    else if ((x.kind === 'pact' || x.kind === 'truce') && ours) add('answer', { nation: other, yes: true });
    else if (x.kind === 'decline' && x.b === me) add('answer', { nation: x.a, yes: false });
    else if (x.kind === 'expire' && ours && int(x.pact)) add('ended', { nation: other, what: x.what });
    else if (x.kind === 'last-bell') { const mine = (x.ended ?? []).find(p => p.a === me || p.b === me); if (mine) add('ended', { nation: mine.a === me ? mine.b : mine.a, what: mine.what }); }
  }
  // ---- the player's own: a host that arrived, a technology, a building, a host that can be sent
  const road = was.me?.marches ?? [];
  if (road.some(x => x.state !== LOST && x.arriveBell > was.turn && x.arriveBell <= b)) add('arrived');
  const knows = x => (x.g.science?.techs ?? []).filter(t => t.known).length, builds = x => (x.me?.queue ?? []).filter(q => q.doneIn > 0).length;
  if (knows(now) > knows(was)) add('tech');
  if (builds(now) < builds(was)) add('built');
  const stands = x => (x.me?.hosts ?? []).filter(h => h.state === 1 && !h.pending && h.readyBell <= x.turn).map(h => h.id), stood = new Set(stands(was));
  // (one that was on the road stands where it went: its march is counted, about two turns after it arrived)
  for (const id of stands(now)) if (!stood.has(id)) add(road.some(x => x.host === id) ? 'marched' : 'ready');
  // ---- the button has something new to say
  if (first && first.kind !== 'watch' && !known.has(first.id)) add(first.sub === 'incoming' ? 'incoming' : 'step');
  return out.sort((x, y) => WHY.indexOf(x.kind) - WHY.indexOf(y.kind));
}

/** The one line that says what a run of `k` turns stopped at, in language `l` ('': the player stopped it, or the match is over and its own screen says so). `step`, the button's own words, is counted by nobody. Pure. */
export function sayWhy(why, k, l = 'ja', { name = String } = {}) {
  const t = words(l), say = why.filter(x => t[x.kind]), x = say[0], more = say.slice(1).filter(y => y.kind !== 'step').length;
  return k > 0 && x ? `${t.passed(k)}${l === 'ja' ? '：' : ': '}${t[x.kind]({ ...x, n: int(x.nation) ? name(x.nation) : null })}${more ? t.more(more) : ''}` : '';
}

/**
 * (one War open in two tabs) How far (real ms) the page that wrote `save` is ahead of this world: the same War at a later moment, which this
 * page has to reach too, or it would write the War back to where it stands itself (save.mjs take: it compares the orders, not the clock).
 * null: another game, or one with other orders (that is save.mjs's own affair: it loads the newer one). Pure.
 */
export function aheadOf(save, live, inputs, { world, at = Date.now() } = {}) {
  const first = save?.events?.find(e => e.k === 'seen');
  if (!first || save.world !== world || save.events.length !== inputs.length || JSON.stringify(save.events) !== JSON.stringify(inputs)) return null;
  const then = live.startAt + ((save.w + Math.max(0, at - save.savedAt) - first.w) / 1000) * live.rate;
  return Math.floor(((then - live.now()) / live.rate) * 1000);
}

/**
 * A turn's bell rings on for nine seconds: of the turns a run passes, only the last is rung, once the run is over. `(on)`: whether a run is on.
 * `audio()`: the page's player of sounds (fxaudio.mjs), looked up when a run begins.
 */
export function createHush(audio = () => globalThis.__fxAudio) {
  let held = null;
  return on => {
    const a = held?.a ?? audio();
    if (on && !held && typeof a?.play === 'function') { const h = held = { a, play: a.play, bell: null }; a.play = (n, ...x) => (n === 'bell' ? ((h.bell = [n, ...x]), false) : h.play.call(a, n, ...x)); }
    else if (!on && held) { const h = held; held = null; a.play = h.play; if (h.bell) try { h.play.apply(a, h.bell); } catch { /* no sound */ } }
  };
}

/**
 * The run itself. `deps`:
 *   demo()     `__wyllsDemo`                      world()   → its world (a promise)
 *   steps()    the button's list, as read last    poll()    reads the world and the page anew (a promise), then `steps()` is of now
 *   wake()     asks the page to read the world now (its own "read again": GETs only)
 *   seen(turn, held)  whether the page has read this turn since `held` (what `hold()` gave before the jump)
 *   changed()  draws the button                   hidden()  whether the page is in the back
 *   sleep(ms), now()   the page's own time
 * → `{go(past?), stop(), get going, get left, get said}`. `past`: ids of suggestions the player has gone past before, which stop nothing when they come
 * back. `said`: `{why, turns, at}` of the last run, until `forget()`. `turns`: the world's own, since the press. A browser that slept in between (a closed
 * lid) has let several go by at one look; the cap counts the looks.
 */
export function createRun({ demo, world, steps, poll, wake = () => {}, hold = () => null, seen = () => true, changed = () => {}, hidden = () => false, sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now() }) {
  let run = null, said = null;
  /** So many turns of the run at the latest: the cap, or the end of the wait the button names, if that comes first. Counted anew at a look that is sure alone: the number on the button does not jump. */
  const count = () => { const w = steps()[0]; run.end = w?.kind === 'watch' && int(w.turns) && w.turns > 0 ? Math.min(run.most, run.turns + w.turns) : run.most; };
  /** Waits until `ok()`, the run is stopped, or `ms` have passed. → whether it is `ok()`. */
  async function until(ok, ms) { const from = now(); while (!ok()) { if (run.stop || hidden() || now() - from >= ms) return false; await sleep(50); } return true; }
  async function go(past = []) {
    if (run) return null;
    const most = MOST_TURNS, known = new Set([...past, ...steps().map(s => s.id)]);
    run = { most, turns: 0, passed: 0, stop: false }; said = null; count();
    let why = [];
    changed();
    try {
      const live = await world(), start = live.turn();
      for (let was = lookOf(live); !run.stop && !hidden() && run.turns < most;) {
        const from = now(), held = hold(), turn = live.turn();
        // (the clock does not move while an order is on its way: the player's last one, or the page's own opening of an army that has arrived — one
        //  it has not opened by the turn's end is opened by the world, as for a page in the back: liveworld.mjs npcReveals)
        if (!await until(() => { if (live.turn() === turn) demo().skip(restOf(lookOf(live))); return live.turn() !== turn; }, HELD_MS)) break;
        run.turns++;
        let stood = null, unsure = false;
        wake();
        const read = await until(() => seen(live.turn(), held), READ_MS), look = async () => {
          await poll(); run.passed = live.turn() - start;
          const first = steps()[0] ?? null, all = whyStop(was, lookOf(live), { first, known }), stands = first?.id === stood && !(first.late && now() - from < READ_MS);
          stood = first?.id ?? null; unsure = !stands && all.some(x => x.kind === 'step');
          if (!unsure) { count(); return all; }
          return all.filter(x => x.kind !== 'step');
        };
        why = await look();
        // (what the page draws later than it reads — the goal card's own buttons — is asked for once more before the next turn; and a suggestion that is new, until it is sure)
        if (!why.length && !run.stop) {
          const at = now();
          changed(); await until(() => now() - from >= BEAT_MS && (!unsure || now() - at >= SURE_MS), BEAT_MS + SURE_MS); why = await look();
          while (unsure && !why.length && !run.stop && !hidden() && now() - from < READ_MS) { await until(() => false, SURE_MS); why = await look(); }
        }
        if (why.length || !read) break;
        was = lookOf(live);
      }
    } finally {
      if (!why.length && !run.stop && run.turns >= most) why = [{ kind: 'most' }];
      said = run.turns ? { why, turns: run.passed, at: now() } : null;
      run = null;
      changed();
    }
    return said;
  }
  return { go, stop() { if (run) run.stop = true; return !!run; }, forget() { said = null; }, get going() { return !!run; }, get left() { return run ? Math.max(1, run.end - run.turns) : 0; }, get said() { return said; } };
}
