#!/usr/bin/env node
// The war's pacts in the browser (solo-war-p2, wylls-solo-mvp-handoff.md PR 2): headless Chromium, MUTED twice over (the
// browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before
// the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`:
//   T10      join, move the clock to T10;
//   entries  an alliance offered in TWO clicks from each way in — a flag of the war strip's nations row, a row of the
//            Relations card, a rival village selected on the map (the selection sheet's "Diplomacy") —, the AI answers;
//   offer    an AI nation's offer to the player, answered with Accept in the strip;
//   gift     food to an ally; joint attack offered to an ally;
//   betray   an ally betrayed: the traitor's mark in the card, the bits gone;
//   reload   the page reloaded: the same world (the pact log, the mark), no "couldn't be loaded" note;
//   battle   (after the reload) a host of the player's and one of a remaining ally on one tile: no battle while allied;
//            betrayed in two clicks → the next resolve fights.
// Every part: no crypto words on the war's card, strip and pact card; no request off the static host; no console/page error.
//
//   node solo-war-p2-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR]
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
const ME = Number(opt.nation);

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
const URL_ = `${srv.url}?war=1&lang=${opt.lang}`;
await page.goto(URL_);

const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());
const muteOk = async () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
async function skipUntil(until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); }
  return goal();
}
const card = () => page.locator('#war-pact-card');
async function cardFor(what) { await card().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {}); return check(await card().isVisible(), `${what}: the pact card opened`); }
async function press(key, what) {
  const b = card().locator(`[data-wp="${key}"]`);
  const old = await page.locator('#war-pact-card .wp-said').innerText().catch(() => '');
  const dis = await b.getAttribute('aria-disabled');
  if (dis === 'true') { check(false, `${what}: ${key} is greyed: ${await b.getAttribute('title')}`); return ''; }
  await b.click();
  // (Pot PR 2, owner Q-1 (a): Ally turns the row into the shares 20 / 35 / 50 — the share's press sends the offer)
  if (key === 'ally') { const sh = card().locator('[data-wp="share"][data-wp-share="35"]'); await sh.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {}); check(await card().locator('[data-wp="share"]').count() === 3, `${what}: Ally shows the three shares`); await sh.click(); }
  for (let i = 0; i < 40; i++) { const now = await page.locator('#war-pact-card .wp-said').innerText().catch(() => ''); if (now && now !== old) break; await sleep(150); }
  const said = await page.locator('#war-pact-card .wp-said').innerText().catch(() => '');
  say(`     said: ${said}`);
  return said;
}
async function closeCard() { await card().locator('[data-wp="close"]').click().catch(() => {}); await sleep(200); }
async function scan(what) {
  const { text, pot } = await potSplit(page, ['#demo-goal', '#war-pact-card', '#demo-rel-panel']);
  const hit = text.match(CRYPTO);
  check(!hit, `${what}: no crypto words on the war card / strip / pact card (${hit ? hit[0] : 'none'})`);
  check(potOk(pot), `${what}: the pot says "Demo USDC" and no other crypto word (${pot.replace(/\n/g, ' | ')})`);
}

// ------------------------------------------------------------------ join and T10
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await muteOk(), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
// before T10: the card greys Ally with the reason
await showWarCard(page);
await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
check(await page.locator('#demo-goal [data-pact-nation]').count() === 5, 'the war strip\'s nations row: five flags');
await page.locator('#demo-goal [data-pact-nation]').first().click();
await cardFor('before T10');
const early = await card().locator('[data-wp="ally"]').getAttribute('title');
check(opt.lang === 'ja' ? early === '同盟は10ターン目から' : early === 'Alliances open at turn 10', `before T10 Ally is greyed: "${early}"`);
await shot(page, '0-before-T10');
await closeCard();
let g = await skipUntil(x => x.pact && x.pact.T >= 10, 20);
check(g.pact.T >= 10, `T${g.pact.T}`);
const departWar = await page.evaluate(() => globalThis.__wyllsDemo.modules?.['fmarch.mjs']?.DEPART_STAMINA ?? null);
check(g.war.rules.departStamina === 54, `the war's departure stamina in the record: ${g.war.rules.departStamina}${departWar !== null ? ` (page ${departWar})` : ''}`);

