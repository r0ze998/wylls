// The first-5-minute playtest audit (scripts/ci/first5-audit.mjs): its word detector, its judgement of a pressed
// control, its layout checks, its scoring and report on literal data; its fixture server over HTTP; and the audit itself
// in a muted headless Chromium against the fixture pages — clean pages pass, each planted defect is found by its
// selector, the sound button and a spectator's start button are never pressed, a control that turns the page's sound
// setting on is caught and undone, no write reaches the server.
// No live world, no demo build, no key: the fixture is a loopback server on a port in 45210–45249.
// The browser part needs playwright-core and its Chromium (permutation-gateway/demo: npm ci); without them it is
// skipped, unless FIRST5_REQUIRE_BROWSER=1 (CI jobs that have the browser), where that is a failure.
//   scripts/ci/node-keyfree.sh scripts/ci first5-audit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORBIDDEN, FORBIDDEN_VARIANTS, scanForbidden, dedupeHits, classifyControl, layoutFindings, intersection, buildFindings, scoreRun, rankFriction, renderMarkdown, findingKey, BUDGET } from './first5-audit-lib.mjs';
import { startFixture, fixturePage, PORTS } from './first5-audit-fixture.mjs';
import { runAudit, browserAvailable, checkTarget, parseTarget, VIEWPORTS, SEL } from './first5-audit.mjs';

const words = text => scanForbidden([{ text, selector: '#x' }]).filter(h => !h.variant).map(h => h.word);

test('forbidden words: wallet, connect and sign-up in any case and form', () => {
  assert.deepEqual(FORBIDDEN.filter(f => !f.lang).map(f => f.word), ['wallet', 'connect', 'sign-up']);
  assert.deepEqual(words('Connect a Wallet'), ['wallet', 'connect']);
  assert.deepEqual(words('WALLET'), ['wallet']);
  assert.deepEqual(words('walletless demo'), ['wallet'], 'inside a longer word too: the rule is zero occurrences');
  assert.deepEqual(words('Reconnecting… disconnected'), ['connect', 'connect']);
  for (const s of ['Sign up now', 'sign-up', 'SIGNUP', 'Sign‑up free', 'sign_up']) assert.deepEqual(words(s), ['sign-up'], s);
  for (const s of ['Choose a nation', 'design update', 'Signs upstream', 'March on the camp', 'Start playing', 'Turn 462 · 3:19 left', '']) assert.deepEqual(words(s), [], s);
  const [h] = scanForbidden([{ text: 'To begin, connect first.', selector: 'p.note', where: 'text' }]);
  assert.deepEqual({ word: h.word, match: h.match, selector: h.selector, where: h.where, variant: h.variant }, { word: 'connect', match: 'connect', selector: 'p.note', where: 'text', variant: false });
  assert.match(h.context, /To begin, connect first\./);
  assert.deepEqual(scanForbidden(['plain strings work: wallet']).map(x => x.word), ['wallet']);
});

