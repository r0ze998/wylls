// war-round-ui (r0ze 2026-12-07 00:36, inbox 2026-12-07-0036-r0ze-war-round-scope.md items 2–4): the walletless demo's
// result screen summary (nation, flag castles at the end, turns played, the same-start challenge id) and the
// "Join the next round" line from ONE constant (web/frontier/nextround.mjs), hidden while that constant is empty.
// Keyless, no browser (the browser check is permutation-gateway/demo/war-round-fit.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as NR from '../../permutation-server/web/frontier/nextround.mjs';
import { render as titleRender } from '../../permutation-server/web/frontier/intro/title.mjs';
import { TEXT, challengeId, resultSummaryHtml } from '../demo/src/goalhud.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const demo = f => readFileSync(new URL(`../demo/${f}`, import.meta.url), 'utf8');
const URL_OK = 'https://t.me/wylls_round';
// words a single-player demo's new lines must not carry (crypto; "season" is abolished; opponents are never "AI")
const BAD = /wallet|crypto|token|blockchain|\bchain\b|devnet|\bSOL\b|\bseason\b|\bAI\b|ウォレット|チェーン|トークン|暗号|シーズン/i;

test('item 4: the shipped constant is the EMPTY, clearly marked placeholder — so every line is hidden', () => {
  assert.equal(NR.NEXT_ROUND_URL, '');
  assert.match(web('frontier/nextround.mjs'), /PLACEHOLDER — EMPTY ON PURPOSE/);
  assert.equal(NR.nextRoundHref(), null);
  assert.equal(NR.nextRoundLine({ words: 'Join', where: 'result' }), '');
  // the one constant: no other file names a Telegram address
  for (const f of ['frontier/app.mjs', 'frontier/screens/join.mjs', 'frontier/intro/title.mjs']) assert.doesNotMatch(web(f), /t\.me\/|telegram\.me/);
  assert.doesNotMatch(demo('src/goalhud.mjs'), /t\.me\/|telegram\.me/);
});

test('item 4: only an https Telegram address is shown; anything else is hidden', () => {
  assert.equal(NR.nextRoundHref(URL_OK), URL_OK);
  assert.equal(NR.nextRoundHref('https://telegram.me/+AbCdEf'), 'https://telegram.me/+AbCdEf');
  for (const bad of ['', ' ', null, undefined, 42, 'http://t.me/x', 'https://t.me/', 'https://t.me', 'https://evil.example/t.me/x', 'https://t.me.evil.example/x', 'https://user:pw@t.me/x', 'https://t.me:8443/x', 'javascript:alert(1)', 'not a url']) {
    assert.equal(NR.nextRoundHref(bad), null, String(bad));
    assert.equal(NR.nextRoundLine({ words: 'Join', where: 'title', url: bad }), '', String(bad));
  }
});

test('item 4: the line opens in a new tab (the demo world in this tab goes on) and escapes its words', () => {
  const line = NR.nextRoundLine({ words: 'Join <the> "next" round', where: 'result', url: URL_OK });
  assert.equal(line, `<p class="next-round" data-next-round="result"><a href="${URL_OK}" target="_blank" rel="noopener noreferrer">Join &lt;the&gt; &quot;next&quot; round</a></p>`);
  assert.equal(NR.nextRoundLine({ words: '', where: 'result', url: URL_OK }), '', 'no words: hidden');
});

test('item 4: the title scene carries the line under its button only when given; app.mjs gives it only in the demo', () => {
  const none = String(titleRender({ mode: 'play', stage: 'none' }));
  assert.doesNotMatch(none, /next-round/);
  const line = NR.nextRoundLine({ words: 'Join the next round (Telegram)', where: 'title', url: URL_OK });
  const shown = String(titleRender({ mode: 'play', stage: 'none', nextRound: line }));
  assert.ok(shown.indexOf('intro-go') < shown.indexOf('data-next-round="title"'), 'under the button');
  assert.match(web('frontier/app.mjs'), /const nextRound = FS\.sample\?\.demo \? nextRoundLine\(\{ words: L`次のラウンドに参加する（Telegram）`, where: 'title' \}\) : '';\n  setHtmlIfChanged\(el, title\.render\(\{ mode: FS\.mode, live: introLive\(\), stage, nextRound \}\)\);/);
  assert.match(web('frontier/screens/join.mjs'), /\$\{FS\.sample\?\.demo \? raw\(nextRoundLine\(\{ words: L`次のラウンドに参加する（Telegram）`, where: 'join' \}\)\) : ''\}<\/header>/);
  assert.equal(EN['次のラウンドに参加する（Telegram）'], 'Join the next round (Telegram)');
});

