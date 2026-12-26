// No army is lost without a word (lane 6, playtest problem 11 of 2026-12-26).
//
// A march whose arrival is refused is routed by the program's own rule: half its troops and all its stamina gone, nobody
// fought, so no battle report. Two ways led there and neither was told: two of a player's hosts due in one province on
// one turn, and a march at another nation's village — shielded, in a War, for the whole match. The rule stays; the world
// now keeps what became of such a march and why (screens/liveworld.mjs goalRecord `routs`) and the demo's notices say it
// (demo/src/goalhud.mjs). Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { goalAlerts, alertNotice, alertsNotice, takeLateWords, WARNING, toldRecord, restoredPrev } from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';

takeLateWords(lateWords);   // (the words of these notices come in the page's late chunk)

const ROUTED = 6;
let seq = 0;
/** A War on `nation`'s seat with three hosts at home (200, 200 and 100 spearmen) and their stamina for a march. */
async function threeHosts({ seed = 1, nation = 0 } = {}) {
  const { live, port } = await createHeadlessMatch({ seed, nation });
  const step = async (orders = []) => { const T = port.state().match.turn, r = await port.submit({ requestId: `lane6-routs-${String(++seq).padStart(6, '0')}`, turn: T, orders, commit: true }); assert.deepEqual(r.refused ?? [], [], JSON.stringify(r)); return r; };
  const v = port.state().you.village;
  await step([{ kind: 'train', unit: 0, n: 500 }, ...[200, 200, 100].map(troops => ({ kind: 'muster', unit: 0, troops, tile: v.tile }))]);
  await step();
  const home = live.province(v.p, v.q), j = home.siteMirror.findIndex(m => m.state === 1 && m.faction !== nation);
  assert.ok(j >= 0, 'a rival nation\'s village stands in the same province');
  const c = live.goal().castles.find(x => x.nation !== nation);
  return { live, port, step, hosts: live.summary().me.hosts, village: { p: v.p, q: v.q, tile: home.sites[j], nation: home.siteMirror[j].faction }, castle: { p: c.p, q: c.q, tile: c.tile, nation: c.nation } };
}
const settled = (live, host) => live.records(-1).filter(x => x.kind === 34 && String(x.fields.host_id) === host)[0]?.fields ?? null;
const at = ({ p, q, tile }) => ({ p, q, tile });

test('the world keeps the player\'s routed marches: which host, how many it lost, where and why', async () => {
  const w = await threeHosts(), posted = w.live.goal().posted;
  const [a, b, c] = [[0, w.castle], [1, w.castle], [2, w.village]].map(([i, d]) => w.live.testPlay.march(w.hosts[i].id, at(d)));
  assert.deepEqual([a.ok, b.ok, c.ok], [true, true, true]);
  assert.equal(a.arrive, b.arrive, 'both reach the castle\'s province on one turn');
  assert.equal(w.live.goal().routs, undefined, 'nothing is told of a march that is on its way');
  for (let k = 0; k < 12; k++) await w.step();
  const routs = w.live.goal().routs;
  assert.deepEqual(routs.map(r => r.host).sort(), [w.hosts[1].id, w.hosts[2].id].sort(), 'the two that were not let in, and only they');
  const two = routs.find(r => r.host === w.hosts[1].id), vil = routs.find(r => r.host === w.hosts[2].id);
  assert.deepEqual([two.sent, two.left, two.why, two.what, two.nation, two.bell], [200, 100, 'SameTurn', 'castle', w.castle.nation, b.arrive]);
  assert.deepEqual([vil.sent, vil.left, vil.why, vil.what, vil.nation, vil.bell], [100, 50, 'Shielded', 'village', w.village.nation, c.arrive]);
  assert.deepEqual([two.at, vil.at], [at(w.castle), at(w.village)]);
  assert.ok(vil.until - posted > 75, 'the shield outlasts the War');
  for (const r of routs) {
    assert.ok(r.told > r.bell && r.told <= r.bell + 3, `told on turn ${r.told - posted} of an arrival on turn ${r.bell - posted}`);
    const f = settled(w.live, r.host);
    assert.deepEqual([f.outcome, Math.floor(f.troops / 1000)], [ROUTED, r.left], 'the world\'s own record of the march');
  }
  assert.equal(settled(w.live, w.hosts[0].id).outcome === ROUTED, false, 'the first host was let in');
});

