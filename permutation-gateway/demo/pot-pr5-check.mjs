// Pot PR 5 (owner r0ze 2026-12-13 18:09 JST + Q-2 (a) 18:29; spec ch.3 「仮面の札」, ch.6 Pot PR 5): the MASKED RULERS during the
// war and the MASK-OFF at its end, on the BUILT page — headless Chromium, MUTED twice over (the browser's --mute-audio via
// scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before the page loads).
//   1. masked seats: each of the 5 rival flags carries the ivory half-mask and a mini card with ONLY its rate and matches
//      (= warmask.mjs seatRep of the world's own record); none on the player's own; the pact card's masked seat card;
//   2. the persona is never readable during the match: not in the DOM (text and every attribute; the player's own guess pins
//      and their list are the player's notes, left out), not in the page's storage (the save's guess section left out), not
//      in the world's goal record, pact record or pact log, persona(n) null;
//   3. the rate moves: after an AI nation's betrayal its shown rate = maskedRep (past + this match's ended alliances) < its past;
//   4. the Mask-Off: the cards start masked (rate + matches), the pinned nations turn first, the ally last; then the rate
//      changes (履行率の変化: = demopersona.mjs repHistory of the record and the full log), the pot's story on the timeline
//      (shares, betrayals with the betrayer's rate, the pot taken), the flow (Pot PR 4);
//   5. reload at the result: the same Mask-Off (order, rates) comes back;
//   6. no crypto word outside data-pot; nothing left the static host; no console error.
//   node pot-pr5-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--seed N] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { seatRep } from './src/warmask.mjs';
import { repHistory, PERSONA_IDS, PERSONA_NAMES } from '../screens/demopersona.mjs';
import { allyOf } from './src/guesspin.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  seed: { type: 'string', default: '' }, shots: { type: 'string' }, phone: { type: 'boolean', default: false },
} });
const JA = opt.lang === 'ja', ME = Number(opt.nation);
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|connect|sign[- ]?up|gas)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
const WORDS = [...PERSONA_IDS, ...Object.values(PERSONA_NAMES.en), ...Object.values(PERSONA_NAMES.ja)];
/** Persona ids / names in `s` ("裏切り者の印", the traitor's mark, is not a persona's name). */
const personaIn = s => { const t = String(s).replaceAll('裏切り者の印', ''); return WORDS.filter(w => (/^[a-z]+$/.test(w) ? new RegExp(`\\b${w}\\b`, 'i').test(t) : t.includes(w))); };

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${opt.width}x${opt.height}`;
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block',
  ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
await page.goto(`${srv.url}?war=1${opt.seed ? `&seed=${opt.seed}` : ''}&lang=${opt.lang}`);
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const elShot = async (sel, name) => { if (opt.shots) await page.locator(sel).first().screenshot({ path: `${opt.shots}/${tag}-${name}.png` }).catch(e => say(`note no shot ${name}: ${e.message.split('\n')[0]}`)); };
const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());
async function skipUntil(until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); }
  return goal();
}
const rivals = [0, 1, 2, 3, 4, 5].filter(n => n !== ME);
/** The strip's masked seats as the page shows them. */
const seats = () => page.evaluate(() => [...document.querySelectorAll('#demo-goal .wp-seat')].map(s => {
  const f = s.querySelector('.wp-flag'), m = s.querySelector('.wm-mini');
  return { n: Number(f?.dataset.pactNation), mask: !!f?.querySelector('.wp-mask svg.wm-mask'), seat: Number(m?.dataset.wmSeat), rate: m?.dataset.wmRate === undefined ? null : Number(m.dataset.wmRate), matches: Number(m?.dataset.wmMatches), text: m?.innerText.replace(/\s+/g, ' ').trim() };
}));
/** Poll until the strip's seats agree with seatRep of the world's record now (≤ 6 s). */
async function seatsAgree(what) {
  let got = [], want = [];
  for (let i = 0; i < 30; i++) {
    const g = await goal();
    want = rivals.map(n => { const r = seatRep(g, n); return { n, rate: r.matches > 0 ? r.rate : null, matches: r.matches }; });
    got = await seats();
    if (JSON.stringify(got.map(x => ({ n: x.n, rate: x.rate, matches: x.matches }))) === JSON.stringify(want)) break;
    await sleep(200);
  }
  return check(JSON.stringify(got.map(x => ({ n: x.n, rate: x.rate, matches: x.matches }))) === JSON.stringify(want), `${what}: the strip's masked seats = seatRep of the record (${got.map(x => `${x.n}:${x.text}`).join(' | ')})`);
}
/** Everything the page can read now, scanned for a persona (2). */
async function leakScan(what) {
  const hits = await page.evaluate(async () => {
    const out = {};
    const root = document.documentElement.cloneNode(true);
    for (const el of root.querySelectorAll('.gp-pin,#gp-menu,script,style')) el.remove();   // (the player's own pins and their list: notes)
    out.dom = root.outerHTML;
    const strip = v => { try { const o = JSON.parse(v); const walk = x => { if (x && typeof x === 'object') { for (const k of Object.keys(x)) { if (k === 'guess') delete x[k]; else walk(x[k]); } } }; walk(o); return JSON.stringify(o); } catch { return v; } };
    out.storage = Object.keys(localStorage).map(k => `${k}=${strip(localStorage.getItem(k))}`).join('\n');
    const w = await globalThis.__wyllsDemo.world();
    out.goal = JSON.stringify(w.goal()); out.pact = JSON.stringify(w.pact()); out.log = JSON.stringify(w.pactLog());
    out.persona = JSON.stringify([0, 1, 2, 3, 4, 5].map(n => w.persona(n)));
    out.models = JSON.stringify([0, 1, 2, 3, 4, 5].map(n => globalThis.__wyllsPact?.model?.(n) ?? null));
    out.title = document.title;
    return out;
  });
  const found = Object.entries(hits).filter(([k]) => k !== 'persona').map(([k, v]) => [k, personaIn(v)]).filter(([, v]) => v.length);
  check(found.length === 0 && hits.persona === JSON.stringify([null, null, null, null, null, null]), `${what}: no persona readable — DOM text + attributes, storage, goal / pact record, pact log, persona(n) null${found.length ? ` — ${found.map(([k, v]) => `${k}: ${v.join(',')}`).join(' | ')}` : ''}`);
}
const surface = () => page.evaluate(() => {
  let text = '';
  for (const s of ['#demo-goal', '#war-pact-card', '#demo-result']) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) t = t.replace(p.innerText, ''); text += `${t}\n`; }
  return text;
});
async function scan(what) { const t = await surface(), hit = t.match(CRYPTO); check(!hit, `${what}: no crypto word outside the pot (${hit ? hit[0] : 'none'})`); }

