// The chair's words about battles beside the page's own words for the same battles. fixtures/battles.json.gz holds eleven
// real ones as the world wrote them down (an army thrown off its place, one thrown back from a camp, one destroyed, one that
// held, one that stepped aside, a fight on the last turn of an alliance, one beside an ally, armies that met nobody, one that
// had to leave a full place). They are read by the page's report, by its notice and by the chair (lib/pagenews.mjs), and all
// three have to say the same.
// (`match`: where each was fought, on main 3fa0d2929, by an AI player at the chair or by a scripted one. What is kept is what
// the page asks its herald for: the turn's inputs, the province before and after it, the seed and the digest of the outcome.
// The rules' own kernel works the outcome out of them again, and `page` below takes no record whose digest does not agree.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { kernel } from '../../../permutation-gateway/screens/kernel.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { FATES } from '../../../permutation-server/web/frontier/fi18n.mjs';
import { ownClashItem, recomputedFighters, recordOutcome, recordScene } from '../../../permutation-server/web/frontier/map/ownclash.mjs';
import { battleScene } from '../../../permutation-server/web/frontier/people/battle.mjs';
import { reportRows, rowsWithOutcome } from '../../../permutation-server/web/frontier/screens/report.mjs';
import { setLang } from '../../../permutation-server/web/lang.mjs';
import { fromBase64 } from '../../../permutation-server/web/sdk/bytes.mjs';
import { createPageNews } from '../lib/pagenews.mjs';
import { NATION_NAMES } from '../lib/record.mjs';
import { UNIT } from '../lib/seatwords.mjs';

try { setLang('en'); } catch { /* a page-only step of it: the words are set before that */ }
const { battles } = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/battles.json.gz', import.meta.url)))), K = kernel();
const M = { decode, bytes: fromBase64, battleScene, recordScene, FATE_TEXT: FATES, K, goalAlerts: () => [], alertNotice: () => null, WARNING: () => false, pathEvents: () => [], castleClashTiles: () => [], castleGuards: () => new Map(), tileFactions: () => [] };
const byWhat = what => battles.find(b => b.what === what && (what !== 'the last turn of an alliance' || b.q === 0));

/** What the chair says of battle b, in lines. */
function chair(b, m = M) {
  const goal = { posted: b.posted, castles: [], pact: { pacts: [] } }, log = [], armies = new Map(b.armies.map((id, i) => [id, i + 1]));
  const live = { goal: () => goal, records: s => log.filter(r => r.seq > s), pactLog: () => [], province: () => null, herald: path => ({ body: path.startsWith('/h/clash/') ? b.report : { bytes: b.after } }) };
  const news = createPageNews({ live, seat: b.seat, M: m, armies, placeAt: () => 'the place' });
  log.push({ seq: 1, kind: 41, fields: { p: b.p, q: b.q, bell: b.bell, engagements: b.engagements } });
  return news.since().map(x => x.text);
}
/** What the page has of it: the rows of its report on the tiles where the player had an army (the report has the tiles where somebody arrived), and its notice for an army that stood there. */
function page(b) {
  const mine = id => b.armies.includes(String(id)), inputs = decode('ClashInputs', fromBase64(b.report.inputs_b64)), before = decode('Province', fromBase64(b.report.province_before_b64)), outcome = recordOutcome(K, b.report, b.bell);
  assert.ok(outcome, 'the page can check the record itself');
  // (where they fought: the checked row of an army that stepped aside names the tile it went to)
  const first = reportRows({ clash: { inputs, report: b.report }, before, after: null, destroyed: null }, mine), rows = rowsWithOutcome(first, outcome, before).map((r, i) => ({ ...r, tile: first[i].tile })), tiles = new Set(rows.filter(r => r.mine).map(r => r.tile)), [p, q, site] = b.village;
  const item = ownClashItem({ holdings: [{ p, q, site }], nowBell: b.bell + 2 }, { p: b.p, q: b.q, bell: b.bell, inputs, before, after: decode('Province', fromBase64(b.after)), fighters: recomputedFighters(K, b.report, b.bell) });
  return { rows: rows.filter(r => tiles.has(r.tile)), notice: item?.text ?? null };
}
/** The troops before and after and the fate of everyone in a text of the chair: "141 spearmen: 108 left, bounced home", "150 of Aster, 119 left, held the field". */
const told = text => [...text.matchAll(/(\d+) (?:of )?([\w ]+?)[:,] (\d+) left(?:, ([a-z ]+?))?(?=[;.]|$)/g)].map(m => `${m[1]} ${m[2]} -> ${m[3]} ${m[4] ?? ''}`).sort();
const shown = rows => rows.map(r => `${r.before} ${r.mine ? UNIT[r.unit] : r.kind === 'camp' ? 'the barbarians' : NATION_NAMES[r.faction]} -> ${r.after} ${r.kind === 'camp' ? '' : FATES[r.fate].toLowerCase()}`).sort();

