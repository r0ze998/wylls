// THE FOUR RULES OF 2026-12-27 (lane 6; r0ze: "as recommended"), in the walletless War. One test per change. Here:
//   2  no limit of about 38 orders a match in the demo (the stand-in of the real world keeps it).
// Keyless: the sample world with the keyless viewer; no server, no browser, nothing signed.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { warWorldOptions } from '../mcp/headless-match.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import { nextSteps } from '../demo/src/nextbtn.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], name = n => NAMES[n];
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const inLang = (l, f) => { const was = lang(); setLang(l); try { return f(); } finally { setLang(was); } };
afterEach(() => { setMatch(null); setTurnTerms(false); setWarLeft(null); });

/** A war as the page's own (?war=1), the player's village on nation `nation`'s home. */
async function world({ seed = 1, nation = 0, war = true, ...x } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => real }), war, ...x });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  assert.ok(live.testPlay.join(nation, PAGE_HOMES[nation]).ok);
  step(6_000);
  if (war) setMatch(GOAL.warMatch(live.goal()));   // (the page's: a turn is said as the match's own)
  return { live, turns: n => { for (let k = 0; k < n; k++) step(12_000); }, end: () => { while (!live.goal().result) step(12_000); return live.goal(); } };
}

// ------------------------------------------------------------------ 2: no limit of orders

// (The world counts the SIGNED orders of the relay, and nothing is signed here: that more than 40 of them are taken in one war, and that
//  such a war goes on after a reload, is played in the browser — demo/war-next-check.mjs.)
test('the demo counts no orders: neither the War nor its classic page; the stand-in of the real world still has its 38', async () => {
  const { wallet } = await W.viewer({ keyless: true });
  const get = async (live, path) => (await live.relay('GET', path, null)).body, me = live => live.herald(`/h/me/${wallet}`, new URL(`http://demo.test/h/me/${wallet}`)).body;
  const empty = x => W.viewer({ keyless: true }).then(viewer => createLive({ viewer, ...warWorldOptions({ seed: 1, wall: () => 1_000_000 }), ...x }));
  const classic = { war: false, pacts: null };
  for (const [what, x] of [['the War', {}], ['the classic page', { ...classic, quota: false }]]) {
    const { live } = await world(x);
    assert.equal(live.summary().me.quota, null, what);
    for (const l of [live, await empty(x)]) {   // (before the first village, too: the page reads its record then already)
      assert.ok(!('quota' in me(l)), `${what}: no count in the player's own record`);
      assert.ok(!('left' in await get(l, '/gw/f/quota')) && !('left' in (await get(l, '/gw/f/relay')).quota), `${what}: none in what the relay says`);
    }
  }
  const { live } = await world(classic);
  assert.deepEqual([live.summary().me.quota, (await get(live, '/gw/f/quota')).left, (await get(live, '/gw/f/relay')).quota.left, me(live).quota.left], [38, 38, 38, 38]);
  // the refusal asks the count alone, and there is none in the demo; the page's own world is made without it, and its stand-in of the relay names none
  const sent = src('../screens/liveworld.mjs'), boot = src('../demo/src/boot.mjs');
  assert.match(sent, /const QUOTA = quota && !WAR;/);
  assert.equal(sent.match(/no\('QuotaExceeded'\)/g).length, 1);
  assert.match(sent, /if \(st\.quota\?\.left < 1\) return refuse\(\{ \.\.\.no\('QuotaExceeded'\)/);
  assert.match(boot, /const live = createLive\(\{[^\n]*, quota: false \}\);/);
  assert.match(boot, /const quota = \{ lamportsLeft: '400000000' \};/);
});

test('no words of a limit in the demo: the advice, the next step and the notices know none; a refusal of the real world keeps its own', async () => {
  const w = await world();
  w.turns(46);
  const g = w.live.goal(), advice = w.live.advice(adviceOf), steps = nextSteps(g, { joined: true, name, advice });
  assert.ok(!('sends' in advice) && !('none' in advice), JSON.stringify(Object.keys(advice)));
  assert.ok(steps.length > 0 && steps.every(s => s.id !== 'wait:orders'), JSON.stringify(steps.map(s => s.id)));
  const demo = ['goalhud', 'goalwords-late', 'nextbtn', 'demoadvice', 'boot'].map(f => src(`../demo/src/${f}.mjs`)).join('\n');
  assert.doesNotMatch(demo, /left to send|送れる操作|wait:orders|orders are used up|もう増えません/);
  assert.equal(inLang('en', () => failureText({ code: 'QuotaExceeded' })), 'You have used up the actions you can send today. You can send more when the game day rolls over.');
});
