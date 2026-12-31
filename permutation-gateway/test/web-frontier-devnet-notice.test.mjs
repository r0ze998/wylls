// v1-devnet-notice (owner Q-OPS-1 (a) 2026-12-19): the short test-network notice — a test network (Solana devnet), no money
// value and no prizes, the world may stop or start over — on the live devnet page's join card and at the foot of its More
// sheet (web/frontier/devnetnotice.mjs, its own sheet devnetnotice.css and words lang/en-frontier-live.mjs), and in the
// public MCP's instructions (workstreams/03-composability/mcp: public-world-wording.test.mjs W3, public-exposure E4).
// The walletless demo's first load is at its budget: the module is loaded by the live page's own tag, which the demo's
// build drops (and does not copy the files); local play (cluster localnet) shows nothing. Key-free, no DOM, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as DN from '../../permutation-server/web/frontier/devnetnotice.mjs';
import LIVE_EN from '../../permutation-server/web/lang/en-frontier-live.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const W = '../../permutation-server/web/';
const mod = src(`${W}frontier/devnetnotice.mjs`);
const index = src(`${W}frontier/index.html`);
const CRYPTO_ACCOUNT = /wallet|connect|sign[ -]?up|ウォレット|接続|登録|サインアップ/i;

test('shown only on the devnet page: pinned devnet world, not local play, not the demo', () => {
  assert.equal(DN.noticeOn({ pin: { cluster: 'devnet' }, localPlay: null }, {}), true);
  assert.equal(DN.noticeOn({ pin: { cluster: 'localnet' }, localPlay: null }, {}), false, 'a local test chain');
  assert.equal(DN.noticeOn({ pin: { cluster: 'devnet' }, localPlay: { lane: 'x' } }, {}), false, 'local play');
  assert.equal(DN.noticeOn({ pin: { cluster: 'fixture' } }, {}), false, 'a herald fixture');
  assert.equal(DN.noticeOn({ pin: null }, {}), false, 'before the first read');
  assert.equal(DN.noticeOn({ pin: { cluster: 'devnet' } }, { __wyllsDemo: {} }), false, 'a page the demo world made');
  assert.equal(DN.noticeOn({ pin: { cluster: 'mainnet-beta' } }, {}), false);
});

test('the words: the three facts (reports/v1-ops-prep.md §6.1), JA and EN, the guest\'s without crypto words', () => {
  try {
    setLang('ja');
    const ja = DN.noticeText(), jaGuest = DN.noticeText({ guest: true });
    assert.equal(ja, 'この世界は、テスト用ネットワーク（Solana devnet）で動いている試験運用版です。ゲームの中の物・記録・テスト用 SOL にお金としての価値はなく、換金も賞金もありません。世界は予告なく止まったり、最初からやり直しになったりすることがあります。');
    assert.match(jaGuest, /テスト用の試験運用版/); assert.match(jaGuest, /換金も賞金もありません/); assert.match(jaGuest, /予告なく止まったり、最初からやり直し/);
    setLang('en');
    const en = DN.noticeText(), enGuest = DN.noticeText({ guest: true });
    assert.equal(en, 'This world is a trial that runs on a test network (Solana devnet). Things, records and test SOL in it have no money value: nothing can be cashed out and there are no prizes. The world may stop or start over without notice.');
    assert.match(enGuest, /no money value/); assert.match(enGuest, /no prizes/); assert.match(enGuest, /stop or start over without notice/);
    for (const s of [ja, jaGuest, en, enGuest, DN.footHtml().toString()]) assert.doesNotMatch(s, CRYPTO_ACCOUNT, s);
    // (item 25-2, r0ze 2026-12-07: no crypto words in a guest's lines — web-frontier-realworld-bridge.test.mjs's rule)
    assert.doesNotMatch(enGuest, /\b(season|AI|wallet|crypto|token|SOL|NFT|chain|devnet|blockchain)\b/i);
    assert.doesNotMatch(jaGuest, /ウォレット|シーズン|季|AI|ＡＩ|暗号|トークン|チェーン|SOL|NFT|署名|devnet/);
    // nothing past the three facts: no terms, privacy, age, region, contact or operator line (deferred by the owner)
    for (const s of [en, enGuest]) assert.doesNotMatch(s, /terms|privacy|age|region|contact|operat|email|@/i);
    // short: three sentences
    assert.equal(en.split(/(?<=\.)\s/).length, 3);
    assert.equal(ja.split('。').filter(Boolean).length, 3);
  } finally { setLang('ja'); }
});

