// The walletless static demo (permutation-gateway/demo): the sample world's `nations` switch, and the page's words for
// a demo world (the season record's `sample.demo`). Keyless: no key is derived or used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { renderWideInventoryStatus } from '../../permutation-server/web/frontier/screens/wideholding.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const world = async opts => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, paused: true, ...opts });

test('nations: every one of the six nations has a neighbour village; without it the world keeps its three', async () => {
  const six = (await world({ nations: true })).summary().neighbours;
  assert.deepEqual([...new Set(six.map(n => n.nation))].sort(), [0, 1, 2, 3, 4, 5]);
  const three = (await world({})).summary().neighbours;
  assert.equal(three.length, 3);
  assert.deepEqual(six.slice(0, 3), three, 'the first three are the default world\'s, unchanged');
});

test('a sample world has no wide land: the "unavailable from this source" line is not shown there, a failed read still is', () => {
  const base = { mode: 'play', citizen: {}, wideStatus: 'unavailable', wideError: null };
  assert.match(String(renderWideInventoryStatus(base)), /遠方の村の情報を取得できません/);
  assert.equal(String(renderWideInventoryStatus({ ...base, sample: { world: 'sample' } })), '');
  assert.match(String(renderWideInventoryStatus({ ...base, sample: { world: 'sample' }, wideStatus: 'error', wideError: { code: 'network' } })), /network/);
});