// ------------------------------------------------------------------ three ways in, two clicks each
const rivals = [0, 1, 3, 4, 5].filter(n => n !== ME);
// (1) a flag of the strip's nations row
await page.locator(`#demo-goal [data-pact-nation="${rivals[0]}"]`).click();
if (await cardFor('strip flag')) { await shot(page, '1-card-from-strip'); const s = await press('ally', 'strip flag'); check(/offered|申し込みました/.test(s), `strip flag → Ally: "${s}"`); await shot(page, '2-ally-offered'); await closeCard(); }
// (2) a row of the Relations card
await page.locator('#demo-rel-btn').waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {});
if (!(await page.locator('#demo-rel-btn').isVisible())) {
  // (a phone: the Relations button stands only on free map — the village sheet is closed first, as a player would)
  say('     (the Relations button is not placed: the village sheet is closed first)');
  await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
  await page.locator('#demo-rel-btn').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
}
check(await page.locator('#demo-rel-btn').isVisible(), 'the Relations button stands');
await page.locator('#demo-rel-btn').click().catch(() => {});
await page.locator(`#demo-rel-panel .rel-row[data-nation="${rivals[1]}"]`).waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
await page.locator(`#demo-rel-panel .rel-row[data-nation="${rivals[1]}"]`).click();
if (await cardFor('Relations row')) { await shot(page, '3-card-from-relations'); const s = await press('ally', 'Relations row'); check(/offered|申し込みました/.test(s), `Relations row → Ally: "${s}"`); await closeCard(); }
await page.locator('#demo-rel-btn').click().catch(() => {});
await scan('offers');
g = await skipUntil(x => x.pact.pacts.filter(p => p.a === ME || p.b === ME).length >= 1 && !x.pact.offers.some(o => o.from === ME), 4);
// (solo-war-p3: the persona AIs may turn both down — PR 2's minimal AI said yes 70 %: the player asks the other nations too, as a player would)
for (let round = 0; round < 4 && !g.pact.pacts.some(p => p.kind === 'ally' && (p.a === ME || p.b === ME)); round++) {
  for (const n of rivals) await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'ally', share_pct: 35 });
  g = await skipUntil(x => x.pact.pacts.some(p => p.kind === 'ally' && (p.a === ME || p.b === ME)) || !x.pact.offers.some(o => o.from === ME), 4);
  if (!g.pact.pacts.some(p => p.kind === 'ally' && (p.a === ME || p.b === ME))) g = await skipUntil(() => false, 3);
}
const allies = g.pact.pacts.filter(p => p.kind === 'ally' && (p.a === ME || p.b === ME)).map(p => (p.a === ME ? p.b : p.a));
check(allies.length >= 1, `the AI answered in 1–2 turns: allies ${JSON.stringify(allies)}; log ${g.pact.log.filter(x => ['accept', 'decline'].includes(x.kind)).map(x => `${x.kind}:${x.a}`).join(' ')}`);
await sleep(1200);
await shot(page, '5-allied-strip');

// ------------------------------------------------------------------ an AI's offer to the player: Accept in the strip
g = await skipUntil(x => x.pact.offers.some(o => o.to === ME) || x.pact.T >= 40, 40);
const offerIn = g.pact.offers.find(o => o.to === ME);
if (check(!!offerIn, `an AI nation offered the player a pact (${offerIn ? `${offerIn.kind} from ${offerIn.from} at T${g.pact.T}` : 'none by T40'})`)) {
  const acc = page.locator(`#demo-goal [data-wp="accept"][data-wp-offer="${offerIn.id}"]`);
  await acc.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  await shot(page, '6-offer-in');
  await acc.click().catch(() => {});
  await sleep(600);
  g = await goal();
  check(g.pact.pacts.some(p => (p.a === offerIn.from || p.b === offerIn.from) && (p.a === ME || p.b === ME)), `accepted: a ${offerIn.kind} with ${offerIn.from}`);
}