// ------------------------------------------------------------------ said to the player

test('the notices say each routed march once, with its losses and the reason, in both languages', async () => {
  const w = await threeHosts();
  w.live.testPlay.march(w.hosts[0].id, at(w.castle));
  w.live.testPlay.march(w.hosts[1].id, at(w.castle));
  w.live.testPlay.march(w.hosts[2].id, at(w.village));
  const told = [];
  let prev = w.live.goal();
  for (let k = 0; k < 14; k++) { await w.step(); const g = w.live.goal(); for (const a of goalAlerts(prev, g)) if (a.kind === 'routed') told.push({ a, g }); prev = g; }
  assert.equal(told.length, 2, 'once each');
  const NAMES = { en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマー', 'エンバー', 'フィヨルダル'] };
  for (const { a } of told) {
    assert.ok(WARNING(a), 'a warning: it leads on a phone, which shows one notice');
    const n = alertNotice(a), v = a.rout.what === 'village', T = a.bell - prev.posted;
    assert.deepEqual([n.p, n.q, n.tile], [a.rout.at.p, a.rout.at.q, a.rout.at.tile], 'it opens the place on the map');
    const en = n.words.en, ja = n.words.ja;
    assert.ok(en.includes(v ? `${NAMES.en[a.rout.nation]}'s village` : `${NAMES.en[a.rout.nation]}'s castle`), en);
    assert.ok(en.startsWith(v ? 'Your host lost 50 of its 100 troops: ' : 'Your host lost 100 of its 200 troops: '), en);
    assert.ok(en.includes(v ? 'Villages of other nations are shielded until the war ends.' : 'send the next one a turn later'), en);
    assert.ok(ja.startsWith(v ? '軍勢が50兵を失い、村へ戻りました：' : '軍勢が100兵を失い、村へ戻りました：') && ja.includes(v ? '100兵のうち残ったのは 50兵' : '200兵のうち残ったのは 100兵'), ja);
    assert.ok(ja.includes(v ? 'ほかの国の村は、戦争の終わりまで守られています。' : '1ターンずらして'), ja);
    assert.doesNotMatch(ja, /[a-z]{3,}/i, 'no English in the Japanese words');
    assert.ok(T > 0);
  }
  // both in one look are one notice (a phone shows one), and a reload tells neither again
  const both = alertsNotice(told.map(x => x.a));
  assert.ok(both.words.en.includes('50 of its 100') && both.words.en.includes('100 of its 200'));
  const g = w.live.goal();
  assert.deepEqual(goalAlerts(restoredPrev(toldRecord(g), g), g).filter(a => a.kind === 'routed'), []);
});

test('a village\'s shield that ends inside the match is said with its turn, and a host too small to come home is said gone', () => {
  const rout = { host: '7', unit: 0, sent: 100, left: 0, bell: 40, told: 42, why: 'Shielded', at: { p: 1, q: 1, tile: 3 }, what: 'village', nation: 2, until: 60 };
  const g = (routs, turn = 42) => ({ posted: 30, player: 0, turn, need: 0, castles: [], progress: [], war: { left: 63, rules: { matchBells: 75 } }, ...(routs ? { routs } : {}) });
  const [a] = goalAlerts(g(null, 41), g([rout]));
  const { words } = alertNotice(a);
  assert.match(words.en, /^Your host of 100 troops is gone: it was not let in at \w+'s village \(turn \d+\)\. That village is shielded until turn \d+\.$/);
  assert.match(words.ja, /^軍勢の100兵すべてを失いました：.+の村に入れませんでした（ターン \d+）。その村は、ターン \d+ まで守られています。$/);
  // every reason the world can give has words of its own
  for (const why of ['Shielded', 'OwnShield', 'SameTurn', 'NationFull', 'WindowClosed', 'LatchClosed', 'BadAccount', 'Path', 'ArrivalBell', 'Unopened']) {
    const n = alertNotice(goalAlerts(g(null, 41), g([{ ...rout, why, left: 50, what: 'land', nation: undefined }]))[0]);
    assert.doesNotMatch(`${n.words.en}${n.words.ja}`, /undefined|null|NaN/, why);
    assert.ok(n.words.en.length > 90 && n.words.ja.length > 40, `${why}: ${n.words.en}`);
  }
});
