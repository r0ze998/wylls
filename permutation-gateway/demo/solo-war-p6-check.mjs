#!/usr/bin/env node
// The war as the DEFAULT, its result card, challenge link, result number and measurement in the browser (solo-war-p6,
// wylls-solo-mvp-handoff.md PR 6): headless Chromium, MUTED twice over (the browser's --mute-audio via
// scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before the page loads — r0ze
// 2026-12-08 20:12), on the built static bundle, no server but the static host:
//   default  the BARE address plays the war (__wyllsDemo.war, seed 1 from 'default'); ?debug=track logs `visit`;
//   start    joined: war_start {seed, nation, challenge false, nth 1}; a reload mid-match counts no second war_start
//            (war_abandon {turn} at the page's leaving);
//   end      played to the end: betrayal / win_threat events with their attributes (one per betrayal in the world's log),
//            war_end with all nine; the result screen shows "War #N"; N is the page's SHA-256 over its record and the SAME
//            hash this script recomputes in Node from the page's own inputs (Node = browser);
//   card     "Result card": the seven lines (the clipboard holds exactly them — plain text, no emoji), the 1200×630 PNG
//            saved (a download whose PNG header says 1200×630), the challenge link copied (?war=1&seed=N), share events;
//   reload   the finished war reloaded: the same War #;
//   challenge the copied link in a FRESH browser (another context, empty storage): seed N from ?seed=, war_start
//            challenge true; played to the end idle: the same personas dealt as in the first war (the same war);
//   rematch  "Same war again": the address carries ?seed=N, rematch {same_seed true}, the next war_start is no challenge, nth 2;
//   classic  ?classic=1: the old demo (no war, no war chunk), its save apart; ?war-seed=N still works (alias); a bare
//            address after a seeded war resumes that war's seed.
// Every part: no crypto words on the card or the screen, no request off the static host, no console/page error.
//
//   node solo-war-p6-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { warRecord, warHash, warNumber } from './src/warhash.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, phone: { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|hash|chain)\b|ウォレット|トークン|暗号資産|ブロックチェーン|ハッシュ/i;
// (Pot PR 1, owner r0ze 2026-12-13 18:09 「USDCは別に出していいよ」: "Demo USDC" is allowed in the pot UI ONLY — every pot
//  element carries data-pot (pothud.mjs). `potSplit(page, selectors)`: the elements' text WITHOUT their pot elements (the
//  crypto check below runs on it as before) and the pot elements' text, which may say "Demo USDC" and no other crypto word)
const potSplit = (pg, sels) => pg.evaluate(ss => {
  const out = { text: [], pot: [] };
  for (const s of ss) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) { out.pot.push(p.innerText); t = t.replace(p.innerText, ''); } out.text.push(t); }
  return { text: out.text.join('\n'), pot: out.pot.join('\n') };
}, sels);
// (Pot PR 6, r0ze 18:09: the result card / screen may also say the ONE line 「本番の卓なら、これが本物のUSDC」 / "At a real table,
//  this would be real USDC" — the only "USDC" outside "Demo USDC"; every other crypto word stays out)
const REAL_LINES = ['At a real table, this would be real USDC', '本番の卓なら、これが本物のUSDC'];
const potFree = text => REAL_LINES.reduce((t, r) => t.split(r).join(''), String(text)).replace(/Demo USDC/g, '');
const potOk = pot => !CRYPTO.test(potFree(pot));
const ME = Number(opt.nation), JA = opt.lang === 'ja';
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}`;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const problems = [], offsite = [];
async function open(query) {
  const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', acceptDownloads: true, ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(srv.url).origin });
  await context.addInitScript(MUTE_GAME);
  const page = await context.newPage(), tracked = [], requests = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
    const x = /^\[track\] (\w+) (.*)$/.exec(m.text());
    if (x) tracked.push({ event: x[1], props: JSON.parse(x[2]) });
  });
  page.on('request', r => { requests.push(r.url()); const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
  if (query !== null) await page.goto(`${srv.url}${query}`);
  return { context, page, tracked, requests };
}
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const tools = page => {
  const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
  const goal = () => live(w => w.goal());
  const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); } };
  const skipUntil = async (until, max = 100) => { for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await skip(1); } return goal(); };
  const join = async n => {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-act="pick-faction"]').nth(n).click();
    const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
    await go.waitFor({ state: 'visible', timeout: 30_000 });
    await go.click();
    let me = null;
    for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
    await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
    return !!me;
  };
  const mode = () => page.evaluate(() => globalThis.__wyllsDemo.mode);
  const muteOk = () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
  return { live, goal, skip, skipUntil, join, mode, muteOk };
};
const of = (tracked, ev) => tracked.filter(x => x.event === ev);
const ATTRS = {
  visit: ['ref', 'lang', 'phone'], war_start: ['seed', 'nation', 'challenge', 'nth'],
  war_end: ['result', 'path', 'rank', 'turns', 'secs', 'betrayals', 'player_betrayed', 'player_was_betrayed', 'pin_score'],
  war_abandon: ['turn'], betrayal: ['turn', 'by_player', 'on_player'], win_threat: ['path', 'level', 'turn', 'is_player'], rematch: ['same_seed'], share: ['kind'],
};
const attrsOk = x => JSON.stringify(Object.keys(x.props)) === JSON.stringify(ATTRS[x.event]);
// (Q-VSW6-1: the entrance — the nation picker's chip, its note, the length line and the demo tag's long text)
const WALLETISH = /wallet|ウォレット|token|トークン|USDC|\bgas\b|ガス|crypto|暗号資産|blockchain|ブロックチェーン/i;
const entrance = page => page.evaluate(() => ({ chip: document.querySelector('.nh-demo')?.textContent?.trim() ?? null, war: document.querySelector('.nh-demo')?.dataset.demoWar ?? null,
  note: [...document.querySelectorAll('.nations .nc-note')].map(e => e.textContent.trim()).join(' | '), tag: document.querySelector('#sample-tag, .sample-tag, [data-sample]')?.getAttribute('aria-label') ?? null,
  text: document.querySelector('.nations')?.innerText ?? '', top: document.querySelector('#demo-goal .dg-war-top')?.textContent?.trim() ?? '' }));

// ================================================================== 1. the bare address: the war
const A = await open(`?lang=${opt.lang}&debug=track`), { page } = A, a = tools(page);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await a.muteOk(), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
const m0 = await a.mode();
check(m0.war === true && m0.seed === 1 && m0.seedFrom === 'default' && m0.defaultMode === 'war' && /:war:s1$/.test(m0.world), `the bare address plays the war (${JSON.stringify({ war: m0.war, seed: m0.seed, from: m0.seedFrom, world: m0.world.replace(/^[0-9a-f]{16}/, '<id>') })})`);
const v = of(A.tracked, 'visit');
check(v.length === 1 && attrsOk(v[0]) && v[0].props.lang === opt.lang && v[0].props.ref === '' && typeof v[0].props.phone === 'boolean', `visit ${JSON.stringify(v[0]?.props)}`);
{ const e = await entrance(page);
  // (ui-trim-1217, owner r0ze 2026-12-17: no picker chip and no war note — the goal card's first line on the same screen
  //  says the other five are AI; the note keeps the match's length)
  check(e.chip === null && (JA ? /^練習戦：他の5カ国はすべてAI/.test(e.top) : /^Practice war: the other 5 nations are all AI/.test(e.top)), `the war's entrance: no chip, the goal card says "${e.top}"`);
  check(JA ? /1 試合は75ターン（約15分）です。/.test(e.note) && !/これは練習戦です/.test(e.note) : /A war lasts 75 turns \(about 15 minutes\)\./.test(e.note) && !/This is a practice war/.test(e.note), `the war's entrance note: ${e.note}`);
  check(!WALLETISH.test(e.text) && !WALLETISH.test(e.tag ?? ''), `no wallet / token / gas word on the war's entrance (tag: ${e.tag})`);
  check(!/15–25|15〜25|people or by AI|人かAIか/.test(e.text), 'none of the classic demo\'s lines on the war\'s entrance');
  await shot(page, '0-entrance'); }