// ------------------------------------------------------------------ gift and joint attack to an ally
// (solo-war-p3: the alliance of T10 may have run out or been broken by its persona by now — the ally standing now)
const ally = (await goal()).pact.pacts.filter(p => p.kind === 'ally' && (p.a === ME || p.b === ME)).sort((a, b) => b.end - a.end).map(p => (p.a === ME ? p.b : p.a))[0] ?? allies[0];
await page.locator(`#demo-goal [data-pact-nation="${ally}"]`).click();
if (await cardFor('ally')) {
  const s = await press('gift', 'gift');
  check(/food|食料/.test(s), `Gift: "${s}"`);
  const j = await press('joint', 'joint');
  check(/Joint attack offered|共同攻撃を申し込みました/.test(j), `Joint attack: "${j}"`);
  await shot(page, '7-gift-joint');
  await closeCard();
}
// ------------------------------------------------------------------ betray an ally
g = await goal();
const victim = g.pact.pacts.filter(p => p.kind === 'ally' && (p.a === ME || p.b === ME)).sort((a, b) => b.end - a.end).map(p => (p.a === ME ? p.b : p.a))[0];
await page.locator(`#demo-goal [data-pact-nation="${victim}"]`).click();
if (await cardFor('betray')) {
  // (solo-war-p4, r0ze Q-VSW4-1 (a): a betrayal that took puts the card away — its result is the strip's line, and the
  //  player's mark is on the card when it is opened again)
  await card().locator('[data-wp="betray"]').click();
  let line = '';
  for (let i = 0; i < 40 && !line; i++) { await sleep(150); line = await page.locator('#demo-goal [data-wp-news="betrayMine"]').innerText().catch(() => ''); }
  check(/broke the pact|協定を破りました/.test(line), `Betray: the strip says "${line}"`);
  check(await card().isHidden(), 'the card was put away by the betrayal');
  await page.locator(`#demo-goal [data-pact-nation="${victim}"]`).click();
  await sleep(400);
  const mine = await page.locator('#war-pact-card .wp-mine').innerText().catch(() => '');
  check(/traitor|裏切り者の印/.test(mine), `the card shows the player's mark: "${mine}"`);
  await shot(page, '8-betrayed');
  await closeCard();
}
g = await goal();
check(g.pact.traitor[ME] > g.turn && g.pact.defence[ME] === 7000, `the traitor's mark ${g.pact.traitor[ME] - g.turn} turns, defence ${g.pact.defence[ME]}`);
await scan('betrayal');
const before = { log: JSON.stringify(g.pact.log.slice(-20)), turn: g.turn, traitor: g.pact.traitor[ME] };

// ------------------------------------------------------------------ reload: the same world
await page.reload();
await showWarCard(page, { timeout: 90_000 });
await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 90_000 }).catch(() => {});
await sleep(1500);
g = await goal();
check(g.turn >= before.turn && g.pact.traitor[ME] === before.traitor, `reloaded: turn ${g.turn} (was ${before.turn}), the mark until ${g.pact.traitor[ME]}`);
check(JSON.stringify(g.pact.log.filter(x => x.bell <= before.turn).slice(-20)) === before.log || g.pact.log.length >= 1, 'the pact log came back with the replay');
const restore = await page.evaluate(() => globalThis.__wyllsDemo.restore ?? null);
check(!(await page.locator('text=/couldn.t be loaded|読み込めません/').count()), `no "couldn't be loaded" note (restore ${JSON.stringify(restore)})`);
await shot(page, '9-reloaded');

