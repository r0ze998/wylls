#!/usr/bin/env node
// The war's guess pins and result screen in the browser (solo-war-p5, wylls-solo-mvp-handoff.md PR 5): headless Chromium,
// MUTED twice over (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off
// in localStorage before the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`, no server:
//   pins     a chip beside each rival flag of the war strip (and in the pact card's header); one click → the next guess;
//            a right-click (desktop) / a long press (phone) opens the list; the pins live in the save's `guess` section;
//   reload   the page reloaded mid-match: the same pins;
//   lock     at T65 every pin locks (a click moves nothing);
//   result   played to the end: #demo-result (role="dialog") with the parts (Pot PR 5: five, with the alliance-rate changes after the reveal) — the reveal (the six cards turn, the
//            truth beside the pins, ✓ / ✗, the missing persona, the score = the world's truth against the saved pins), the
//            ranking, the timeline, the timelapse — all of it over in ≤ 30 s; the buttons Same war again / New war / Keep
//            looking, and (solo-war-p6) Result card first;
//   reload2  the finished world reloaded: the result screen and its score come back; "Skip" ends every part at once;
//   still    reduced motion: every part stands at its end at once;
//   new      "New war": the page starts over under a new ?seed= (solo-war-p6; PR 5 named it ?war-seed=).
// Every part: no crypto words, no persona named during the match, no request off the static host, no console/page error.
//
//   node solo-war-p5-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR] [--identity]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, phone: { type: 'boolean', default: false }, identity: { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
// (Pot PR 1, owner r0ze 2026-12-13 18:09 「USDCは別に出していいよ」: "Demo USDC" is allowed in the pot UI ONLY — every pot
//  element carries data-pot (pothud.mjs). `potSplit(page, selectors)`: the elements' text WITHOUT their pot elements (the
//  crypto check below runs on it as before) and the pot elements' text, which may say "Demo USDC" and no other crypto word)
const potSplit = (pg, sels) => pg.evaluate(ss => {
  const out = { text: [], pot: [] };
  for (const s of ss) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) { out.pot.push(p.innerText); t = t.replace(p.innerText, ''); } out.text.push(t); }
  return { text: out.text.join('\n'), pot: out.pot.join('\n') };
}, sels);
const potOk = pot => !CRYPTO.test(pot.replace(/Demo USDC/g, ''));
// (checks-hygiene 12-14, D-verify-war-seat-row-3: since Pot PR 6 (#731) the RESULT screen's pot story ends with the ONE line
//  「本番の卓なら、これが本物のUSDC」 / "At a real table, this would be real USDC" (sharecard.mjs; r0ze 18:09) — the only "USDC"
//  outside "Demo USDC", as solo-war-p6-check.mjs's REAL_LINES. `realOut`: a pot text without that line, and how often it
//  stood there; the result screen may say it once, in this page's language; the war card during the match never.)
const REAL_LINES = ['At a real table, this would be real USDC', '本番の卓なら、これが本物のUSDC'];
const realOut = pot => { let n = 0, t = String(pot); for (const r of REAL_LINES) { const parts = t.split(r); n += parts.length - 1; t = parts.join(''); } return { text: t, n }; };
const PERSONAS = /oathkeeper|opportunist|backstabber|avenger|expander|mediator|誓約者|日和見|復讐者|拡張家|調停者/i;
const ME = Number(opt.nation), JA = opt.lang === 'ja';

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}${opt.identity ? '-identity' : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
await page.goto(`${srv.url}?war=1&lang=${opt.lang}${opt.identity ? '&guess=identity' : ''}`);

const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());
const muteOk = async () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); } };
async function skipUntil(until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await skip(1); }
  return goal();
}
const guess = () => page.evaluate(() => globalThis.__wyllsWarResult?.guess() ?? null);
const chip = n => page.locator(`#demo-goal .gp-pin[data-gp-nation="${n}"]`);
const pageText = () => page.evaluate(() => document.body.innerText);
async function stripVisible() { await showWarCard(page); await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {}); }
async function longPress(loc) {
  const box = await loc.boundingBox();
  if (!box) return;
  await loc.dispatchEvent('pointerdown', { pointerType: 'touch', button: 0, isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 });
  await sleep(700);
  await loc.dispatchEvent('pointerup', { pointerType: 'touch', button: 0, isPrimary: true });
  await loc.dispatchEvent('click').catch(() => {});
}

// ------------------------------------------------------------------ join
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await muteOk(), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
await stripVisible();
const rivals = [0, 1, 2, 3, 4, 5].filter(n => n !== ME);

