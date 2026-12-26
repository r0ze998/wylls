// fix-lp70 (owner r0ze 2026-12-07 18:55, Q-LP70-1..3 = recommended; reports/loop-play70.md). Page only, no rule change.
//   Q-LP70-1 (a)  a second march into one province in one turn refused before the seal, the next free turn offered.
//   Q-LP70-2 (a)  the walletless demo's flag castle out of sight gets a forecast from its garrison alone, marked an estimate.
//   Q-LP70-3 (a)  the doctrine's bonus in one short line (the join picker's banner line) and on the drilled stance's button,
//                 numbers from fdoctrine.mjs DOCTRINES_V3.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { castleEstimate, castleEstimateProvince } from '../../permutation-server/web/frontier/onboarding.mjs';
import * as MC from '../../permutation-server/web/frontier/hud/marchcard.mjs';
const order = MC;
import * as march from '../../permutation-server/web/frontier/fmarch.mjs';
import * as seal from '../../permutation-server/web/frontier/seal.mjs';
import * as composer from '../../permutation-server/web/frontier/screens/march.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';

import * as DT from '../../permutation-server/web/frontier/hud/doctrinetext.mjs';
import { DOCTRINES_V3, doctrineDealtBps } from '../../permutation-server/web/frontier/fdoctrine.mjs';

afterEach(() => setLang('ja'));
const plain = m => String(m).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = f => readFileSync(new URL(f, WEB), 'utf8');
const JA = /[぀-ヿ㐀-鿿]/;

// ------------------------------------------------------------------ Q-LP70-1: the order card (the fixture of web-frontier-march.test.mjs, which is a key test CI skips)
const FIX = new URL('fixtures/frontier/', import.meta.url);
const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('season.json', FIX), 'utf8')).bytes_b64, 'base64'));
const acct = (kind, values) => decode(kind, encodeAccount(kind, { SEASON_ID: 1n, ...values }), { seasonId: 1 });
function world() {
  const id = hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 7 });
  const holding = acct('Holding', { P: 2, Q: 0, SITE: 3, GEN: 1, TILE: 30, STATE: 2, FACTION: 0, FINAL_TS: 4_000_000_000, TICKET_BELL: 30, TRANSIT: [0, 1, 2, 3].map(() => ({ STATE: 0 })) });
  const province = acct('Province', { P: 2, Q: 0, RESOLVED_NEXT: 40, SITE_COUNT: 1, SITES: Uint8Array.of(30, ...new Array(11).fill(0)),
    TICKET_COHORTS: [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({ BELL: 0, FILED: 0, SETTLED: 0 })),
    ENTRIES: [{ ID: id, FACTION: 0, UNIT: 0, TILE: 30, STATE: 1, TROOPS: 500_000, STAMINA_VALUE: 120, STAMINA_BELL: 40, READY_BELL: 0, PEND_OP: 0 }] });
  return { id, holding, province, host: province.entries[0] };
}
const route = { dirs: [1, 0, 0], pathLen: 3, path: seal.encodePath([1, 0, 0]).path, secs: 360, hexes: 3, provinces: [{ p: 2, q: 0 }] };