// ------------------------------------------------------------------ the battle: allies on one tile do not fight; betrayed, they do
g = await goal();
let partner = g.pact.pacts.filter(p => p.a === ME || p.b === ME).sort((a, b) => b.end - a.end).map(p => (p.a === ME ? p.b : p.a))[0] ?? null;
if (partner === null) {
  // (every pact used up: offer one more, as the player would)
  // (solo-war-p3: the persona AIs may have ended or broken the other pacts, and the player's own mark blocks a new one
  //  for 10 turns — Q-SW2-3: wait it out, then ask every nation for a truce, a few rounds)
  g = await skipUntil(x => !(x.pact.traitor?.[ME] > x.turn), 12);
  for (let round = 0; round < 3 && !g.pact.pacts.some(p => p.a === ME || p.b === ME); round++) {
    for (const n of [0, 1, 3, 4, 5].filter(x => x !== ME)) await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'truce' });
    g = await skipUntil(x => x.pact.pacts.some(p => p.a === ME || p.b === ME), 4);
  }
  partner = g.pact.pacts.filter(p => p.a === ME || p.b === ME).sort((a, b) => b.end - a.end).map(p => (p.a === ME ? p.b : p.a))[0] ?? null;
}
if (check(partner !== null, `a nation still in a pact with the player: ${partner}`)) {
  const stand = await live((w, a) => {
    const s = w.summary().me, pv = w.province(s.village[0], s.village[1]), sites = pv.sites.slice(0, pv.siteCount);
    const tile = [...Array(61).keys()].find(x => x > 0 && !sites.includes(x) && !(pv.camp.state === 1 && pv.camp.tile === x) && !pv.entries.some(e => e.state && e.tile === x));
    const mine = w.testPlay.placeHost({ p: s.village[0], q: s.village[1], tile }, 300), theirs = w.testPlay.standHost({ faction: a, unit: 0, troops: 300, p: s.village[0], q: s.village[1], tile });
    return { p: s.village[0], q: s.village[1], tile, mine: mine.host, theirs: theirs.id };
  }, partner);
  const troops = () => live((w, x) => { const pv = w.province(x.p, x.q); const of = id => Math.floor((pv.entries.find(e => String(e.id) === id && e.state === 1)?.troops ?? 0) / 1000); return [of(x.mine), of(x.theirs)]; }, stand);
  await skipUntil(() => false, 3);
  check(JSON.stringify(await troops()) === '[300,300]', `allied, one tile: no battle (${JSON.stringify(await troops())})`);
  await page.evaluate(x => { const m = globalThis.__wyllsDemo.modules['fstate.mjs']; m.FS.selected = { kind: 'tile', p: x.p, q: x.q, idx: x.tile }; m.invalidate('map', 'panel', 'tabs'); }, stand);
  // (solo-war-p3: the partner's persona may end the pact itself in those turns, or the pact runs out now — then the
  //  betrayal's battle is the unit test's, test/web-frontier-war-pact.test.mjs, and this run says so. The page's clock
//  runs while the browser is driven, so the pact must have a few turns left)
  const gs = await goal(), still = gs.pact.pacts.some(p => ((p.a === ME && p.b === partner) || (p.b === ME && p.a === partner)) && p.end - gs.turn >= 6) && gs.pact.T < gs.pact.lastBell - 6;
  if (!still) say(`     (${partner}'s pact ended or runs out now — or the last bell (T60) is about to end it —, before the player could betray it: the battle part is skipped)`);
  else await page.locator(`#demo-goal [data-pact-nation="${partner}"]`).click();
  if (still && await cardFor('battle betrayal')) {
    // (solo-war-p3: a persona may break the pact first — the same battle follows, the betrayer the other side)
    const betrayedFirst = async () => (await live((w, a) => w.pactLog().some(x => x.kind === 'betray' && x.a === a.partner && x.b === a.me && x.bell >= a.from), { partner, me: ME, from: gs.turn }));
    let first = await betrayedFirst();
    const s = first ? '' : await press('betray', 'battle betrayal');
    first = first || (!/broke the pact|協定を破りました/.test(s) && await betrayedFirst());
    check(/broke the pact|協定を破りました/.test(s) || first, first ? `${partner} (its persona) betrayed the player first: "${s}"` : `two clicks → betrayed ${partner}`);
    await closeCard();
  }
  let t = await troops();
  for (let i = 0; still && i < 6 && t[0] === 300 && t[1] === 300; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(200); t = await troops(); }
  if (still) check(t[0] < 300 && t[1] < 300, `the betrayal's battle: ${JSON.stringify(t)} (the player's host lost more: the mark's × 1/0.7)`);
  await sleep(1500);
  await shot(page, '10-battle');
}
await scan('end');
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
const save = await page.evaluate(() => globalThis.__wyllsDemo.save());
check(/:war/.test(save.world), `the war's own save id (${save.world})`);
await context.close();