// ------------------------------------------------------------------ join
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false && JSON.parse(localStorage.getItem('wylls-bell:v1') ?? '{}').on === false), 'the game\'s sound, music and bell are off (and the browser is --mute-audio)');
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
await showWarCard(page);
await page.locator('#demo-goal .wp-seat').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});

// ------------------------------------------------------------------ 1. masked seats
let g = await skipUntil(x => x.pact && x.pact.T >= 3, 10);
for (let i = 0; i < 30 && (await page.locator('#demo-goal .wm-mini').count()) < 5; i++) await sleep(200);
const s0 = await seats();
check(s0.length === 5 && s0.every(x => x.mask) && !s0.some(x => x.n === ME), `the 5 rival flags wear the ivory half-mask (${s0.length} seats, none the player's)`);
check(s0.every(x => x.seat === x.n && (x.rate === null ? x.matches === 0 : Number.isInteger(x.rate)) && x.matches >= 8 && x.matches <= 40), `each mini card: its rate and its matches only (${s0.map(x => x.text).join(' | ')})`);
check(s0.every(x => (JA ? new RegExp(`^${x.rate}% ${x.matches}戦$`) : new RegExp(`^${x.rate}% ${x.matches} matches$`)).test(x.text)), 'the mini card\'s words: "92% · 24 matches" / 「92%・24戦」');
await seatsAgree(`T${g.pact.T}`);
await shot('1-masked-strip');
await elShot('#demo-goal', '1b-masked-strip-card');
await page.locator(`#demo-goal [data-pact-nation="${rivals[1]}"]`).click();
await page.locator('#war-pact-card .wm-card').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
const mc = await page.evaluate(() => { const c = document.querySelector('#war-pact-card .wm-card'); return c ? { seat: Number(c.dataset.wmSeat), rate: c.dataset.wmRate ?? null, matches: c.dataset.wmMatches, text: c.innerText.replace(/\s+/g, ' ').trim(), mask: !!c.querySelector('svg.wm-mask') } : null; });
const r1 = seatRep(await goal(), rivals[1]);
check(!!mc && mc.mask && mc.seat === rivals[1] && Number(mc.rate) === r1.rate && Number(mc.matches) === r1.matches, `the pact card's masked seat card: "${mc?.text}" (= seatRep ${r1.rate}% / ${r1.matches})`);
check(!!mc && mc.text === (JA ? `仮面の支配者 ${r1.rate}% ${r1.matches}戦` : `Masked ruler ${r1.rate}% ${r1.matches} matches`), 'the masked card says only the rate and the matches');
await shot('2-masked-card');
await elShot('#war-pact-card', '2b-masked-card-crop');
await page.locator('#war-pact-card [data-wp="close"]').click().catch(() => {});
await leakScan(`T${g.pact.T}`);
await scan(`T${g.pact.T}`);
// (the Relations card's nation rows carry the masked seat too, when it lists any)
const relBtn = page.locator('#demo-rel-btn');
if (await relBtn.isVisible().catch(() => false)) {
  await page.evaluate(() => document.getElementById('demo-rel-btn')?.click()); await sleep(1500);
  const rows = await page.locator('#demo-rel-panel .rel-row[data-nation]').count(), tags = await page.locator('#demo-rel-panel .rel-row[data-nation] .wm-tag').count();
  check(rows === 0 || tags === rows, `the Relations card: ${tags} masked seats on ${rows} nation rows`);
  if (rows) await elShot('#demo-rel-panel', '2c-relations-masked');
  await page.evaluate(() => document.getElementById('demo-rel-btn')?.click()); await sleep(200);
}

