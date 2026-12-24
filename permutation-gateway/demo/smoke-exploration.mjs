#!/usr/bin/env node
// item ㉑ — the walletless demo's EXPLORATION win path (the unexplored marker), played to its end in headless Chromium
// (playwright-core): the built dist/ AT the Pages host name (routed in the browser, as smoke-economy.mjs), a fresh
// profile, no wallet extension.
//
//   node smoke-exploration.mjs [--nation 1] [--lang en|ja] [--fast 4] [--shots DIR] [--reload] [--mobile] [--after N]
//
// --after N (fix-loop46, loop-play46 nit-1): after the result screen, "Keep looking" and N more turns; the card's marker
// part and the map's marker label stay at the result's count (65/65, never past it), with no march advice or
// "keep sending troops", then Play again as before.
//
// The page's own controls only: build a farm, an ore mine, a farm (village drawer → Build), train what the stores pay
// for and form hosts at home; once the hosts at home make 300 troops, compose a march for each (Hosts → March) and
// press the goal card's "March here: the marker" (or "… take the marker from …"); afterwards every host of 150+ at
// home follows — until the result screen says Victory with "Win path: Exploration" (as goal-playtest.mjs explorePlay).
// Always: the goal card names the four paths, the marker is drawn on the map through the fog, the card's "march here"
// buttons show only while a march is composed, no wallet prompt, no request leaves the host, no console / page / HTTP
// error, "Play again" starts a new world.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, path: { type: 'string', default: 'exploration' }, nation: { type: 'string', default: '1' },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '4' }, shots: { type: 'string' }, reload: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' }, url: { type: 'string' },
  minutes: { type: 'string', default: '45' }, headed: { type: 'boolean', default: false }, mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '390x844' }, after: { type: 'string', default: '0' }, 
} });
const JA = opt.lang === 'ja', FAST = Math.max(1, Number(opt.fast) || 1);
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
const warnings = [];
page.on('console', m => { if (m.type() === 'warning') { warnings.push(m.text()); if (warnings.length > 40) warnings.shift(); } });
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('dialog', d => { problems.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });

const WALLET_PROMPT = /connect a wallet|No wallet found|Install a Solana wallet|ウォレットをつな|ウォレットが見つかりません|ウォレットを入れて|choose your key first|Choose your key|自分の鍵を選/;   // (p2-w4-guest-join-jp-audit: with the reworded prompt — \"key\", Q-P1AO-5 — beside the earlier words)
async function noWalletPrompt(step) {
  const text = await page.locator('body').innerText().catch(() => '');
  const hit = WALLET_PROMPT.exec(text)?.[0] ?? null, buttons = await page.locator('[data-act="connect"]').count();
  check(!hit && buttons === 0, `${step}: no wallet prompt${hit || buttons ? ` (FOUND "${hit}", ${buttons})` : ''}`);
}
// (path-exploration, D-path-exploration-5: Escape on the result screen is its "Keep looking" — goalhud.mjs resultKeys —, so a
//  result that came in the middle of an iteration was dismissed by the next order's Escape and "the result screen is shown"
//  failed now and then. No Escape while the result screen stands.)
const escape = async () => { if (await page.locator('#demo-result').count().catch(() => 0)) return; await page.keyboard.press('Escape').catch(() => {}); };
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

const W = () => page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return { s: live.summary(), g: live.goal() }; });
async function wait(turns = 1) {
  // (never while a march of the player's is out: the page reveals it itself in its arrival turn, which a step could skip)
  for (let i = 0; i < turns; i++) {
    const out = await page.evaluate(async () => ((await globalThis.__wyllsDemo.world()).summary().me?.marches.length ?? 0) > 0);
    if (FAST <= 1 || out) { await sleep(12_000); continue; }
    await sleep(12_000 / FAST); await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  }
}
async function fillAndSubmit(formId, fold, unit, field, n, timeout = 12_000) {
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
let goSeen = 0, goBefore = 0;
/** A march from the page onto the marker: Hosts → the host's March → the card's "March here: the marker" → send. */
const marchMarker = host => order(`march host ${host} onto the unexplored marker from the goal card`, 'Depart', async () => {
  await showGoal();
  goBefore = Math.max(goBefore, await page.locator('#demo-goal [data-dg-exp-go]').count());
  await tab('hosts');
  if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) return false;
  await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
  await showGoal();
  await page.locator('#demo-goal [data-dg-exp-go]').first().waitFor({ timeout: 4_000 }).catch(() => {});
  await sleep(800);
  goSeen = Math.max(goSeen, await page.locator('#demo-goal [data-dg-exp-go]').count());
  await shot(page, '04-marker-march');
  if (!(await press('#demo-goal [data-dg-exp-go]', { timeout: 6_000 }))) { say('      (no "March here: the marker" on the goal card)'); return false; }
  await sleep(500);
  return press('[data-act="march-send"]:not([disabled])', { timeout: 20_000 });
});
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', { timeout: 4_000 }); await sleep(400); } };

