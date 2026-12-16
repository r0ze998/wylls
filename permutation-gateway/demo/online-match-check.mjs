#!/usr/bin/env node
// (online-match, rebuilt from #761's check by the Cursor agent) Two or three browsers, one online war, on a BUILT page.
// Headless Chromium, MUTED twice over (--mute-audio via scripts/browser/muted.mjs, and the game's sound, music and bell off
// in localStorage + every media element muted and AudioContext suspended by an init script). Each person is its own
// BROWSER CONTEXT (its own storage, as separate computers would have).
//   node online-match-check.mjs [--dir dist] [--port 0] [--people 2|3] [--lang en|ja] [--phone] [--net relay|public]
//                               [--bells 20] [--leave] [--reload] [--shots DIR]
// --net relay (default): the two public tracker addresses are answered INSIDE this script (Playwright routeWebSocket: a
//   tiny WebTorrent-style relay) and the page is opened with ?ice=none (no STUN): WebRTC links form on this computer and
//   NOTHING leaves it. --net public: the real public trackers and STUN servers (records whether a room formed).
// Checks: the solo page opens no connection (no WebSocket, RTCPeerConnection or BroadcastChannel; 0 off-site requests)
// until Play online; New match → link → "Join this match" on the others; each person their own nation (top bar, panel);
// build + march each; diplomacy in two clicks between two people (the page's own pact card: Ally → share) and the answer;
// --reload: a person reloads mid-match and is back in the same war; --leave: a person leaves mid-match (the others play
// on; that seat is still "Human" at the Mask-Off); the same war, result and PRIZE FROM WYLLS on every browser (nobody
// debited); the Mask-Off on each names the others ("— Human", personalities, "You" for itself).
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' },
  people: { type: 'string', default: '2' }, lang: { type: 'string', default: 'en' }, phone: { type: 'boolean', default: false },
  net: { type: 'string', default: 'relay' }, bells: { type: 'string', default: '36' }, leave: { type: 'boolean', default: false },
  reload: { type: 'boolean', default: false }, 'reload-creator': { type: 'boolean', default: false }, shots: { type: 'string' }, seed: { type: 'string', default: '11' },
} });
const N = Math.max(2, Math.min(3, Number(opt.people))), JA = opt.lang === 'ja', RELAY = opt.net !== 'public';
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [], facts = {};
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
const tag = `${N}p-${opt.lang}-${opt.phone ? 'phone' : 'desk'}-${opt.net}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }).catch(() => {}); };
const NAMES_EN = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const NAMES = JA ? ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'] : NAMES_EN;
const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: '/wylls/' });
const browser = await chromium.launch(muted({ headless: true, args: RELAY ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [] }));
const view = opt.phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } };

// ---------------------------------------------------------------- the in-script tracker relay (--net relay)
const swarm = new Map();   // info_hash → Map(peer_id → ws route)
const relayLog = { announces: 0, offers: 0, answers: 0 };
function relay(ws) {
  ws.onMessage(text => {
    let m; try { m = JSON.parse(String(text)); } catch { return; }
    if (m.action !== 'announce' || typeof m.info_hash !== 'string' || typeof m.peer_id !== 'string') return;
    relayLog.announces++;
    const room = swarm.get(m.info_hash) ?? new Map(); swarm.set(m.info_hash, room); room.set(m.peer_id, ws);
    if (Array.isArray(m.offers)) for (const o of m.offers) for (const [id, other] of room) {
      if (id === m.peer_id) continue;
      relayLog.offers++;
      other.send(JSON.stringify({ action: 'announce', info_hash: m.info_hash, peer_id: m.peer_id, offer: o.offer, offer_id: o.offer_id }));
    }
    if (m.answer && typeof m.to_peer_id === 'string') {
      relayLog.answers++;
      room.get(m.to_peer_id)?.send(JSON.stringify({ action: 'announce', info_hash: m.info_hash, peer_id: m.peer_id, answer: m.answer, offer_id: m.offer_id }));
    }
  });
}

async function person(i) {
  const context = await browser.newContext({ locale: JA ? 'ja-JP' : 'en-US', ...view });
  await context.addInitScript(() => {
    try {
      localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
      localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
      localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
    } catch { /* storage off */ }
    // muted for sure: every media element, every AudioContext
    const AC = globalThis.AudioContext;
    if (AC) globalThis.AudioContext = class extends AC { constructor(...a) { super(...a); this.suspend?.().catch?.(() => {}); } resume() { return Promise.resolve(); } };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
    // count every connection a page opens (the solo page must open none)
    globalThis.__netCount = { ws: [], rtc: 0, bc: 0 };
    const WS = globalThis.WebSocket, RTC = globalThis.RTCPeerConnection, BC = globalThis.BroadcastChannel;
    if (WS) globalThis.WebSocket = class extends WS { constructor(u, ...a) { super(u, ...a); globalThis.__netCount.ws.push(String(u)); } };
    if (RTC) globalThis.RTCPeerConnection = class extends RTC { constructor(...a) { super(...a); globalThis.__netCount.rtc++; } };
    if (BC) globalThis.BroadcastChannel = class extends BC { constructor(...a) { super(...a); globalThis.__netCount.bc++; } };
  });
  if (RELAY) for (const url of TRACKERS) await context.routeWebSocket(url, relay);
  const page = await context.newPage();
  const offsite = [], errors = [];
  page.on('request', r => { const u = r.url(); if (!u.startsWith(srv.url.replace(/\/wylls\/$/, '')) && !u.startsWith('data:') && !u.startsWith('blob:')) offsite.push(u); });
  page.on('pageerror', e => errors.push(e.message));
  return { i, context, page, offsite, errors };
}
const rules = encodeURIComponent(JSON.stringify({ matchBells: Number(opt.bells) }));
const base = `${srv.url}?seed=${opt.seed}&lang=${opt.lang}&wait=90&war-rules=${rules}${RELAY ? '&ice=none' : ''}`;
const P = [];
for (let i = 0; i < N; i++) P.push(await person(i));
const [A] = P;

// ---------------------------------------------------------------- 1. the solo page opens nothing
await A.page.goto(base);
const pill = A.page.locator('#wylls-online-btn button[data-online="open"]');
await pill.waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
await sleep(6_000);
const solo = await A.page.evaluate(() => globalThis.__netCount);
check(solo.ws.length === 0 && solo.rtc === 0 && solo.bc === 0, `the solo page opened no connection before Play online (${JSON.stringify(solo)})`);
check(A.offsite.length === 0, `the solo page sent nothing off the page (${A.offsite.length})`);
check(await pill.isVisible(), `the "Play online" pill is shown: "${await pill.innerText().catch(() => '')}"`);
const box = await pill.boundingBox();
const top = box ? await A.page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('#wylls-online-btn') !== null, [box.x + box.width / 2, box.y + box.height / 2]) : false;
check(top, 'the pill is the top element at its centre (nothing covers it)');
await shot(A.page, '1-solo-pill');
await pill.click();
await A.page.locator('#wylls-online-menu').waitFor({ state: 'visible', timeout: 15_000 });
const menuNet = await A.page.evaluate(() => globalThis.__netCount);
check(menuNet.ws.length === 0 && menuNet.rtc === 0, 'opening the menu still sends nothing');
const menuText = await A.page.locator('#wylls-online-menu').innerText();
check(!/wallet|sign.?up|log.?in|account|connect|ウォレット|登録|ログイン|接続/i.test(menuText), `the menu has no wallet / sign-up / connect word: ${menuText.replace(/\n/g, ' | ')}`);
const PRIV = JA ? '公開のサーバーで相手を探します。同じ戦いの人にはあなたの IP アドレスが見えます。' : 'Finds players through public servers; players in your match can see your IP address.';
const inView = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }, sel);
check((await A.page.locator('#wylls-online-menu [data-online="privacy"]').innerText()) === PRIV && await inView(A.page, '#wylls-online-menu [data-online="privacy"]'), 'the menu shows the privacy line, whole and on screen');
await shot(A.page, '2-menu');

// ---------------------------------------------------------------- 2. New match, the link, Join
await A.page.locator('#wylls-online-menu [data-online="fresh"]').click();
await A.page.locator('[data-online-phase="lobby"]').waitFor({ state: 'visible', timeout: 60_000 });
const roomUrl = new URL(A.page.url());
const code = roomUrl.searchParams.get('room');
check(/^[A-HJ-NP-Z2-9]{6}$/.test(code ?? ''), `New match made a match code (${code})`);
const link = roomUrl.href;
for (const p of P.slice(1)) {
  await p.page.goto(link);
  const join = p.page.locator('#wylls-online-gate [data-online="join"]');
  await join.waitFor({ state: 'visible', timeout: 60_000 });
  const gate = await p.page.evaluate(() => globalThis.__netCount);
  check(gate.ws.length === 0 && gate.rtc === 0, `person ${p.i + 1}: the shared link asks first — nothing sent before Join`);
  if (p.i === 1) check((await p.page.locator('#wylls-online-gate [data-online="privacy"]').innerText()) === PRIV && await inView(p.page, '#wylls-online-gate [data-online="privacy"]'), 'the Join gate shows the privacy line, whole and on screen');
  if (p.i === 1) await shot(p.page, '3-gate');
  await join.click();
  await p.page.locator('[data-online-phase="lobby"]').waitFor({ state: 'visible', timeout: 60_000 });
}
for (const p of P) await p.page.locator('#demo-cover').waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {});
for (const p of P) await p.page.locator(`[data-online-pref="${p.i}"]`).click();
// every person seen in the creator's lobby (on the public trackers this can take a while: tracker, STUN, ICE)
let seen = 0;
for (let k = 0; k < 180 && seen < N; k++) { await sleep(500); seen = Number((await A.page.locator('#wylls-online [data-online="count"]').innerText().catch(() => '0')).match(/\d+/)?.[0] ?? 0); }
facts.lobbyNet = await Promise.all(P.map(p => p.page.evaluate(() => globalThis.__wyllsMatch?.net?.() ?? null)));
check(seen === N, `all ${N} people are seen in the lobby (${seen}; links ${JSON.stringify(facts.lobbyNet)})`);
if (seen !== N) { say('facts', JSON.stringify(facts)); if (opt.shots) writeFileSync(`${opt.shots}/${tag}-facts.json`, JSON.stringify({ facts, fails }, null, 1)); await browser.close(); await srv.close(); say(`FAILED ${fails.length}`); process.exit(1); }
const lobby = await A.page.locator('#wylls-online').innerText();
check(/seated|席/.test(lobby), `the lobby counts the seats: ${lobby.replace(/\n/g, ' | ').slice(0, 160)}`);
check(!/\b(human|AI|ping|joined|left)\b|人間|参加しました/i.test(lobby), 'the lobby does not say who is a person');
check(!/USDC|wallet|entry|pot\b|stake|参加費|ウォレット/i.test(lobby), 'the lobby has no money, entry or wallet word');
await shot(A.page, '4-lobby');
await A.page.locator('#wylls-online [data-online="start"]').click();
for (const p of P) await p.page.locator('[data-online-phase="play"]').waitFor({ state: 'attached', timeout: 90_000 });
facts.linked = await A.page.evaluate(() => globalThis.__wyllsMatch.net());
for (const p of P) await p.page.locator('#faction-chip').waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
await sleep(1_500);
for (const p of P) { const close = p.page.locator('[data-act="drawer-close"]'); if (await close.count()) await close.first().click().catch(() => {}); }

// ---------------------------------------------------------------- 3. each their own nation
const seatOf = p => p.page.evaluate(() => globalThis.__wyllsMatch.seat());
for (const p of P) {
  const seat = await seatOf(p), chip = await p.page.locator('#faction-chip').innerText().catch(() => '');
  const panel = await p.page.locator('#wylls-online .on-you').innerText().catch(() => '');
  check(seat === p.i, `person ${p.i + 1} sits ${NAMES[seat]}`);
  check(chip.includes(NAMES[p.i]) && NAMES.filter((n, k) => k !== p.i).every(n => !chip.includes(n)), `person ${p.i + 1}'s top bar is ${NAMES[p.i]} ("${chip.replace(/\n/g, ' ')}")`);
  check(panel.includes(NAMES[p.i]), `person ${p.i + 1}'s panel: "${panel}"`);
  const text = await p.page.locator('#wylls-online').innerText();
  check(!/\b(human|AI|ping)\b|人間/i.test(text), `person ${p.i + 1}: the order panel does not say who is a person`);
}
const snap = p => p.page.evaluate(() => globalThis.__wyllsMatch.snapshot());
/** The page that keeps the room's clock now (the creator, or the next person after the creator reloaded / left). */
async function clockPage() {
  for (let k = 0; k < 120; k++) {
    for (const p of P.filter(x => !x.gone)) if (await p.page.evaluate(() => globalThis.__wyllsMatch?.clock?.() ?? false).catch(() => false)) return p;
    await sleep(250);
  }
  return A;
}
const same = async what => {
  // the guests follow the creator's clock: hold the creator's clock, wait until every browser stands at that reading
  let s = [];
  const C0 = await clockPage();
  await C0.page.evaluate(() => globalThis.__wyllsDemo.online.hold());
  try {
    for (let k = 0; k < 80; k++) { s = await Promise.all(P.filter(p => !p.gone).map(snap)); if (new Set(s.map(x => x.wall)).size === 1 && new Set(s.map(x => x.applied)).size === 1) break; await sleep(250); }
  } finally { await C0.page.evaluate(() => globalThis.__wyllsDemo.online.thaw()); }
  if (new Set(s.map(x => x.wall)).size !== 1) say('     debug', JSON.stringify(await Promise.all(P.filter(p => !p.gone).map(p => p.page.evaluate(() => ({ problems: globalThis.__wyllsMatch.problems(), debug: globalThis.__wyllsMatch.debug() })).catch(e => String(e))))));
  const key = x => JSON.stringify({ turn: x.turn, castles: x.castles, result: x.result, prize: x.prize, pacts: x.pacts, seats: x.seats });
  return check(new Set(s.map(key)).size === 1, `${what}: every browser holds the same war (turn ${s.map(x => x.turn).join('/')}, wall ${s.map(x => x.wall).join('/')})`) ? s[0] : s[0];
};
await same('at the start');
await shot(A.page, '5-start-a'); await shot(P[1].page, '5-start-b');

