// ㉔-4 歴史 (inbox 2026-11-30-0939 "Slice ㉔-4"): a usable chronicle of this world — open it mid-game, filter it (war /
// growth; diplomacy has no record kind yet), tap a line and the camera goes to the event's place. Display only.
//   - the filter: segmented buttons with counts, one pressed, only that kind's lines listed (an empty kind says so);
//   - turns newest first, each turn once (the playtest showed 「ターン 76」 twice with 「ターン 77」 between them);
//   - a line with a place is itself the button (data-act chron-go) and carries the tile when the record has one in the
//     open (a castle, an opened seal's arrival tile, a departure's origin tile, a camp's tile); a line without a place
//     is plain text;
//   - the page's handlers: the filter is page state only (never saved), the jump goes to the tile and aims again once the
//     drawer that replaces the chronicle is laid out (the browser check: demo/ux24-chronicle-probe.mjs).
// Keyless: pure functions of records and the page's source; nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as C from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const rec = (seq, record) => ({ seq: String(seq), record });

// the log in its sequence; a record's turn is its block's stamp, so a later record can carry an earlier turn
const LOG = [
  rec(1, { name: 'PROVINCE_OPEN', p: 0, q: 1, bell: 70, site_count: 3 }),
  rec(2, { name: 'DEPART', host_id: 5n, origin_p: 2, origin_q: 0, origin_tile: 12, arrive_bell: 73, bell: 71 }),
  rec(3, { name: 'CLASH', p: 2, q: 0, bell: 76, engagements: 2 }),
  rec(4, { name: 'REVEAL', p: 2, q: 0, arrive: 76, tile: 33, bell: 77 }),
  rec(5, { name: 'TRANSIT_SETTLED', host_id: 5n, outcome: 1, bell: 76 }),
  rec(6, { name: 'CAMP', p: 1, q: 1, tile: 44, troops: 300, bell: 74 }),
  rec(7, { name: 'HOME_PLACED', p: 3, q: 0, site: 1, citizen_tag: 9n, bell: 75 }),
];
const CASTLES = [{ seq: 'dg-1', bell: 73, p: 0, q: -1, tile: 30, mine: false, words: { ja: 'ダンマールがエンバーの城を奪った', en: "Dunmar took Ember's castle" } }];
const FS0 = (extra = {}) => ({ chronicle: LOG, chronicleRead: { ok: true }, demoCastles: CASTLES, ...extra });

test('every line has a kind for the filter: war or growth (no diplomacy record kind exists yet)', () => {
  const rows = C.chronicleRows(LOG, () => false, 60, FS0());
  const by = Object.fromEntries(rows.map(r => [r.text, r.kind]));
  assert.ok(rows.every(r => r.kind === 'war' || r.kind === 'growth'), JSON.stringify(rows.map(r => r.kind)));
  assert.deepEqual(rows.filter(r => r.kind === 'growth').length, 2, 'a province opened, a village placed');
  assert.equal(by['ダンマールがエンバーの城を奪った'], 'war', 'a castle changing hands is war');
  for (const k of ['DEPART', 'REVEAL', 'CLASH', 'TRANSIT_SETTLED', 'CAMP']) assert.equal(C.CHRON_KIND[k], 'war', k);
  for (const k of ['RING_OPEN', 'PROVINCE_OPEN', 'JOIN', 'SETTLE', 'HOME_PLACED', 'HOLDING_FINAL', 'EXPLORE_RESULT']) assert.equal(C.CHRON_KIND[k], 'growth', k);
  assert.deepEqual([...C.CHRON_FILTERS], ['all', 'war', 'growth']);
  assert.ok(!Object.values(C.CHRON_KIND).includes('diplomacy'));
});

test('turns newest first, each turn once, a turn\'s own lines in the log\'s newest-first order', () => {
  const rows = C.chronicleRows(LOG, () => false, 60, FS0());
  const bells = rows.map(r => Number(r.bell));
  assert.deepEqual(bells, [...bells].sort((a, b) => b - a), 'bells never rise down the list');
  assert.deepEqual(rows.filter(r => r.bell === 76).map(r => r.seq), ['5', '3'], 'within a turn: newest record first');
  const html = String(C.render(FS0()));
  const stamps = [...html.matchAll(/ターン (\d+)<\/h4>/g)].map(m => Number(m[1]));
  assert.deepEqual(stamps, [77, 76, 75, 74, 73, 71, 70]);
  assert.equal(new Set(stamps).size, stamps.length, 'no turn heading twice');
});

test('the filter: one pressed button per kind with its count; only that kind\'s lines; an empty kind says so', () => {
  const all = String(C.render(FS0()));
  assert.match(all, /<div class="seg chron-filter" role="group" aria-label="年代記の絞り込み">/);
  assert.match(all, /data-act="chron-filter" data-f="all" aria-pressed="true">すべて <span class="seg-n">8<\/span>/);
  assert.match(all, /data-f="war" aria-pressed="false">戦い <span class="seg-n">6<\/span>/);
  assert.match(all, /data-f="growth" aria-pressed="false">発展 <span class="seg-n">2<\/span>/);
  const war = String(C.render(FS0({ chronFilter: 'war' })));
  assert.match(war, /data-filter="war"/);
  assert.match(war, /data-f="war" aria-pressed="true"/);
  assert.deepEqual([...new Set([...war.matchAll(/data-kind="(\w+)"/g)].map(m => m[1]))], ['war']);
  const growth = String(C.render(FS0({ chronFilter: 'growth' })));
  assert.deepEqual([...growth.matchAll(/data-kind="(\w+)"/g)].map(m => m[1]), ['growth', 'growth']);
  assert.doesNotMatch(text(growth), /城を奪った/);
  // the counts stay those of the whole record while a filter is on
  assert.match(growth, /data-f="all" aria-pressed="false">すべて <span class="seg-n">8<\/span>/);
  const none = String(C.render({ chronicle: [LOG[2]], chronicleRead: { ok: true }, chronFilter: 'growth' }));
  assert.match(text(none), /この絞り込みに当たる記録はまだありません/);
  assert.match(none, /data-f="growth" aria-pressed="true"/, 'the filter stays, so the player can switch back');
  // an unknown value is the whole record
  assert.match(String(C.render(FS0({ chronFilter: 'diplomacy' }))), /data-f="all" aria-pressed="true"/);
});