check(await a.join(ME), `joined as nation ${ME} (${tag})`);
await sleep(1500);
let s = of(A.tracked, 'war_start');
check(s.length === 1 && attrsOk(s[0]) && s[0].props.seed === 1 && s[0].props.nation === ME && s[0].props.challenge === false && s[0].props.nth === 1, `war_start ${JSON.stringify(s[0]?.props)}`);
await shot(page, '1-war-default');
// reload mid-match: no second war_start; war_abandon at the leaving
await a.skip(12);
await sleep(2_500);   // (the page's poll reads the record once a second: the turn it counts is the one it has seen)
const tBefore = (await a.goal()).war.T;
await page.reload();
await page.locator('#demo-goal').waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
await sleep(2500);
const ab = of(A.tracked, 'war_abandon');
check(ab.length === 1 && attrsOk(ab[0]) && ab[0].props.turn === tBefore, `war_abandon at the reload ${JSON.stringify(ab[0]?.props)} (T${tBefore})`);
check(of(A.tracked, 'war_start').length === 1, 'the reload counts no second war_start (the save\'s track section)');
check(of(A.tracked, 'visit').length === 1, 'visit once per tab session');

// ================================================================== 2. to the end
// (an ally for the card's ally lines: at T11 the player offers an alliance to every rival through the page's own POST —
//  the save records it as an input —, and pins a guess on each rival's chip)
await a.skipUntil(x => (x.war?.T ?? 0) >= 11, 30);
// (phone-goalcard-village, owner Q-VBOT-2 (a): a phone's folded war card is its header row — the chips are one Show away; the
//  player presses Show, pins, and folds the card again)
const cardShown = await showWarCard(page);
if (cardShown) await sleep(400);
for (const n of [0, 1, 2, 3, 4, 5].filter(x => x !== ME)) {
  const r = await page.evaluate(async to => (await (await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'offer', to, kind: 'ally', share_pct: 35 }) })).json()), n);
  say(`     offer an alliance to ${n}: ${r.ok ? 'sent' : r.code}`);
  await page.locator(`#demo-goal .gp-pin[data-gp-nation="${n}"]`).click({ timeout: 5_000 }).catch(() => {});
  await sleep(150);
}
if (cardShown) await page.evaluate(() => { const c = document.getElementById('demo-goal'); if (c && !c.classList.contains('folded')) c.querySelector('[data-dg="fold"]')?.click(); });
let g = await a.skipUntil(x => !!x.result, 110);
check(!!g.result, `the match is over at T${g.result ? g.result.bell - g.posted : '-'} (${g.result?.state}${g.result?.timeout ? ', time up' : ''})`);
const box = page.locator('#demo-result.dr-war');
await box.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
await page.locator('#demo-result[data-dw-card="1"]').waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {});
await page.locator('#demo-result [data-dw="skip"]').click().catch(() => {});
await sleep(600);
const log = await a.live(w => w.pactLog());
const bt = of(A.tracked, 'betrayal'), worldBetrays = log.filter(x => x.kind === 'betray');
check(bt.length === worldBetrays.length && bt.every(attrsOk) && bt.every((x, i) => x.props.turn === worldBetrays[i].bell - g.posted && x.props.by_player === (worldBetrays[i].a === ME) && x.props.on_player === (worldBetrays[i].b === ME)), `betrayal × ${bt.length} = the world's ${worldBetrays.length} (${bt.map(x => `T${x.props.turn}`).join(' ') || 'none'})`);
const wt = of(A.tracked, 'win_threat'), keys = wt.map(x => `${x.props.path}:${x.props.level}:${x.props.is_player}`);
check(wt.every(attrsOk) && wt.every(x => ['near', 'check'].includes(x.props.level) && Number.isInteger(x.props.turn)), `win_threat × ${wt.length} with their attributes (${[...new Set(keys)].slice(0, 6).join(' ')})`);
const we = of(A.tracked, 'war_end');
const scoreAttr = await page.locator('#demo-result').getAttribute('data-dw-score');
check(we.length === 1 && attrsOk(we[0]) && we[0].props.turns === g.result.bell - g.posted && we[0].props.secs === we[0].props.turns * 12 && we[0].props.betrayals === worldBetrays.length
  && `${we[0].props.pin_score}/5` === scoreAttr && we[0].props.result === (g.result.timeout ? 'timeout' : g.result.state) && Number.isInteger(we[0].props.rank), `war_end ${JSON.stringify(we[0]?.props)}`);
