#!/usr/bin/env node
// The walletless demo's single-player goal, played to its end in headless Chromium (playwright-core): the built dist/
// AT the Pages host name (routed in the browser, as smoke.mjs --origin), a fresh profile, no wallet extension.
//
//   node smoke-goal.mjs --path win|lose [--nation 3] [--lang en|ja] [--fast 4] [--shots DIR] [--reload]
//                       [--origin https://r0ze998.github.io --prefix /wylls/] [--url https://r0ze998.github.io/wylls/]
//                       [--mobile [--view 375x667]]  (--view: the phone's size with --mobile, default 390x844)
//
// win   the page's own controls only: train (village drawer), form hosts, open a march (Hosts → March), press the goal
//       card's "March here" on a rival castle, seal and send — until the result screen says Victory.
//       --nation (0 Aster … 5 Fjordal; default 3, Dunmar): this page-driven player is far slower than the measured castle
//       player (goal-playtest `active`, 54–55 turns: PLAY-DEMO §2c) — it presses real controls, one target a look, and
//       the wall clock runs on while it does. Measured on main e628b57b6 (after #532, the demo's Fjordal at × 1.0),
//       --fast 4, 6–11 games side by side (fix-smoke-goal): Dunmar 65/65/65 turns, Cinder 65/66/69 (83 with --reload) —
//       always a win, far before the first rival win (science at 108–109); Ember 67/68/68, a win, but Aster's castles
//       win against Ember at 73 (PLAY-DEMO §2); Aster 84/89; Fjordal won at 102, lost at 109 (and at 108 in
//       merge-queue-56); Borealis lost at 108/109: a race with the rivals' science that the wall clock decides. So a
//       win is REQUIRED of Cinder and Dunmar only (RELIABLE); with another nation the game must still end and show its
//       result screen, and the result is said, not failed (owner Q-MQ56-1 (a): #532's result is as intended).
// lose  join and do nothing: the AI nations' waves reach the goal first — until the result screen says Defeat.
// --fast N  the waits run N times faster: while no march of the player's is out it steps the world's clock a turn at a
//           time (__wyllsDemo.skip: the demo's clock, the one its save reads, so --reload replays it) instead of waiting 12 s.
//           1 = real time.
// --reload  once the player's nation holds a captured castle (win) or a rival does (lose), reload the page mid-hold:
//           the castles, their holders and every hold timer must be what they were (the save, #308).
// --url     play a LIVE deployment instead of dist/ (the independent verifier's run on GitHub Pages).
// Always: no wallet prompt, no request leaves the host (0 service requests: every /h /gw read answered in the page),
// no console / page / HTTP error, the result screen shows the time and "Play again" starts a new world.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, path: { type: 'string', default: 'win' }, nation: { type: 'string', default: '3' },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '4' }, shots: { type: 'string' }, reload: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' }, url: { type: 'string' },
  minutes: { type: 'string', default: '60' }, headed: { type: 'boolean', default: false }, mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '390x844' },
} });
const JA = opt.lang === 'ja', FAST = Math.max(1, Number(opt.fast) || 1), WIN = opt.path === 'win';
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// (fix-smoke-goal) the nations whose win path this player wins with a wide margin — see --nation above
const RELIABLE = new Set([2, 3]), MUST_WIN = WIN && RELIABLE.has(Number(opt.nation));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.path}-${opt.lang}${opt.mobile ? `-mobile${opt.view === '390x844' ? '' : `-${opt.view}`}` : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };

// ------------------------------------------------------------------ the host: dist/ at the Pages origin, or a live URL
const pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const base = opt.url ?? `${new URL(opt.origin).origin}${pre}`;
const hostOrigin = new URL(base).origin;
const offsite = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (opt.url) return r.continue();
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  const nf = normalize(join(root, '404.html'));
  return r.fulfill({ status: 404, contentType: TYPES['.html'], body: await readFile(nf).catch(() => 'not found') });
}

