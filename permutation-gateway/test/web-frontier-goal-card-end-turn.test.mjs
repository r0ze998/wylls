// goal-card-end-turn — owner r0ze 2026-12-17 20:36 JST (inbox 2026-12-17-2036-r0ze-ok-qgct.md, Q-GCT-1 (a) / Q-GCT-2 ★ /
// Q-GCT-3 (a); cause in reports/goal-card-turns.md): after the war's result the goal card's war line said "0 turns left"
// beside a dial at "Turn 65/75 · Game Over". The line now says the end turn in the dial's form and number; the dial's card
// lists nothing from after the end turn (a time-up card read 「…（ターン 76）」 under 「ターン 75/75 · ゲーム終了」).
// Display only: before the result the card counts down as before; the classic demo and real worlds are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ST from '../../permutation-server/web/frontier/seasonterms.mjs';
import * as APP from '../../permutation-server/web/frontier/app.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { setMatch, matchChip, chipMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { renderDialCard } from '../../permutation-server/web/frontier/hud/dialcard.mjs';
import * as turnlist from '../../permutation-server/web/frontier/hud/turnlist.mjs';
import { warRecord, DEMO_WAR } from '../screens/demowar.mjs';
import { warMatch, warStripModel, warStripHtml, TEXT } from '../demo/src/goalhud.mjs';

const POSTED = 43;
const flat = m => [].concat(m).join('');
const text = m => flat(m).replace(/<[^>]+>/g, '');
const chipAt = bell => ({ bell, secondsLeft: 372, beforeGenesis: false, ended: false });
/** A war goal record at world turn `now` with a result at world turn `end` (null: none). */
const goal = (now, end = null, extra = {}) => ({ turn: now, posted: POSTED, player: 2, paths: ['territory'], need: 3, progress: [], castles: [], war: warRecord(DEMO_WAR, now, POSTED),
  result: end === null ? null : { state: 'lost', bell: end, nations: [4], ...extra } });
const top = html => html.match(/<p class="dg-war-top"[^>]*>([^<]*)<\/p>/)?.[1];
const withOnline = (on, f) => { const was = globalThis.__wyllsOnlineSeat; if (on) globalThis.__wyllsOnlineSeat = 1; else delete globalThis.__wyllsOnlineSeat; try { return f(); } finally { if (was === undefined) delete globalThis.__wyllsOnlineSeat; else globalThis.__wyllsOnlineSeat = was; } };

test('Q-GCT-1 (a): after a loss at T65 the practice war line says "Game over at turn 65/75" (EN/JA), not "0 turns left"', () => {
  const m = warStripModel(goal(POSTED + 72, POSTED + 65));
  assert.equal(m.overAt, 65);
  assert.equal(m.of, 75);
  assert.equal(m.left, 0, 'the model keeps left (data-dg-war-left) as before');
  withOnline(false, () => {
    const en = warStripHtml(m, TEXT.en, { state: 'lost' }), ja = warStripHtml(m, TEXT.ja, { state: 'lost' });
    assert.equal(top(en), 'Practice war: the other 5 nations are all AI · Game over at turn 65/75');
    assert.equal(top(ja), '練習戦：他の5カ国はすべてAI · ターン 65/75 でゲーム終了');
    assert.match(en, /data-dg-war-left="0" data-dg-war-over="65"/);
    assert.doesNotMatch(en + ja, /turns? left|残り\d+ターン/);
    assert.doesNotMatch(en + ja, /wallet|connect|sign[ -]?up|ウォレット|接続|登録/i);
  });
});

test('Q-GCT-2 ★: the online war says the same shape: "Online war · Game over at turn 65/75" / 「みんなの戦い · ターン 65/75 でゲーム終了」', () => {
  const m = warStripModel(goal(POSTED + 72, POSTED + 65));
  withOnline(true, () => {
    assert.equal(top(warStripHtml(m, TEXT.en, {})), 'Online war · Game over at turn 65/75');
    assert.equal(top(warStripHtml(m, TEXT.ja, {})), 'みんなの戦い · ターン 65/75 でゲーム終了');
  });
});