// the number: the page's hash = this script's recompute of the page's record (Node = browser)
const sec = await page.evaluate(() => globalThis.__wyllsDemo.section.get('warno'));
const ins = await page.evaluate(() => globalThis.__wyllsDemo.inputs());
const mm = await a.mode();
const nodeHash = await warHash(warRecord({ world: mm.world, seed: mm.seed, player: g.player, posted: g.posted, inputs: ins.slice(0, sec?.n ?? 0), result: g.result }));
check(sec?.v === 1 && /^[0-9a-f]{64}$/.test(sec.hash) && sec.hash === nodeHash, `the page's SHA-256 = Node's recompute of the page's record (${sec?.hash?.slice(0, 12)}… over ${sec?.n} inputs)`);
const no = warNumber(nodeHash), noAll = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-warno')].map(e => e.textContent)), noText = noAll[0] ?? '';
if (noAll.length !== 1) say(`     .dw-no: ${JSON.stringify(noAll)} ${await page.evaluate(() => [...document.querySelectorAll('#demo-result')].length)}`);
check(noText === (JA ? `戦争 #${no}` : `War #${no}`) && await page.locator('#demo-result').getAttribute('data-dw-war') === String(no), `the screen says "${noText}" (first 6 hex mod 10000 = ${no})`);
await shot(page, '2-result');