test('the markup: the join card\'s note and the More sheet\'s foot, stable hooks, the words escaped once', () => {
  const j = DN.joinNoteHtml().toString(), f = DN.footHtml({ guest: true }).toString();
  assert.match(j, /^<p class="dn-notice" role="note" data-devnet-notice="join" data-at="card">この世界は、テスト用ネットワーク/);
  assert.match(DN.joinNoteHtml({ at: 'head' }).toString(), /^<p class="dn-notice" role="note" data-devnet-notice="join" data-at="head">/);
  assert.match(f, /^<footer class="dn-foot" data-devnet-notice="foot"><h3>テスト用の世界について<\/h3><p>この世界は、テスト用の試験運用版です。/);
});

test('its own words: lang/en-frontier-live.mjs has exactly the module\'s keys and those of the nation card that only this page can show, English only, merged at the module\'s load', () => {
  const keys = [...mod.matchAll(/L`([^`]+)`/g)].map(m => m[1]), join = src(`${W}frontier/screens/join.mjs`), from = (a, b) => join.slice(join.indexOf(a), join.indexOf(b, join.indexOf(a)));
  // (launch-lane7, 2026-12-30: who used a key app of their own here before and comes back without it; an app that cannot be used from a page. Its own reason, web/wallet.mjs, and the lines every page has are in the lists of all pages)
  const card = [from('const backSays =', '\n\n'), from('const offKeys =', '\n};')].flatMap(s => [...s.matchAll(/L`((?:[^`$]|\$\{[^}]*\})+)`/g)]).map(m => m[1].replace(/\$\{[^}]*\}/g, '{0}')).filter(k => !/^(?:読み込み直す|始めるには、先に自分の鍵を選びます。|自分の鍵を選ぶ|このページからは使えません|・|\{0\}は使えません：\{0\})$/.test(k)); assert.ok(card.length >= 7);
  assert.deepEqual([...new Set([...keys, ...card])].sort(), Object.keys(LIVE_EN).sort());
  for (const v of Object.values(LIVE_EN)) assert.doesNotMatch(v, /[぀-ヿ㐀-鿿]/);
  assert.match(mod, /addEnglish\(\{ 'frontier-live': liveEn \}\);/);
  // not an eager group of lang.mjs: the demo's first-load dictionaries are unchanged
  assert.doesNotMatch(src(`${W}lang.mjs`), /en-frontier-live/);
});