test('the demo\'s words: the tag says "playable demo" and links only an https live world; the join note says it runs in the browser; EN for each', () => {
  const app = web('frontier/app.mjs'), join = web('frontier/screens/join.mjs');
  assert.match(app, /const demo = sm\.demo && typeof sm\.demo === 'object' \? sm\.demo : null;/);
  assert.match(app, /const live = demo && \/\^https:\\\/\\\/\/\.test\(String\(demo\.live \?\? ''\)\) \? String\(demo\.live\) : null;/);
  assert.match(join, /FS\.sample\?\.demo \? \(FS\.sample\.demo\.save\?\.on \? L`国を選ぶだけで始められます。[^`]*保存されます[^`]*` : L`国を選ぶだけで始められます。/);
  for (const ja of ['体験版', '本物の世界へ', 'ブラウザの中だけで動く体験版です。無料で、登録もいりません。ページを開き直すと最初からになります。時間表示はゲーム内の時間です（{0}）。']) assert.ok(EN[ja], `EN for ${ja}`);
  const note = Object.keys(EN).find(k => k.startsWith('国を選ぶだけで始められます。ほかの五つの国'));
  assert.ok(note && /reloading the page starts over/.test(EN[note]));
  assert.doesNotMatch(Object.entries(EN).filter(([k]) => /体験版|本物の世界へ/.test(k)).map(([, v]) => v).join(' '), /season/i, 'never "season"');
});

test('landUpkeep: the season record says so and the territory player route answers (no land yet: player null); off, neither', async () => {
  const on = await world({ nations: true, landUpkeep: true });
  assert.equal(on.herald('/h/season', new URL('http://x/h/season')).body.sample.landUpkeep, true);
  const r = on.herald(`/h/world/wide/territory/player/${W.KEYLESS_WALLET}`, new URL('http://x/'));
  assert.equal(r.status, 200);
  assert.equal(r.body.v, 1);
  assert.equal(r.body.player, null, 'nobody has land before a host of theirs takes a tile');
  const off = await world({});
  assert.equal(off.herald('/h/season', new URL('http://x/h/season')).body.sample.landUpkeep, undefined);
  assert.equal(off.herald(`/h/world/wide/territory/player/${W.KEYLESS_WALLET}`, new URL('http://x/')), null);
});

test('the page reads the land summary in a sample world only when its record says landUpkeep, never through a relay', () => {
  const c = web('frontier/controller.mjs');
  assert.match(c, /const sample = !local && !dev && FS\.sample\?\.landUpkeep === true;/);
  assert.match(c, /if \(!\(local \|\| dev \|\| sample\) \|\| !FS\.wallet/);
  assert.match(c, /const g = local \? localDepartGate\(\) : devnetGate\(\);\n\s+if \(g\?\.ok !== true\) return undefined;/, 'no devnet gate in a sample world: the relay fallback asks nothing');
});

test('demo-polish-1: a demo world says nothing of the test-world end turn (1,008) while it is ahead, nor (Q-LP64-2) the open join; other worlds are unchanged', async () => {
  const { deadlineLine, setTermsPace } = await import('../../permutation-server/web/frontier/seasonterms.mjs');
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const FS = { season: { genesisTs: 0, endBell: 1008, joinCloseBell: 756 }, clock: { genesisTs: 0 }, chain: { now: () => 150 * 600 } };
  setTermsPace(() => 60);
  try {
    setLang('en');
    assert.match(deadlineLine(FS), /until turn 1,008/, 'a test world (not a demo) still says its limit');
    // (Q-LP64-2 (a), owner r0ze 2026-12-06: the demo picker says how long a game takes, not the join close ~2 h away)
    assert.equal(deadlineLine({ ...FS, sample: { demo: { live: '' } } }), 'A game takes about 15–25 minutes.');
    // (solo-war-p6, Q-VSW6-1: the war's match is 75 turns ≈ 15 minutes; the classic demo, above, keeps its line)
    assert.equal(deadlineLine({ ...FS, sample: { demo: { live: '', war: true } } }), 'A war lasts 75 turns (about 15 minutes).');
    assert.equal(deadlineLine({ ...FS, sample: { demo: { war: false } } }), 'A game takes about 15–25 minutes.', '?classic=1: unchanged');
    assert.equal(deadlineLine(FS).split('. ')[0], 'Joining is open until turn 756 (about 1 h 40 min left)', 'a wallet / devnet / test world keeps the join line');
    assert.equal(deadlineLine({ ...FS, sample: { demo: {} }, chain: { now: () => 760 * 600 } }), 'Joining closed at turn 756.', 'a closed join is still said in the demo');
    setTermsPace(() => null);
    assert.equal(deadlineLine({ ...FS, sample: { demo: {} } }), 'A game takes about 15–25 minutes.', 'said before the pace is known (nothing to measure)');
    setTermsPace(() => 60);
    setLang('ja');
    assert.equal(deadlineLine({ ...FS, sample: { demo: {} } }), '1 ゲームは約 15〜25 分です。');
    assert.equal(deadlineLine({ ...FS, sample: { demo: { war: true } } }), '1 試合は75ターン（約15分）です。');
    assert.match(deadlineLine(FS), /^参加の受付は第756ターンまで（あと約 1 時間 40 分）。/);
    // once the end turn has passed the demo says so as every test world does (the program refuses new orders then)
    assert.match(deadlineLine({ ...FS, sample: { demo: {} }, chain: { now: () => 1010 * 600 } }), /第1,008ターンで新しい命令の受付を終えました/);
  } finally { setLang('ja'); setTermsPace(() => 1); }
  assert.match(web('frontier/screens/conquest.mjs'), /: FS\.sample\?\.demo \? ''/, 'the standings card has no end-turn line in a demo world either');
});

test('demo-polish-1: the pre-join screen says "playable demo" in a demo world only (EN + JA, no "season")', () => {
  const join = web('frontier/screens/join.mjs');
  // (solo-war-p6, Q-VSW6-1: the WAR's chip has no wallet word — handoff §1 — and says what it is.
  //  classic-no-wallet, owner Q-VWSS-2 (a): the classic demo's chip and tag, ?classic=1, have no wallet word either)
  // (ui-trim-1217, owner r0ze 2026-12-17: no tag beside 「国を選ぶ」 at all — not the war's 「練習戦」, not the classic demo's 「体験版・無料・登録不要」, whose
  //  "no sign-up" was a sign-up word; the war's goal card says what it is on the same screen)
  assert.match(join, /<header class="nations-head"><h3 id="join-faction">\$\{L`国を選ぶ`\}<\/h3><\/header>/);
  assert.doesNotMatch(join, /nh-demo|L`練習戦`|体験版・無料・登録不要/);
  assert.equal(EN['体験版・無料・登録不要'], undefined);
  const CRYPTO_WORD = /wallet|ウォレット|token|トークン|USDC|\bSOL\b|\bNFT\b|\bgas\b|ガス|crypto|暗号資産|blockchain|ブロックチェーン|on-?chain|オンチェーン/i;
  const classicWords = ['体験版', ...Object.keys(EN).filter(x => x.startsWith('ブラウザの中だけで動く体験版です。') || x.startsWith('国を選ぶだけで始められます。ほかの五つの国'))];
  assert.equal(classicWords.length, 5, 'the chip, its two long lines and the two join notes');
  for (const k of classicWords) { assert.doesNotMatch(k, CRYPTO_WORD, `no crypto word (JA): ${k}`); assert.doesNotMatch(EN[k], CRYPTO_WORD, `no crypto word (EN): ${EN[k]}`); }
  assert.ok(!join.includes('data-demo-label="1"'), 'no entrance chip in the picker');
  assert.equal((web('frontier/app.mjs').match(/L`ブラウザの中だけで動く体験版です。無料で、登録もいりません。/g) ?? []).length, 2, 'the demo tag\'s two long lines');
  assert.doesNotMatch(web('frontier/app.mjs'), /L`ブラウザの中だけで動く[^`]*ウォレット/, 'the demo tag has no wallet word');
  assert.equal(EN['練習戦'], undefined);
  assert.equal(Object.keys(EN).filter(x => x.startsWith('国を選ぶだけで始められます。これは練習戦です。')).length, 0, 'the war note is gone (ui-trim-1217, owner r0ze 2026-12-17)');
  for (const k of ['1 試合は75ターン（約15分）です。', ...Object.keys(EN).filter(x => x.startsWith('ブラウザだけで遊べる無料の練習戦です。'))]) {
    assert.ok(EN[k], `EN for ${k}`);
    assert.doesNotMatch(`${k} ${EN[k]}`, /wallet|ウォレット|token|トークン|USDC|gas|ガス/i, 'no wallet word on the war\'s entrance');
  }
  // (demo-polish, Q-FLP-2 (a)) the WAR's tag tooltip names no sign-up / wallet / connect — not even to deny it
  const warTag = Object.keys(EN).filter(x => x.startsWith('ブラウザだけで遊べる無料の練習戦です。'));
  assert.equal(warTag.length, 2, 'the war tag\'s two long lines (saved / not saved)');
  assert.equal((web('frontier/app.mjs').match(/L`ブラウザだけで遊べる無料の練習戦です。/g) ?? []).length, 2);
  for (const k of warTag) {
    assert.match(EN[k], /^A free practice war that runs in your browser\. /);
    assert.doesNotMatch(`${k} ${EN[k]}`, /sign.?up|登録|wallet|ウォレット|connect|接続|log.?in|ログイン|account|アカウント/i, 'no sign-up / wallet / connect word in the war tag');
  }
  assert.doesNotMatch(web('frontier/app.mjs'), /練習戦です。登録/, 'the old wording is gone');
});

test('demo-polish-1: a demo world hides the map\'s "Records" button (no recorded wide world there; verify-pr301 F2)', () => {
  const app = web('frontier/app.mjs');
  assert.match(app, /const records = document\.querySelector\('\.wide-btn\[data-map="wide"\]'\);\n\s+if \(records && !records\.hidden\) records\.hidden = true;\n\s+return;/);
});