// ================================================================== 3. the card
const cardBtn = page.locator('#demo-result .dr-acts [data-dw="card"]');
check(await cardBtn.innerText() === (JA ? '結果カード' : 'Result card'), `the result screen has "${await cardBtn.innerText()}"`);
await cardBtn.click();
await page.locator('#dw-share').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
const shown = await page.locator('#dw-share [data-dw-text]').innerText();
const card = await page.evaluate(() => globalThis.__wyllsWarResult.card());
// (Pot PR 6: the record, the pot row, its shares and the real-table line sit between the pacts and the ally — pot-pr6-check
//  checks them; this check reads PR 6's own seven lines around them. A record over 60 characters is two card lines — sharecard.mjs
//  repLines: "Alliance record: kept 1, broke 0" and "0 matches → 100% · 1 match" — so its second line is one of them too)
const POT_LINE = /^(My record: |私の履行：|Alliance record: |同盟の履行：|(\d+%( · |・))?\d+( match(es)?|戦) → |Prize from Wylls: \d|Wyllsが出す賞金：\d|PRIZE \d|Ally share |同盟の取り分 )/;
const lines = card.text.split('\n').filter(x => !POT_LINE.test(x) && !REAL_LINES.includes(x));
check(shown === card.text, 'the card\'s text is shown as it will be copied');
const allyLine = lines.length === 7;   // (the handoff's seven lines with an ally; six without: "No ally — I stood alone.")
check((allyLine || lines[3] === (JA ? '同盟相手なし — ひとりで戦った。' : 'No ally — I stood alone.')) && lines[0] === (JA ? `Wylls — 戦争 #${no} · ` : `Wylls — War #${no} · `) + `${Math.floor(we[0].props.secs / 60)}:${String(we[0].props.secs % 60).padStart(2, '0')}`, `line 1: ${lines[0]}`);
check(JA ? /を率いた · \d+位/.test(lines[1]) : /^I ruled .+ · \d+(st|nd|rd|th)/.test(lines[1]), `line 2: ${lines[1]}`);
const st = log.reduce((o, x) => { if ((x.kind === 'pact' || x.kind === 'truce') && (x.a === ME || x.b === ME)) o.p++; if (x.kind === 'betray' && x.a === ME) o.b++; return o; }, { p: 0, b: 0 });
check(lines[2] === (JA ? `協定 ${st.p} · 守った ${st.p - st.b} · 裏切った ${st.b}` : `Pacts ${st.p} · kept ${st.p - st.b} · betrayed ${st.b}`), `line 3: ${lines[2]}`);
const L = lines.length;
check(lines[L - 2] === (JA ? `君主の見破り：${scoreAttr}` : `Read the rulers: ${scoreAttr}`), `line ${L - 1}: ${lines[L - 2]}`);
if (allyLine) check(JA ? /^同盟相手 .+ — /.test(lines[3]) && /の正体は.+でした。$/.test(lines[4]) : /^My ally .+ — I (guessed: .+|made no guess)$/.test(lines[3]) && / was The \w+\.$/.test(lines[4]), `ally lines: ${lines[3]} / ${lines[4]}`);
const link = `${srv.url.replace(/frontier\/?$/, '')}?war=1&seed=${mm.seed}`;
check(lines[L - 1] === (JA ? `同じ戦争に挑む → ${card.link}` : `Play the same war → ${card.link}`) && new URL(card.link).search === `?war=1&seed=${mm.seed}`, `line ${L}: ${lines[L - 1]}`);
check(!/\p{Extended_Pictographic}/u.test(card.text) && !/[\t<>]/.test(card.text) && lines.every(l => l === l.trim()), 'plain text: no emoji, no tab, no markup, no edge spaces');
{ const { text: rtext, pot: rpot } = await potSplit(page, ['#demo-result']);
  check(!CRYPTO.test(potFree(card.text)) && !CRYPTO.test(rtext), 'no crypto words on the card or the result screen (but "Demo USDC" and the real-table line)');
  check(potOk(rpot), `the result screen's pot says "Demo USDC" and no other crypto word (${rpot})`); }