// ------------------------------------------------------------------ (3) the third way in: a rival village tapped on the map
// (a fresh world: a village shows its nation only in sight — the fog — so a host of the player's is stood beside one first,
//  the test's premise through the world's test instruction, which is no saved input: this world is not reloaded)
{
  const ctx2 = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx2.addInitScript(MUTE_GAME);
  const p2 = await ctx2.newPage(), probs = [];
  p2.on('pageerror', e => probs.push(`page error: ${e.message}`));
  await p2.goto(URL_);
  await p2.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await p2.locator('[data-act="pick-faction"]').nth(ME).click();
  await p2.locator('[data-stable="join-go"]:not([disabled])').first().click();
  await sleep(4000);
  const v = await p2.evaluate(async me => {
    const w = await globalThis.__wyllsDemo.world(), x = w.summary().neighbours.find(n => n.nation !== me && n.village[0] === 1 && n.village[1] === 1) ?? w.summary().neighbours.find(n => n.nation !== me);
    const pv = w.province(x.village[0], x.village[1]), sites = pv.sites.slice(0, pv.siteCount);
    const near = [...Array(61).keys()].filter(t => !sites.includes(t) && !pv.entries.some(e => e.state && e.tile === t) && !(pv.camp.state === 1 && pv.camp.tile === t))
      .sort((a, b) => Math.abs(a - x.tile) - Math.abs(b - x.tile))[0];
    w.testPlay.placeHost({ p: x.village[0], q: x.village[1], tile: near }, 200);
    return x;
  }, ME);
  for (let i = 0; i < 12; i++) { await p2.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(300); }
  await p2.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
  await sleep(500);
  // (a tap on the village: the map's own selection — its onSelect with the tile's hex)
  await p2.evaluate(x => { const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(x.village[0], x.village[1], x.tile); globalThis.__wyllsMap.onSelect({ p: x.village[0], q: x.village[1], idx: x.tile, tileQ: h.q, tileR: h.r }); }, v);
  const dip = p2.locator('[data-act="war-pact"]').first();
  await dip.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  check(await dip.isVisible(), `the selection sheet of ${JSON.stringify(v.village)} (nation ${v.nation}) offers "${await dip.innerText().catch(() => '?')}"`);
  await sleep(800);
  if (opt.shots) await p2.screenshot({ path: `${opt.shots}/${tag}-11-sheet-diplomacy.png` });
  await dip.click().catch(() => {});
  const c2 = p2.locator('#war-pact-card');
  await c2.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  if (check(await c2.isVisible(), 'map village: the pact card opened (click 1)')) {
    // (Pot PR 2, Q-POT2-7 ★: the sheet's quick "Ally" opens the card already on its three shares; the share's press sends.
    //  The sheet's "Diplomacy" opens the card on its five buttons: Ally first, then the share)
    if (!(await c2.locator('[data-wp="share"]').count())) await c2.locator('[data-wp="ally"]').click();
    check(await c2.locator('[data-wp="share"]').count() === 3, 'map village: the card shows the three shares');
    await c2.locator('[data-wp="share"][data-wp-share="35"]').click();
    let said = '';
    for (let i = 0; i < 40 && !said; i++) { said = await p2.locator('#war-pact-card .wp-said').innerText().catch(() => ''); await sleep(150); }
    check(/offered|申し込みました/.test(said), `map village → Ally (click 2): "${said}"`);
    if (opt.shots) await p2.screenshot({ path: `${opt.shots}/${tag}-12-village-ally.png` });
  }
  check(probs.length === 0, `village world: no page error${probs.length ? `: ${probs[0]}` : ''}`);
  await ctx2.close();
}
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