// pins (the player's own notes): two rivals pinned — they turn first at the Mask-Off
const pinned = [rivals[3], rivals[1]];
for (const n of pinned) { await page.locator(`#demo-goal .gp-pin[data-gp-nation="${n}"]`).click().catch(() => {}); await sleep(250); }
const pins = await page.evaluate(() => globalThis.__wyllsWarResult?.guess()?.pins ?? {});
check(pinned.every(n => pins[n] && pins[n] !== '?'), `pinned ${pinned.join(', ')} (${JSON.stringify(pins)})`);

// ------------------------------------------------------------------ 3. the rate moves with an AI betrayal
const aiBetray = x => (x.pact?.log ?? []).some(e => e.kind === 'betray' && e.what === 'ally' && e.a !== ME);
g = await skipUntil(x => !!x.result || aiBetray(x), 80);
if (!g.result && aiBetray(g)) {
  const e = g.pact.log.find(x => x.kind === 'betray' && x.what === 'ally' && x.a !== ME), r = seatRep(g, e.a), past = g.pact.rep[e.a];
  check(r.rate < past.rate && r.matches === past.matches, `T${g.pact.T}: ${e.a} betrayed ${e.b} — its shown rate fell ${past.rate}% → ${r.rate}% (matches stay ${r.matches} until the end)`);
  await seatsAgree(`after the betrayal (T${g.pact.T})`);
  await shot('3-rate-after-betrayal');
  await elShot('#demo-goal', '3b-rate-after-betrayal-card');
  await leakScan(`T${g.pact.T}`);
} else say('note no AI betrayal before the result in this war');