// (fix-lp70, owner r0ze 2026-12-07 Q-LP70-1 (a); loop-play70 BREAK-1) In the sample world a second march of the viewer's
// sealed for a province and turn where another of theirs already arrives was refused at its seal's opening and routed
// home with half its troops, unsaid. The card refuses it before the seal and offers the next free turn; elsewhere (the
// program ranks a citizen's arrivals) nothing changes.
test('fix-lp70: a second march into one province in one turn is refused before the seal, and the next free turn offered', () => {
  const w = world();
  const other = { entry: { host: '999', arriveBell: 43 }, dest: { p: 2, q: 0, tile: 30 }, facts: { pipeline: null } };
  const FS = { season: SEASON, nowBell: 41, holdings: [w.holding], provinces: new Map([['2,0', { province: w.province }]]), citizen: { faction: 0 },
    sample: { world: 'sample' }, marches: [other],
    compose: { host: { ...w.host, troops: 500, unit: 0 }, origin: { p: 2, q: 0 }, dest: { p: 2, q: 0, tile: 33 }, route, arriveBell: 43, stance: 0, retreat: 'never', tip: '14671' } };
  const id = FS.compose.host.id;
  // the check: the same province and turn (another tile of it too), not the host itself, not a resolved march, sample world only
  assert.equal(composer.arrivalTaken(FS, { p: 2, q: 0 }, 43, id), true);
  assert.equal(composer.arrivalTaken(FS, { p: 2, q: 0 }, 44, id), false);
  assert.equal(composer.arrivalTaken(FS, { p: 2, q: 1 }, 43, id), false);
  assert.equal(composer.arrivalTaken(FS, { p: 2, q: 0 }, 43, '999'), false, 'its own march is not another');
  assert.equal(composer.arrivalTaken({ ...FS, sample: null }, { p: 2, q: 0 }, 43, id), false, 'the program ranks a citizen\'s arrivals: no check');
  assert.equal(composer.arrivalTaken({ ...FS, marches: [{ ...other, facts: { pipeline: 'resolved' } }] }, { p: 2, q: 0 }, 43, id), false);
  assert.equal(composer.arrivalTaken({ ...FS, marches: [{ transit: { hostId: 5n, arriveBell: 43 }, dest: { p: 2, q: 0 } }] }, { p: 2, q: 0 }, 43, id), true, 'a transit row with its destination counts');
  assert.equal(composer.freeArrival(FS, { p: 2, q: 0 }, 43, { min: 43, max: 113 }, id), 44);
  assert.equal(composer.freeArrival({ ...FS, marches: [other, { ...other, entry: { host: '998', arriveBell: 44 } }] }, { p: 2, q: 0 }, 43, { min: 43, max: 113 }, id), 45);
  assert.equal(composer.freeArrival(FS, { p: 2, q: 0 }, 43, { min: 42, max: 43 }, id), 42, 'none after it: the latest free before it');
  assert.equal(composer.freeArrival(FS, { p: 2, q: 0 }, 43, { min: 43, max: 43 }, id), null);
  // checkMarch names it (and only it); sendMarch's own check refuses it before any seal
  const m = composer.composerMarch(FS);
  assert.equal(m.arrivalTaken, true);
  assert.deepEqual(march.checkMarch(m).filter(x => x !== 'NotFinal' && x !== 'NotResident'), ['ArrivalTaken']);
  assert.equal(march.checkMarch({ ...m, arrivalTaken: false }).includes('ArrivalTaken'), false);
  assert.equal(composer.composerMarch({ ...FS, sample: null }).arrivalTaken, false);
  // the card: the seal disabled, the reason in the body, and the line with the offer in the foot (a phone's low sheet shows only the foot)
  setLang('ja');
  const out = String(order.render(FS));
  assert.match(out, /data-act="march-send" disabled/);
  assert.match(out, /<ul class="problems"><li>このターンには、あなたの別の軍勢もこの州に着きます。この世界では、同じターンにひとつの州へ着けるのは、ひとりにつき1軍勢です（2つ目は封を開けるときに断られ、兵の半分を失って戻ります）。到着のターンを変えてください。<\/li>/);
  const foot = out.slice(out.indexOf('<footer class="order-foot">'));
  assert.match(foot, /<p class="order-taken" role="status">[\s\S]*ターン 43 には、あなたの別の軍勢がこの州に着きます。同じターンに着けるのは1軍勢です。[\s\S]*data-act="mc-bell-to" data-b="44">[\s\S]*ターン 44 に着く<\/button><\/p>/);
  assert.ok(foot.indexOf('order-taken') < foot.indexOf('data-act="march-send"'), 'the offer stands above the seal');
  // the next free turn chosen: nothing in the way
  const moved = String(order.render({ ...FS, compose: { ...FS.compose, arriveBell: 44 } }));
  assert.doesNotMatch(moved, /order-taken|ArrivalTaken|別の軍勢/);
  assert.match(moved, /data-act="march-send"\s*data-stable="march-seal">/);   // (fix-lp85: the seal is data-stable)
  // every turn taken: said so, no offer
  const full = String(order.render({ ...FS, marches: Array.from({ length: 71 }, (_, i) => ({ entry: { host: String(900 + i), arriveBell: 43 + i }, dest: { p: 2, q: 0, tile: 30 } })) }));
  assert.match(full, /選べる到着のターンは、どれもふさがっています。/);
  assert.doesNotMatch(full, /data-act="mc-bell-to"/);
  // outside the sample world: as before
  assert.doesNotMatch(String(order.render({ ...FS, sample: null })), /order-taken|mc-bell-to/);
  setLang('en');
  const en = String(order.render(FS)).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ');
  assert.doesNotMatch(en, /[぀-ヿ㐀-鿿]/, en);
  assert.match(en, /Another host of yours already arrives in this province on this turn\. In this world only one host of each player may arrive in a province per turn/);
  assert.match(en, /Another host of yours arrives in this province on turn 43\. Only one may arrive per turn\./);
  assert.match(en, /Arrive on turn 44/);
  setLang('ja');
  // the controller's offer: the arrival turn set inside the window, the "moved" note cleared
  const ctl = src('controller.mjs');
  assert.match(ctl, /'mc-bell-to': d => \{\n\s+const c = FS\.compose;\n\s+if \(!c \|\| !FS\.season \|\| c\.sending \|\| !Number\.isInteger\(num\(d\.b\)\)\) return;\n\s+const w = composerArrival\(FS\);\n\s+c\.earliest = w\.earliest;\n\s+c\.arriveBell = Math\.min\(w\.max, Math\.max\(w\.min, num\(d\.b\)\)\);\n\s+c\.moved = null;/);
});

// ------------------------------------------------------------------ Q-LP70-2: the flag castle's estimate
const CASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: null }];
const entry = (faction, tile, troops, state = 1) => ({ faction, tile, troops: troops * 1000, state });
const prov = entries => ({ p: 1, q: 0, entries, camp: { state: 0 } });
const demo = (provinces = new Map(), me = 1) => ({ sample: { demo: {}, goal: { kind: 'flag-castles', castles: CASTLES } }, citizen: { faction: me }, provinces });