say(`demo exploration smoke (${opt.lang}, nation ${opt.nation}, fast x${FAST}): ${base}`);
const t0 = Date.now();
await page.goto(base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await noWalletPrompt('the nation picker');
const preCard = (await page.locator('#demo-goal').innerText().catch(() => '')).replace(/\s+/g, ' ');
check(JA ? /どれか一つの道/.test(preCard) && (opt.mobile || /未踏の印/.test(preCard)) : /any one path/.test(preCard) && (opt.mobile || /unexplored marker/.test(preCard)), `the picker's goal card names the paths (a phone: its folded title): "${preCard.slice(0, 220)}"`);
await shot(page, '01-picker');
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let start = null;
for (let i = 0; i < 120 && !(start?.g.posted); i++) { await sleep(250); start = await W(); }
check(start?.g.posted !== null && start?.g.exploration?.start === start?.g.posted && !!start?.g.exploration?.marker, `joined: the unexplored marker is posted with the round (turn ${start?.g.posted}, ${JSON.stringify(start?.g.exploration?.marker)})`);
await sleep(2500);
await noWalletPrompt('the village');
await showGoal();
const card = (await page.locator('#demo-goal').textContent()).replace(/\s+/g, ' ');
check((await page.locator('#demo-goal .dg-exp').count()) === 1 && (await page.locator('#demo-goal .dg-eco li[data-dg-mat]').count()) === 3 && (await page.locator('#demo-goal .dg-sci li[data-dg-tech]').count()) === 4, 'the card shows the marker beside the great work and the 4 techs');
check(JA ? card.includes('探検：未踏の印を守り切る') && card.includes('印 0/65') : card.includes('Exploration: hold the unexplored marker') && card.includes('Marker 0/65'), `the exploration part states its goal: "${card.slice(0, 220)}"`);
const expPart = card.slice(card.indexOf(JA ? '探検：' : 'Exploration:'));
check(!/season|シーズン|\bAI\b/i.test(expPart), 'the exploration part never says "season" nor "AI"');
check((await page.locator('#demo-goal [data-dg-exp-go]').count()) === 0, 'no "march here" button while no march is composed');
await shot(page, '02-village');

// (path-exploration, --shots only: a picture as each exploration effect fires — the plant's banner, a beat's tag, a reveal's
//  shimmer — from the effects' own trace, read every 400 ms)
let fxSeen = 0, fxShots = 0, fxReveals = 0;
const fxWatch = opt.shots ? setInterval(async () => {
  try {
    const t = await page.evaluate(() => { const x = globalThis.__wyllsExploreFx; return x ? { n: x.log.length, last: x.log.at(-1)?.kind ?? '', r: x.reveals } : null; });
    if (!t || fxShots >= 8) return;
    if (t.n > fxSeen) { fxSeen = t.n; await sleep(700); await shot(page, `fx-${String(++fxShots).padStart(2, '0')}-${t.last}`); }
    else if (t.r > fxReveals && fxReveals < 2) { fxReveals = t.r; await sleep(900); await shot(page, `fx-reveal-${t.r}`); }
  } catch { /* the page is reloading */ }
}, 400) : null;
const deadline = Date.now() + Number(opt.minutes) * 60_000;
const BUILDS = [0, 3, 0];
let result = null, built = 0, tries = 0, sent = 0, reloadedAt = 0, markerSeen = 0, heldMax = 0, planted = null;
while (!result && Date.now() < deadline) {
  const { s, g } = await W();
  const x = g.exploration, m = s.me;
  if (built < BUILDS.length && tries++ < 40) {
    const item = BUILDS[built];
    if (await order(`build item ${item}`, 'Build', async () => { await tab('holding'); await unfold('v-build'); return pressBuild(`#hp-build [data-act="build"][data-item="${item}"]:not([disabled])`, 2_000); })) built++;
    // (fix-rwp: a Build the world takes after order()'s 6 s wait — "NOT SENT" — still stands; counted from the world's own
    //  orders, else the smoke asked again for a building whose tile was taken, "NOT PRESSED" for the rest of the game)
    built = Math.max(built, (await orders()).filter(o => o.name === 'Build' && o.ok).length);
    await escKey();
  }
  // train what the stores pay for (100 Spearmen: 60 food, 20 ore, 10 gold), form every 200 at home
  const st = m.stores, can = Math.floor(Math.min(st[0] / 0.6, st[3] / 0.2, st[5] / 0.1) / 100) * 100;
  if (can >= 200) { await train(Math.min(can, 1000)); await escKey(); }
  else if ((m.reserve?.[0] ?? 0) >= 200) { await muster(m.reserve[0]); await escKey(); }
  const mk = x.marker, onMarker = h => h.province[0] === mk.p && h.province[1] === mk.q && h.tile === mk.tile;
  const atHome = h => h.province[0] === m.village[0] && h.province[1] === m.village[1];
  const ready = m.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= 74 && h.readyBell <= g.turn && !m.marches.some(z => z.host === h.id) && atHome(h) && !onMarker(h)).sort((a, b) => b.troops - a.troops);
  const home = ready.reduce((a, h) => a + h.troops, 0);
  for (const h of ready) {
    if (!(sent === 0 ? home >= 300 : h.troops >= 150)) break;
    if (await marchMarker(h.id)) sent++;
    await escKey();
  }
  markerSeen = Math.max(markerSeen, await page.locator('#demo-castles .demo-marker').count());
  if (x.holder === g.player) { heldMax = Math.max(heldMax, x.held); planted ??= g.turn; }
  if (opt.reload && !reloadedAt && heldMax >= 6) {
    // (the save, #308: a reload mid-game replays the marches — the same holder and count)
    const pick = y => JSON.stringify({ h: y.holder, s: y.since, m: y.marker });
    const before = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().exploration);
    await page.evaluate(() => { globalThis.__wyllsDemo.save(); });
    await page.reload(); reloadedAt = Date.now();
    await page.locator('#demo-goal .dg-exp').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const after = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().exploration);
    check(pick(after) === pick(before), `reload mid-game: the marker, its holder and count came back (${pick(after)} vs ${pick(before)}, restore ${await page.evaluate(() => globalThis.__wyllsDemo.save().restore)})`);
  }
  if (heldMax >= 10 && heldMax < 14) await shot(page, '05-holding');
  await wait(2);
  const r = await W();
  if (r.g.result) result = r.g.result;
  if (!result && (Date.now() / 1000 | 0) % 15 === 0) say(`  turn ${r.g.turn}: marker holder ${r.g.exploration.holder} held ${r.g.exploration.held}; sent ${sent}`);
}
check(built === 3 && sent >= 2, `the page built ${built} buildings and sent ${sent} hosts to the marker`);
check(goSeen >= 1 && goBefore === 0, `"March here: the marker" only while a march was composed (${goSeen} / ${goBefore})`);
check(markerSeen >= 1, `the map drew the unexplored marker (${markerSeen})`);
check(heldMax >= 1, `the player's host held the marker (best ${heldMax} turns, planted turn ${planted})`);
check(!!result, `the game ended: ${JSON.stringify(result)}`);
check(result?.state === 'won' && result?.paths?.some(p => p.path === 'exploration' && p.nations.includes(Number(opt.nation))), `a win by exploration (${JSON.stringify(result?.paths)})`);
// (path-exploration, owner r0ze 2026-12-07 23:41: the exploration path's effects — pathexplore.mjs — fired on the game's own
//  events: the player's plant, the holding counter's beats, land coming out of the chart; read from its trace, never state)
const efx = await page.evaluate(() => { const t = globalThis.__wyllsExploreFx; return t ? { kinds: t.log.map(x => `${x.kind}${x.own ? '*' : ''}`), ticks: t.ticks, reveals: t.reveals, tiles: t.tiles, played: t.log.reduce((a, x) => a + (x.played ?? 0), 0) } : null; });
check(!!efx && efx.kinds.includes('planted*'), `effects: the player's plant played (${JSON.stringify(efx?.kinds)})`);
check(!!efx && (efx.kinds.includes('half') || efx.kinds.includes('final') || efx.ticks > 0), 'effects: the holding counter beat on the map');
check(!!efx && efx.reveals >= 1 && efx.tiles >= 1, `effects: the fog lifted over newly explored tiles (${efx?.reveals} reveals, ${efx?.tiles} tiles)`);
check(!!efx && efx.played > 0, `effects: the engine took them (${efx?.played} entries)`);
check((await page.locator('#demo-castles .demo-marker .dg-standard').count()) <= 1, 'the marker is drawn as its standard (at most one)');
if (fxWatch) clearInterval(fxWatch);
const PN = JA ? { territory: '旗の城', science: '科学', economy: '経済', exploration: '探検' } : { territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration' };
const wantPaths = (result?.paths ?? []).filter(p => p.nations.includes(Number(opt.nation))).map(p => p.path);
const box = page.locator('#demo-result');
const shown = await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false);
if (!shown) {
  await shot(page, '07-result-missing');
  say(`    (diagnosis: #demo-result ${await box.count()}, card hidden ${await page.evaluate(() => document.getElementById('demo-goal')?.hidden)}, last warnings: ${JSON.stringify(warnings.slice(-8))})`);
}
check(shown, 'the result screen is shown');
const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
check((JA ? /勝利/ : /Victory/).test(txt) && txt.includes((JA ? '勝った道：' : 'Win path: ') + wantPaths.map(p => PN[p]).join(' + ')) && (JA ? txt.includes('未踏の印を65ターン守り切りました') : /\b(?:hold|held) the unexplored marker for 65 turns\b/.test(txt)) && !txt.includes(JA ? '村を開' : 'found the unexplored'), `the result screen names the path (${wantPaths}): "${txt}"`);
check(await box.getAttribute('data-path') === wantPaths.join('+'), `data-path="${await box.getAttribute('data-path')}"`);
check(!/season|シーズン/i.test(txt), 'the result screen never says "season"');
await shot(page, '07-result');
if (Number(opt.after) > 0) {
  // (fix-loop46, loop-play46 nit-1: "Your claim: held 119 / 65 turns · … keep sending troops" and the map label "119/65"
  //  after the marker win — the part stands at the result's turn)
  await page.locator('#demo-result [data-dr="look"]').click();
  const hold = start.g.exploration.rules.holdBells, bell = result.bell;
  await wait(Number(opt.after));
  const g = (await W()).g;
  check(g.turn >= bell + Number(opt.after), `kept looking ${g.turn - bell} turns past the result (turn ${bell} → ${g.turn}; the record's own count ${g.exploration.held})`);
  await showGoal();
  const part = (await page.locator('#demo-goal .dg-exp').textContent().catch(() => '')).replace(/\s+/g, ' ');
  const counts = [...part.matchAll(/(\d+) \/ (\d+)/g)].map(x => Number(x[1]));
  check(counts.length >= 1 && counts.every(n => n <= hold) && counts.includes(hold), `after the result the marker part stands at ${hold}/${hold} (${counts}): "${part.slice(0, 260)}"`);
  check(await page.locator('#demo-goal .dg-exp').getAttribute('data-dg-exp') === String(hold), 'data-dg-exp at the hold');
  const advice = JA ? ['兵を送り続けましょう', '進軍するには'] : ['keep sending troops', 'To march:'];
  check(advice.every(w => !part.includes(w)) && (await page.locator('#demo-goal .dg-exp .dg-rival').count()) === 0, 'no march advice, no "keep sending troops", no rival line after the result');
  check(part.includes(JA ? '終わったとき' : 'At the end'), 'the marker line is told as it stood at the end');
  const label = await page.locator('#demo-castles .demo-marker span').first().innerText().catch(() => null);
  check(label === null || label === `${hold}/${hold}`, `the map's marker label at the result's count (${label})`);
  await shot(page, '08-after');
  await page.locator('#demo-goal [data-demo-reset="now"]').first().click();
} else await page.locator('#demo-result [data-demo-reset="now"]').click();
await page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => check(true, 'Play again: the nation picker again'), () => check(false, 'Play again: the nation picker again'));
const again = await W();
check(again.g.posted === null && again.g.result === null && again.g.exploration?.start === null && again.g.exploration.marker === null, 'Play again cleared the game and its marker');
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked);
const errors = await page.evaluate(() => globalThis.__wyllsDemo.log.errors);
check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(blocked.length === 0 && errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors / dialogs${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const out = { path: 'exploration', lang: opt.lang, nation: Number(opt.nation), result, turns: result ? result.bell - start.g.posted : null, built, sent, heldMax, planted: planted === null ? null : planted - start.g.posted, markerSeen, wallMs: Date.now() - t0, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-result.json`, JSON.stringify(out, null, 1));
say(JSON.stringify(out));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