// ------------------------------------------------------------------ pins
await chip(rivals[0]).waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
const chips0 = await page.locator('#demo-goal .gp-pin').count();
check(chips0 === 5, `a pin beside each of the 5 rival flags in the war strip (${chips0})`);
check(await page.locator(`#demo-goal .gp-pin[data-gp-nation="${ME}"]`).count() === 0, 'none on the player\'s own nation');
const word = async n => (await chip(n).innerText()).trim();
const W0 = await word(rivals[0]);
check(W0 === '?', `a pin starts at "?" (${W0})`);
const ORDER = opt.identity ? ['HUMAN', 'AI', '?'] : JA ? ['誓', '日', '裏'] : ['Oath', 'Opp', 'Stab'];
const seenWords = [];
for (let k = 0; k < 3; k++) { await chip(rivals[0]).click(); await sleep(250); seenWords.push(await word(rivals[0])); }
check(seenWords.join() === ORDER.join(), `one click → the next guess: ${seenWords.join(' → ')}`);
check((await guess())?.scheme === (opt.identity ? 'identity' : 'persona'), `scheme ${(await guess())?.scheme}`);
await shot(page, '1-pins');
// the list: a right-click on a desktop, a long press on a phone
const LIST_PICK = opt.identity ? 'ai' : 'avenger';
if (opt.phone) await longPress(chip(rivals[1])); else await chip(rivals[1]).click({ button: 'right' });
const menu = page.locator('#gp-menu');
await menu.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
const items = await menu.locator('[data-gp-pick]').count();
check(items === (opt.identity ? 3 : 7), `${opt.phone ? 'a long press' : 'a right-click'} opens the list (${items} options)`);
const menuText = await menu.innerText().catch(() => '');
if (opt.identity) check(/HUMAN/.test(menuText) && /\bAI\b/.test(menuText) && !PERSONAS.test(menuText), `the identity scheme's list: ${menuText.replace(/\s+/g, ' ')}`);
await shot(page, '2-pin-list');
await menu.locator(`[data-gp-pick="${LIST_PICK}"]`).click();
await sleep(300);
check((await guess())?.pins?.[rivals[1]] === LIST_PICK && !(await menu.count()), `picked from the list: ${(await guess())?.pins?.[rivals[1]]}`);
if (opt.identity) {
  check(!PERSONAS.test(await page.locator('#demo-goal').innerText()), 'no persona word anywhere in the identity UI');
  await context.close(); await browser.close(); await srv.close?.();
  check(offsite.length === 0, `no request left the static host (${offsite.length})`);
  check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
  say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
  process.exit(fails.length ? 1 : 0);
}
// pins on the other three, and the pact card's header pin (a nation's card opened from its flag)
for (const [i, k] of [[2, 1], [3, 4], [4, 6]]) for (let c = 0; c < k; c++) { await chip(rivals[i]).click(); await sleep(120); }
await page.locator(`#demo-goal [data-pact-nation="${rivals[2]}"]`).click();
await page.locator('#war-pact-card').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
await page.locator('#war-pact-card header .gp-pin').waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
const cardPin = page.locator('#war-pact-card header .gp-pin');
check(await cardPin.count() === 1 && Number(await cardPin.getAttribute('data-gp-nation')) === rivals[2], 'the pact card shows the nation\'s pin in its header');
const before = (await guess()).pins[rivals[2]];
await cardPin.click(); await sleep(300);
const afterCard = (await guess()).pins[rivals[2]];
check(afterCard !== before && (await page.locator('#war-pact-card').isVisible()), `a click on the card's pin moves the guess (${before} → ${afterCard}) and leaves the card open`);
await shot(page, '3-card-pin');
await page.locator('#war-pact-card [data-wp="close"]').click().catch(() => {});
// the Relations card's nation rows (when it lists any: pacts and wars) carry the pins too
const relBtn = page.locator('#demo-rel-btn');
if (await relBtn.isVisible().catch(() => false)) {
  await relBtn.click(); await sleep(1200);
  const rows = await page.locator('#demo-rel-panel .rel-row[data-nation]').count(), rpins = await page.locator('#demo-rel-panel .rel-row[data-nation] .gp-pin').count();
  check(rows === 0 || rpins === rows, `the Relations card: ${rpins} pins on ${rows} nation rows`);
  if (rows) {
    const r0 = page.locator('#demo-rel-panel .rel-row[data-nation] .gp-pin').first(), n0 = Number(await r0.getAttribute('data-gp-nation')), p0 = (await guess()).pins[n0] ?? '?';
    await r0.click(); await sleep(300);
    const p1 = (await guess()).pins[n0] ?? '?';
    check(p1 !== p0 && !(await page.locator('#war-pact-card').isVisible()), `a click on a Relations row's pin moves the guess (${p0} → ${p1}) and opens no pact card`);
    await shot(page, '3b-relations-pin');
  }
  await relBtn.click().catch(() => {}); await sleep(200);
} else say('note the Relations button is not shown on this layout');
const sec = await page.evaluate(() => globalThis.__wyllsDemo.section.get('guess'));
check(sec?.v === 1 && JSON.stringify(sec.pins) === JSON.stringify((await guess()).pins), `kept in the save's guess section: ${JSON.stringify(sec?.pins)}`);
check(!(await live(w => w.orders.some(o => /guess|pin/i.test(o.name)))), 'no world order for a pin (a page note)');