test('Q-LP70-2 castleEstimate: a rival castle\'s garrison — the holder\'s hosts on its tile — from the castle province\'s record', () => {
  const record = prov([entry(0, 30, 110), entry(0, 30, 40), entry(2, 30, 300), entry(0, 31, 500), entry(0, 30, 90, 2)]);
  const FS = demo(new Map([['1,0', { province: record }]]));
  const est = castleEstimate(FS, { p: 1, q: 0, tile: 30 });
  assert.deepEqual({ holder: est.holder, troops: est.troops, nation: est.castle.nation }, { holder: 0, troops: 150, nation: 0 },
    'Aster\'s 110 + 40 on the castle\'s tile; another nation\'s 300 there, a host on the next tile and one not standing (state 2) are not the garrison');
  // not held yet: known to be a castle, the number not
  assert.deepEqual(castleEstimate(demo(), { p: 1, q: 0, tile: 30 }), { castle: CASTLES[0], holder: 0, troops: null });
  // nobody holds it: no garrison
  assert.equal(castleEstimate(demo(new Map([['-1,1', { province: prov([entry(3, 30, 200)]) }]])), { p: -1, q: 1, tile: 30 }).troops, 0);
  // the viewer's own nation holds it (a march there reinforces it), another tile, outside the demo, before a nation: none
  assert.equal(castleEstimate(demo(), { p: 0, q: 1, tile: 30 }), null);
  assert.equal(castleEstimate(demo(), { p: 1, q: 0, tile: 29 }), null);
  assert.equal(castleEstimate({ ...demo(), sample: { goal: { kind: 'flag-castles', castles: CASTLES } } }, { p: 1, q: 0, tile: 30 }), null, 'not the walletless demo');
  assert.equal(castleEstimate({ ...demo(), citizen: null }, { p: 1, q: 0, tile: 30 }), null);
  // the record as the estimate counts it: on the castle's tile only the holder's garrison, the rest untouched, the record itself not changed
  const cut = castleEstimateProvince(record, est);
  assert.deepEqual(cut.entries.map(e => [e.faction, e.tile, e.troops / 1000]), [[0, 30, 110], [0, 30, 40], [0, 31, 500], [0, 30, 90]]);
  assert.equal(record.entries.length, 5);
  assert.deepEqual(castleEstimateProvince(prov([entry(3, 30, 200), entry(3, 31, 5)]), { castle: CASTLES[2], holder: null }).entries.map(e => e.tile), [31], 'nobody holds it: nobody stands for it');
});