test('the live page loads it by its own tag after app.mjs; the demo build drops the tag and the files, its check holds it', () => {
  const a = index.indexOf('<script type="module" src="app.mjs"></script>'), l = index.indexOf('<script type="module" src="hud/livehud.mjs"></script>');
  const d = index.indexOf('<script type="module" src="devnetnotice.mjs"></script>');
  assert.ok(a > 0 && l > a && d > l, 'after app.mjs and hud/livehud.mjs');
  assert.equal(index.split('devnetnotice').length, 2, 'one tag');
  const build = src('../demo/build.mjs'), check = src('../demo/check.mjs');
  assert.match(build, /const DN = '<script type="module" src="devnetnotice\.mjs"><\/script>\\n'; if \(f === 'index\.html' && s\.split\(DN\)\.length !== 2\) throw/);
  assert.match(build, /\/\\\/frontier\\\/devnetnotice\\\.\(\?:mjs\|css\)\$\/, \/\\\/lang\\\/en-frontier-live\\\.mjs\$\//, 'SKIP: not copied');
  assert.match(check, /check\(!s\.includes\('devnetnotice\.mjs'\)/);
  assert.match(check, /for \(const f of \['frontier\/devnetnotice\.mjs', 'frontier\/devnetnotice\.css', 'lang\/en-frontier-live\.mjs'\]\)/);
  // no other page and no module of the demo's bundle reaches it
  for (const f of ['practice.html', 'spectate.html', 'agent.html', 'council.html', 'hall.html']) assert.doesNotMatch(src(`${W}frontier/${f}`), /devnetnotice/, f);
  assert.doesNotMatch(src(`${W}frontier/app.mjs`), /devnetnotice/);
});

test('the sheet: its own file (CSP style-src \'self\'), fetched by the module only on the devnet page; text only', () => {
  assert.doesNotMatch(mod, /createElement\('style'\)|\.style\./, 'no style element, no inline style');
  assert.match(mod, /link\.href = new URL\('devnetnotice\.css', import\.meta\.url\)\.href/);
  assert.match(mod, /const pass = \(\) => \{ queued = false; if \(!noticeOn\(FS\)\) \{ placeNotices\(doc\); return; \}/, 'off the devnet page: no sheet asked for');
  assert.doesNotMatch(mod.replace(/^\s*\/\/.*$/gm, ''), /fetch\(|localStorage|sessionStorage|sendBeacon|XMLHttpRequest/, 'nothing saved, nothing sent');
  const css = src(`${W}frontier/devnetnotice.css`);
  assert.match(css, /\.nation-confirm > \.dn-notice \{/);
  assert.match(css, /#panel-body > \.dn-foot \{/);
  // one copy per layout: the confirm card's on a wide screen; on a phone (upright or sideways) the card is held to the
  // sheet's foot (its long line .nc-note hidden), so the copy at the head of the nation sheet shows instead
  assert.match(css, /\.nations > \.dn-notice \{ display: none;/);
  assert.match(css, /@media \(max-width: 759px\), \(orientation: landscape\) and \(max-height: 500px\) \{\n  \.nation-confirm > \.dn-notice \{ display: none; \}\n  \.nations > \.dn-notice \{ display: block; \}\n\}/);
  assert.doesNotMatch(css.replace(/\.nations > \.dn-notice \{ display: none;[^}]*\}/, '').replace(/@media[^{]*\{\n  \.nation-confirm > \.dn-notice \{ display: none; \}/, ''), /dn-notice[^{]*\{[^}]*display:\s*none/, 'no other rule hides it');
  assert.match(mod, /keep\(doc, sec, '\.dn-notice', joinNoteHtml\(\{ guest, at: 'head' \}\), v,/);
});

// ---- (launch-lane7, 2026-12-30) On a phone held sideways in its browser this note stands over the banners, and the start lay under the edge when the card opened (844x340, 852x343, 873x337: not a letter
// of it). The owner's three facts are neither shortened nor moved: the banners are lower there, and only on this page. Measured on it: screens/w4-sideways.screen.mjs
/** [condition, [selector, declarations]…] of every @media block of the sheet. */
const BLOCKS = [...src(`${W}frontier/devnetnotice.css`).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@media ([^{]+) \{\n((?: {2}[^\n]*\n)+)\}/g)].map(m => [m[1], [...m[2].matchAll(/ {2}(.+?) \{ (.+?) \}\n/g)].map(r => [r[1], r[2]])]);
test('a phone held sideways: the note stays whole and first, the banners under it are lower, and still a finger high', () => {
  const SIDEWAYS = '(orientation: landscape) and (max-height:', mine = BLOCKS.filter(([when, rules]) => !when.includes('min-height') && rules.some(([sel]) => sel.startsWith('.panel'))), low = mine.filter(([, rules]) => rules.some(([sel]) => sel.includes('.ban'))); assert.ok(low.length, 'there are such blocks');
  for (const [when, rules] of mine) {
    // (no upright phone, no tablet, no desktop: every one of its windows is wider than high, at most 380 px high for the banners, 500 px for the answer to a recovery file, for the key apps and for who comes back without theirs)
    for (const w of when.split(', ')) { assert.ok(w.includes(SIDEWAYS), w); assert.ok(Number(/max-height: (\d+)px/.exec(w)[1]) <= (rules.some(([sel]) => !/data-recovery|\.nc-wallet|data-guest-entry="back"/.test(sel)) ? 380 : 500), w); }
    for (const [sel, what] of rules) {
      assert.ok(sel.startsWith('.panel[data-kind="nation"] '), `${sel}: the join card alone`);
      if (sel.includes('dn-notice')) assert.match(what, /^margin-bottom: \d+px;$/, 'of the note only the gap under it');
      const high = /(?:^|; )(?:min-|max-)?height: (\d+)px/.exec(what); if (high && sel.endsWith('.banner-pick')) assert.ok(Number(high[1]) >= 44, `${sel}: ${high[1]} px`);
    }
  }
  assert.ok(low.some(([, rules]) => rules.some(([sel, what]) => sel.endsWith('.banner-pick') && /(^|; )height: 44px;/.test(what))), 'the banners\' own height');
  // the start's words, two lines of them before a nation is chosen (English, 640 x 360), have its mark beside them and not on a third line
  assert.ok(mine.some(([, rules]) => rules.some(([sel, what]) => sel.endsWith(' .nation-confirm .nc-btn') && what === 'flex-wrap: nowrap;')));
  // the order in the sheet: the head, this note, the banners, then the nation's words and the start
  assert.match(mod, /head\.after\(el\); else sec\.prepend\(el\);/);
});

// ---- (launch-lane7, 2026-12-30) In a low window on a computer or a tablet the card's copy is the last line of a visitor's card and lay partly under the tabs, where nothing scrolls: 1366x625 (a screen of 1366 x 768)
// a line of it, 1024x600 the recovery file's button too. Measured on the page itself: screens/w4-sideways.screen.mjs, part 5
test('a low window on a computer or a tablet: what is too long is scrolled to, and the note stays at the foot of what is seen, whole', () => {
  const low = BLOCKS.filter(([when]) => when.includes('min-height')), px = (w, what) => Number(new RegExp(`\\(${what}: (\\d+)px\\)`).exec(w)?.[1] ?? NaN), rules = low.flatMap(([when, r]) => r.map(([sel, what]) => [when, sel, what])); assert.ok(low.length);
  // no phone in either position (their layouts are their own: up to 759 px wide, up to 500 px high), and no window with room for the card as it is
  for (const [when] of low) for (const w of when.split(', ')) assert.ok(px(w, 'min-width') >= 760 && px(w, 'min-height') >= 501 && px(w, 'max-height') < (px(w, 'max-width') < 1100 ? 760 : 720), w);
  for (const [, sel] of rules) assert.match(sel, /^\.panel(\[data-doc="stage"\])?\[data-kind="nation"\]/, 'the join card alone');
  const [stage] = rules.filter(([, sel]) => sel === '.panel[data-doc="stage"][data-kind="nation"]'); assert.match(stage[2], /^overflow: hidden auto; .*scroll-padding-bottom: 60px;/, 'it scrolls, and what is stepped to with the keyboard does not stop under the note');
  // the note: neither shortened, hidden nor smaller. It stays at the foot, in every such window with room for the start above it
  const note = rules.filter(([, sel]) => sel.includes('dn-notice')); assert.equal(note.length, 1); assert.match(note[0][2], /^position: sticky; bottom: 0; z-index: 1; padding-bottom: 4px; background: #[0-9a-f]{6};$/);
  assert.equal(note[0][0].replaceAll('min-height: 560px', 'min-height: 501px'), stage[0], 'wherever the card scrolls, from 560 px high');
  // who has a key app has a lower card: their banners and the heading stay as they were; hidden from sight only, as on a phone, so that it is still read out
  for (const [, sel, what] of rules.filter(([, s]) => /banners|nations-head/.test(s))) { assert.ok(sel.includes('.nations:has(.nc-guest)'), sel); if (sel.includes('head')) assert.equal(what, 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);'); }
});

// ---- (launch-lane7, 2026-12-30) A visitor whose browser has a key app, straight here on a phone held sideways, read "To begin, choose your key first." and saw no key: they lay under the card's edge in every such window
// (18 of 18). Measured, and pressed by a finger, on the page itself: screens/w4-sideways.screen.mjs
test('a phone held sideways, a visitor with a key app: the keys stand beside the line that asks for them, over the nation\'s words, a finger high; one that cannot be used comes last', () => {
  const css = src(`${W}frontier/devnetnotice.css`).replace(/\/\*[\s\S]*?\*\//g, ''), at = css.indexOf('@media (max-width: 1099px) and (orientation: landscape) and (max-height: 500px) {\n'); assert.ok(at > 0, 'a phone held sideways, no desktop');
  const block = css.slice(at, css.indexOf('\n}\n', at)), P = '.panel[data-kind="nation"] ', what = sel => { const m = block.split(`\n  ${P}${sel} { `); assert.equal(m.length, 2, sel); return m[1].slice(0, m[1].indexOf(' }')); };
  const CARD = '.nation-confirm:has(> .nc-go > .nc-wallet > .wallet-list)', areas = what(CARD);
  assert.match(areas, /grid-template-areas: 'say keys' 'what keys' 'note note';/); assert.match(areas, /grid-template-columns: minmax\(0, 1fr\) fit-content\(52%\);/, 'the words give way, never the keys');
  assert.match(what('.nc-go > .nc-wallet > .nc-wallet-k'), /^grid-area: say;/); assert.match(what('.nc-go > .nc-wallet > .wallet-list'), /^grid-area: keys;/); assert.match(what(`${CARD} > .nc-what`), /^grid-area: what;/);
  assert.match(what('.nc-go > .nc-wallet > .wallet-list .btn'), /^min-height: 44px;$/); assert.match(what('.nc-go > .nc-wallet > .wallet-list > li:has(> :disabled)'), /^order: 1; display: flex; flex-wrap: wrap;/);
  // (2026-12-31: such a name may break wherever it has to, so its key gave way to the reason beside it down to its smallest width, and short names stood there as "Phan / tom". The reason gives way, down to its longest word, or stands under the key)
  assert.equal(what('.nc-go > .nc-wallet > .wallet-list > li > :disabled'), 'flex: none; max-width: 100%;'); assert.equal(what('.nc-go > .nc-wallet > .wallet-list > li > :disabled + *'), 'flex: 1 1 7rem; min-width: min-content; overflow-wrap: break-word;');
  // the wrappers between the card and its cells draw no box, and only while there is a list: a page that found no app says so in lines of its own
  assert.equal(what('.nc-go:has(> .nc-wallet > .wallet-list), .panel[data-kind="nation"] .nc-go > .nc-wallet:has(> .wallet-list)'), 'display: contents;');
  // the markup these are written for (screens/join.mjs)
  const join = src(`${W}frontier/screens/join.mjs`);
  assert.match(join, /: html`<div class="nc-wallet"><span class="nc-wallet-k">\$\{L`始めるには、先に自分の鍵を選びます。`\}<\/span>\$\{walletButtons\(FS\)\}<\/div>`\}/);
  assert.match(join, /<ul class="wallet-list">\$\{list\.map\(\(w, i\) => html`<li><button type="button" class="btn" data-act="connect" data-i="\$\{i\}" \$\{raw\(w\.why \? 'disabled' : ''\)\}>\$\{w\.name\}<\/button>\$\{w\.why \? html` <span /);
});

// ---- (launch-lane7, 2026-12-30) Who used a key app of their own here and comes back while it cannot be used (screens/join.mjs `backSays`, `backKeys`): on a phone held sideways the card had 50 to 70 px under the flags, and
// its second key lay under the edge. Measured, and pressed by a finger, on the page itself: screens/w4-sideways.screen.mjs
test('a phone held sideways, who comes back without their key app: the sentence beside the two keys, one under the other, a finger high; the flags are not drawn for that person alone, the note stays', () => {
  const BACK = '[data-guest-entry="back"]', mine = BLOCKS.filter(([, rules]) => rules.some(([sel]) => sel.startsWith('.panel') && sel.includes(BACK))), rules = mine.flatMap(([, r]) => r); assert.equal(mine.length, 2);
  for (const [sel] of rules) assert.ok(sel.includes(BACK), `${sel}: nobody else's card`);
  const all = mine.find(([when]) => when === '(orientation: landscape) and (max-height: 500px)')[1], what = part => { const r = all.filter(([sel]) => sel.endsWith(part)); assert.equal(r.length, 1, part); return r[0][1]; };
  assert.equal(what(`.nations:has(${BACK}) > .banners`), 'display: none;'); assert.match(what(`.nation-confirm:has(${BACK})`), /^grid-template-areas: 'what go' 'what anew'; grid-template-rows: auto 1fr;/);
  assert.match(what(`.nc-guest${BACK} > :nth-child(2)`), /^grid-area: anew;/); assert.equal(what(`.nc-guest${BACK} > .btn`), 'min-height: 44px;'); assert.match(what(`.nc-guest${BACK} > .nc-wallet`), /^grid-area: go;/, 'the list where the first key was'); assert.equal(what('.wallet-list > li > .btn'), 'min-height: 44px;'); assert.match(src(`${W}frontier/devnetnotice.css`), /\n\.nc-guest\[data-guest-entry="back"\] \.wallet-list > li:has\(> :disabled\) \{ order: 1; \}\n/, 'the apps that can be used first, in every window'); assert.equal(what(`.nc-guest${BACK} > :is(#nc-shut, #nc-anew)`), 'grid-column: 1 / -1;'); assert.ok(!rules.some(([sel]) => sel.includes('dn-notice')));
  // the markup these are written for: the reload key first (from the demo, while an app can be used: "choose your key", and once it is pressed the list of them), "begin anew" (or the line until it is known whether one can) second
  assert.match(src(`${W}frontier/screens/join.mjs`), /data-guest-entry="back">\n  \$\{!any \? html`<button [^\n]*data-act="reload">[^\n]*<\/button>` : FS\.guestWallet \? html`<div class="nc-wallet">\$\{walletButtons\(FS\)\}<\/div>` : html`<button [^\n]*data-act="guest-keys">[^\n]*<\/button>`\}\n  \$\{FS\.devnetPlayPending \? html`<p [^\n]*<\/p>` : html`<button [^\n]*data-act="guest-anew"[^\n]*<\/button>\n  [^\n]*<p [^\n]*id="nc-shut"[^\n]*<p [^\n]*id="nc-anew">/);
  // (on a computer that last line is kept narrow: as wide as it would be it took the sentence's room)
  assert.match(src(`${W}frontier/devnetnotice.css`), /\n@media \(min-width: 760px\) and \(min-height: 501px\) \{[^\n]* #nc-anew \{ max-width: 28em; \} \}\n/);
  // (2026-12-31) on a low phone held upright the flags took 200 px and the small key lay under the tabs (360x640): that person sees none there either. From 720 px on there is room for both
  const css = src(`${W}frontier/devnetnotice.css`), low = /\n@media \(max-width: 759px\) and \(orientation: portrait\) and \(max-height: (\d+)px\) \{ ([^\n]*) \}\n/.exec(css); assert.equal(low?.[1], '719'); assert.equal(low[2], `.nations:has(${BACK}) > .banners { display: none; }`);
  // an app's name is its own choice: one of 60 letters without a space ran 40 to 311 px out of the card. It breaks wherever such a name stands: the sentence, the small key, the lines on apps that cannot be used, the list of keys
  const long = css.split('\n').filter(l => l.includes('overflow-wrap: anywhere')); assert.deepEqual(long, [`.nations:has(${BACK}) .nc-what > .nc-text, .nc-guest${BACK} > .btn, .nc-guest-off, .nation-confirm .wallet-list { overflow-wrap: anywhere; }`]);
  // right after "begin anew" the flags, which come up where that key was, take no press for a moment (controller.mjs `guest-anew`; the attribute: screens/join.mjs, web-frontier-come-back.test.mjs)
  assert.ok(css.includes('\n.nations[data-flags-wait] .banner-pick { pointer-events: none; }\n')); assert.equal(css.split('data-flags-wait').length, 2);
});

// ---- (launch-lane7, 2026-12-31) Up to 759 px wide the flags are 44 px high in windows up to 350 px, and people/leaders.css took the leaders' heads away only up to 335: from 336 to 350 px they stood over the note's last line and
// over all six names, and no scrolling helped. Measured on the page itself: screens/w4-sideways.screen.mjs
test('a phone held sideways, up to 759 px wide: wherever the flags are only a finger high, they are the crest and the name; no head stands over the note', () => {
  const NARROW = '(max-width: 759px) and (orientation: landscape) and (max-height: 350px)', of = (what, part) => BLOCKS.filter(([, rules]) => rules.some(([sel, r]) => sel.endsWith(` ${part}`) && what.test(r))).flatMap(([when]) => when.split(', ')).filter(w => w.startsWith('(max-width: 759px)'));
  assert.deepEqual(of(/(^|; )height: 44px;/, '.banner-pick'), [NARROW]); assert.deepEqual(of(/^display: none;$/, '.bn-hex'), [NARROW]); assert.deepEqual(of(/^left: 50%; translate: -50% 0;$/, '.bn-crest'), [NARROW], 'the crest in the middle, as in the lower windows');
});

// ---- (launch-lane7, 2026-12-31) Until the gateway has answered, the card of a visitor without an app is held to the sheet's foot, two lines high: in the lowest windows it lay over the note's last line (480x320, 640x304),
// and the flags over its words. Measured on the page itself: screens/w4-sideways.screen.mjs
test('the lowest windows of a phone held sideways, while the gateway has not answered: the card stands under the flags, the line that says so first; nothing of it lies over the note', () => {
  const WAIT = '.nc-early[data-guest-entry="pending"]', mine = BLOCKS.filter(([, rules]) => rules.some(([sel]) => sel.includes(WAIT))); assert.equal(mine.length, 1); const [[when, rules]] = mine; assert.equal(when, '(max-width: 759px) and (orientation: landscape) and (max-height: 350px)');
  const [card, line] = rules; assert.equal(rules.length, 2); assert.equal(card[0], `.panel[data-kind="nation"] .nation-confirm:has(> .nc-go > ${WAIT})`); assert.match(card[1], /^position: static; .*grid-template-areas: 'wait' 'what';/); assert.deepEqual(line, [`.panel[data-kind="nation"] .nc-go > ${WAIT}`, 'grid-area: wait;']);
  // the markup these are written for: that line is the only thing beside the nation's words then (with an app in the browser the card is another one)
  assert.match(src(`${W}frontier/screens/join.mjs`), /html`<p class="nc-early" role="status" data-guest-entry="pending">\$\{waitingLine\(FS\)\}<\/p>`/);
});

// ---- (launch-lane7, 2026-12-31) While the places of the nation just chosen are read, from half a second on, a line of the card says so (home.mjs homesLoadingLine). The card stands on its foot: with that line every key went
// up, by as much as 40 px, and down again as it went, and a press aimed at one met another or none: on every computer, and on an upright phone wherever the sheet did not fill its height. Measured on the page itself, in every frame:
// screens/w4-sideways.screen.mjs, part 8
test('the line "the places are being read" takes no height on the card, so no key moves as it comes and goes; it stands between the flags and the card\'s first words, and takes no press', () => {
  const css = src(`${W}frontier/devnetnotice.css`).replace(/\/\*[\s\S]*?\*\//g, ''), mine = css.split('\n').filter(l => l.includes('data-homes')); assert.equal(mine.length, 2, 'two rules');
  const read = (line, head) => { assert.ok(line.startsWith(head) && line.endsWith('; } }'), line); return Object.fromEntries(line.slice(head.length, -5).split(';').map(x => x.trim().split(/: (.*)/).slice(0, 2))); };
  // (not in a window that is wider than high and at most 500 px high: there the card's first words begin 2 to 4 px under its edge)
  const has = read(mine[0], '@media (min-height: 501px), (orientation: portrait) { .nation-confirm > [data-homes="loading"] { ');
  assert.equal(has.position, 'absolute', 'out of the flow'); assert.equal(has['pointer-events'], 'none'); assert.equal(has['white-space'], 'nowrap', 'one line'); assert.match(has.background, /plate-bg/, 'the card\'s own ground under its words'); assert.ok(!('display' in has) && !('visibility' in has), 'it is still said');
  // as much over the card's edge as under it, and no more than there is: the edge and the space inside it (frontier.css, a computer's card and a phone's), the flags' distance and 2 px of their tips (people/leaders.css)
  const sheet = src(`${W}frontier/frontier.css`), cards = [/\n\.nation-confirm \{ (display: grid;[^}]*)\}/, /\n  \.nation-confirm \{ (position: sticky;[^}]*)\}/].map(x => x.exec(sheet)?.[1]), flags = Number(/\n\.nation-confirm \{ margin-top: (\d+)px; \}/.exec(src(`${W}frontier/people/leaders.css`))[1]);
  for (const card of cards) { const px = what => Number(new RegExp(`(?:^|; )${what}: (\\d+)px `).exec(card)?.[1]), edge = px('border(?:-width)?'); assert.equal(has.top, `-${flags + 2 + edge}px`); assert.equal(has['line-height'], `${flags + 2 + px('padding')}px`); }
  assert.equal(has.margin, '0 auto'); assert.match(has.padding, /^0 \d+px$/);
  // on a phone the card with a list or lines of its own is not positioned: the same place, told from where its words begin
  assert.match(sheet, /\n  \.nation-confirm:has\(\.nc-wallet\) \{ position: static; \}\n  \.nation-confirm:has\(\.nc-guest\) \{ position: static; \}/);
  const free = read(mine[1], '@media (max-width: 759px) and (min-height: 501px), (max-width: 759px) and (orientation: portrait) { .nation-confirm:has(.nc-guest, .nc-wallet) > [data-homes="loading"] { ');
  assert.deepEqual(free, { top: 'auto', 'align-self': 'start', 'margin-top': `${parseInt(has.top) - Number(/; padding: (\d+)px /.exec(cards[1])[1])}px` });
  // and it is a child of the card (screens/join.mjs)
  assert.match(src(`${W}frontier/screens/join.mjs`), /\n    \$\{instant && homesLoadingLine\(FS\.homeChoice\) \? html`<p class="muted" role="status" data-homes="loading">/);
});

test('the guest\'s words follow exactly the nation screen\'s own guest reading (screens/join.mjs guestOf)', () => {
  const args = (text, v) => text.match(new RegExp(`guestEntry\\(\\{ arrival: ${v}\\.arrival[^}]*\\}\\)`))?.[0].replaceAll(`${v}.`, 'X.');
  const join = args(src(`${W}frontier/screens/join.mjs`), 'FS'), mine = args(mod, 'fs');
  assert.ok(join && mine, 'both read guestEntry');
  assert.equal(mine, join);
  assert.match(mod, /import \{ guestEntry \} from '\.\/realworld\.mjs';/);
});