// ---------------------------------------------------------------- 4. build and march, each
// (B-1, verify-online-match) the page's OWN Build buttons — the order bar's Build, a building, a tile row — no test hook
for (const p of P) {
  const before = await p.page.evaluate(() => globalThis.__wyllsMatch.snapshot().then(x => x.applied));
  for (const c of await p.page.locator('[data-act="drawer-close"]').all()) await c.click({ timeout: 2_000 }).catch(() => {});
  // (the order bar's Build on a wide screen; on a phone the welcome sheet stands over the bar and "Open the build list" opens
  //  the same building fan — the way a player gets there)
  const bar = p.page.locator('[data-act="hand-pop"][data-pop="build"]').first();
  if (await bar.isVisible().catch(() => false)) await bar.click({ timeout: 20_000 });
  else await p.page.locator('#war-next').click({ timeout: 20_000 });
  await p.page.locator('button.fan-tok[data-act="build"]').first().click({ timeout: 20_000 });
  await p.page.locator('button.plot-row[data-act="plot-here"]').first().click({ timeout: 20_000 });
  let after = before;
  for (let k = 0; k < 40 && after < before + 2; k++) { await sleep(250); after = await p.page.evaluate(() => globalThis.__wyllsMatch.snapshot().then(x => x.applied)); }
  const toast = await p.page.evaluate(() => [...document.querySelectorAll('.toast, [role="alert"]')].map(e => e.innerText.replace(/\n/g, ' ')).join(' | '));
  check(after >= before + 2 && !/No in-game key|ゲーム内の鍵|did not work|うまくいきません/i.test(toast), `person ${p.i + 1}: the page's own Build (tile + building) went into the shared list (#${before} → #${after}${toast ? `; ${toast.slice(0, 120)}` : ''})`);
  await shot(p.page, `5b-built-by-button-${p.i + 1}`);
}
for (const p of P) await p.page.evaluate(() => { const d = document.querySelector('#wylls-online details'); if (d) d.open = true; });
for (const p of P) {
  const to = (p.i + 1) % 6;
  await p.page.locator(`#wylls-online [data-online-to="${to}"]`).click();
  const before = await p.page.evaluate(() => globalThis.__wyllsMatch.snapshot().then(x => x.applied));
  await p.page.locator('#wylls-online [data-online-march]').click();
  let after = before;
  for (let k = 0; k < 20 && after === before; k++) { await sleep(250); after = await p.page.evaluate(() => globalThis.__wyllsMatch.snapshot().then(x => x.applied)); }
  check(after > before, `person ${p.i + 1}: the march (panel: ${NAMES[to]} → March on their castle) went into the shared list (#${after})`);
}
await sleep(1_500);
const skip = async (k, ms = 600) => { for (let j = 0; j < k; j++) { const C0 = await clockPage(); await C0.page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(ms); } };
await skip(3);
let s1 = await same('after the builds and marches');
for (let n = 0; n < N; n++) {
  const v = (s1.seats ?? []).find(x => x.nation === n);
  check(!!v && v.plots.length + v.queue.length > 0, `${NAMES[n]} built (plots ${v?.plots.length}, queue ${v?.queue.length})`);
  check(!!v && v.marches > 0, `${NAMES[n]} marched (${v?.marches})`);
}
await shot(A.page, '6-built-a'); await shot(P[1].page, '6-built-b');

