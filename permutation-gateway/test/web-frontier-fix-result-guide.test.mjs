// fix-result-guide (LP86-4, owner r0ze 2026-12-10 17:58 Q-LP86-3 (a)): once the walletless demo's game has a result
// (Victory/Defeat), the one "next thing" — the top strip's pill and the phone's row under the plate — reads only
// "Game over · Play again" (「ゲーム終了 · もう一度遊ぶ」): no "Guide 5/6", no step ("Open the build list"), no "· 1 more",
// no steps button; and the "To do this turn" chip is not shown. Same owner line as #666 (the wait panel after the result),
// Q-LP75-4 (a), Q-VPR604-1 (a). Orders are still not refused.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { nextThing, renderNextRow, renderTodo } from '../../permutation-server/web/frontier/hud/hud.mjs';
import { objectiveModel } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => setLang('ja'));
const MILLI = 1000n;
const store = n => ({ value: BigInt(n) * MILLI, rate: 0n, cap: 100000n * MILLI, t0: 0n, frac: 0n });
const home = () => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve: Array(8).fill(0), queue: [], transit: [], stores: [900, 0, 0, 400, 0, 400, 0, 0].map(store) });
const host = (h, extra = {}) => ({ id: hostId({ ...h, seq: 1 }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const world = ({ ended = null } = {}) => {
  const h = home();
  return {
    mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
    season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [h], land: { stage: 'final' },
    provinces: new Map([['2,0', { province: { p: 2, q: 0, entries: [host(h)], resolvedNext: 100 } }]]),
    nowBell: 100, chain: { now: () => 1000 }, ui: { dismissed: [] }, ownLand: { player: { tiles: 0 } }, ...(ended ? { demoEnded: { state: ended, bell: 117 } } : {}),
  };
};
// a to-do item and an incoming attack: what the pill would count as "· N more" / put first
const ITEMS = [{ kind: 'idle', text: 'Something waits', short: 'Something' }, { kind: 'build', text: 'Build more', short: 'Build' }];
const INCOMING = [{ kind: 'incoming', text: 'An attack may come', short: 'Attack' }, ...ITEMS];
const strip = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the game goes on: the guide pill still says its step and the count of other things', () => {
  setLang('en');
  const fs = world();
  const g = objectiveModel(fs);
  assert.ok(g, 'the fixture has a guide step');
  const nx = nextThing(fs, { guide: g, items: ITEMS });
  assert.equal(nx.kind, 'guide');
  assert.match(nx.kicker, /^Guide \d\/\d$/);
  assert.equal(nx.more, 2);
});

for (const state of ['won', 'lost']) {
  for (const items of [ITEMS, INCOMING, []]) {
    test(`a ${state} game (${items.length ? items[0].kind : 'no'} items): the pill reads only "Game over · Play again" (EN + JA)`, () => {
      const fs = world({ ended: state });
      for (const [lang, over, again] of [['en', 'Game Over', 'Play again'], ['ja', 'ゲーム終了', 'もう一度遊ぶ']]) {
        setLang(lang);
        const nx = nextThing(fs, { guide: objectiveModel(fs), items });
        assert.ok(nx, 'something still stands in the pill');
        assert.notEqual(nx.kind, 'guide', 'no guide step (and no steps button)');
        assert.equal(nx.kicker, '');
        assert.equal(nx.more, 0);
        assert.equal(nx.short ?? nx.title, over);
        assert.equal(nx.label, again);
        assert.equal(nx.act, 'demo-again');
        assert.deepEqual(nx.data, {});
        assert.equal(nx.text, `${over} · ${again}`);
        // the phone's row: the same two words and the one press, no count, no steps button
        const row = String(renderNextRow(nx));
        assert.equal(strip(row), `${over} ${again}`);
        assert.match(row, /data-act="demo-again"/);
        assert.doesNotMatch(row, /next-row-steps|todo-n|guide-open/);
        assert.doesNotMatch(row, lang === 'en' ? /Guide|more|build list/i : /ガイド|ほか|建設/);
      }
    });
  }
  test(`a ${state} game: no "To do this turn" chip`, () => {
    const fs = world({ ended: state });
    setLang('en');
    assert.equal(String(renderTodo(fs, { open: true })), '');
    assert.equal(String(renderTodo(fs)), '');
  });
}

test('the game goes on: the "To do this turn" chip is still there when there is something to do', () => {
  setLang('en');
  const fs = world();
  assert.match(String(renderTodo(fs)), /To do this turn/);
});

test('every string the finished pill shows has its English', () => {
  for (const ja of ['ゲーム終了', 'もう一度遊ぶ']) assert.ok(EN[ja], ja);
});