test('a line with a place is the button that goes there, with the tile when the record has one; others are plain text', () => {
  assert.deepEqual(C.placeOf(LOG[1].record), { p: 2, q: 0, tile: 12 }, 'a departure: its origin tile');
  assert.deepEqual(C.placeOf(LOG[3].record), { p: 2, q: 0, tile: 33 }, 'an opened seal: its arrival tile');
  assert.deepEqual(C.placeOf(LOG[5].record), { p: 1, q: 1, tile: 44 }, 'a camp: its tile');
  assert.deepEqual(C.placeOf(LOG[2].record), { p: 2, q: 0 }, 'a clash: its province');
  assert.deepEqual(C.placeOf({ name: 'REVEAL', p: 1, q: 2, tile: 61 }), { p: 1, q: 2 }, 'no tile out of the province\'s 61');
  assert.deepEqual(C.placeOf({ name: 'DEPART', origin_p: 1, origin_q: 2 }), { p: 1, q: 2 });
  assert.equal(C.placeOf(LOG[4].record), null, 'a march\'s result says no place');
  const rows = C.chronicleRows(LOG, () => false, 60, FS0());
  assert.deepEqual(rows.find(r => r.keep === 'castle').at, { p: 0, q: -1, tile: 30 }, 'a castle line: the castle itself');
  const html = String(C.render(FS0()));
  assert.match(html, /<button type="button" class="chron-line" data-act="chron-go" data-p="0" data-q="-1" data-tile="30"><span class="chron-text">ダンマールがエンバーの城を奪った<\/span><span class="chron-go-mark"><svg[^>]*><use href="art\/ui\/icons\.svg#pin"\/><\/svg>見る<\/span><\/button>/);
  assert.match(html, /data-act="chron-go" data-p="2" data-q="0"><span class="chron-text">[^<]*衝突が決着した<\/span>[^]*?<\/button><button type="button" class="btn small quiet chron-go" data-act="report-open" data-p="2" data-q="0" data-bell="76">報告<\/button>/, 'a clash: the line goes to the place, its report beside it');
  assert.match(html, /<li class="" data-kind="war"><span class="chron-text">進軍の結果：[^<]*<\/span><\/li>/, 'no place: no button, no pin');
  assert.doesNotMatch(html, /data-act="goto"/, 'the chronicle\'s lines use their own jump');
});

test('English: the filter, the hint and the empty line have their words; no world-reset wording', () => {
  setLang('en');
  const html = String(C.render(FS0()));
  // (ui-trim-1217, owner r0ze 2026-12-17: no subtitle under 「年代記」)
  assert.doesNotMatch(text(html), /The record of what has happened in this world/);
  assert.match(html, /aria-label="Filter the chronicle"/);
  assert.match(text(html), /All 8 War 6 Growth 2/);
  assert.match(text(html), /Dunmar took Ember&#39;s castle View/);
  assert.match(text(String(C.render({ chronicle: [LOG[2]], chronicleRead: { ok: true }, chronFilter: 'growth' }))), /Nothing of this kind has been recorded yet/);
  for (const k of ['年代記の絞り込み', 'この絞り込みに当たる記録はまだありません']) assert.ok(EN[k], k);
  assert.equal(EN['この世界で起きたことの記録。行を押すとその場所へ移ります'], undefined, 'the subtitle is gone (ui-trim-1217)');
  for (const l of ['en', 'ja']) { setLang(l); assert.doesNotMatch(text(String(C.render(FS0()))), /season|シーズン|reset|リセット/i, l); }
});

test('the page: the filter is page state only (never saved); a jump goes to the tile and aims again after the drawer changes', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /'chron-filter': d => \{ FS\.chronFilter = chronicleScreen\.CHRON_FILTERS\.includes\(d\.f\) \? d\.f : 'all'; invalidate\('panel'\); \},/);
  const go = app.slice(app.indexOf("'chron-go': d => {"), app.indexOf("'chron-go': d => {") + 600);
  assert.match(go, /const at = \{ p: num\(d\.p\), q: num\(d\.q\), \.\.\.\(d\.tile !== undefined \? \{ tile: num\(d\.tile\) \} : \{\}\) \};/);
  assert.match(go, /leaveReport\(\); closeResPop\(\); goToItem\(\{ \.\.\.at, tab: 'map' \}\);/);
  assert.match(go, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => mapRef\?\.flyTo\(\{ \.\.\.at, zoom \}\)\)\);/);
  // goToItem flies to a tile close up and selects it (the tile's card answers the tap)
  assert.match(app, /if \(Number\.isInteger\(x\.tile\)\) \{\n\s+mapRef\?\.flyTo\(\{ p: x\.p, q: x\.q, tile: x\.tile, zoom: 1\.0 \}\);\n\s+FS\.selected = \{ kind: 'tile', p: x\.p, q: x\.q, idx: x\.tile \};/);
  assert.doesNotMatch(app, /chronFilter[^\n]*(localStorage|saveUi|ps-)/, 'the filter is not saved');
  assert.ok(!/chronFilter/.test(src('../demo/src/save.mjs')), 'the demo save does not carry it');
});