const browser = await chromium.launch(muted({ headless: !opt.headed }));
const [vw, vh] = opt.view.split('x').map(Number);
const view = opt.mobile ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
const page = await context.newPage();
// (demo-design-batch, Q-LP32-3: what the page showed of the warnings — the goal card's flash and a warning notice over the
//  map — is noted as it happens, so that a short-lived toast is not missed between two looks)
await page.addInitScript(() => {
  // (fix-loop35: kept in sessionStorage across --reload, so what was told before the reload still counts)
  let kept = null;
  try { kept = JSON.parse(sessionStorage.getItem('__dgSeen') ?? 'null'); } catch { kept = null; }
  const seen = globalThis.__dgSeen = kept ?? { flash: 0, toasts: [], dg: [], onsets: [] };
  // (fix-loop35, loop-play35 BREAK-1: every goal notice as it comes, and what came with each start of the card's flash —
  //  a capture's notice must never start it)
  const ids = new Set(seen.dg.map(x => x.id)), recent = [];
  let was = false;
  const look = () => {
    const on = !!document.getElementById('demo-goal')?.classList.contains('dg-flash');
    if (on) seen.flash++;
    for (const e of document.querySelectorAll('#feed > *')) { const t = e.textContent.replace(/\s+/g, ' ').trim(); if (/Warning:|警告：|under attack|攻められています|You lost .*castle|奪われました|取られました|You took|を奪いました|取り返しました/.test(t) && !seen.toasts.includes(t)) seen.toasts.push(t.slice(0, 200)); }
    const FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS;
    for (const x of FS?.feed ?? []) if (String(x.id).startsWith('dg:') && !ids.has(x.id)) { ids.add(x.id); seen.dg.push({ id: x.id, kind: x.demoGoal, lead: x.lead }); recent.push({ id: x.id, at: Date.now() }); }
    if (on && !was) seen.onsets.push(recent.filter(r => Date.now() - r.at < 2_000).map(r => r.id));
    was = on;
    try { sessionStorage.setItem('__dgSeen', JSON.stringify(seen)); } catch { /* no storage: this page only */ }
  };
  setInterval(look, 300);
});
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('dialog', d => { problems.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });

const W = () => page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return { s: live.summary(), g: live.goal() }; }).then(r => { noteCaptures(r.g); return r; });
// (fix-loop35) the player's captures seen in the goal record: `nation:since` (since = the clash's bell, the notice's key)
const captured = new Set();
let lastGoal = null;
function noteCaptures(g) {
  if (!g) return;
  // (fix-smoke-goal: not a capture first seen in a record that has the result — the 4th castle taken in the winning turn:
  //  the page tells nothing once the game is decided, goalhud.mjs `goalAlerts` returns none with g.result)
  if (lastGoal && lastGoal.posted === g.posted && !g.result) for (const c of g.castles) { const w = lastGoal.castles.find(x => x.nation === c.nation); if (w && w.holder !== g.player && c.holder === g.player) captured.add(`${c.nation}:${c.since}`); }
  lastGoal = g;
}
const WALLET_PROMPT = /connect a wallet|No wallet found|Install a Solana wallet|ウォレットをつな|ウォレットが見つかりません|ウォレットを入れて|choose your key first|Choose your key|自分の鍵を選/;   // (p2-w4-guest-join-jp-audit: with the reworded prompt — \"key\", Q-P1AO-5 — beside the earlier words)
async function noWalletPrompt(step) {
  const text = await page.locator('body').innerText().catch(() => '');
  const hit = WALLET_PROMPT.exec(text)?.[0] ?? null, buttons = await page.locator('[data-act="connect"]').count();
  check(!hit && buttons === 0, `${step}: no wallet prompt${hit || buttons ? ` (FOUND "${hit}", ${buttons})` : ''}`);
}
async function press(sel, { timeout = 8_000 } = {}) {
  const l = page.locator(sel).first(), t0 = Date.now();
  for (;;) {
    try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1_500 }); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); }
  }
}
// (fix-rwp, D-rec-winpaths-1: since bld-impl-1 (12-05) a Build button opens the map's tile lens and sends nothing; the lens
//  card's first row — "plot-here", the best tile, the quick buttons' own choice (Q-BLD-11) — places it, as smoke-plots.mjs
//  P2b does. Before, every Build here logged "NOT SENT" and the smoke played without buildings.)
async function pressBuild(sel, timeout = 2_000) {
  if (!(await press(sel, { timeout }))) return false;
  return press('#hand-pop [data-act="plot-here"]', { timeout: 4_000 });
}
// (fix-rwp, owner Q-RWP-1: the result screen takes Escape as "Keep looking" — an Escape meant for a drawer, sent as the game
//  was judged, closed rec-winpaths' Defeat screen before the smoke could see it. No Escape while it stands.)
async function escKey() {
  if (await page.locator('#demo-result').count().catch(() => 0)) return;
  await page.keyboard.press('Escape').catch(() => {});
}
const tab = async name => {
  const open = await page.evaluate(n => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return FS?.tab === n && document.getElementById('panel')?.dataset.drawer === 'open'; }, name);
  return open || press(`#tabs [data-tab="${name}"]`);
};
const unfold = key => page.evaluate(k => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d && !d.open) d.open = true; return !!d; }, key);
const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(o => ({ name: o.name, ok: o.ok, code: o.code ?? null })));
async function order(what, name, doIt) {
  const before = (await orders()).length;
  let pressed = false;
  for (let attempt = 0; attempt < 3 && !pressed; attempt++) {
    if (attempt) { await escKey(); await press('[data-act="drawer-close"]', { timeout: 1_500 }); await sleep(600); }
    pressed = await doIt();
  }
  if (!pressed) { say(`    ${what}: NOT PRESSED`); return false; }
  for (let i = 0; i < 60; i++) { if ((await orders()).length > before) break; await sleep(100); }
  const o = (await orders()).slice(before).find(x => x.name === name);
  say(`    ${what}: ${o ? (o.ok ? 'accepted' : `REFUSED ${o.code}`) : 'NOT SENT'}`);
  return !!o?.ok;
}
async function fillAndSubmit(formId, fold, unit, field, n, timeout = 20_000) {
  const t0 = Date.now();
  for (;;) {
    await tab('holding'); await unfold(fold);
    const ok = await page.evaluate(([id, unit, field, n]) => {
      const f = document.getElementById(id); if (!f) return false;
      const r = f.querySelector(`input[name="unit"][value="${unit}"]`); if (!r) return false;
      r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
      f.elements[field].value = String(n); f.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
      b.scrollIntoView({ block: 'center' }); b.click(); return true;
    }, [formId, unit, field, n]);
    if (ok) return true;
    if (Date.now() - t0 > timeout) return false;
    await sleep(300);
  }
}
const train = n => order(`train ${n} Spearmen`, 'Train', () => fillAndSubmit('hp-train', 'v-train', 0, 'n', n));
const muster = n => order(`form a host of ${n} Spearmen`, 'Muster', () => fillAndSubmit('hp-muster', 'v-muster', 0, 'troops', n));
/** A march from the page: Hosts → the host's March → the goal card's "March here" on the castle → seal and send. */
// (a phone starts with the goal card folded, #321: a player presses "Show" first — demo-phone-layout; before, --mobile read a
//  folded card and found no "March here")
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', { timeout: 4_000 }); await sleep(400); } };
const sheets = [];
let reinforces = 0, mineNation = null;
const marchCastle = (host, c) => order(`march host ${host} on ${c.nation}'s castle (${c.p},${c.q}/${c.tile}) from the goal card`, 'Depart', async () => {
  await tab('hosts');
  if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) return false;
  await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
  await showGoal();
  // (demo-design-batch: the order sheet's nearby destinations name the flag castles — Q-LP33-2 — and the goal card offers
  //  "March here" on every castle while a march is composed, the held ones too — Q-LP33-1)
  // (the card is drawn again at its next look, ≤ 0.7 s after the order sheet opens)
  // (fix-smoke-goal: under load the look came later than 4 s and the sheet was noted with no button at all)
  await page.locator('#demo-goal li[data-castle] [data-act="dest-quick"]').first().waitFor({ timeout: 10_000 }).catch(() => {});
  await sleep(800);
  sheets.push(await page.evaluate(() => ({ quick: [...document.querySelectorAll('.quick-dest button')].map(b => b.textContent.trim()), go: document.querySelectorAll('#demo-goal li [data-act="dest-quick"]').length,
    // (fix-smoke-goal: per castle row, and the card's other march buttons by what they are — see the Q-LP33-1 check)
    rows: [...document.querySelectorAll('#demo-goal li[data-castle]')].map(li => li.querySelectorAll('[data-act="dest-quick"]').length),
    raid: document.querySelectorAll('#demo-goal li[data-dg-rivalwork] [data-act="dest-quick"][data-dg-raid]').length,
    roads: document.querySelectorAll('#demo-goal li[data-dg-rivalwork]').length, reinforce: document.querySelectorAll('#demo-goal li [data-dg-reinforce]').length })));
  if (c.holder === mineNation) reinforces++;
  if (!(await press(`#demo-goal li[data-castle="${c.nation}"] [data-act="dest-quick"]`, { timeout: 6_000 }))) { say('      (no "March here" on the goal card)'); return false; }
  await sleep(500);
  return press('[data-act="march-send"]:not([disabled])', { timeout: 20_000 });
});
/** Wait `turns` turns: real time, or with --fast the world's own test step every 12 s / FAST. */
async function wait(turns = 1) {
  // (never while a march of the player's is out: the page reveals it itself in its arrival turn, which a step could skip)
  for (let i = 0; i < turns; i++) {
    const out = await page.evaluate(async () => ((await globalThis.__wyllsDemo.world()).summary().me?.marches.length ?? 0) > 0);
    if (FAST <= 1 || out) { await sleep(12_000); continue; }
    await sleep(12_000 / FAST);
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  }
}
const castlesText = g => g.castles.map(c => `${c.nation}:${c.holder ?? '-'}@${c.since}`).join(' ');