test('forbidden words: the Japanese forms fail a run like the English ones (Q-P2F5-2)', () => {
  assert.deepEqual(FORBIDDEN.filter(f => f.lang === 'ja').map(f => f.word), ['wallet', 'sign-up', 'connect']);
  assert.deepEqual(FORBIDDEN_VARIANTS, [], 'nothing is listed apart any more');
  const hits = scanForbidden([{ text: 'ウォレットをつなぐ', selector: '#j' }]);
  assert.deepEqual(hits.map(h => [h.word, h.match, h.variant, h.lang, h.selector]), [['wallet', 'ウォレット', false, 'ja', '#j']]);
  assert.deepEqual(scanForbidden([{ text: 'ウォレット' }], { variants: false }).map(h => h.word), ['wallet'], 'not a variant: the switch does not hide it');
  const res = scoreRun({ forbidden: hits.map(h => ({ ...h, step: 'picker' })) });
  assert.equal(res.pass, false); assert.deepEqual(res.counts, { S1: 1, S2: 0, S3: 0 });
  assert.deepEqual(res.findings.map(f => [f.type, f.severity, f.word]), [['forbidden-word', 'S1', 'wallet']]);
  assert.match(res.findings[0].detail, /^forbidden word "ウォレット" \(wallet\) in text: “ウォレットをつなぐ”$/);
  // サインアップ, and every text the page had before the rewording
  assert.deepEqual(words('サインアップはこちら'), ['sign-up']);
  assert.deepEqual(words('始めるには、先にウォレットをつなぎます。'), ['wallet']);
  assert.deepEqual(words('ウォレットが見つかりません。Solana のウォレットを入れてから読み込み直してください。'), ['wallet', 'wallet']);
  // 接続 only as the wallet-connect prompt: with ウォレット in one sentence, or a control that says nothing else
  assert.deepEqual(words('ウォレットを接続'), ['wallet', 'connect']);
  assert.deepEqual(words('ウォレットが接続されていません'), ['wallet', 'connect']);
  assert.deepEqual(words('接続する前に、ウォレットをテストネットに切り替えてください。'), ['wallet', 'connect']);
  for (const s of ['接続', '接続する', ' 再接続 ', '接続を切る', '接続済み', 'ウォレットコネクト', '設定\n接続する\n閉じる']) assert.ok(words(s).includes('connect'), s);
  // … and not the everyday word: a server, a network, a destination, a token, another sentence
  for (const s of ['ゲームサーバーに接続できません。', '接続を確認して再試行してください。', 'ローカルプレイの接続先が、確認したときと変わりました。', '接続用トークンを発行', '記録の配信元に接続できません。',
    'ゲームサーバーに接続しています。', 'このページは https で開かれていないため、ブラウザの署名の機能が使えません。', '接続を待っています…', 'それを使って接続している外部の AI']) assert.deepEqual(words(s), [], s);
  assert.deepEqual(words('ウォレットを入れます。サーバーに接続できません。'), ['wallet'], 'another sentence is not a wallet prompt');
  // the reworded join screen (JA sources and their English) holds none of them
  for (const s of ['始めるには、先に自分の鍵を選びます。', '代わりに自分の鍵で参加する',
    'あなたの鍵は、このブラウザが作って覚えておきます。同じブラウザで開けば、続きから遊べます。', 'To begin, choose your key first.',
    'Join with your own key instead', 'This browser makes your key and keeps it. Open this page in the same browser to carry on.']) assert.deepEqual(words(s), [], s);
});

test('forbidden words: a Japanese and an English hit in one text are two hits, and one finding of that word and text', () => {
  const hits = dedupeHits(scanForbidden([{ text: 'Wallet / ウォレット', selector: '#m' }, { text: 'Wallet / ウォレット' }]));
  assert.deepEqual(hits.map(h => [h.word, h.match, h.selector]), [['wallet', 'Wallet', '#m'], ['wallet', 'ウォレット', '#m']]);
  const res = scoreRun({ forbidden: [...hits.map(h => ({ ...h, step: 'picker' })), ...hits.map(h => ({ ...h, step: 'picked' }))] });
  assert.deepEqual(res.findings.map(f => [f.type, f.severity, f.word, f.count, f.steps]), [['forbidden-word', 'S1', 'wallet', 4, ['picker', 'picked']]]);
  assert.equal(res.pass, false);
});

test('forbidden words: the same hit seen twice is one', () => {
  const hits = dedupeHits(scanForbidden([{ text: 'Connect', where: 'text' }, { text: 'Connect', selector: '#b', where: 'text' }, { text: 'Connect now', selector: '#c' }]));
  assert.equal(hits.length, 2);
  assert.equal(hits.find(h => h.context === 'Connect').selector, '#b', 'the one that names its element is kept');
});