test('Q-LP70-2 the card: "Opposing N · Estimate (castle garrison)", the forecast tagged an estimate, said in JA and EN', () => {
  setLang('ja');
  const fc = { key: 'k', ok: true, runs: 12, troops: { min: 455, max: 462, start: 500 }, fates: { Stays: 12 }, estimate: true };
  const def = { residents: [{ faction: 0, troops: 110 }], garrison: 0, camp: 0, keep: 0, total: 110, estimate: true };
  const out = plain(MC.outlook({ w: { value: 66 }, awayLine: '', stam: 112, nowB: 60, def, odds: MC.forecastOdds(fc), fc, sight: 1 }));
  assert.match(out, /相手 守り 110 優勢 · 推定（城の守備兵）/);
  assert.match(out, /予測（推定） 残る兵 455〜462 城の守備兵だけを相手に 12 回試した幅/);
  assert.doesNotMatch(out, /出しません|見えていない土地です/);
  assert.match(plain(MC.renderForecast(fc)), /推定です。見えていない城なので、城の守備兵だけを相手にルールで12回試しました。そこに立つほかの軍勢と、ほかの軍勢の到着は数えていません。/);
  // a forecast that is not an estimate is said as before
  const real = plain(MC.outlook({ w: { value: 66 }, awayLine: '', stam: 112, nowB: 60, def: { ...def, estimate: undefined }, odds: MC.forecastOdds(fc), fc: { ...fc, estimate: undefined }, sight: 3 }));
  assert.match(real, /予測 残る兵 455〜462 ルールで 12 回試した幅/);
  assert.doesNotMatch(real, /推定/);
  // the stance table's caption
  const rows = [0, 1, 2, 3].map(s => ({ stance: s, ...fc }));
  assert.match(plain(MC.stanceCompare(0, { rows }, { faction: 1, estimate: true })), /予測（推定） 構えごとに、城の守備兵だけを相手に試した見込み/);
  assert.match(plain(MC.stanceCompare(0, { rows }, { faction: 1 })), /予測 構えごとに、ルールで試した見込み/);
  setLang('en');
  const en = plain(MC.outlook({ w: { value: 66 }, awayLine: '', stam: 112, nowB: 60, def, odds: MC.forecastOdds(fc), fc, sight: 1 })) + ' ' + plain(MC.renderForecast(fc)) + ' ' + plain(MC.stanceCompare(0, { rows }, { faction: 1, estimate: true }));
  assert.doesNotMatch(en, JA, en);
  assert.match(en, /Estimate \(castle garrison\)/);
  assert.match(en, /Forecast \(estimate\)/);
  assert.match(en, /Range over 12 tries against the castle garrison only/);
  assert.match(en, /An estimate\. The castle is out of sight, so the rules were tried 12 times against its garrison only\./);
  assert.match(en, /Each stance tried against the castle garrison only/);
});

