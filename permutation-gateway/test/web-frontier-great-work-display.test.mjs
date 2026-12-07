// paths-local-economy (item ㉑ economy, owner r0ze 2026-12-05 08:55 Q-I21-4 (a)): a local world started with the
// launcher's TEST flags `--great-work` and `--coexist` shows each nation's great-work SITE, the viewer's own storehouse
// there (wood / stone / gold against the cost) and every nation's share on the world goals card, as the walletless demo's
// card does (demo/src/goalhud.mjs, the great-work section). Without the flag the answer has no `greatWork` key and the
// card is main's. The answers below are made by the REAL judge code (answerOf + greatWorkAnswerOf over greatWorkStep).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as UI from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { answerOf } from '../src/frontier/local-play-world-goals.mjs';
import { FLAG_KEEPS_DEFAULTS } from '../src/frontier/world-goals.mjs';
import { LOCAL_GREAT_WORK_DEFAULTS, greatWorkStep } from '../src/frontier/local-play-great-work.mjs';

const meta = { program: 'P', season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
const FS = (faction = 3) => ({ season: { seasonId: '11' }, pin: { programId: 'P' }, citizen: { faction }, wallet: { address: 'W' }, localPlay: true });
const text = m => String(m).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const read = g => ({ read: 'ok', goals: g });
const inLang = (lang, f) => { setLang(lang); try { return f(); } finally { setLang('ja'); } };

// (two nations' villages: 3 in province (1,0), 0 in (-1,0); every tile passable, the keep on tile 0)
const facts = [
  { p: 1, q: 0, ring: 1, resolvedNext: 1, keepTile: 0, sites: [{ tile: 5, state: 1, faction: 3 }], passable: Array.from({ length: 61 }, (_, i) => i), entries: [], campTile: null },
  { p: -1, q: 0, ring: 1, resolvedNext: 1, keepTile: 0, sites: [{ tile: 5, state: 1, faction: 0 }], passable: Array.from({ length: 61 }, (_, i) => i), entries: [], campTile: null },
];
const SEED = '07'.repeat(32);
function stateWith(stocks = {}, { owner = {}, bell = 30, completeAt = null } = {}) {
  let st = greatWorkStep(null, { facts, vaults: new Map(), seed: SEED, bell: 10 }).state;
  const vaults = new Map(st.sites.filter(s => stocks[s.nation]).map(s => [`${s.p},${s.q},${s.tile}`, { p: s.p, q: s.q, tile: s.tile, state: 1, faction: owner[s.nation] ?? s.nation, gen: 1, stock: stocks[s.nation] }]));
  st = greatWorkStep(st, { facts, vaults, seed: SEED, bell: completeAt ?? bell }).state;
  return st;
}
const answer = (st = undefined) => JSON.parse(JSON.stringify(answerOf({ meta, rules: FLAG_KEEPS_DEFAULTS, state: null, last: { bell: 100, keeps: [], progress: [] }, error: null,
  ...(st !== undefined ? { greatWork: { rules: LOCAL_GREAT_WORK_DEFAULTS, state: st } } : {}) })));

test('GWD1 the judge answer is the page\'s: well formed, accepted, the great work goal live; greatWorkOf reads it', () => {
  const g = answer(stateWith({ 3: [1000, 300, 100], 0: [2000, 1500, 400] }));
  assert.equal(UI.goodAnswer(g), true);
  assert.equal(g.goals.find(k => k.id === 'wonder').live, true);
  const w = UI.greatWorkOf(g);
  assert.deepEqual(w.cost, [2000, 1500, 500]);
  assert.deepEqual(w.sites.map(s => [s.nation, s.p, s.q, s.built, s.counted, s.stock, s.share]), [[0, -1, 0, true, true, [2000, 1500, 400], 0.975], [3, 1, 0, true, true, [1000, 300, 100], 0.35]]);
  assert.equal(UI.greatWorkOf(answer()), null, 'no `greatWork` key: nothing');
});

test('GWD2 card: own site with the place and the store against the cost; a rival at 97 % in the warning colour; JA and EN', () => {
  const g = answer(stateWith({ 3: [1000, 300, 100], 0: [2000, 1500, 400] }));
  const ja = inLang('ja', () => text(UI.render(FS(3), read(g))));
  assert.match(ja, /経済：大建造物を完成させる/);
  assert.match(ja, /木2,000・石1,500・金500を隊商で運び込みましょう/);
  assert.match(ja, /あなたの国の敷地： 州 1,0 · タイル \d+/);
  assert.match(ja, /あなたの国の大建造物：35%/);
  assert.match(ja, /木 1,000 \/ 2,000 石 300 \/ 1,500 金 100 \/ 500/);
  assert.match(ja, /：97% · 州 -1,0/);
  const en = inLang('en', () => text(UI.render(FS(3), read(g))));
  assert.match(en, /Economy: complete the great work/);
  assert.match(en, /haul 2,000 wood, 1,500 stone and 500 gold into it by caravan/);
  assert.match(en, /Your nation's site: Province 1,0 · tile \d+/);
  assert.match(en, /Your nation's great work: 35%/);
  assert.match(en, /Wood 1,000 \/ 2,000 Stone 300 \/ 1,500 Gold 100 \/ 500/);
  assert.match(en, /An achievement is only recorded: no money moves/);
  for (const s of [ja, en]) { assert.doesNotMatch(s, /season|シーズン/i); assert.doesNotMatch(s, /\bAI\b/); }
  const html = inLang('en', () => String(UI.render(FS(3), read(g))));
  assert.match(html, /data-work-at="1,0,\d+"/);
  assert.match(html, /data-work-nation="0" data-work-share="0.975" class="warn"/);
  assert.match(html, /data-act="goto" data-p="1" data-q="0"/);
});

test('GWD3 card: no storehouse yet → how to start; seized by a rival → said, not counted; completed → who and when', () => {
  const none = inLang('en', () => text(UI.render(FS(3), read(answer(stateWith({}))))));
  assert.match(none, /There is no storehouse on the site yet\. Select that tile, press "Build: Storehouse", then haul goods there from a village by caravan/);
  assert.match(none, /: no storehouse · Province -1,0/);
  const seized = inLang('ja', () => text(UI.render(FS(3), read(answer(stateWith({ 3: [10, 10, 10] }, { owner: { 3: 0 } }))))));
  assert.match(seized, /敷地の貯蔵庫を.+に奪われました。取り返すまで大建造物に数えません/);
  const done = answer(stateWith({ 0: [2000, 1500, 500] }, { completeAt: 44 }));
  assert.deepEqual(done.greatWork.completed, { bell: 44, nations: [0] });
  assert.match(inLang('en', () => text(UI.render(FS(3), read(done)))), / completed a great work first \(turn 44\)\./);
  assert.match(inLang('ja', () => text(UI.render(FS(0), read(done)))), /あなたの国が、世界で最初に大建造物を完成させました（ターン 44）/);
});

test('GWD4 OFF: without `greatWork` the card has no great-work part (main\'s card)', () => {
  const html = String(UI.render(FS(3), read(answer())));
  assert.doesNotMatch(html, /goal-work|大建造物を完成/);
  assert.equal(UI.greatWorkMarkup(FS(3), answer()), '');
});