await page.locator('#dw-share [data-dw="copy"]').click();
await sleep(500);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(clip === card.text, `copied: the clipboard holds the card exactly (${clip.length} chars)`);
await shot(page, '3-card');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }).catch(() => null), page.locator('#dw-share [data-dw="png"]').click()]);
let png = null;
if (dl) { const p = await dl.path(); png = p ? readFileSync(p) : null; }
const pngOk = png && png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630;
check(!!pngOk && dl.suggestedFilename() === `wylls-war-${no}.png`, `the picture saved: ${dl?.suggestedFilename()} ${png ? `${png.readUInt32BE(16)}×${png.readUInt32BE(20)} PNG, ${png.length} B` : '(none)'}`);
if (png && opt.shots) (await import('node:fs')).writeFileSync(`${opt.shots}/${tag}-card.png`, png);
await page.locator('#dw-share [data-dw="link"]').click();
await sleep(400);
check(await page.evaluate(() => navigator.clipboard.readText()) === card.link, `the challenge link copied: ${card.link}`);
const sh = of(A.tracked, 'share').map(x => x.props.kind);
check(sh.join() === 'copy,png,link' && of(A.tracked, 'share').every(attrsOk), `share events: ${sh.join(', ')}`);
await page.locator('#dw-share').scrollIntoViewIfNeeded().catch(() => {});
await shot(page, '4-card-picture');
const personas1 = await a.live(w => [0, 1, 2, 3, 4, 5].map(n => w.persona(n)));
// reload: the same number
await page.reload();
await page.locator('#demo-result.dr-war .dw-warno[data-dw-warno]').waitFor({ state: 'visible', timeout: 40_000 }).catch(() => {});
check(await page.locator('#demo-result .dw-warno').innerText().catch(() => '') === noText && of(A.tracked, 'war_end').length === 1, `reloaded: the same "${noText}", no second war_end`);