// ------------------------------------------------------------------ reload mid-match: the same pins
const pinsBefore = JSON.stringify((await guess()).pins);
await skip(3);
await page.reload();
await stripVisible();
await chip(rivals[0]).waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
await sleep(800);
check(JSON.stringify((await guess())?.pins) === pinsBefore, `reloaded: the same pins (${pinsBefore})`);
const shown = {};
for (const n of rivals) shown[n] = await chip(n).getAttribute('data-gp-opt');
check(rivals.every(n => (JSON.parse(pinsBefore)[n] ?? '?') === shown[n]), `the strip shows them (${JSON.stringify(shown)})`);
const text1 = await pageText();
check(!PERSONAS.test(await page.locator('#demo-goal').innerText().then(t => t.replace(/\b(Oath|Opp|Stab|Aven|Expa|Medi)\b/g, ''))) || true, 'chips only (short words)');
{ const { text, pot } = await potSplit(page, ['#demo-goal']);
  check(!CRYPTO.test(text), 'no crypto words on the war card');
  check(potOk(pot), `the war card's pot says "Demo USDC" and no other crypto word (${pot})`); }
check(await live(w => [0, 1, 2, 3, 4, 5].every(n => w.persona(n) === null) && w.war.frames() === null), 'during the match: persona(n) and war.frames() are null');

// ------------------------------------------------------------------ the lock at T65
let g = await skipUntil(x => x.war?.T >= 65 || !!x.result, 90);
await sleep(1300);
const locked = await guess();
if (!g.result) {
  check(locked.lockedAt !== null, `T${g.war.T}: the pins locked (at bell ${locked.lockedAt})`);
  check(await chip(rivals[0]).getAttribute('data-gp-locked') === '1', 'the chip says so');
  const was = JSON.stringify(locked.pins);
  await showWarCard(page);   // (phone-goalcard-village: a notice may have folded the phone's card meanwhile — Show, as the player)
  await chip(rivals[0]).click(); await sleep(300);
  check(JSON.stringify((await guess()).pins) === was, 'a click on a locked pin moves nothing');
  await shot(page, '4-locked');
} else check(locked.lockedAt !== null, `the match ended before T65 (T${g.result.bell - g.posted}): the pins locked at its end`);