test('Q-LP70-2 the page: the castle\'s record is read while the card stands, the forecast made from the garrison alone, no other unseen place excepted', () => {
  const app = src('app.mjs');
  const uf = app.slice(app.indexOf('function updateForecast('), app.indexOf('/** A holding as the next instruction will find it'));
  // read before the "made already" return, so a newer record makes the estimate again (wantProvince keeps its own wait)
  assert.ok(uf.indexOf("if (est && FS.mode !== 'practice') wantProvince(c.dest.p, c.dest.q, () => invalidate('map', 'panel'));") < uf.indexOf('const rev = envRev(FS.provinces.get(destKey));'));
  assert.match(uf, /if \(unseen && !est\) \{\n\s+c\.forecast = \{ key, ok: false, why: 'OutOfSight' \}; c\.compare = null; invalidate\('panel'\); return;/);
  assert.ok(uf.includes('const prov = estNow ? castleEstimateProvince(env?.province ?? null, estNow) : env?.province ?? null;'));
  assert.ok(uf.includes('const worn = !estNow && s1On() && env?.provinceBytes ?'), 'never the whole record\'s bytes for the estimate');
  // the card's defenders of an unseen castle: the estimate's garrison, flagged
  const mc = src('hud/marchcard.mjs');
  assert.ok(mc.includes('const castleEst = c.dest && sight < 3 && !keepOnly ? castleEstimate(FS, c.dest) : null;'));
  assert.ok(mc.includes(": castleSeen ? { residents: castleSeen.troops > 0 ? [{ faction: castleSeen.holder, troops: castleSeen.troops }] : [], garrison: 0, camp: 0, keep: 0, total: castleSeen.troops, estimate: true } : null;"));
});

// ------------------------------------------------------------------ Q-LP70-3: the doctrine's bonus
test('Q-LP70-3 the doctrine line and the drilled stance\'s tag carry DOCTRINES_V3\'s numbers (A Brace +10 %, C arrival +5 % / Assault +10.25 %, D Flank +5 %)', () => {
  assert.deepEqual([11_000, 11_025, 10_500, 7_500, 9_500, 10_000].map(DT.pctText), ['+10', '+10.25', '+5', '−25', '−5', '+0']);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(f => DT.drillOf(f)), [{ stance: 3, bps: 11_000 }, null, { stance: 1, bps: 11_025 }, { stance: 2, bps: 10_500 }, null, null]);
  for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) {
    const d = DOCTRINES_V3[f].drill;
    assert.equal(DT.drillOf(f)?.bps ?? null, d ? doctrineDealtBps(f, d.stance, true) : null, 'the number the forecast sends');
    if (!(d && d.stance === s)) assert.equal(DT.drillTag(f, s), '', `no tag on ${f}/${s}`);
  }
  setLang('ja');
  assert.deepEqual([[0, 3], [2, 1], [3, 2]].map(([f, s]) => DT.drillTag(f, s)), ['教義 +10%', '教義 +10.25%', '教義 +5%']);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(DT.doctrineBonusLine), [
    '教義の効果：迎撃で与える損害 +10%・城壁の石 −5%',
    '教義の効果：数値の上乗せはありません',
    '教義の効果：到着のターンに与える損害 +5%（突撃なら +10.25%）',
    '教義の効果：側撃で与える損害 +5%',
    '教義の効果：進軍の時間 −25%',
    '教義の効果：数値の上乗せはありません',
  ]);
  assert.equal(DT.doctrineBonusLine(6), '');
  setLang('en');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(DT.doctrineBonusLine), [
    'Doctrine: +10% damage with Brace, −5% stone for walls',
    'Doctrine: no bonus to the numbers',
    'Doctrine: +5% damage on the arrival turn (+10.25% with Assault)',
    'Doctrine: +5% damage with Flank',
    'Doctrine: −25% march time',
    'Doctrine: no bonus to the numbers',
  ]);
  assert.equal(DT.drillTag(0, 3), 'Doctrine +10%');
});

