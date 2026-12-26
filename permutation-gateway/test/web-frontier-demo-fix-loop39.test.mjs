// fix-loop39 (owner r0ze 2026-11-30 14:55, "all recommended": inbox 2026-11-30-1455-r0ze-1500-all-recommended.md) — the
// walletless demo's notices and goal warnings (loop-play39). Display only: no rule, no save, no world id is touched.
//   Q-LP39-1 (a)  notices held while a march is composed on a phone keep their 45 s life: it stands still while held
//                 (loop-play39 BREAK-1: a hold > 45 s lost them unseen), and (b) when more than 3 came meanwhile, one
//                 line on release: "While you chose: N notices — More → Notifications"
//   Q-LP39-2 (a)  the player's own nation's castle passing from one rival to another is told (it counts for the taker)
//   Q-LP39-3 (a)  a rival told "wins in N turns" that drops back below the need gets a quiet notice: its race stops
// The browser check is the playtest in the PR (headless Chrome, EN + JA, phone + PC).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { liveToasts, TOAST_MS } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { goalAlerts, alertNotice, alertsNotice, WARNING, TEXT } from '../demo/src/goalhud.mjs';
import * as PL from '../demo/src/phonelayout.mjs';

afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const AI = /\bAI\b/;

// ------------------------------------------------------------------ Q-LP39-1
test('Q-LP39-1 (a): a notice held for longer than 45 s is still live on release; its life goes on from where it stood', () => {
  const t0 = 1_000_000;
  // one notice 10 s old at the hold's start, one that came 20 s into it, one long gone (not held), one quiet
  const feed = [
    { id: 'old', at: t0 - 10_000, text: 'a' },
    { id: 'gone', at: t0 - TOAST_MS - 1, text: 'b' },
    { id: 'quiet', at: t0 - 1_000, quiet: true, text: 'c' },
  ];
  const ids = PL.heldIds(feed, new Set(), t0, t0);
  assert.deepEqual([...ids].sort(), ['old'], 'live, not quiet notices at the start');
  let last = t0;
  const tick = now => { PL.heldIds(feed, ids, t0, now); PL.pauseNotices(feed, ids, last, now); last = now; };
  for (let now = t0 + 250; now <= t0 + 20_000; now += 250) tick(now);
  feed.unshift({ id: 'came', at: t0 + 20_100, text: 'd' });   // came during the hold
  for (let now = t0 + 20_250; now <= t0 + 90_000; now += 250) tick(now);   // a 90 s hold (loop-play39 g1: > 60 s)
  const release = t0 + 90_000;
  assert.deepEqual(liveToasts(feed, { now: release }).map(x => x.id).sort(), ['came', 'old'], 'both held notices come back');
  // ages on release: 10 s (old) and 0.15 s at most (came) — the hold did not count
  assert.equal(release - feed.find(x => x.id === 'old').at, 10_000);
  assert.ok(release - feed.find(x => x.id === 'came').at <= 150);
  assert.ok(feed.every(x => x.at <= release), 'no notice dated after now');
  assert.equal(feed.find(x => x.id === 'gone').at, t0 - TOAST_MS - 1, 'a notice already gone is not brought back');
  // after release the clock runs again: 'old' leaves 35 s later
  assert.deepEqual(liveToasts(feed, { now: release + 35_001 }).map(x => x.id), ['came']);
});

test('Q-LP39-1 (a): without the pause (the page before this fix) the same hold loses them — the regression this pins', () => {
  const t0 = 1_000_000, feed = [{ id: 'old', at: t0 - 10_000 }, { id: 'came', at: t0 + 20_100 }];
  assert.deepEqual(liveToasts(feed, { now: t0 + 90_000 }), []);
  assert.equal(PL.pauseNotices(feed, new Set(['old']), t0, t0), 0, 'no time passed: nothing moved');
});