test('of every battle the chair says what the page\'s report says: everyone on the tile, before and after, and what became of them', () => {
  const seen = { report: 0, notice: 0 }, lossesOf = notice => Number(/; (\d+) troops lost/.exec(notice ?? '')?.[1] ?? 0);
  for (const b of battles) {
    const { rows, notice } = page(b), lines = chair(b);
    if (!rows.some(r => r.after < r.before) && !lossesOf(notice)) { assert.ok(!lines.some(x => x.startsWith('Battle')), b.what); continue; }
    assert.equal(lines.length, 1, b.what); assert.match(lines[0], /^Battle at /, b.what);
    if (rows.length) { seen.report += 1; assert.deepEqual(told(lines[0]), shown(rows), b.what); }
    // (the page's notice counts the same losses of the player's; it is all the page has where nobody arrived)
    if (notice) { seen.notice += 1; assert.equal([...lines[0].matchAll(/your army #\d+, (\d+) \w+: (\d+) left/g)].reduce((n, m) => n + Number(m[1]) - Number(m[2]), 0), lossesOf(notice), `${b.what}: ${notice}`); }
  }
  assert.deepEqual(seen, { report: 6, notice: 5 });
});
test('an army that is thrown off its place is not destroyed; one that is, is; and the other side\'s soldiers go home as well', () => {
  assert.match(chair(byWhat('stood, thrown off'))[0], /your army #1, 172 spearmen: 121 left, bounced home\. Against 264 of Dunmar, 223 left, held the field$/);
  assert.match(chair(byWhat('one destroyed, two thrown off'))[0], /222 spearmen: 188 left, bounced home; your army #\d, 15 spearmen: 0 left, destroyed; your army #\d, 175 spearmen: 141 left, bounced home/);
  assert.match(chair(byWhat('came and held, the castle\'s guards went home'))[0], /200 spearmen: 175 left, held the field\. Against 110 of Borealis, 72 left, bounced home$/);
  assert.match(chair(byWhat('stood, stepped aside'))[0], /129 spearmen: 89 left, withdrew\. Against 208 of Fjordal/);
  assert.match(chair(byWhat('came, thrown back from a camp'))[0], /^Battle at the barbarian camp .* 200 spearmen: 157 left, bounced home\. Against 383 of the barbarians, 336 left$/);
  // (read from the province after the turn alone, as the chair once did, they all seem to have fallen: the record is what tells)
  const bare = { ...M, recordScene: ({ now, ...x }) => battleScene({ ...x, after: now }) };
  assert.match(chair(byWhat('stood, thrown off'), bare)[0], /172 spearmen: 0 left, destroyed/); assert.match(chair(byWhat('came and held, the castle\'s guards went home'), bare)[0], /Against 110 of Borealis, 0 left, destroyed/);
});
test('on the last turn of an alliance the two fight: a battle against the ally, not "no battle"; before it the ally stands beside the player', () => {
  assert.match(chair(byWhat('the last turn of an alliance'))[0], /^Battle at the place on turn 59 — your army #1, 141 spearmen: 108 left, bounced home\. Against 150 of Aster, 119 left, held the field$/);
  assert.match(chair(byWhat('beside an ally'))[0], /held the field\. Beside you 326 of Aster, 309 left, held the field\. Against 300 of Dunmar, 66 left, bounced home$/);
});
test('an army that came and met nobody hostile has arrived; one that only stood there is no news', () => {
  assert.deepEqual(chair(byWhat('came to an ally, nobody lost')), ['Your army #1 arrived at the place on turn 39: 100 spearmen. There was no battle (300 troops of Dunmar stand there)']);
  assert.deepEqual(chair(byWhat('only stood there, nobody lost')), []);
});
test('an army that has to leave a full place goes home whole, and the chair says so', () => {
  const b = byWhat('a full place: one had to leave'), left = page(b).rows.filter(r => r.mine && r.fate !== 'Stays');
  assert.deepEqual(left.map(r => [r.kind, r.before, r.after, r.fate]), [['resident', 200, 200, 'Bounced']]);
  const stand = '(314 troops of Dunmar, 300 troops of Dunmar, 300 troops of Dunmar, 300 troops of Dunmar stand there)';
  assert.deepEqual(chair(b), [`Your army #3 arrived at the place on turn 58: 400 spearmen. There was no battle ${stand}`, `Your army #2 was at the place on turn 58: 200 spearmen, bounced home. There was no battle ${stand}`]);
});