// ------------------------------------------------------------------ 4. the Mask-Off
g = await skipUntil(x => !!x.result, 100);
check(!!g.result, `the war ended (T${g.result ? g.result.bell - g.posted : '?'})`);
await page.locator('#demo-result .dw-card').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
const order = [];
const masked0 = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-card:not(.dw-you)')].map(c => ({ n: Number(c.dataset.dwNation), on: c.classList.contains('dw-on'), mask: !!c.querySelector('.dw-front svg.wm-mask'), rep: c.querySelector('.dw-front .dw-mrep')?.innerText ?? '' })));
check(masked0.length === 5 && masked0.every(c => c.mask && c.rep), `the Mask-Off starts masked: ${masked0.map(c => `${c.n} "${c.rep}"`).join(' | ')}`);
await page.locator('#demo-result .dw-reveal').scrollIntoViewIfNeeded().catch(() => {});
await shot('4a-maskoff-masked');
let mid = false;
for (let i = 0; i < 80; i++) {
  const on = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-card.dw-on:not(.dw-you)')].map(c => Number(c.dataset.dwNation)));
  for (const n of on) if (!order.includes(n)) order.push(n);
  if (!mid && order.length >= 2 && order.length < 5) { mid = true; await shot('4b-maskoff-turning'); await elShot('#demo-result .dw-reveal', '4b2-maskoff-turning-cards'); }
  if (order.length >= 5) break;
  await sleep(200);
}
const log = await live(w => w.pactLog()), ally = allyOf(log, ME);
const pinnedNow = Object.keys(pins).map(Number).filter(n => n !== ally).sort((a, b) => a - b);
check(JSON.stringify(order.slice(0, pinnedNow.length)) === JSON.stringify(pinnedNow), `the pinned nations turn first: order ${order.join(' → ')} (pinned ${pinnedNow.join(', ')}; ally ${ally})`);
if (ally !== null) check(order.at(-1) === ally, `the ally turns last (${ally})`);
await page.locator('#demo-result .dw-reveal.dw-done').waitFor({ state: 'attached', timeout: 15_000 }).catch(() => {});
await sleep(400);
await shot('4c-maskoff-done');
await elShot('#demo-result .dw-reveal', '4d-maskoff-cards');
// the rate changes = repHistory of the world's record and full log
const hist = repHistory(g.pact.rep, log, { posted: g.posted, end: g.result.bell });
const rows = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-rates [data-dw-rates]')].map(li => ({ n: Number(li.dataset.dwRates), from: li.dataset.dwRateFrom, to: li.dataset.dwRateTo, mf: Number(li.dataset.dwMFrom), mt: Number(li.dataset.dwMTo), steps: Number(li.dataset.dwSteps), vis: getComputedStyle(li.querySelector('.dw-rto')).visibility, text: li.innerText.replace(/\s+/g, ' ').trim() })));
const want = hist.map(h => ({ n: h.nation, from: String(h.from.rate ?? ''), to: String(h.to.rate ?? ''), mf: h.from.matches, mt: h.to.matches, steps: h.steps.length }));
check(JSON.stringify(rows.map(({ n, from, to, mf, mt, steps }) => ({ n, from, to, mf, mt, steps }))) === JSON.stringify(want), `履行率の変化 = repHistory of the record (${rows.map(r => `${r.n}: ${r.from || '–'}→${r.to || '–'} ${r.mf}→${r.mt}`).join(' | ')})`);
check(rows.every(r => r.vis === 'visible') && rows.every(r => r.mt === r.mf + 1), 'shown once the masks are off; every seat one match more');
const youRow = rows.find(r => r.n === ME);
check(!!youRow && youRow.mf === 0 && youRow.from === '', `the player's seat: 0 matches and no rate before, ${youRow?.mt} match after (${youRow?.text})`);
await page.locator('#demo-result .dw-rates').scrollIntoViewIfNeeded().catch(() => {});
await elShot('#demo-result .dw-rates', '5-rate-changes');
// the pot's story: the timeline's words
await page.locator('#demo-result .dw-line.dw-all').waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {});
await page.locator('#demo-result [data-dw="events"]').click().catch(() => {});
await sleep(300);
const items = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-list li')].map(li => ({ k: li.dataset.dwEv, t: li.innerText.trim() })));
const allyBet = log.filter(x => x.kind === 'betray' && x.what === 'ally');
check(items.filter(x => x.k === 'betray').length === log.filter(x => x.kind === 'betray').length, `every betrayal on the timeline (${items.filter(x => x.k === 'betray').length})`);
if (allyBet.length) check(items.filter(x => x.k === 'betray').some(x => (JA ? /取り分\d+%は無効・.+：\d+% → \d+%/ : /the \d+% share is void · .+: \d+% → \d+%/).test(x.t)), `a betrayal voids its share and shows the betrayer's rate: "${items.find(x => x.k === 'betray')?.t}"`);
check(items.filter(x => x.k === 'pact').every(x => (JA ? /取り分(20|35|50)%/ : /\((20|35|50)% share\)/).test(x.t)), `every alliance names its share (${items.filter(x => x.k === 'pact').length})`);
const res = items.find(x => x.k === 'result');
check(!!res && (JA ? /がWyllsの賞金（100）を獲得/ : /won the prize from Wylls \(100\)/).test(res.t), `the result line says who won the prize: "${res?.t}"`);
await page.locator('#demo-result .dw-timeline').scrollIntoViewIfNeeded().catch(() => {});
await elShot('#demo-result .dw-timeline', '6-pot-story-timeline');
const flow = page.locator('#demo-result .pf[data-pot="flow"]');
check(await flow.count() === 1, 'the winner-takes-all flow (Pot PR 4) is in the pot row');
await flow.scrollIntoViewIfNeeded().catch(() => {});
await page.locator('#demo-result [data-pf="skip"]').click().catch(() => {});
await sleep(300);
await elShot('#demo-result .pf', '7-pot-flow');
await scan('the Mask-Off');
const scoreText = await page.locator('#demo-result .dw-score').innerText().catch(() => '');