test('Q-LP39-1: the hold pauses on every tick and on release, and (b) the line counts what came during the hold', () => {
  const s = src('../demo/src/phonelayout.mjs');
  assert.match(s, /timer: setInterval\(\(\) => tickHold\(Date\.now\(\)\), 250\)/, 'a tick while held');
  assert.match(s, /tickHold\(now\);\n  clearInterval\(hold\?\.timer\);/, 'a last tick on release');
  assert.match(s, /if \(came > HELD_LINE_OVER\) heldLine\(doc, came\);/);
  assert.equal(PL.NOTICE_MS, TOAST_MS, 'the mirrored notice life is the page\'s');
  assert.equal(PL.HELD_LINE_OVER, 3, '(b) only when MORE than 3 were held');
  assert.equal(PL.TEXT.en.heldMany(4), 'While you chose: 4 notices — More → Notifications');
  assert.equal(PL.TEXT.ja.heldMany(4), '選んでいるあいだに：知らせ 4 件 — その他 → お知らせ');
  for (const l of ['en', 'ja']) assert.doesNotMatch(PL.TEXT[l].heldMany(5), AI);
  // the More → Notifications names are the page's own (EN table and the JA source)
  assert.match(src('../../permutation-server/web/lang/en-frontier.mjs'), /"その他": "More"/);
  assert.match(src('../../permutation-server/web/lang/en-frontier-play.mjs'), /'お知らせ': 'Notifications'/);
});

// ------------------------------------------------------------------ the goal record (as in web-frontier-demo-endgame-notices)
const CASTLES = [
  { nation: 0, p: 1, q: 0, tile: 30, holder: 3, since: 95 },   // the player's (Aster, 0) own castle, held by Dunmar (3)
  { nation: 1, p: 0, q: 1, tile: 30, holder: 3, since: 80 },
  { nation: 2, p: -1, q: 1, tile: 30, holder: 3, since: 70 },
  { nation: 3, p: -1, q: 0, tile: 30, holder: 3, since: 0 },
  { nation: 4, p: 0, q: -1, tile: 30, holder: 4, since: 0 },
];
const rec = ({ turn = 100, castles = CASTLES, progress } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles, progress, leader: 3, nextWave: 125, waveTroops: 400, late: false, result: null,
});
const prog = (nation, captured, reachAt = null) => ({ nation, captured, capturedLong: 0, reachAt, castles: [] });

test('Q-LP39-2 (a): the own nation\'s castle passing from one rival to another is told, a warning that names both (EN + JA)', () => {
  const prev = rec({ turn: 97, progress: [prog(3, 3, 115)] });
  const g = rec({ turn: 99, castles: CASTLES.map(c => (c.nation === 0 ? { ...c, holder: 5, since: 98 } : c)), progress: [prog(3, 2), prog(5, 1)] });
  const as = goalAlerts(prev, g).filter(a => a.kind === 'ownMoved');
  assert.equal(as.length, 1, 'told once');
  assert.equal(as[0].holder, 5); assert.equal(as[0].from, 3); assert.equal(as[0].bell, 98);
  assert.ok(WARNING(as[0]), 'a warning: it leads and flashes the card');
  const n = alertNotice(as[0]);
  assert.equal(n.words.en, "Fjordal took Aster's castle, your nation's castle, from Dunmar (turn 98). It now counts for Fjordal.");
  assert.equal(n.words.ja, '自分の国の城、アステルの城をフィヨルダルがダンマールから奪いました（ターン 98）。いまはフィヨルダルの勝ちに数えます。');
  assert.equal(n.lead, true);
  for (const l of ['en', 'ja']) assert.doesNotMatch(n.words[l], AI);
  // the first take (from the player) is still lostOwn, not ownMoved; retaking it is still 'retaken'
  const mine = rec({ turn: 94, castles: CASTLES.map(c => (c.nation === 0 ? { ...c, holder: 0, since: 0 } : c)), progress: [prog(3, 2)] });
  assert.deepEqual(goalAlerts(mine, rec({ progress: [prog(3, 3, 115)] })).map(a => a.kind).filter(k => k === 'lostOwn' || k === 'ownMoved'), ['lostOwn']);
  assert.deepEqual(goalAlerts(g, rec({ turn: 101, castles: CASTLES.map(c => (c.nation === 0 ? { ...c, holder: 0, since: 100 } : c)), progress: [prog(3, 2)] })).map(a => a.kind).filter(k => k !== 'dropped'), ['retaken']);
  // a castle that did not change hands: nothing
  assert.deepEqual(goalAlerts(prev, prev), []);
  // with the rival's 'full' of the same look, the own castle comes first in the one notice
  const both = alertsNotice(goalAlerts(rec({ turn: 97, progress: [prog(3, 3, 115), prog(5, 2)] }), rec({ turn: 99, castles: g.castles, progress: [prog(3, 2), prog(5, 3, 118)] })).filter(WARNING));
  assert.match(both.words.en, /^Fjordal took Aster's castle, your nation's castle, from Dunmar/);
});