test('item 4: the result screen ends with the line, and its Tab ring includes a shown link', () => {
  const g = demo('src/goalhud.mjs');
  assert.match(g, /<button type="button" data-dr="look">\$\{esc\(t\.look\)\}<\/button><\/div>\$\{nextRoundLine\(\{ words: t\.nextRound, where: 'result' \}\)\}<\/div>`;/);
  assert.match(g, /const all = \[\.\.\.b\.querySelectorAll\('button:not\(\[disabled\]\)'\), \.\.\.b\.querySelectorAll\('\.next-round a\[href\]'\)\];/);
  assert.equal(TEXT.en.nextRound, 'Join the next round (Telegram)');
  assert.equal(TEXT.ja.nextRound, '次のラウンドに参加する（Telegram）');
});

test('item 3: the challenge id is the demo world version (6 hex) and the nation\'s initial; an unbuilt world is DEV', () => {
  assert.equal(challengeId('b97d680d6b3db182', 1), 'B97D68-B');
  assert.equal(challengeId('0123456789abcdef', 0), '012345-A');
  assert.equal(challengeId('0123456789abcdef', 5), '012345-F');
  assert.equal(challengeId('0123456789abcdef', null), '012345');
  assert.equal(challengeId('dev', 2), 'DEV-C');
  assert.equal(challengeId(undefined, 9), 'DEV');
  assert.equal(challengeId('demo-world-id-to-be-filled', 0), 'DEV-A', 'the build slot itself is not a version');
});

test('item 3: every demo world has the same seed and start — no URL or option changes it (so the default is already a same start)', () => {
  const boot = demo('src/boot.mjs');
  const call = boot.match(/const live = createLive\(\{[^\n]*\}\);/)?.[0] ?? '';
  assert.ok(call, 'the demo makes its world in one call');
  assert.doesNotMatch(call, /\bseed\b/, 'no seed is passed: liveworld.mjs LIVE.SEED for every world');
  assert.doesNotMatch(boot, /searchParams\.get\('(?:seed|challenge)'\)/);
  assert.match(readFileSync(new URL('../screens/liveworld.mjs', import.meta.url), 'utf8'), /\n  SEED: 1,\n/);
});

test('item 2: the result summary names the nation, the castles at the end, the turns and the challenge (EN and JA)', () => {
  const m = { player: 1, captured: 2, capturedLong: 1, need: 3 };
  setLang('en');
  const en = resultSummaryHtml(m, 58, 'b97d680d6b3db182', TEXT.en);
  assert.match(en, /data-dr-nation="1"><span class="dr-flag" style="background:[^"]+"><\/span>Your nation: Borealis<\/p>/);
  assert.match(en, /data-dr-castles="2,1,3">Flag castles at the end: 2 captured · 1\/3 held long<\/p>/);
  assert.match(en, /data-dr-turns="58">Turns played: 58<\/p>/);
  assert.match(en, /data-dr-challenge="B97D68-B"><b>Challenge B97D68-B<\/b> <span>Same map and same start for every player: compare with players of the same nation\.<\/span>/);
  setLang('ja');
  const ja = resultSummaryHtml(m, 1234, 'b97d680d6b3db182', TEXT.ja);
  assert.match(ja, /あなたの国：ボレアリス/);
  assert.match(ja, /最後の旗の城：取った城 2・守り切った城 1\/3/);
  assert.match(ja, /遊んだターン：1,234/);
  assert.match(ja, /チャレンジ B97D68-B/);
  for (const h of [en, ja]) assert.doesNotMatch(h.replace(/<[^>]+>/g, ' '), BAD);
  // no player (never on a result, but safe): the nation and castles rows are left out, the challenge stays
  const none = resultSummaryHtml({ player: null }, 10, 'dev', TEXT.en);
  assert.doesNotMatch(none, /data-dr-nation|data-dr-castles/);
  assert.match(none, /data-dr-challenge="DEV"/);
});

test('item 2: the summary stands under "Victory" / "Defeat" in one block that stays at the top of a short card', () => {
  const g = demo('src/goalhud.mjs');
  assert.match(g, /<div class="dr-card"><div class="dr-top">\$\{flagSvg\(won \? m\.player : m\.result\.nations\[0\]\)\}<h2 id="demo-result-title">\$\{esc\(won \? t\.won : t\.lost\)\}<\/h2>\$\{resultSummaryHtml\(m, turns, globalThis\.__wyllsDemo\?\.config\?\.worldId\)\}<\/div><p class="dr-path"/);
  // the short-screen rule comes AFTER the card's own padding rule (it lost to it before: the Time line showed above the block)
  const base = g.indexOf('#demo-result .dr-card{background:#f6efdc'), short = g.indexOf('@media (max-height:500px){#demo-result .dr-card{padding:0 18px 12px}');
  assert.ok(base > 0 && short > base);
  assert.match(g, /#demo-result \.dr-top\{position:sticky;top:0;/);
});

test('items 2–4: the new words, EN and JA, carry no crypto, "season" or "AI" words; EN and JA have the same keys', () => {
  for (const k of ['sumNation', 'sumCastles', 'sumTurns', 'challenge', 'challengeNote', 'nextRound']) {
    for (const l of ['en', 'ja']) {
      const v = TEXT[l][k];
      assert.ok(v !== undefined, `${l}.${k}`);
      const s = typeof v === 'function' ? v('Aster', 1, 3) : v;
      assert.doesNotMatch(s, BAD, `${l}.${k}: ${s}`);
    }
  }
  assert.doesNotMatch(EN['次のラウンドに参加する（Telegram）'], BAD);
});