test('a pressed control: ok, dead, already selected, error, blocked, not judged', () => {
  const base = { clicked: true, errors: [] };
  assert.equal(classifyControl({ ...base, domChanged: true }), 'ok');
  assert.equal(classifyControl({ ...base, urlChanged: true }), 'ok');
  assert.equal(classifyControl({ ...base }), 'dead');
  assert.equal(classifyControl({ ...base, selectedBefore: true }), 'noop-selected');
  assert.equal(classifyControl({ ...base, domChanged: true, errors: ['boom'] }), 'error');
  assert.equal(classifyControl({ clicked: false, blockedBy: '<div> intercepts pointer events', errors: [] }), 'blocked');
  assert.equal(classifyControl({ clicked: false, errors: [] }), 'skipped');
  // the picture counts on a page with a canvas only, and only when it was still before the press
  assert.equal(classifyControl({ ...base, pixelsChanged: true }), 'dead');
  assert.equal(classifyControl({ ...base, canvas: true, pixelsChanged: true }), 'ok');
  assert.equal(classifyControl({ ...base, canvas: true, pixelsChanged: true, ambientPixels: true }), 'unverified');
  assert.equal(classifyControl({ ...base, canvas: true }), 'dead');
  assert.equal(classifyControl({ ...base, canvas: true, noPicture: true }), 'unverified');
});

test('layout: sideways scroll, key control missing / outside / covered, clipped, overlapping, small tap target', () => {
  const vp = { width: 390, height: 844 };
  const c = (selector, x, y, w, h, more = {}) => ({ selector, text: selector, x, y, w, h, topmost: true, path: `${selector}/`, ...more });
  assert.deepEqual(layoutFindings({ scrollWidth: 390, clientWidth: 390, controls: [c('#a', 10, 10, 60, 44), c('#b', 80, 10, 60, 44)], must: [{ selector: '#a', found: true, visible: true, x: 10, y: 10, w: 60, h: 44, topmost: true }] }, vp, { mobile: true }), []);
  const types = snap => layoutFindings({ scrollWidth: 390, clientWidth: 390, controls: [], must: [], ...snap }, vp, { mobile: true }).map(f => `${f.severity} ${f.type} ${f.selector}`);
  assert.deepEqual(types({ scrollWidth: 2000, wide: [{ selector: '#wide', x: 0, w: 2000 }] }), ['S2 horizontal-overflow #wide']);
  assert.deepEqual(types({ scrollWidth: 391 }), [], 'one pixel of rounding is not a scroll');
  assert.deepEqual(types({ must: [{ selector: '#go', found: false, visible: false }] }), ['S1 cta-missing #go']);
  assert.deepEqual(types({ must: [{ selector: '#go', found: true, visible: false }] }), ['S1 cta-missing #go']);
  assert.deepEqual(types({ must: [{ selector: '#go', found: true, visible: true, x: -400, y: 300, w: 200, h: 44 }] }), ['S1 cta-off-viewport #go']);
  assert.deepEqual(types({ must: [{ selector: '#go', found: true, visible: true, x: 10, y: 900, w: 200, h: 44 }] }), ['S1 cta-off-viewport #go'], 'below the fold counts');
  assert.deepEqual(types({ must: [{ selector: '#go', found: true, visible: true, x: 10, y: 300, w: 200, h: 44, topmost: false, coveredBy: '#veil' }] }), ['S1 cta-covered #go']);
  assert.deepEqual(types({ controls: [c('#cut', 350, 10, 80, 44)] }), ['S2 control-clipped #cut']);
  assert.deepEqual(types({ controls: [c('#strip', 350, 10, 80, 44, { scrollClipped: true })] }), [], 'inside a strip that scrolls sideways');
  assert.deepEqual(types({ controls: [c('#a', 10, 10, 100, 44), c('#b', 60, 20, 100, 44)] }), ['S2 control-overlap #a ∩ #b']);
  assert.deepEqual(types({ controls: [c('#a', 10, 10, 100, 44), c('#b', 105, 10, 100, 44)] }), [], 'a sliver is not an overlap');
  assert.deepEqual(types({ controls: [c('#outer', 10, 10, 100, 44, { path: '0/1/' }), c('#inner', 20, 15, 40, 30, { path: '0/1/0/' })] }), [], 'a control inside another');
  assert.deepEqual(types({ controls: [c('#under', 10, 10, 100, 44, { topmost: false, coveredBy: '#over', coveredByControl: true }), c('#over', 10, 10, 100, 44)] }), ['S2 control-covered #under']);
  assert.deepEqual(types({ controls: [c('#bar', 0, 400, 390, 40), c('#x', 340, 402, 36, 36)] }), ['S3 control-stacked #bar ∩ #x'], 'a small control wholly on a large one');
  assert.deepEqual(types({ controls: [c('#tiny', 10, 10, 18, 18)] }), ['S3 small-tap-target #tiny']);
  assert.deepEqual(layoutFindings({ scrollWidth: 2000, clientWidth: 390, wide: [], controls: [c('#a', 10, 10, 100, 44), c('#b', 60, 20, 100, 44)], must: [{ selector: '#go', found: false }] }, vp, { mobile: true, afterPresses: true }).map(f => f.type),
    ['horizontal-overflow', 'cta-missing'], 'after the audit pressed controls: page-wide checks only');
  assert.deepEqual(layoutFindings({ scrollWidth: 1440, clientWidth: 1440, controls: [c('#tiny', 10, 10, 18, 18)], must: [] }, { width: 1440, height: 900 }), [], 'tap size is a phone check');
  assert.deepEqual(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), { x: 5, y: 5, w: 5, h: 5 });
  assert.equal(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), null);
});