test('Q-LP39-3 (a): a rival at 3/3 that drops back to 2/3 gets a quiet notice naming the castle it lost (EN + JA)', () => {
  setLang('en');
  const prev = rec({ turn: 112, progress: [prog(3, 3, 130)] });
  const castles = CASTLES.map(c => (c.nation === 1 ? { ...c, holder: 1, since: 113 } : c));   // Borealis took its castle back
  const g = rec({ turn: 114, castles, progress: [prog(3, 2)] });
  const as = goalAlerts(prev, g).filter(a => a.kind === 'dropped');
  assert.equal(as.length, 1);
  assert.equal(as[0].nation, 3); assert.equal(as[0].k, 2); assert.equal(as[0].castle.nation, 1);
  assert.equal(WARNING(as[0]), false, 'quiet: no flash, it does not lead');
  const n = alertNotice(as[0]);
  assert.equal(n.lead, false);
  assert.equal(n.words.en, "Dunmar lost Borealis's castle: its race to win stops (2/3).");
  assert.equal(n.words.ja, 'ダンマールがボレアリスの城を失いました。ダンマールの勝利への競争は止まります（2/3）。');
  assert.equal(n.p, 0); assert.equal(n.q, 1);
  for (const l of ['en', 'ja']) assert.doesNotMatch(n.words[l], AI);
  // a rival at 2 that drops to 1 was never told "wins in": nothing
  assert.deepEqual(goalAlerts(rec({ progress: [prog(3, 2)] }), rec({ progress: [prog(3, 1)] })).filter(a => a.kind === 'dropped'), []);
  // a rival no longer listed counts as 0; without a castle to name the line still reads
  const gone = goalAlerts(prev, rec({ turn: 114, castles, progress: [] })).filter(a => a.kind === 'dropped');
  assert.equal(gone.length, 1); assert.equal(gone[0].k, 0);
  assert.equal(TEXT.en.dropped('Dunmar', '', 2, 3), 'Dunmar lost a flag castle: its race to win stops (2/3).');
  assert.equal(TEXT.ja.dropped('ダンマール', '', 2, 3), 'ダンマールが旗の城を一つ失いました。ダンマールの勝利への競争は止まります（2/3）。');
  // the player's own drop is not a rival's; a result stops every notice
  assert.deepEqual(goalAlerts(rec({ progress: [prog(0, 3, 130)] }), rec({ progress: [prog(0, 2)] })).filter(a => a.kind === 'dropped'), []);
  assert.deepEqual(goalAlerts(prev, { ...g, result: { state: 'lost', bell: 114, nations: [3] } }), []);
  // and a fresh rise to 3/3 after it is told again (a new 'full' with a new turn key)
  assert.deepEqual(goalAlerts(g, rec({ turn: 137, progress: [prog(3, 3, 155)] })).map(a => a.kind), ['full']);
});