// ------------------------------------------------------------------ load → pick a nation → the village
say(`demo goal smoke (${opt.path}, ${opt.lang}, nation ${opt.nation}, fast ×${FAST}): ${base}`);
const t0 = Date.now();
await page.goto(base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await noWalletPrompt('the nation picker');
// (fix-smoke-goal: all of the card's text, as at the village below — a phone shows the card folded on the picker too
//  ("Goal: win by any one path · Show"), and --mobile failed here on the visible text alone)
const preCard = (await page.locator('#demo-goal').textContent().catch(() => '')).replace(/\s+/g, ' ');
check(JA ? /旗の城/.test(preCard) : /flag castles/.test(preCard), `the goal card is on the picker: "${preCard.slice(0, 120)}"`);
check(!/season|シーズン/i.test(preCard), 'the goal card never says "season"');
await shot(page, '01-picker');
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let start = null;
for (let i = 0; i < 120 && !(start?.g.posted); i++) { await sleep(250); start = await W(); }
check(start?.g.posted !== null && start?.g.player === Number(opt.nation), `joined: the goal is posted at turn ${start?.g.posted} for nation ${start?.g.player}`);
await sleep(2500);
await noWalletPrompt('the village');
await showGoal();
const card = (await page.locator('#demo-goal').textContent())   // (all of it: on a phone the welcome drawer folds the card's body away, dg-auto-fold)
  .replace(/\s+/g, ' ');
const H = start.g.rules.holdBells;
check(/3/.test(card) && card.includes(JA ? `${H}ターン` : `${H} turns`), `the goal card states the goal (3 castles, ${H} turns): "${card.slice(0, 160)}"`);
check((await page.locator('#demo-goal li[data-castle]').count()) === 6, 'the goal card lists the six flag castles');
await shot(page, '02-village');

// ------------------------------------------------------------------ play
const deadline = Date.now() + Number(opt.minutes) * 60_000;
let reloaded = !opt.reload, result = null, built = 0, tries = 0, marches = 0;
const dest = new Map();
while (Date.now() < deadline) {
  const { s, g } = await W();
  if (g.result) { result = g.result; break; }
  const mine = g.player, me = s.me, b = s.turn;
  mineNation = mine;
  // --reload: mid-hold (a hold is counting), the page is loaded again and must show the same castles and timers
  const counting = g.progress.find(x => (WIN ? x.nation === mine : x.nation !== mine) && x.castles.some(c => c.longAt > b && b - c.from >= 2));
  if (!reloaded && counting) {
    reloaded = true;
    const before = castlesText(g), turnBefore = b;
    await shot(page, '05-before-reload');
    await page.reload();
    await page.locator('#demo-goal li[data-castle]').first().waitFor({ timeout: 30_000 });
    const after = await W();
    const same = after.g.castles.every((c, i) => c.holder === g.castles[i].holder && c.since === g.castles[i].since);
    check(same && after.g.posted === g.posted && after.s.turn >= turnBefore, `reload mid-hold (turn ${turnBefore} → ${after.s.turn}): castles, holders and hold starts kept (${before} | ${castlesText(after.g)})`);
    const p0 = g.progress.find(x => x.nation === counting.nation), p1 = after.g.progress.find(x => x.nation === counting.nation);
    check(p1 && p1.castles.length === p0.castles.length && p1.castles.every((c, i) => c.from === p0.castles[i].from && c.longAt === p0.castles[i].longAt), `the hold timers of ${counting.nation} survive the reload (${JSON.stringify(p1?.castles.map(c => [c.from, c.longAt]))})`);
    await shot(page, '06-after-reload');
    continue;
  }
  if (WIN && me) {
    // the economy and the army, through the village drawer: a farm and an ore mine first, then Spearmen
    // (an ore mine first: ore pays for Spearmen; then a farm. A build the page will not take now is tried again next turn, 6 times at most)
    if (built < 2 && tries++ < 6) { const item = built === 0 ? 3 : 0; if (await order(`build ${item === 0 ? 'a farm' : 'an ore mine'}`, 'Build', async () => { await tab('holding'); await unfold('v-build'); return pressBuild(`#hp-build [data-act="build"][data-item="${item}"]:not([disabled])`, 3_000); })) built++; }
    const food = me.stores[0], ore = me.stores[3], gold = me.stores[5];
    const can = Math.floor(Math.min(food / 60, ore / 20, gold / 10)) * 100;
    if (can >= 200) await train(Math.min(can, 1000));
    const { s: s2 } = await W();
    if (s2.me.reserve[0] >= 200 && s2.me.state === 2) await muster(s2.me.reserve[0]);
    // march: defend a captured castle nobody of ours stands on, else the nearest rival castle the ready hosts outnumber
    const { s: s3, g: g3 } = await W(), m3 = s3.me;
    const onCastle = h => g3.castles.some(c => c.p === h.province[0] && c.q === h.province[1] && c.tile === h.tile);
    const ready = m3.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= 74 && h.readyBell <= s3.turn && !m3.marches.some(x => x.host === h.id) && h.troops >= 100 && !onCastle(h)).sort((a, c) => c.troops - a.troops);
    const foes = await page.evaluate(async cs => { const live = await globalThis.__wyllsDemo.world(); return cs.map(c => live.province(c.p, c.q).entries.filter(e => e.state === 1 && e.tile === c.tile && e.faction !== c.me).reduce((a, e) => a + Math.floor(e.troops / 1000), 0)); }, g3.castles.map(c => ({ ...c, me: mine })));
    const ours = await page.evaluate(async cs => { const live = await globalThis.__wyllsDemo.world(); return cs.map(c => live.province(c.p, c.q).entries.filter(e => e.state === 1 && e.tile === c.tile && e.faction === c.me).reduce((a, e) => a + Math.floor(e.troops / 1000), 0)); }, g3.castles.map(c => ({ ...c, me: mine })));
    const coming = c => m3.marches.some(x => dest.get(x.host) === c.nation);
    const targets = [...g3.castles.map((c, i) => ({ ...c, i })).filter(c => c.holder === mine && c.nation !== mine && ours[c.i] < 150 && !coming(c)),
      ...g3.castles.map((c, i) => ({ ...c, i })).filter(c => c.nation !== mine && c.holder !== mine && !coming(c) && !dest.get(`far${c.nation}`))];
    for (const c of targets) {
      const want = c.holder === mine ? 1 : foes[c.i] * 1.3 + 50;
      if (ready.reduce((a, h) => a + h.troops, 0) < want) continue;
      let sent = 0;
      while (sent < want && ready.length) {
        const h = ready.shift();
        if (await marchCastle(h.id, c)) { sent += h.troops; marches++; dest.set(h.id, c.nation); if (marches === 1) await shot(page, '03-first-march'); }
        else { dest.set(`far${c.nation}`, true); break; }
      }
      break;
    }
    await press('[data-act="drawer-close"]', { timeout: 1_000 });
  }
  const { g: g4, s: s4 } = await W();
  say(`  turn ${s4.turn - g4.posted}: castles ${castlesText(g4)}; mine ${g4.progress.find(x => x.nation === mine)?.captured ?? 0}; rivals ${g4.progress.filter(x => x.nation !== mine && x.captured).map(x => `${x.nation}:${x.captured}/${x.reachAt === null ? '-' : x.reachAt - s4.turn}`).join(' ')}`);
  if ((s4.turn - g4.posted) % 10 === 0) await shot(page, `04-turn-${String(s4.turn - g4.posted).padStart(3, '0')}`);
  await wait(1);
}