const cleanRun = () => ({ target: 'demo', viewport: 'desktop', size: '1440×900', mode: 'play', url: 'http://127.0.0.1:45210/demo/', turnsWanted: 5, turnSelector: '#bell-pill',
  metrics: { firstControlMs: 300, firstActionMs: 900, joinedMs: 2000, turnsSeen: 5, turnMs: [12000, 12000] }, steps: [{ name: 'picker', atMs: 310, shot: 'shots/a.png', layout: [], controls: 3 }],
  controls: [{ selector: '#a', text: 'A', step: 'picker', result: 'ok', errors: [] }], neverPressed: ['#sound-btn'], consoleErrors: [], pageErrors: [], httpErrors: [], blockedWrites: [], blocked: [], forbidden: [] });

test('scoring: a clean run is 100 and passes; each kind of finding has its severity and weight', () => {
  assert.deepEqual(scoreRun(cleanRun()), { score: 100, pass: true, counts: { S1: 0, S2: 0, S3: 0 }, findings: [] });
  const one = (patch, want) => {
    const run = { ...cleanRun(), ...patch }, res = scoreRun(run);
    assert.deepEqual(res.findings.map(f => `${f.severity} ${f.type}`), want.map(w => w[0]), JSON.stringify(patch));
    assert.equal(res.score, want.reduce((n, w) => n - w[1], 100));
    assert.equal(res.pass, !want.some(w => /^S[12]/.test(w[0])));
  };
  one({ pageErrors: [{ text: 'x is not defined', step: 'load' }] }, [['S1 page-error', 25]]);
  one({ consoleErrors: [{ text: 'Failed to load resource', url: 'http://h/a', step: 'load' }] }, [['S2 console-error', 10]]);
  one({ forbidden: [{ word: 'wallet', match: 'Wallet', context: 'Connect a Wallet', selector: '#p', where: 'text', variant: false, step: 'picker' }] }, [['S1 forbidden-word', 25]]);
  one({ controls: [{ selector: '#d', text: 'Rally', step: 'joined', result: 'dead', errors: [] }] }, [['S2 dead-control', 10]]);
  one({ controls: [{ selector: '#t', text: 'Feast', step: 'joined', result: 'error', errors: ['boom'] }] }, [['S1 control-error', 25]]);
  one({ controls: [{ selector: '#b', text: 'Map', step: 'joined', result: 'blocked', blockedBy: '<div> intercepts pointer events', errors: [] }] }, [['S2 control-blocked', 10]]);
  one({ controls: [{ selector: '#u', text: '+', step: 'joined', result: 'unverified', errors: [] }, { selector: '#s', text: 'Map', step: 'joined', result: 'noop-selected', errors: [] }, { selector: '#k', text: 'x', step: 'joined', result: 'skipped', errors: [] }] }, []);
  one({ blocked: [{ step: 'picked', selector: SEL.go, detail: 'no start control', evidence: 'the panel says: “…”' }] }, [['S1 flow-blocked', 25]]);
  assert.equal(scoreRun({ ...cleanRun(), blocked: [{ step: 'picked', selector: SEL.go, detail: 'no start control', evidence: 'the panel says: “x”' }] }).findings[0].evidence, 'the panel says: “x”');
  one({ soundSwitches: [{ selector: '#trap-btn', text: 'Effects', step: 'joined', switched: ['music'] }] }, [['S2 sound-switched-on', 10]]);
  one({ blockedWrites: [{ method: 'POST', url: 'http://h/join', step: 'spectate' }] }, [['S1 write-attempt', 25]]);
  one({ steps: [{ name: 'picker', atMs: 1, shot: 's.png', layout: [{ type: 'horizontal-overflow', severity: 'S2', selector: '#w', detail: 'wide' }] }] }, [['S2 horizontal-overflow', 10]]);
  one({ metrics: { ...cleanRun().metrics, firstActionMs: BUDGET.firstActionMs + 1 } }, [['S3 slow-first-action', 3]]);
  one({ metrics: { ...cleanRun().metrics, joinedMs: BUDGET.joinedMs + 1 } }, [['S3 slow-start', 3]]);
  one({ metrics: { ...cleanRun().metrics, turnsSeen: 3 } }, [['S1 turns-short', 25]]);
  assert.equal(scoreRun({ ...cleanRun(), pageErrors: Array.from({ length: 9 }, (_, i) => ({ text: `e${i}x`, step: 'load' })) }).score, 100 - 25, 'messages that differ only in a number are one finding');
  assert.equal(scoreRun({ ...cleanRun(), pageErrors: ['a', 'b', 'c', 'd', 'e'].map(t => ({ text: t, step: 'load' })) }).score, 0, 'never below 0');
});