// ------------------------------------------------------------------ 5. reload at the result
await page.reload();
await page.locator('#demo-result .dw-rates').waitFor({ state: 'attached', timeout: 60_000 }).catch(() => {});
await page.locator('#demo-result [data-dw="skip"]').click().catch(() => {});
await sleep(500);
const rows2 = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-rates [data-dw-rates]')].map(li => ({ n: Number(li.dataset.dwRates), from: li.dataset.dwRateFrom, to: li.dataset.dwRateTo, mf: Number(li.dataset.dwMFrom), mt: Number(li.dataset.dwMTo), steps: Number(li.dataset.dwSteps) })));
check(JSON.stringify(rows2) === JSON.stringify(want), 'reloaded at the result: the same rate changes');
const order2 = await page.evaluate(() => [...document.querySelectorAll('#demo-result .dw-card:not(.dw-you)')].map(c => Number(c.dataset.dwNation)));
check(JSON.stringify(order2) === JSON.stringify(order), `reloaded: the same Mask-Off order (${order2.join(' → ')})`);
check((await page.locator('#demo-result .dw-score').innerText().catch(() => '')) === scoreText, `reloaded: the same score ("${scoreText}")`);
await page.locator('#demo-result .dw-reveal').scrollIntoViewIfNeeded().catch(() => {});
await shot('8-reloaded-result');
await scan('reloaded');

await context.close(); await browser.close(); await srv.close?.();
check(offsite.length === 0, `no request left the static host (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 2).join(' ')}` : ''})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
