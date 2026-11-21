// Living map (workstream 07): what the page's notices still get wrong after the change of 2026-11-22
// (web/frontier/hud/feed.mjs: a march's resolution waits for its turn's record; a record read after its march was
// told is not a second notice). An independent reader found these on the day; they were played here and are NOT
// mended (the owner decides). This prints what is told in each case — it asserts nothing and changes nothing.
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/feed-gaps.mjs
//
// Each case is a sequence of the page's ticks, as app.mjs tickFeed takes them: a snapshot of the state, compared
// with the snapshot before it. `chronicleRead` is the page's last reading of the chronicle (a new object after
// every reading: controller.mjs refreshChronicle).
import { setLang } from '../../../permutation-server/web/lang.mjs';
import * as FEED from '../../../permutation-server/web/frontier/hud/feed.mjs';

setLang('ja');
const VILLAGE = { p: 2, q: 0, site: 3, state: 2, tier: 1, queue: [] };
const march = (pipeline, o = {}) => ({ entry: { host: '4248', arriveBell: 47 }, dest: { p: 2, q: 0 }, facts: { pipeline, slotPresent: true, settleReady: false }, ...o });
const clash = (turn, engagements, p = 2, q = 0) => ({ record: { name: 'CLASH', p, q, bell: turn, ...(engagements === undefined ? {} : { engagements }) } });
const state = (o = {}) => ({ nowBell: 49, chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], chronicle: [], marches: [march('awaitingSeed')], ...o });
const ticker = first => { let prev = FEED.snapshot(first); return FS => { const snap = FEED.snapshot(FS, undefined, prev), out = FEED.diffFeed(prev, snap); prev = snap; return out; }; };
const told = items => (items.length ? items.map(x => `${x.id} [${x.kind}${x.quiet ? ', quiet' : ''}${x.battle ? ', a battle to stage' : ''}, stamped turn ${x.bell}] ${x.text}`).join('  |  ') : '(nothing)');
const reading = () => ({ ok: true });
const say = (title, want, lines) => { console.log(`\n${title}\n  wanted: ${want}`); for (const [what, items] of lines) console.log(`  ${what}: ${told(items)}`); };

{ // 1
  const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('1. A hidden page (it reads its marches, not the chronicle: controller.mjs, the poll\'s revealTick), an arrival nobody met, the turn changes before the page is shown again',
    'one line, "arrived, nobody fought" — when the record has been read',
    [['hidden, the march is resolved', tick(state({ chronicleRead: R0, marches: [march('resolved')] }))],
      ['still hidden, the turn changes', tick(state({ chronicleRead: R0, nowBell: 50, marches: [march('resolved')] }))],
      ['shown again, the record (0 engagements) is read', tick(state({ chronicleRead: R1, nowBell: 50, marches: [march('resolved')], chronicle: [clash(47, 0)] }))]]);
}
{ // 2
  const R0 = reading(), R1 = reading(), R2 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('2. The other order: the record is read before the march is seen resolved',
    'one notice of the battle',
    [['the record first', tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] }))],
      ['then the march is resolved', tick(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 1)] }))]]);
}
{ // 3
  const R = Array.from({ length: 7 }, reading), tick = ticker(state({ chronicleRead: R[0] }));
  say('3. The march\'s state comes and goes (a per-turn file that failed to load) and no record is ever read',
    'told once, as a clash, after AWAIT_RECORD_READS readings',
    Array.from({ length: 6 }, (_, i) => [`reading ${i + 1}, the march ${i % 2 === 0 ? 'resolved' : 'not resolved'}`, tick(state({ chronicleRead: R[i + 1], marches: [march(i % 2 === 0 ? 'resolved' : 'resolving')] }))]));
}
{ // 4
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const first = tick(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 1)] }));
  const again = { entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  tick(state({ chronicleRead: R[2], nowBell: 54, marches: [again], chronicle: [clash(47, 1)] }));
  const second = tick(state({ chronicleRead: R[3], nowBell: 54, marches: [{ ...again, facts: { ...again.facts, pipeline: 'resolved' } }], chronicle: [clash(47, 1), clash(52, 1)] }));
  const list = FEED.pushFeed(FEED.pushFeed([], first, 1000), second, 2000);
  say('4. The same host marches a second time into the same province (older than the change: the march\'s line has no turn in its id, and the list keeps one line an id)',
    'two lines in the list, one a march',
    [['the first march', first], ['the second march', second]]);
  console.log(`  the list after both: ${list.map(x => `${x.id} (turn ${x.bell}) ${x.text}`).join('  |  ')}`);
}
{ // 5
  const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('5. The viewer\'s host arrives on a tile where nobody stands while another fight happens in the same province the same turn (older than the change: the record counts the province\'s whole turn)',
    'the arrival as an arrival, the other fight as a battle',
    [['one record, 1 engagement', tick(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))]]);
}
console.log('\nNot covered by web-frontier-feed-await-record.test.mjs (each of these rewrites of hud/feed.mjs passes all its eight tests):');
console.log('  - the record that is not a second notice is matched without the arrival turn (`m.bell === b` left out)');
console.log('  - a wait that keeps the reading it began with (`wait = { read: since.read, … }`): two ticks under one new reading count as two readings');
console.log('  - a record counts only in a province of the viewer\'s own (`clashes.has` for `fights.has`): a march into another province waits though its record is read');