test('scoring: the same finding in several steps is one, counted; ranking merges runs and puts S1 first', () => {
  const hit = step => ({ word: 'connect', match: 'connect', context: 'To begin, connect first', selector: 'p.note', where: 'text', variant: false, step });
  const a = { ...cleanRun(), forbidden: [hit('picker'), hit('picked')], controls: [{ selector: '#d', text: 'Rally', step: 'joined', result: 'dead', errors: [] }] };
  const ra = scoreRun(a);
  assert.deepEqual(ra.findings.map(f => [f.type, f.count, f.steps]), [['forbidden-word', 2, ['picker', 'picked']], ['dead-control', 1, ['joined']]]);
  const b = { ...cleanRun(), viewport: 'mobile', forbidden: [hit('picker')] };
  const friction = rankFriction([{ ...a, result: ra }, { ...b, result: scoreRun(b) }]);
  assert.deepEqual(friction.map(f => [f.severity, f.type, f.runs, f.count]), [['S1', 'forbidden-word', ['demo desktop', 'demo mobile'], 3], ['S2', 'dead-control', ['demo desktop'], 1]]);
  assert.equal(findingKey({ type: 'console-error', selector: null, detail: 'HTTP 404 /h/overview2/6/latest.bin' }), findingKey({ type: 'console-error', selector: null, detail: 'HTTP 404 /h/overview2/7/latest.bin' }));
  assert.equal(buildFindings(cleanRun()).length, 0);
});

