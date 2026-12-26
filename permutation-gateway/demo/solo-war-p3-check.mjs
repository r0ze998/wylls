#!/usr/bin/env node
// The war's persona AIs in the browser (solo-war-p3, wylls-solo-mvp-handoff.md PR 3): headless Chromium, MUTED twice over
// (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage
// before the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`:
//   offers   from T10 the AI nations' offers to the player come in the strip — each 1–2 turns after the AI decided (its
//            phrase in the speech bubble over its flag); the player's own offer is answered 1–2 turns later, never at once;
//   phrases  the pact card's twelve set phrases + six emoji: one said in two clicks (a flag, a phrase); the AI's answer
//            comes later as a bubble over its flag; no free text field anywhere;
//   vote     the T45 exile vote in two clicks (Vote, a nation) on the war card; at T45 the result line;
//   reload   the page reloaded: the same pact log, the player's vote and phrases in it, no "couldn't be loaded" note;
//   hidden   no persona name anywhere on the page during the match.
// Every part: no crypto words on the war's card, strip and pact card; no request off the static host; no console/page error.
//
//   node solo-war-p3-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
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
const PERSONAS = /oathkeeper|opportunist|backstabber|avenger|expander|mediator|誓約者|日和見|復讐者|拡張家|調停者/i;
const ME = Number(opt.nation), JA = opt.lang === 'ja';

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
await page.goto(`${srv.url}?war=1&lang=${opt.lang}`);

const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());
const pactLog = () => live(w => w.pactLog());
const muteOk = async () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); } };
async function skipUntil(until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await skip(1); }
  return goal();
}
const card = () => page.locator('#war-pact-card');
async function closeCard() { await card().locator('[data-wp="close"]').click().catch(() => {}); await sleep(200); }
async function texts() { return page.evaluate(() => [document.getElementById('demo-goal')?.innerText ?? '', document.getElementById('war-pact-card')?.innerText ?? '', document.getElementById('demo-rel-panel')?.innerText ?? ''].join('\n')); }
async function scan(what) {
  const text = await texts(), who = text.match(PERSONAS), { text: potless, pot } = await potSplit(page, ['#demo-goal', '#war-pact-card', '#demo-rel-panel']), hit = potless.match(CRYPTO);
  check(!hit, `${what}: no crypto words on the war card / strip / pact card (${hit ? hit[0] : 'none'})`);
  check(potOk(pot), `${what}: the pot says "Demo USDC" and no other crypto word (${pot.replace(/\n/g, ' | ')})`);
  check(!who, `${what}: no persona named on the page during the match (${who ? who[0] : 'none'})`);
}
/** On a phone the war card starts folded (its header row only): press its Show (phone-war-card.mjs) so the nations row is in view, then wait for it. */
async function stripVisible() { await showWarCard(page); await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {}); }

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
check(await live(w => [0, 1, 2, 3, 4, 5].every(n => w.persona(n) === null)), 'the personas are hidden: world.persona(n) is null for every nation during the match');

// ------------------------------------------------------------------ phrases: two clicks (flag, phrase); the answer later
await page.locator(`#demo-goal [data-pact-nation="${rivals[0]}"]`).click();
await card().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
const phrases = await card().locator('[data-wp="say"]').count();
check(phrases === 18, `the pact card offers the twelve set phrases + six emoji (${phrases} buttons)`);
check(await page.locator('#war-pact-card input[type="text"], #war-pact-card textarea').count() === 0, 'no free text field');
const first = await card().locator('[data-wp="say"]').first().innerText();
check(first === (JA ? '同盟しよう' : 'Alliance?'), `the first phrase reads "${first}"`);
const logLen = (await pactLog()).length;
await card().locator('[data-wp="say"][data-wp-phrase="11"]').click();
let said = '';
for (let i = 0; i < 40 && !said; i++) { said = await page.locator('#war-pact-card .wp-said').innerText().catch(() => ''); await sleep(150); }
check(JA ? /首位を止めよう/.test(said) : /Stop the leader/.test(said), `said in two clicks: "${said}"`);
await shot(page, '1-phrases');
await closeCard();
const b0 = (await goal()).turn;
check(!(await pactLog()).slice(logLen).some(x => x.kind === 'say' && x.a === rivals[0] && x.b === ME), 'no answer at once');