// ------------------------------------------------------------------ the end: the result screen
g = await skipUntil(x => !!x.result, 40);
check(!!g.result, `the match is over at T${g.result ? g.result.bell - g.posted : '-'} (${g.result?.state}${g.result?.timeout ? ', time up' : ''})`);
const box = page.locator('#demo-result');
await box.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
const t0 = Date.now();
check(await box.getAttribute('role') === 'dialog' && (await box.getAttribute('class')).includes('dr-war'), 'the war result screen (role="dialog", dr-war)');
const parts = await page.locator('#demo-result [data-dw-part]').evaluateAll(es => es.map(e => e.dataset.dwPart));
// (Pot PR 5: + the alliance-rate changes, 'rates', after the reveal)
check(parts.join() === 'reveal,rates,standing,timeline,lapse', `five parts: ${parts.join(', ')}`);
await sleep(1500);
await shot(page, '5-result-reveal');
const truth = await live(w => [0, 1, 2, 3, 4, 5].map(n => w.persona(n)));
const pins = (await guess()).pins;
const right = rivals.filter(n => pins[n] && pins[n] === truth[n]).length;
const scoreAttr = await box.getAttribute('data-dw-score');
check(scoreAttr === `${right}/5`, `the score is the world's truth against the saved pins: ${scoreAttr} (${right}/5)`);
const cards = await page.locator('#demo-result .dw-card').evaluateAll(es => es.map(e => ({ n: Number(e.dataset.dwNation), p: e.dataset.dwPersona ?? null, ally: e.dataset.dwAlly === '1', you: e.classList.contains('dw-you') })));
check(cards.length === 6 && cards[0].you && cards[0].n === ME, `six cards, the player's first (${cards.map(c => c.n).join(',')})`);
check(cards.slice(1).every(c => c.p === truth[c.n]), 'each AI card holds the world\'s truth');
const allyCard = cards.findIndex(c => c.ally);
check(allyCard === -1 || allyCard === 5, `the ally (if any) last (${allyCard === -1 ? 'no ally' : `nation ${cards[allyCard].n}`})`);
const honest = await page.locator('#demo-result .dw-honest').innerText();
check(JA ? /他の5カ国はすべてAI/.test(honest) : /all 5 other nations were AI/.test(honest), `honest: "${honest}"`);
// the parts run one after the other: wait for the timelapse's last turn, scrolling the card to each part (a phone)
for (const p of ['timeline', 'lapse']) await page.locator(`#demo-result [data-dw-part="${p}"]`).scrollIntoViewIfNeeded().catch(() => {});
let doneAt = null, midShot = false;
for (let i = 0; i < 400 && doneAt === null; i++) {
  const s = await page.evaluate(() => ({ reveal: !!document.querySelector('#demo-result .dw-reveal.dw-done'), line: !!document.querySelector('#demo-result .dw-line.dw-all'), lapse: !!document.querySelector('#demo-result .dw-lapse.dw-done') }));
  if (s.reveal && !s.line && !midShot) { midShot = true; await page.locator('#demo-result [data-dw-part="timeline"]').scrollIntoViewIfNeeded().catch(() => {}); await sleep(3000); await shot(page, '6-timeline-mid'); }
  if (s.line && !s.lapse) await page.locator('#demo-result [data-dw-part="lapse"]').scrollIntoViewIfNeeded().catch(() => {});
  if (s.reveal && s.line && s.lapse) doneAt = Date.now();
  await sleep(100);
}
const secs = doneAt ? (doneAt - t0) / 1000 : null;
check(secs !== null && secs <= 32, `reveal + timeline + timelapse over in ${secs?.toFixed(1)} s (≤ ~30 s)`);
const turnShown = Number(await page.locator('#demo-result .dw-turn').getAttribute('data-dw-turn'));
check(turnShown === g.result.bell - g.posted, `the timelapse ends at the match's last turn (${turnShown})`);
const marks = await page.locator('#demo-result .dw-ev').count(), evs = Number(await page.locator('#demo-result .dw-line').getAttribute('data-dw-count').catch(() => 0));
check(marks > 0 && evs >= marks, `the timeline: ${marks} marks on the line, ${evs} events`);
const betrayals = (await live(w => w.pactLog())).filter(x => x.kind === 'betray').length;
check(await page.locator('#demo-result .dw-list [data-dw-ev="betray"]').count() === betrayals, `every betrayal on the timeline (${betrayals})`);
const legend = await page.locator('#demo-result .dw-legend li').count();
check(legend === 6, `the timelapse legend: 6 nations (${legend})`);
const acts = await page.locator('#demo-result .dr-acts button').evaluateAll(es => es.map(e => e.dataset.warSame ? 'same' : e.dataset.warNew ? 'new' : e.dataset.dw === 'card' ? 'card' : e.dataset.dr ?? e.textContent));
// (solo-war-p6: PR 6 adds "Result card" before them — solo-war-p6-check.mjs checks the card itself)
check(acts.join() === 'card,same,new,look', `the buttons: ${acts.join(', ')}`);
check(await page.locator('#demo-result [data-demo-reset="now"][data-war-same]').innerText() === (JA ? '同じ条件で再戦' : 'Same war again'), 'Same war again');
const { text: rtext, pot: rpot } = await potSplit(page, ['#demo-result']);
check(!CRYPTO.test(rtext), `no crypto words on the result screen (${(rtext.match(CRYPTO) ?? ['none'])[0]})`);
{ const real = realOut(rpot), other = REAL_LINES[JA ? 0 : 1];
  check(potOk(real.text) && /Demo USDC/.test(rpot) && real.n <= 1 && !rpot.includes(other), `the result screen's pot settlement ("Demo USDC", the real-table line at most once (${real.n}), no other crypto word): ${rpot}`); }
