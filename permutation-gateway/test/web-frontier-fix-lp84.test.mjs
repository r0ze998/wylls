// fix-lp84 LP84-3 (= LP83-8, Q-LP83-6 ★a): once the walletless demo's game has a result, the "While you wait" panel
// offers nothing more to do — no timers, no outlook, no "Things you can do" (Build, Train, Verify a real battle, …) —
// only "Victory/Defeat: the game is over" and the demo's own Play again (data-act="demo-again", the guide's press;
// demo/src/goalhud.mjs turns it into data-demo-reset="now"). Owner line: Q-LP75-4 (a) stopped the dial after the result,
// Q-VPR604-1 (a) no new-turn banner after it, Q-LP38-1 (a) no march advice after it. Orders are still not refused.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { waitModel, renderWaitPanel, steadyWaitModel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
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
const world = ({ ended = null, entries } = {}) => {
  const h = home();
  return {
    mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
    season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [h], land: { stage: 'final' },
    provinces: new Map([['2,0', { province: { p: 2, q: 0, entries: entries ?? [host(h)], resolvedNext: 100 } }]]),
    nowBell: 100, chain: { now: () => 1000 }, ui: { dismissed: ['onboarding'] /* the guide put away: the panel's own outlook and suggestions (fix-lp85-advice) */ }, ownLand: { player: { tiles: 0 } }, ...(ended ? { demoEnded: { state: ended, bell: 117 } } : {}),
  };
};
const OFFER = { kind: 'real', p: 2, q: 0, bell: 90, mine: true };

test('LP84-3 the game goes on: the panel still has its timers and "Things you can do" (Verify, March, Build)', () => {
  setLang('en');
  const m = waitModel(world(), { offer: OFFER });
  assert.equal(m.ended ?? null, null);
  assert.deepEqual(m.suggestions.map(s => s.id), ['verify', 'march', 'build']);
  assert.ok(m.timers.some(t => t.kind === 'hostReady'));
  const html = String(renderWaitPanel(world(), m, { open: true }));
  assert.match(html, /Things you can do/);
  assert.doesNotMatch(html, /data-act="demo-again"/);
});

for (const state of ['won', 'lost']) {
  test(`LP84-3 a ${state} game: the panel says the game is over and offers only Play again (EN + JA)`, () => {
    // a resting host too: its timer is not said either (the game is over)
    const h = home();
    const fs = world({ ended: state, entries: [host(h), host({ ...h, gen: 0 }, { id: hostId({ ...h, seq: 2 }), readyBell: 140 })] });
    const m = waitModel(fs, { offer: OFFER });
    assert.equal(m.ended, state);
    assert.deepEqual(m.timers, []);
    assert.deepEqual(m.suggestions, []);
    assert.deepEqual(m.outlook, []);
    assert.equal(m.soonest, null);
    setLang('en');
    const html = String(renderWaitPanel(fs, m, { open: true }));
    assert.match(html, state === 'won' ? /Victory: the game is over/ : /Defeat: the game is over/);
    assert.match(html, /<button[^>]*data-act="demo-again"[^>]*>[^]*Play again/);
    assert.match(html, /data-wait-ended="(won|lost)"/);
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the heading and Play again only — no "This world's game is
    //  over. Orders still go through …" paragraph between them)
    assert.doesNotMatch(html, /Orders still go through|no longer change the result|starts a new game|class="muted"/);
    assert.match(html, /<p><strong>(Victory|Defeat): the game is over<\/strong><\/p><p><button/);
    for (const re of [/Things you can do/, /Build a building/, /Train troops/, /Verify a real battle/, /March a host|can march/, /Nothing to wait for/, /data-wait-suggest/, /data-wait-timer/]) assert.doesNotMatch(html, re);
    // folded: no soonest time beside the heading
    assert.doesNotMatch(String(renderWaitPanel(fs, m, { open: false })), /waitp-soon/);
    setLang('ja');
    const ja = String(renderWaitPanel(fs, m, { open: true }));
    assert.match(ja, state === 'won' ? /勝利：ゲームは終わりました/ : /敗北：ゲームは終わりました/);
    assert.match(ja, /もう一度遊ぶ/);
    assert.doesNotMatch(ja, /できること|建物を建てる/);
    assert.doesNotMatch(ja, /命令はまだ通ります|結果は変わりません|新しいゲームを始めます/);
  });
}

test('LP84-3 the last model\'s timers are not carried over a finished game (steadyWaitModel)', () => {
  const open = world();
  const before = steadyWaitModel(open, null, waitModel(open));
  assert.ok(before.keep?.model?.timers?.length, 'the fixture had timers before the result');
  const fs = world({ ended: 'lost' });
  const st = steadyWaitModel(fs, before.keep, waitModel(fs));
  assert.deepEqual(st.shown.timers, []);
  assert.equal(st.shown.ended, 'lost');
});

test('LP84-3 every string the finished panel shows has its English', () => {
  for (const ja of ['勝利：ゲームは終わりました', '敗北：ゲームは終わりました', 'もう一度遊ぶ']) assert.ok(EN[ja], ja);
  // (game-over-trim, Q-V785-1 ★: the removed line has no English entry left behind)
  assert.equal(EN['この世界のゲームは終わりました。命令はまだ通りますが、結果は変わりません。「もう一度遊ぶ」で新しいゲームを始めます。'], undefined);
});