// ---------------------------------------------------------------- 5. diplomacy in two clicks, person to person
await skip(8);
const B = P[1];
const unfold = page => page.evaluate(() => {
  const w = document.querySelector('[data-act="wait-toggle"][aria-expanded="true"]'); if (w) w.click();
  const c = document.getElementById('demo-goal'); if (c?.classList.contains('folded')) c.querySelector('[data-dg="fold"]')?.click();
});
await unfold(A.page); await unfold(B.page);
await sleep(400);
await A.page.locator('#demo-goal [data-pact-nation="1"]').first().scrollIntoViewIfNeeded().catch(() => {});
await shot(A.page, '7-before-pact');
await A.page.locator('#demo-goal [data-pact-nation="1"]').first().click({ timeout: 15_000 });
await A.page.locator('#war-pact-card [data-wp="ally"]').click();
await A.page.locator('#war-pact-card [data-wp="share"][data-wp-share="35"]').click();
await sleep(1_200);
const offered = await B.page.evaluate(() => (globalThis.__wyllsMatch.snapshot()));
const offerLine = B.page.locator('#demo-goal [data-wp-offer]').first();
await skip(1);
await offerLine.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
check(await offerLine.count() > 0, `Borealis's page shows Aster's offer: "${(await offerLine.innerText().catch(() => '')).replace(/\n/g, ' ')}"`);
await shot(B.page, '7-offer-b');
await offerLine.locator('[data-wp="accept"]').click().catch(() => {});
await skip(2);
const s2 = await same('after the alliance');
check(s2.pacts.some(p => p[1] === 'ally' && ((p[2] === 0 && p[3] === 1) || (p[2] === 1 && p[3] === 0)) && p[4] === 35), `Aster and Borealis are allied at 35% on every browser (${JSON.stringify(s2.pacts)})`);
void offered;