test('report: Markdown names the result, the times, the ranked friction with selector and screenshot', () => {
  const bad = { ...cleanRun(), forbidden: [{ word: 'wallet', match: 'wallet', context: 'connect a wallet first', selector: '#bad-words', where: 'text', variant: false, step: 'picker', shot: 'shots/p.png' }] };
  const runs = [{ ...cleanRun(), result: scoreRun(cleanRun()) }, { ...bad, viewport: 'mobile', size: '390×844', result: scoreRun(bad) }];
  const md = renderMarkdown({ tool: 'scripts/ci/first5-audit.mjs', generatedAt: '2026-12-23T00:00:00.000Z', browser: { muted: true }, runs, friction: rankFriction(runs) });
  assert.match(md, /\*\*Overall: FAIL\*\* — 1 of 2 runs pass/);
  assert.match(md, /\| demo \| desktop 1440×900 \| play \| 100 \| pass \| 300 ms \| 900 ms \| 2000 ms \| 5 \/ 5 \| 0 \| 0 \| 0 of 1 \| 0 \| 0 \/ 0 \/ 0 \|/);
  assert.match(md, /1\. \*\*S1 · forbidden-word\*\* — forbidden word "wallet"/);
  assert.match(md, /where: `#bad-words` · step picker · seen in demo mobile \(1×\)/);
  assert.match(md, /screenshot: `shots\/p\.png`/);
  assert.match(md, /muted \(`--mute-audio` read back/);
  const ok = renderMarkdown({ tool: 't', generatedAt: 'now', browser: { muted: true }, runs: runs.slice(0, 1), friction: [] });
  assert.match(ok, /\*\*Overall: PASS\*\*/); assert.match(ok, /None found\./);
});

test('targets: only loopback pages a look cannot harm are played; the owner\'s world is never opened', () => {
  assert.deepEqual(parseTarget('world4=spectate:http://127.0.0.1:41240/frontier/frontier/'), { name: 'world4', mode: 'spectate', url: 'http://127.0.0.1:41240/frontier/frontier/' });
  assert.throws(() => parseTarget('world4=http://127.0.0.1:41240/'), /NAME=play\|spectate:URL/);
  assert.ok(checkTarget({ name: 'w', mode: 'spectate', url: 'http://127.0.0.1:41240/frontier/frontier/' }));
  assert.ok(checkTarget({ name: 'd', mode: 'play', url: 'http://127.0.0.1:45210/play/' }));
  assert.throws(() => checkTarget({ name: 'w', mode: 'play', url: 'http://127.0.0.1:41240/frontier/frontier/' }), /play mode is refused/);
  for (const mode of ['play', 'spectate']) assert.throws(() => checkTarget({ name: 'r', mode, url: 'http://127.0.0.1:41920/frontier/' }), /never opened/);
  assert.throws(() => checkTarget({ name: 'x', mode: 'join', url: 'http://127.0.0.1:45210/' }), /mode must be/);
  assert.deepEqual([VIEWPORTS.desktop.viewport, VIEWPORTS.mobile.viewport], [{ width: 1440, height: 900 }, { width: 390, height: 844 }]);
});

test('fixture server: both pages on a port in 45210–45249, counts presses it must never see, closes', async () => {
  const fx = await startFixture();
  try {
    assert.ok(fx.port >= PORTS.from && fx.port <= PORTS.to, `port ${fx.port}`);
    assert.deepEqual(PORTS, { from: 45210, to: 45249 });
    const demo = await (await fetch(`${fx.url}/demo/`)).text(), world = await (await fetch(`${fx.url}/frontier/frontier/?defects=word,dead`)).text();
    for (const page of [demo, world]) { assert.match(page, /id="bell-pill"/); assert.match(page, /id="sound-btn"/); assert.match(page, /data-tab="holding"/); }
    assert.match(demo, /const KIND = "demo"/); assert.match(world, /const KIND = "spectate"/);
    assert.match(world, /new Set\(\["word","dead"\]\)/);
    assert.deepEqual(words(demo.replace(/<script>[\s\S]*<\/script>/, '').replace(/<[^>]+>/g, ' ')), [], 'the clean page shows no forbidden word');
    assert.equal(fixturePage('demo', new Set(['overflow'])).includes('id="too-wide"'), true);
    assert.equal((await fetch(`${fx.url}/nope`)).status, 404);
    await fetch(`${fx.url}/__hit?what=sound`); await fetch(`${fx.url}/write`, { method: 'POST', body: 'x' });
    assert.deepEqual(fx.hits, { sound: 1, join: 0 }); assert.deepEqual(fx.writes, ['POST /write']);
    await assert.rejects(startFixture({ port: 41920 }), /outside 45210–45249/);
  } finally { await fx.close(); }
  await assert.rejects(fetch(`${fx.url}/demo/`), 'closed');
});

// ---- the audit itself, in a muted headless Chromium, against the fixture -------------------------------------------
const av = await browserAvailable();
const skip = av.ok ? false : `no browser: ${av.why}`;
if (!av.ok && process.env.FIRST5_REQUIRE_BROWSER === '1') test('the browser part must run here (FIRST5_REQUIRE_BROWSER=1)', () => assert.fail(av.why));
const quick = { turnTimeoutMs: 5000, probeMs: 30_000, loadTimeoutMs: 10_000 };

test('smoke: the clean fixture passes on desktop and phone — 5 turns played, times measured, muted, nothing written', { skip, timeout: 240_000 }, async () => {
  const fx = await startFixture(), out = mkdtempSync(join(tmpdir(), 'first5-audit-test-'));
  try {
    const report = await runAudit({ ...quick, outDir: out, targets: [{ name: 'fixture-demo', mode: 'play', url: `${fx.url}/demo/` }, { name: 'fixture-world', mode: 'spectate', url: `${fx.url}/frontier/frontier/` }] });
    assert.equal(report.browser.muted, true);
    assert.ok(report.browser.args.includes('--mute-audio'), report.browser.args.join(' '));
    assert.deepEqual(report.runs.map(r => `${r.target} ${r.viewport} ${r.size}`), ['fixture-demo desktop 1440×900', 'fixture-demo mobile 390×844', 'fixture-world desktop 1440×900', 'fixture-world mobile 390×844']);
    for (const r of report.runs) {
      const tag = `${r.target} ${r.viewport}`;
      assert.deepEqual(r.result.findings.map(f => `${f.severity} ${f.type} ${f.selector} ${f.detail}`), [], tag);
      assert.equal(r.result.score, 100, tag); assert.equal(r.result.pass, true, tag);
      assert.deepEqual([r.consoleErrors, r.pageErrors, r.blockedWrites, r.forbidden, r.soundSwitches], [[], [], [], [], []], tag);
      assert.ok(r.metrics.firstControlMs > 0 && r.metrics.firstActionMs >= r.metrics.firstControlMs && r.metrics.firstActionMs < 10_000, `${tag}: first action ${r.metrics.firstActionMs} ms`);
      assert.ok(r.metrics.startShownMs >= r.metrics.firstActionMs, tag);
      assert.ok(r.controls.length >= 15 && r.controls.every(c => c.result === 'ok' || c.result === 'noop-selected'), `${tag}: ${JSON.stringify(r.controls.filter(c => c.result !== 'ok'))}`);
      assert.ok(r.neverPressed.includes('#sound-btn'), `${tag}: the sound button is on the never-pressed list`);
      for (const s of r.steps) assert.ok(existsSync(join(out, s.shot)), `${tag}: screenshot ${s.shot}`);
    }
    const [demo, , world] = report.runs;
    assert.equal(demo.metrics.turnsSeen, 5); assert.equal(demo.metrics.turnMs.length, 5);
    assert.ok(demo.metrics.joinedMs >= demo.metrics.startShownMs);
    assert.deepEqual(demo.steps.map(s => s.name), ['picker', 'picked', 'joined', 'after 5 turns']);
    assert.deepEqual(world.steps.map(s => s.name), ['landing', 'picker', 'picked', 'spectate']);
    assert.equal(world.metrics.joinedMs, undefined, 'a spectator never starts');
    assert.ok(world.neverPressed.some(s => s.includes('join-go')), 'the start button is on the never-pressed list');
    assert.deepEqual(fx.hits, { sound: 0, join: 0 }, 'the sound button and a spectator\'s start button were never pressed');
    assert.deepEqual(fx.writes, [], 'no request other than GET reached the server');
    assert.equal(report.pass, true); assert.equal(report.complete, true); assert.deepEqual(report.friction, []);
    assert.deepEqual(JSON.parse(readFileSync(join(out, 'first5-audit.json'), 'utf8')).runs.length, 4);
    assert.match(readFileSync(join(out, 'first5-audit.md'), 'utf8'), /\*\*Overall: PASS\*\* — 4 of 4 runs pass/);
  } finally { await fx.close(); rmSync(out, { recursive: true, force: true }); }
});

test('smoke: every planted defect is found by its selector (desktop)', { skip, timeout: 240_000 }, async () => {
  const fx = await startFixture(), out = mkdtempSync(join(tmpdir(), 'first5-audit-test-'));
  try {
    const q = 'defects=word,dead,error,overflow,overlap,throw,soundtrap';
    const report = await runAudit({ ...quick, outDir: out, viewports: ['desktop'], targets: [{ name: 'd', mode: 'play', url: `${fx.url}/demo/?${q}` }, { name: 'w', mode: 'spectate', url: `${fx.url}/frontier/frontier/?${q}` }] });
    assert.equal(report.pass, false);
    const [d, w] = report.runs;
    const has = (run, type, selector) => run.result.findings.some(f => f.type === type && (selector === undefined || f.selector === selector));
    for (const r of [d, w]) {
      assert.equal(r.result.pass, false);
      assert.deepEqual([...new Set(r.forbidden.filter(h => !h.variant).map(h => `${h.word} ${h.selector}`))].sort(), ['connect #bad-words', 'sign-up #bad-words', 'wallet #bad-words']);
      assert.ok(has(r, 'forbidden-word', '#bad-words'));
      assert.ok(r.pageErrors.some(e => /fixture uncaught error/.test(e.text)) && has(r, 'page-error'));
      assert.ok(r.consoleErrors.some(e => /fixture console error/.test(e.text)) && has(r, 'console-error'));
      assert.ok(has(r, 'horizontal-overflow', '#too-wide'), JSON.stringify(r.result.findings.filter(f => f.type === 'horizontal-overflow')));
      assert.ok(has(r, 'control-covered', '#ov-a') || has(r, 'control-overlap', '#ov-a ∩ #ov-b'));
      assert.ok(has(r, 'dead-control', '#ov-b'), 'a button without an answer');
    }
    assert.ok(has(d, 'dead-control', '#dead-btn'));
    assert.ok(has(d, 'control-error', '#throw-btn'));
    assert.equal(d.controls.find(c => c.selector === '#train-btn')?.result, 'ok', 'a control whose only answer is a number is alive');
    assert.equal(d.metrics.turnsSeen, 5, 'the defects do not stop the play-through');
    // a control that quietly turns the page's sound setting on is caught at once and the setting put back; a button inside
    // the sound switch itself is never pressed
    assert.deepEqual(d.soundSwitches.map(x => [x.selector, x.switched]), [['#trap-btn', ['sound']]]);
    assert.ok(d.neverPressed.includes('#fx-on'), d.neverPressed.join(' '));
    assert.ok(has(d, 'sound-switched-on', '#trap-btn'));
    assert.ok(report.friction[0].severity === 'S1' && report.friction.at(-1).severity !== 'S1', 'ranked by severity');
    assert.ok(report.friction.find(f => f.type === 'forbidden-word').runs.length === 2, 'the same finding on both pages is one friction item');
    assert.deepEqual(fx.hits, { sound: 0, join: 0 }); assert.deepEqual(fx.writes, []);
  } finally { await fx.close(); rmSync(out, { recursive: true, force: true }); }
});

test('smoke: a start button off the screen and a page that never shows its first control stop the flow (phone)', { skip, timeout: 240_000 }, async () => {
  const fx = await startFixture(), out = mkdtempSync(join(tmpdir(), 'first5-audit-test-'));
  try {
    const report = await runAudit({ ...quick, loadTimeoutMs: 2500, outDir: out, viewports: ['mobile'], targets: [{ name: 'off', mode: 'spectate', url: `${fx.url}/frontier/frontier/?defects=offscreen` }, { name: 'gone', mode: 'spectate', url: `${fx.url}/nope` }] });
    const [off, gone] = report.runs;
    assert.ok(off.result.findings.some(f => f.type === 'cta-off-viewport' && f.selector === SEL.go && f.severity === 'S1'), JSON.stringify(off.result.findings));
    assert.ok(gone.result.findings.some(f => f.type === 'flow-blocked' && /no first control/.test(f.detail)));
    assert.equal(gone.metrics.firstActionMs, undefined);
    assert.equal(report.pass, false);
    assert.deepEqual(fx.hits, { sound: 0, join: 0 }); assert.deepEqual(fx.writes, []);
  } finally { await fx.close(); rmSync(out, { recursive: true, force: true }); }
});