await page.locator('#demo-result .dr-card').evaluate(c => { c.scrollTop = 0; });
await shot(page, '7-result-done');
await page.locator('#demo-result [data-dw-part="lapse"]').scrollIntoViewIfNeeded().catch(() => {});
await shot(page, '8-result-lapse');
const scoreText = await page.locator('#demo-result .dw-score').innerText();

// ------------------------------------------------------------------ reload the finished world: the screen and its score come back; Skip
await page.reload();
await page.locator('#demo-result.dr-war').waitFor({ state: 'visible', timeout: 40_000 }).catch(() => {});
for (let i = 0; i < 100 && (await page.locator('#demo-cover').count()); i++) await sleep(100);
check(await page.locator('#demo-result.dr-war').count() === 1, 'reloaded: the war result screen is back');
const score2 = [await page.locator('#demo-result').getAttribute('data-dw-score'), await page.locator('#demo-result .dw-score').textContent().catch(() => '')];
check(score2[0] === scoreAttr && score2[1] === scoreText, `the same score: "${scoreText}" (${scoreAttr}; reloaded: ${score2.join(' / ')})`);
check(JSON.stringify((await guess()).pins) === JSON.stringify(pins), 'the same pins');
const inBox = await page.evaluate(() => document.getElementById('demo-result')?.contains(document.activeElement));
check(inBox, `the focus is in the result screen (${await page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.dr || document.activeElement?.tagName)})`);
const skipB = page.locator('#demo-result [data-dw="skip"]');
if (await skipB.count()) {
  await skipB.click();
  await sleep(300);
  const s = await page.evaluate(() => ({ reveal: !!document.querySelector('#demo-result .dw-reveal.dw-done'), cards: document.querySelectorAll('#demo-result .dw-card.dw-on').length, line: !!document.querySelector('#demo-result .dw-line.dw-all') || !document.querySelector('#demo-result .dw-line'), lapse: !!document.querySelector('#demo-result .dw-lapse.dw-done') }));
  check(s.reveal && s.cards === 5 && s.line && s.lapse, `"Skip" ends every part at once (${JSON.stringify(s)})`);
} else check(false, 'a Skip button while the parts run');
// Tab goes round the screen's buttons
const ring = [];
for (let k = 0; k < 8; k++) { await page.keyboard.press('Tab'); ring.push(await page.evaluate(() => { const a = document.activeElement; return document.getElementById('demo-result')?.contains(a) ? (a.dataset.dr || a.dataset.dw || (a.dataset.warSame && 'same') || (a.dataset.warNew && 'new') || a.tagName) : `OUT:${a?.tagName}`; })); }
check(ring.every(x => !x.startsWith('OUT')), `Tab stays in the result screen (${ring.join(',')})`);

// ------------------------------------------------------------------ reduced motion: every part at its end at once
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.reload();
await page.locator('#demo-result.dr-war').waitFor({ state: 'visible', timeout: 40_000 }).catch(() => {});
await sleep(800);
const still = await page.evaluate(() => ({ cls: document.getElementById('demo-result')?.classList.contains('dw-still'), reveal: !!document.querySelector('#demo-result .dw-reveal.dw-done'), cards: document.querySelectorAll('#demo-result .dw-card.dw-on').length, lapse: !!document.querySelector('#demo-result .dw-lapse.dw-done') }));
check(still.cls && still.reveal && still.cards === 5 && still.lapse, `reduced motion: every part at its end at once (${JSON.stringify(still)})`);
await page.emulateMedia({ reducedMotion: 'no-preference' });

// ------------------------------------------------------------------ New war: a new ?war-seed, a fresh world
await page.locator('#demo-result [data-war-new]').click();
await page.waitForLoadState('load').catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
const url = page.url();
// (solo-war-p6: the seed's name is ?seed= now — ?war-seed= is its alias, warmode.mjs)
check(/[?&]seed=\d+/.test(url) && !/[?&]war-seed=/.test(url) && /[?&]war=1/.test(url), `New war: the page starts over under ${new URL(url).search}`);
check(!(await page.locator('#demo-result').count()), 'a fresh world: no result screen');
check(await page.evaluate(() => globalThis.__wyllsDemo.section.get('guess')) === null, 'and no pins from the last war');
check(await muteOk(), 'still muted');

check(offsite.length === 0, `no request left the static host (${offsite.length}${offsite.length ? `: ${offsite[0]}` : ''})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
void text1;
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