// ---------------------------------------------------------------- 6. reload / leave mid-match
if (opt.reload) {
  await B.page.reload();
  await B.page.locator('[data-online-phase="play"]').waitFor({ state: 'attached', timeout: 90_000 }).catch(() => {});
  await sleep(3_000);
  check(await seatOf(B) === 1, 'after a reload Borealis is back in the same seat');
  await same('after a reload');
}
if (opt['reload-creator']) {
  await A.page.reload();
  await A.page.locator('[data-online-phase="play"]').waitFor({ state: 'attached', timeout: 120_000 }).catch(() => {});
  await sleep(3_000);
  check(await seatOf(A) === 0, 'after the creator reloads, Aster is back in the same seat (the clock went on with the next person)');
  check(!(await A.page.evaluate(() => globalThis.__wyllsMatch.clock())), 'the reloaded creator rejoined as a guest');
  await same('after the creator reloaded');
}
if (opt.leave && N >= 3) {
  const C = P[2];
  await C.context.close();
  C.gone = true;
  await sleep(33_000);
  await skip(2);
  await same('after Cinder left');
}

// ---------------------------------------------------------------- 7. to the end: the same result, the same prize
for (let k = 0; k < 60; k++) {
  await skip(1, 500);
  const over = await (await clockPage()).page.evaluate(async () => !!(await globalThis.__wyllsMatch.snapshot()).result);
  if (over) break;
}
await sleep(2_500);
const end = await same('at the end');
check(!!end.result, `the war ended (${JSON.stringify(end.result)})`);
check(!!end.prize && end.prize.state === 'paid' && end.prize.paid.reduce((a, b) => a + b, 0) === 100_000_000 && end.prize.paid.every(x => x >= 0), `the prize from Wylls: ${JSON.stringify(end.prize)} — 100 in all, nobody below zero`);
const live = P.filter(p => !p.gone);
for (const p of live) await p.page.locator('#demo-result .dw-card').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
await sleep(1_000);
for (const p of live) {
  const r = await p.page.evaluate(() => {
    for (const c of document.querySelectorAll('#demo-result .dw-card')) c.classList.add('dw-on');
    document.querySelector('#demo-result .dw-reveal')?.scrollIntoView({ block: 'center' });
    const settle = document.querySelector('#demo-result [data-pot="settle"]');
    return { reveal: document.querySelector('#demo-result .dw-reveal')?.innerText ?? '', settle: settle?.innerText ?? '', winners: settle?.dataset.potWinners ?? null, line: document.querySelector('#demo-goal [data-pot]')?.innerText ?? '' };
  });
  const others = [0, 1, 2].slice(0, N).filter(n => n !== p.i);
  check(others.every(n => new RegExp(`${NAMES[n]} — (Human|人間)`).test(r.reveal)), `person ${p.i + 1}'s Mask-Off names the other people: ${others.map(n => NAMES[n]).join(', ')}`);
  check(!new RegExp(`${NAMES[p.i]} — (Human|人間)`).test(r.reveal), `person ${p.i + 1}'s own seat is "You", not "Human"`);
  check(/AI “|AI『/.test(r.reveal), `person ${p.i + 1}: a built-in personality is named`);
  check(r.winners === end.prize.winners.join(' '), `person ${p.i + 1}'s prize line names the same winners (${r.winners}): "${r.settle.replace(/\n/g, ' ')}"`);
  check(!/entry|net |stake|takes all|参加費|参加 \d|差し引き|総取り|ポット/i.test(r.settle + r.line), `person ${p.i + 1}: no entry / net / stake word in the prize line`);
  await shot(p.page, `8-maskoff-${p.i + 1}`);
}
for (const p of P.filter(x => !x.gone)) check(p.errors.length === 0, `person ${p.i + 1}: no page error${p.errors.length ? `: ${p.errors.slice(0, 2).join(' | ')}` : ''}`);
if (RELAY) for (const p of P.filter(x => !x.gone)) check(p.offsite.length === 0, `person ${p.i + 1}: no request off this computer (${p.offsite.length}${p.offsite.length ? `: ${p.offsite.slice(0, 2).join(' ')}` : ''})`);
facts.relay = relayLog;
facts.desync = await Promise.all(live.map(p => p.page.evaluate(() => globalThis.__wyllsMatch.desync())));
say('facts', JSON.stringify(facts));
if (opt.shots) writeFileSync(`${opt.shots}/${tag}-facts.json`, JSON.stringify({ facts, fails }, null, 1));
await browser.close();
await srv.close();
if (fails.length) { say(`FAILED ${fails.length}`); process.exit(1); }
say('online match check passed');