test('Q-LP70-3 the stance buttons: only the nation\'s drilled stance carries the tag, in the pictures and in the compare table', () => {
  setLang('ja');
  // (the long English tag stands on two lines, p3-marchcard-phone-readability: read as one)
  const tags = h => [...String(h).replaceAll('<br>', ' ').matchAll(/data-v="(\d)">[\s\S]*?<\/button>/g)].map(m => (/class="pick-drill">([^<]+)</.exec(m[0]) ?? [])[1] ?? null);
  assert.deepEqual(tags(MC.stancePicks(0, { faction: 0 })), [null, null, null, '教義 +10%']);
  assert.deepEqual(tags(MC.stancePicks(0, { faction: 2 })), [null, '教義 +10.25%', null, null]);
  assert.deepEqual(tags(MC.stancePicks(0, { faction: 3 })), [null, null, '教義 +5%', null]);
  assert.deepEqual(tags(MC.stancePicks(0, { faction: 5 })), [null, null, null, null], 'Fjordal: × 1.0');
  assert.deepEqual(tags(MC.stancePicks(0)), [null, null, null, null], 'no nation (the practice battle): no tag');
  const fc = { ok: true, runs: 8, troops: { min: 1, max: 2, start: 3 }, fates: { Stays: 8 } };
  const rows = [0, 1, 2, 3].map(s => ({ stance: s, ...fc }));
  assert.deepEqual(tags(MC.stanceCompare(0, { rows }, { faction: 0 })), [null, null, null, '教義 +10%']);
  // the card passes the viewer's nation to both
  const mc = src('hud/marchcard.mjs');
  assert.ok(mc.includes('${def?.total ? stanceCompare(m.stance, compareNow(c), { faction, estimate: !!def.estimate }) : stancePicks(m.stance, { faction })}'));
  // the join picker's line under the banners (each nation's: the looked-at banner's, else the chosen one's)
  const join = readFileSync(new URL('screens/join.mjs', WEB), 'utf8');
  assert.ok(join.includes('<span class="nc-pitch">${DOCTRINE_PITCH[c.faction]()}</span><span class="nc-pitch nc-bonus">${doctrineBonusLine(c.faction)}</span>'));
  setLang('en');
  assert.deepEqual(tags(MC.stancePicks(0, { faction: 0 })), [null, null, null, 'Doctrine +10%']);
});

test('Q-LP70-3 a phone, upright as sideways: the doctrine\'s numbers take every nation\'s flavour line\'s place (fix-lp70b)', () => {
  // (fix-lp70b, inbox 2026-12-08-0115 option (a): upright with both lines the looked-at nation's item was 96 px, over the
  //  78 px min-height of .nc-what — the sheet grew 18 px and test-gaps-25-cover 390x844 C's taps recorded under the cover
  //  missed. Earlier (verify-pr572) only Ember's flavour line went, when the demo's castle-only line followed the numbers.)
  const css = src('frontier.css');
  const rule = '  .nc-what .nc-pitch:has(+ .nc-bonus) { display: none; }';
  assert.equal(css.split(rule).length - 1, 2, 'the rule stands twice: upright phone and sideways');
  assert.ok(!css.includes('.dg-castle-only) { display: none; }'), 'the Ember-only rule is gone');
  // the first: in the phone block (max-width: 759px) of the picker's confirm line, after its .nc-pitch size, before its .nc-note
  const at = css.indexOf(rule), size = css.lastIndexOf('  .nc-pitch { font-size: var(--t1); line-height: 1.5; }', at), note = css.indexOf('  .nc-note { display: none; }', at);
  assert.ok(size > 0 && note > at && !css.slice(size, note).includes('@media') && !css.slice(size, note).includes('\n}\n'), 'inside the phone block, between the pitch\'s size and the note');
  assert.equal(css.slice(css.lastIndexOf('@media', at), css.indexOf('{', css.lastIndexOf('@media', at))).trim(), '@media (max-width: 759px)');
  // the second: the sideways block's own
  const at2 = css.indexOf(rule, at + 1);
  assert.equal(css.slice(css.lastIndexOf('@media', at2), css.indexOf('{', css.lastIndexOf('@media', at2))).trim(), '@media (max-width: 759px) and (orientation: landscape) and (max-height: 500px)');
  // a desktop keeps both lines: no hiding rule outside a max-width block
  for (const i of [at, at2]) assert.ok(css.slice(css.lastIndexOf('@media', i), i).includes('max-width: 759px'));
});