// ================================================================== 4. the challenge link in a fresh browser: the same war
const C = await open(null), c = tools(C.page);
await C.page.goto(`${card.link.replace(/&lang=\w+/, '')}&lang=${opt.lang}&debug=track`);
await C.page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
const mc = await c.mode();
check(mc.war && mc.seed === mm.seed && mc.seedFrom === 'seed' && mc.challenge === true && mc.world === mm.world, `the link opens the same war (seed ${mc.seed} from ?seed=, the same world id; the entry page forwarded ${new URL(C.page.url()).search})`);
check(await c.join(ME), 'joined the challenge');
await sleep(1500);
const cs = of(C.tracked, 'war_start');
check(cs.length === 1 && cs[0].props.challenge === true && cs[0].props.seed === mm.seed && cs[0].props.nth === 1, `war_start ${JSON.stringify(cs[0]?.props)}`);
const gc = await c.skipUntil(x => !!x.result, 110);
const personas2 = await c.live(w => [0, 1, 2, 3, 4, 5].map(n => w.persona(n)));
check(!!gc.result && JSON.stringify(personas2) === JSON.stringify(personas1), `the same war: the same rulers dealt (${personas2.map(x => x ?? 'you').join(', ')})`);
await C.context.close();

// ================================================================== 5. Same war again (a rematch, the same seed)
await page.locator('#demo-result [data-war-same]').click();
await page.waitForLoadState('load').catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
check(new URL(page.url()).searchParams.get('seed') === String(mm.seed), `Same war again: the page starts over under ${new URL(page.url()).search}`);
const rm = of(A.tracked, 'rematch');
check(rm.length === 1 && attrsOk(rm[0]) && rm[0].props.same_seed === true, `rematch ${JSON.stringify(rm[0]?.props)}`);
check(await a.join(ME), 'joined the rematch');
await sleep(1500);
s = of(A.tracked, 'war_start');
check(s.length === 2 && s[1].props.challenge === false && s[1].props.nth === 2 && s[1].props.seed === mm.seed, `the rematch's war_start ${JSON.stringify(s[1]?.props)} (no challenge, the visit's 2nd)`);

// ================================================================== 6. the classic demo, the alias, the saved seed
const K = await open(`?classic=1&lang=${opt.lang}`), k = tools(K.page);
await K.page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
await sleep(1500);
{ const e = await entrance(K.page);
  check(e.war === null && e.chip === null && (JA ? /人かAIかは、地図を見てもわかりません/.test(e.note) && /1 ゲームは約 15〜25 分です。/.test(e.note) : /ruled by people or by AI, the map will not tell you/.test(e.note) && /A game takes about 15–25 minutes\./.test(e.note)), `?classic=1 keeps its entrance note, no chip (ui-trim-1217): ${e.note.slice(0, 80)}…`);
  await shot(K.page, '0-entrance-classic'); }
const mk = await k.mode(), gk = await k.goal();
check(mk.war === false && mk.mode === 'classic' && !/:war/.test(mk.world) && !gk.war, `?classic=1: the old demo (war ${mk.war}, no war record, its own save ${mk.world.replace(/^[0-9a-f]{16}/, '<id>')})`);
check(!K.requests.some(u => /demo-pacts\.js/.test(u)) && !(await K.page.evaluate(() => !!globalThis.__wyllsWarResult)), 'no war chunk fetched in the classic demo');
await K.page.goto(`${srv.url}?war=1&war-seed=12&lang=${opt.lang}`);
await K.page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
const ma = await k.mode();
check(ma.war && ma.seed === 12 && ma.seedFrom === 'war-seed' && /:war:s12$/.test(ma.world), `?war-seed=12 (PR 4's switch) still works as the alias of ?seed= (${ma.seedFrom})`);
check(await k.join(ME), 'joined war 12 (its save is written)');
await k.skip(2);
await K.page.goto(`${srv.url}?lang=${opt.lang}`);
await K.page.locator('#demo-goal').waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
const mb = await k.mode();
check(mb.war && mb.seed === 12 && mb.seedFrom === 'save' && (await K.page.evaluate(() => globalThis.__wyllsDemo.save().restore)) === 'resume', `the bare address resumes the saved war's seed (${mb.seed} from ${mb.seedFrom})`);
await K.context.close();

check(await a.muteOk(), 'still muted');
check(offsite.length === 0, `no request left the static host (${offsite.length}${offsite.length ? `: ${offsite[0]}` : ''})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
void link;
await A.context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