test('Q-GCT-1 (a): a forced win at T30 and a real time-up at T75 (75/75); before the result the card still counts down', () => {
  withOnline(false, () => {
    assert.equal(top(warStripHtml(warStripModel(goal(POSTED + 37, POSTED + 30, { state: 'won' })), TEXT.en, {})), 'Practice war: the other 5 nations are all AI · Game over at turn 30/75');
    const up = warStripModel(goal(POSTED + 85, POSTED + 75, { timeout: true }));
    assert.equal(top(warStripHtml(up, TEXT.en, {})), 'Practice war: the other 5 nations are all AI · Game over at turn 75/75');
    assert.equal(top(warStripHtml(up, TEXT.ja, {})), '練習戦：他の5カ国はすべてAI · ターン 75/75 でゲーム終了');
    // no result: the countdown as before (T37 → 38 left)
    const live = warStripModel(goal(POSTED + 37));
    assert.equal(live.overAt, null);
    assert.equal(top(warStripHtml(live, TEXT.en)), 'Practice war: the other 5 nations are all AI · 38 turns left');
    assert.equal(top(warStripHtml(live, TEXT.ja)), '練習戦：他の5カ国はすべてAI · 残り38ターン');
    assert.doesNotMatch(warStripHtml(live, TEXT.en), /data-dg-war-over/);
    // a result with no turn to place it (an old save): the old line, never a made-up turn
    const old = goal(POSTED + 40, POSTED + 30); delete old.result.bell;
    assert.equal(top(warStripHtml(warStripModel(old), TEXT.en, {})), 'Practice war: the other 5 nations are all AI · 0 turns left');
  });
});

test('Q-GCT-1 (a): the card\'s end turn is always the dial\'s (overChip → chipMatch), whatever the world turn after it', () => {
  const { overChip } = APP;
  try {
    ST.setTermsPace(() => 1);
    for (const endT of [0, 1, 30, 65, 74, 75]) for (const later of [0, 1, 6, 40]) {
      const g = goal(POSTED + endT + later, POSTED + endT);
      setMatch(warMatch(g, true));
      const dial = chipMatch(overChip(matchChip(chipAt(POSTED + endT + later)), { state: 'lost', bell: g.result.bell }));
      const card = warStripModel(g);
      assert.equal(card.overAt, dial.T, `end T${endT} +${later}`);
      assert.equal(`${card.overAt}/${card.of}`, dial.text);
    }
  } finally { setMatch(null); ST.setTermsPace(() => 1); }
});

// ------------------------------------------------------------------ Q-GCT-3 (a): the dial's card after the end
const FSat = (nowBell, feedBell = nowBell) => ({ mode: 'play', nowBell, orders: [{ id: 'o1', kind: 'garrison', turn: nowBell, n: 50, state: 'accepted' }],
  feed: [{ id: 'f1', kind: 'build', bell: feedBell, p: 2, q: 0, text: '州 -2,2にエンバーの軍勢が着きました。戦いはありませんでした' }] });
const NEXT = [{ icon: 'seal', text: 'あなたの軍勢が森に着きます' }];

test('Q-GCT-3 (a): a turn past the end lists nothing (no orders, no events, no next turn); the card shows no list', () => {
  setLang('ja');
  const end = POSTED + 75, m = turnlist.turnModel(FSat(end + 1), { next: NEXT, endBell: end });
  assert.deepEqual([m.orders, m.happened, m.next], [[], [], []]);
  assert.equal(flat(turnlist.renderTurnList(m)), '');
  try {
    setMatch({ posted: POSTED, of: 75 });
    const card = flat(renderDialCard(APP.overChip(matchChip(chipAt(end + 1)), { state: 'lost', bell: end }), NEXT, turnlist.renderTurnList(m)));
    assert.match(text(card), /ターン 75\/75ゲーム終了/);
    assert.doesNotMatch(card, /ターン 76|次のターンで|このターンに起きたこと|森に着きます/);
  } finally { setMatch(null); }
});

test('Q-GCT-3 (a): at the end turn itself the list keeps that turn\'s orders and events, without the "next turn" part', () => {
  setLang('ja');
  const end = POSTED + 65, m = turnlist.turnModel(FSat(end), { next: NEXT, endBell: end });
  assert.equal(m.orders.length, 1);
  assert.equal(m.happened.length, 1);
  const list = flat(turnlist.renderTurnList(m));
  assert.match(list, /このターンに出した命令/);
  assert.match(list, /このターンに起きたこと/);
  assert.doesNotMatch(list, /次のターンで|森に着きます/);
});

test('Q-GCT-3 (a): without a result the list is as before (the "next turn" part stays), and the page passes FS.demoEnded.bell', () => {
  setLang('ja');
  const m = turnlist.turnModel(FSat(POSTED + 30), { next: NEXT });
  assert.equal(m.over, undefined);
  assert.match(flat(turnlist.renderTurnList(m)), /次のターンで.*森に着きます/s);
  assert.match(flat(renderDialCard(chipAt(POSTED + 30), NEXT, '')), /次のターンで/);
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /\n  const endBell = demoEnded\(FS\) && Number\.isInteger\(FS\.demoEnded\?\.bell\) \? FS\.demoEnded\.bell : null;\n  const list = FS\.mode === 'play' && holdsLand\(FS\) \? turnlist\.renderTurnList\(turnlist\.turnModel\(FS, \{ next: items, now: now \?\? 0, endBell \}\)\) : '';\n/);
});