// ------------------------------------------------------------------ the warnings and the castle rows (demo-design-batch)
{
  const seen = await page.evaluate(() => ({ ...globalThis.__dgSeen, feed: (globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS?.feed ?? []).filter(x => String(x.id).startsWith('dg:')).map(x => ({ id: x.id, text: x.text, words: x.words })) }));
  say(`  warnings in the feed: ${seen.feed.length} (${seen.feed.map(x => x.id).join(', ')}); toasts seen ${seen.toasts.length}; flash looks ${seen.flash}`);
  for (const t of seen.toasts.slice(0, 6)) say(`    toast: ${t}`);
  // (a reload empties the page's memory of them: the feed is memory only; the toasts and the flash were noted as they came)
  const kinds = new Set([...seen.feed.map(x => String(x.id).split(':')[1]), ...seen.toasts.map(t => (/3 of 3|3つすべて/.test(t) ? 'full' : /Warning:|警告：/.test(t) ? 'near' : 'castle'))]);
  if (!WIN) {
    check(kinds.has('near') || kinds.has('full'), `Q-LP32-3: the player was warned of a rival at 2/3 or 3/3 (${[...kinds].join(',')})`);
    check(seen.toasts.length > 0, `Q-LP32-3: a warning stood as a notice over the map (${seen.toasts.length})`);
    check(seen.flash > 0, 'Q-LP32-3: the goal card flashed');
  }
  check(!seen.feed.some(x => /season|シーズン/i.test(`${x.words?.en ?? ''} ${x.words?.ja ?? ''}`)), 'the warnings never say "season"');
  // (fix-loop35, loop-play35 BREAK-1) the player's captures: each one told as a capture, never as an attack on it, and
  // no start of the card's flash brought only capture notices
  {
    const took = seen.dg.filter(x => /^dg:took:/.test(x.id)), att = new Set(seen.dg.filter(x => /^dg:att:/.test(x.id)).map(x => x.id.slice(7)));
    say(`  captures told: ${took.map(x => x.id).join(', ') || 'none'}; attacks told: ${[...att].join(', ') || 'none'}; flash starts ${JSON.stringify(seen.onsets.slice(0, 8))}`);
    if (WIN) check(took.length > 0 && took.length >= captured.size, `BREAK-1: every capture is told as a capture (${took.length} notices, ${captured.size} captures: ${[...captured].join(',')})`);
    check(![...captured].some(k => att.has(k)), `BREAK-1: no capture is told as "under attack" (${[...captured].filter(k => att.has(k)).join(',') || 'none'})`);
    check(took.every(x => x.lead === false), 'BREAK-1: a capture notice does not lead');
    check(seen.onsets.every(o => !o.length || o.some(id => !/^dg:took:/.test(id))), `BREAK-1: no flash started for a capture alone (${JSON.stringify(seen.onsets.filter(o => o.length && o.every(id => /^dg:took:/.test(id))))})`);
  }
  if (WIN && sheets.length) {
    // (fix-smoke-goal: the rule is one "March here" on EACH of the six castle rows, not six march buttons in the card's
    //  lists. Since the great work (item21, 42b46f94a) a rival's work row carries its own march button while a march is
    //  composed — "Raid <nation>'s road" (goalhud.mjs economyRows, data-dg-raid), one per rival that favours the great
    //  work and is listed: 1 as Fjordal (Cinder), up to 2 as another nation (Cinder and Fjordal). The old `go === 6`
    //  counted those too and read 7. Every march button in the card's lists must be a castle's or a raid's.)
    check(sheets.every(x => x.rows.length === 6 && x.rows.every(n => n === 1)), `Q-LP33-1: "March here" on each of the six castle rows while a march is composed (${sheets.map(x => x.rows.join('')).join(',')})`);
    check(sheets.every(x => x.go === 6 + x.raid && x.raid <= x.roads), `Q-LP33-1: the card's other march buttons are the rival great works' "Raid … road" only (all/raid/rival works: ${sheets.map(x => `${x.go}/${x.raid}/${x.roads}`).join(',')})`);
    check(sheets.some(x => x.quick.some(q => (JA ? /の城/ : /'s castle/).test(q))), `Q-LP33-2: the order sheet lists the flag castles by name (${JSON.stringify(sheets[0].quick.slice(0, 6))})`);
    say(`  reinforcing marches from the card: ${reinforces}; sheets ${JSON.stringify(sheets.slice(0, 3))}`);
  }
}

// ------------------------------------------------------------------ the result screen
check(!!result, `the game ended: ${JSON.stringify(result)}`);
// (fix-smoke-goal, Q-MQ56-1 (a): a win is required of the RELIABLE nations only; another nation's race with the rivals'
//  science is said as it ended — the result screen is then checked for the result the game has)
if (WIN && !MUST_WIN) say(`note the win path as nation ${opt.nation} is a close race (not one of ${[...RELIABLE].join(', ')}): it ended ${result?.state}${result?.paths ? ` (${result.paths.map(x => `${x.path}: ${x.nations.join('+')}`).join('; ')})` : ''} — not a failure either way`);
else check(result?.state === (WIN ? 'won' : 'lost'), `the ${opt.path} path ends in ${WIN ? 'a win' : 'a loss'} (${result?.state})`);
const WON = MUST_WIN || (WIN && result?.state === 'won');
const box = page.locator('#demo-result');
const shown = await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false);
check(shown, 'the result screen is shown');
const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
const want = WON ? (JA ? /勝利/ : /Victory/) : (JA ? /敗北/ : /Defeat/);
check(want.test(txt) && (JA ? /かかった時間/ : /Time:/).test(txt) && (JA ? /もう一度遊ぶ/ : /Play again/).test(txt), `the result screen: "${txt}"`);
check(!/season|シーズン/i.test(txt), 'the result screen never says "season"');
const g5 = (await W()).g;
say(`  result after ${result ? result.bell - g5.posted : '?'} turns (${result ? (((result.bell - g5.posted) * 12) / 60).toFixed(1) : '?'} min at the demo clock); ${marches} marches from the page`);
await shot(page, '07-result');
await noWalletPrompt('the result screen');
// Play again: a new world (the save cleared), the picker again, no question asked
await page.locator('#demo-result [data-demo-reset="now"]').click();
await page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => check(true, 'Play again: a new world, the nation picker again'), () => check(false, 'Play again: a new world, the nation picker again'));
const again = await W();
check(again.g.posted === null && again.g.result === null && !again.s.me, `Play again cleared the game (posted ${again.g.posted}, result ${JSON.stringify(again.g.result)})`);
check(!(await page.locator('#demo-result').count()), 'no result screen on the new world');
await shot(page, '08-play-again');

// ------------------------------------------------------------------ the request log
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked);
const errors = await page.evaluate(() => globalThis.__wyllsDemo.log.errors);
check(offsite.length === 0, `no request left the host (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
check(blocked.length === 0, `the page asked for no other origin (${blocked.length})`);
check(errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors / dialogs${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const out = { path: opt.path, lang: opt.lang, nation: Number(opt.nation), fast: FAST, result, turns: result ? result.bell - g5.posted : null, marches, wallMs: Date.now() - t0, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-result.json`, JSON.stringify(out, null, 1));
say(JSON.stringify(out));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