// ------------------------------------------------------------------ to T10: the AI's offers come in, with their phrases
let g = await skipUntil(x => x.pact && x.pact.T >= 10, 30);
check(g.pact.T >= 10, `T${g.pact.T}`);
// the player's own offers: the answers come 1–2 turns later
for (const n of rivals.slice(1, 4)) await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'ally', share_pct: 35 });
const offeredAt = (await goal()).turn;
await sleep(400);
let answers = (await pactLog()).filter(x => (x.kind === 'accept' || x.kind === 'decline') && x.b === ME && x.bell >= offeredAt);
check(answers.length === 0, 'the player\'s offers: no answer in the same turn');
g = await skipUntil(x => (x.pact.log ?? []).filter(y => (y.kind === 'accept' || y.kind === 'decline') && y.b === ME && y.bell >= offeredAt).length >= 3, 4);
answers = (await pactLog()).filter(x => (x.kind === 'accept' || x.kind === 'decline') && x.b === ME && x.bell >= offeredAt);
const lags = answers.map(x => x.bell - offeredAt);
check(answers.length >= 1 && lags.every(d => d >= 1 && d <= 2), `the AI answered 1–2 turns later: ${answers.map(x => `${x.kind} by ${x.a} +${x.bell - offeredAt}`).join(', ')}`);
// an AI's own offer to the player, its phrase in the bubble over its flag
g = await skipUntil(x => x.pact.offers.some(o => o.to === ME) || x.pact.T >= 40, 40);
const offerIn = g.pact.offers.find(o => o.to === ME);
if (check(!!offerIn, `an AI nation offered the player a pact (${offerIn ? `${offerIn.kind} from ${offerIn.from} at T${g.pact.T}` : 'none by T40'})`)) {
  const said0 = (await pactLog()).find(x => x.kind === 'say' && x.a === offerIn.from && x.b === ME && x.bell === offerIn.bell);
  check(!!said0, `its words with the offer: phrase ${said0?.phrase}`);
  await page.locator(`#demo-goal [data-wp="accept"][data-wp-offer="${offerIn.id}"]`).waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  const bubble = page.locator(`#demo-goal [data-wp-bubble="${offerIn.from}"]`);
  await bubble.waitFor({ state: 'visible', timeout: 6_000 }).catch(() => {});
  check(await bubble.isVisible(), `a speech bubble over ${offerIn.from}'s flag: "${await bubble.innerText().catch(() => '')}"`);
  await shot(page, '2-offer-in-bubble');
  await page.locator(`#demo-goal [data-wp="accept"][data-wp-offer="${offerIn.id}"]`).click().catch(() => {});
  await sleep(500);
}
// the answer to the player's phrase came as a bubble / a log line, 1–2 turns after it was said
const reply = (await pactLog()).find(x => x.kind === 'say' && x.a === rivals[0] && x.b === ME && x.bell > b0);
check(!reply || (reply.bell - b0 >= 1), `${rivals[0]}'s answer to "Stop the leader": ${reply ? `phrase ${reply.phrase} at +${reply.bell - b0}` : 'none (its persona keeps quiet)'}`);
await scan('offers');

// ------------------------------------------------------------------ the exile vote: two clicks on the war card
const target = rivals[2];
await page.locator('#demo-goal [data-wp="vote-open"]').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
const line = await page.locator('#demo-goal [data-wp-vote-line]').innerText().catch(() => '');
check(JA ? /45ターン目に追放投票/.test(line) : /Exile vote at turn 45/.test(line), `the vote line: "${line}"`);
await page.locator('#demo-goal [data-wp="vote-open"]').click();
await page.locator(`#demo-goal [data-wp="vote"][data-wp-nation="${target}"]`).waitFor({ state: 'visible', timeout: 6_000 }).catch(() => {});
await shot(page, '3-vote-pick');
await page.locator(`#demo-goal [data-wp="vote"][data-wp-nation="${target}"]`).click();
await sleep(800);
g = await goal();
check(g.pact.exileVote.mine === target, `voted in two clicks: ${g.pact.exileVote.mine} (wanted ${target})`);
await shot(page, '4-voted');

// ------------------------------------------------------------------ reload (before the vote): the same world
const before = { log: JSON.stringify(await pactLog()), turn: g.turn, vote: g.pact.exileVote.mine };
await page.reload();
await stripVisible();
await sleep(1500);
g = await goal();
const after = await pactLog();
check(JSON.stringify(after.slice(0, JSON.parse(before.log).length)) === before.log, `reloaded: the same pact log (${JSON.parse(before.log).length} entries, turn ${before.turn} → ${g.turn})`);
check(g.pact.exileVote.mine === before.vote, `the player's vote came back with the replay (${g.pact.exileVote.mine})`);
check(!(await page.locator('text=/couldn.t be loaded|読み込めません/').count()), 'no "couldn\'t be loaded" note');
const save = await page.evaluate(() => globalThis.__wyllsDemo.save());
check(save.restore === 'resume' && /:war/.test(save.world), `restored from the war's own save (${JSON.stringify(save)})`);
await shot(page, '5-reloaded');

// ------------------------------------------------------------------ to T45: the vote is held with the second council
g = await skipUntil(x => (x.pact.exileVote?.result ?? null) !== null || !!x.result, 60);
const ex = g.pact.exileVote?.result;
if (check(!!ex || !!g.result, `the exile vote at T${ex ? ex.bell - g.posted : '-'}${g.result ? ` (match over: ${g.result.state})` : ''}`) && ex) {
  check(ex.bell - g.posted === 45, 'held at T45');
  check(ex.votes[ME] === target, `the player's vote counted (${ex.votes[ME]})`);
  const res = page.locator('#demo-goal .wp-vote-result');
  await res.waitFor({ state: 'visible', timeout: 6_000 }).catch(() => {});
  check(await res.isVisible(), `the result line: "${await res.innerText().catch(() => '')}" (counts ${JSON.stringify(ex.counts)})`);
  await shot(page, '6-vote-result');
  if (ex.exiled !== null) {
    const chain = page.locator(`#demo-goal [data-pact-nation="${ex.exiled}"][data-wp-exiled="1"]`);
    check(await chain.count() === 1, `the exiled nation's flag carries the chain (${ex.exiled})`);
  }
}
const says = (await pactLog()).filter(x => x.kind === 'say');
check(says.filter(x => x.a !== ME).length >= 5, `the AI nations spoke ${says.filter(x => x.a !== ME).length} times by T${(await goal()).turn - g.posted}`);
await scan('after the vote');
check(await live(w => [0, 1, 2, 3, 4, 5].every(n => w.persona(n) === null)) || !!(await goal()).result, 'still hidden while the match goes on');
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
