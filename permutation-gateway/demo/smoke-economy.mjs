#!/usr/bin/env node
// item ㉑ — the walletless demo's ECONOMY win path (the great work), played to its end in headless Chromium
// (playwright-core): the built dist/ AT the Pages host name (routed in the browser, as smoke-science.mjs), a fresh profile,
// no wallet extension.
//
//   node smoke-economy.mjs [--nation 1] [--lang en|ja] [--fast 6] [--shots DIR] [--reload] [--mobile] [--lever escort,share]
// --lever (econ-levers, owner Q-FRWP-1 (b)): opens the page with ?econ-lever=… — player-only economy levers for a
//   measurement (screens/demoeconomy.mjs LEVERS); the smoke checks the goal record lists them. Without --lever the page's
//   own (PLAYER_LEVERS: escort:200, econ-escort, owner Q-EL-1/2) — the record lists escort 200 and the card says so.
//
// The page's own controls only: build 2 Lumber camps and 2 Quarries (village drawer → Build), train and form a host of
// 200 at home (the escort), press the goal card's "Send caravan" whenever it loads 120 or more and the road is clear;
// when the card says the road is blocked, compose a march (Hosts → March) and press the card's "March here: clear the
// road" — until the result screen says Victory with "Win path: Economy" (as goal-playtest.mjs economyPlay plays it).
// Always: the goal card names the three paths, the sites and caravans are drawn on the map, the card's "raid" buttons
// show while a march is composed, no wallet prompt, no request leaves the host, no console / page / HTTP error,
// "Play again" starts a new world.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, path: { type: 'string', default: 'economy' }, nation: { type: 'string', default: '1' },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '4' }, shots: { type: 'string' }, reload: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' }, url: { type: 'string' },
  minutes: { type: 'string', default: '60' }, headed: { type: 'boolean', default: false }, mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '390x844' }, lever: { type: 'string', default: '' }, 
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
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('dialog', d => { problems.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });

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
let raidSeen = 0, clearSeen = 0;
/** A march from the page onto the blocker of the player's road: Hosts → the host's March → the card's "March here: clear the road" → send. */
const marchClear = host => order(`march host ${host} onto the blocker from the goal card`, 'Depart', async () => {
  await tab('hosts');
  if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) return false;
  await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
  await showGoal();
  await page.locator('#demo-goal [data-dg-clear]').first().waitFor({ timeout: 4_000 }).catch(() => {});
  await sleep(800);
  raidSeen = Math.max(raidSeen, await page.locator('#demo-goal [data-dg-raid]').count());
  clearSeen = Math.max(clearSeen, await page.locator('#demo-goal [data-dg-clear]').count());
  await shot(page, '04-clear-march');
  if (!(await press('#demo-goal [data-dg-clear]', { timeout: 6_000 }))) { say('      (no "March here: clear the road" on the goal card)'); return false; }
  await sleep(500);
  return press('[data-act="march-send"]:not([disabled])', { timeout: 20_000 });
});
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', { timeout: 4_000 }); await sleep(400); } };

say(`demo economy smoke (${opt.lang}, nation ${opt.nation}, fast x${FAST}): ${base}`);
const t0 = Date.now();
// (econ-levers: the root page's meta refresh drops the query, so a lever opens frontier/index.html itself)
await page.goto(opt.lever ? `${base}frontier/index.html?lang=${opt.lang}&econ-lever=${encodeURIComponent(opt.lever)}` : base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await noWalletPrompt('the nation picker');
const preCard = (await page.locator('#demo-goal').innerText().catch(() => '')).replace(/\s+/g, ' ');
check(JA ? /どれか一つの道/.test(preCard) && (opt.mobile || /大建造物/.test(preCard)) : /any one path/.test(preCard) && (opt.mobile || /great work/.test(preCard)), `the picker's goal card names the paths (a phone: its folded title): "${preCard.slice(0, 200)}"`);
await shot(page, '01-picker');
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let start = null;
for (let i = 0; i < 120 && !(start?.g.posted); i++) { await sleep(250); start = await W(); }
check(start?.g.posted !== null && start?.g.economy?.start === start?.g.posted, `joined: castles, research and the great works start at turn ${start?.g.posted}`);
if (opt.lever) check(JSON.stringify(start?.g.economy?.levers ?? []) === JSON.stringify(opt.lever.split(',').map(x => x.split(':')[0])), `the player's economy levers are on: ${JSON.stringify(start?.g.economy?.levers ?? null)}`);
else check(JSON.stringify(start?.g.economy?.levers ?? null) === '["escort"]' && start?.g.economy?.escort === 200, `the page's own lever (econ-escort, Q-EL-1/2): escort 200 (${JSON.stringify(start?.g.economy?.levers ?? null)} ${start?.g.economy?.escort})`);
await sleep(2500);
await noWalletPrompt('the village');
await showGoal();
const card = (await page.locator('#demo-goal').textContent()).replace(/\s+/g, ' ');
check((await page.locator('#demo-goal .dg-eco li[data-dg-mat]').count()) === 3, 'the card lists the 3 materials of the great work');
check((await page.locator('#demo-goal .dg-sci li[data-dg-tech]').count()) === 4 && (await page.locator('#demo-goal li[data-castle]').count()) === 6, 'beside the 4 techs and the six flag castles');
check(JA ? card.includes('大建造物：世界で最初に完成させる') && card.includes('建造 0%') : card.includes('Great work: be the first to complete it') && card.includes('Work 0%'), `the economy part states its goal: "${card.slice(0, 220)}"`);
check(!/season|シーズン|\bAI\b.*caravan/i.test(card.slice(card.indexOf(JA ? '大建造物：' : 'Great work:'))), 'the great-work part never says "season" (nor "AI")');
await shot(page, '02-village');

const deadline = Date.now() + Number(opt.minutes) * 60_000;
const BUILDS = [1, 2, 1, 2];
let result = null, built = 0, tries = 0, sent = 0, cleared = 0, guard = false, saw = '', reloadedAt = 0, sitesSeen = 0, caravansSeen = 0;
while (!result && Date.now() < deadline) {
  const { s, g } = await W();
  const e = g.economy, m = s.me;
  if (built < BUILDS.length && tries++ < 60) {
    const item = BUILDS[built];
    if (await order(`build item ${item}`, 'Build', async () => { await tab('holding'); await unfold('v-build'); return pressBuild(`#hp-build [data-act="build"][data-item="${item}"]:not([disabled])`, 2_000); })) built++;
    // (fix-rwp: a Build the world takes after order()'s 6 s wait — "NOT SENT" — still stands; counted from the world's own
    //  orders, else the smoke asked again for a building whose tile was taken, "NOT PRESSED" for the rest of the game)
    built = Math.max(built, (await orders()).filter(o => o.name === 'Build' && o.ok).length);
    await escKey();
  } else if (!guard && built >= 2) {
    if ((m?.reserve?.[0] ?? 0) < 200) { const st = m.stores; if (st[0] >= 120 && st[3] >= 40 && st[5] >= 20) await train(200 - (m.reserve[0] ?? 0)); }
    else if (await muster(m.reserve[0])) guard = true;
    await escKey();
  }
  if (built >= BUILDS.length) {
    const road = e.roads.find(r => r.own);
    if (road?.blocked.length) {
      const foe = [...road.blocked].sort((a, b) => b.troops - a.troops)[0];
      const h = m.hosts.filter(y => y.state === 1 && y.troops >= 100 && !m.marches.some(z => z.host === y.id) && y.readyBell <= g.turn).sort((a, b) => b.troops - a.troops)[0];
      if (h && h.troops > foe.troops * 1.2) { if (await marchClear(h.id)) cleared++; }
      else {
        // (too weak: train what the stores pay for — 100 Spearmen cost 60 food, 20 ore, 10 gold — toward twice the blocker, then form it)
        const want = Math.max(200, Math.ceil((foe.troops * 2) / 100) * 100), st = m.stores;
        const can = Math.floor(Math.min(st[0] / 0.6, st[3] / 0.2, st[5] / 0.1) / 100) * 100, n = Math.min(can, want - (m.reserve[0] ?? 0));
        if ((m.reserve[0] ?? 0) >= Math.min(want, 200) && (n < 100 || m.reserve[0] >= want)) await muster(m.reserve[0]);
        else if (n >= 100) await train(n);
      }
      await escKey();
    } else {
      await showGoal();
      const b = page.locator('#demo-goal [data-dg="eco"]:not([disabled])').first();
      const load = Number(await b.getAttribute('data-load', { timeout: 1_000 }).catch(() => 0));
      const left = e.lack.reduce((a, k) => a + k, 0);
      if (load > 0 && (load >= 120 || load >= left)) {
        if (await order(`send a caravan of ${load} from the goal card`, 'CaravanSend', () => press('#demo-goal [data-dg="eco"]:not([disabled])', { timeout: 3_000 }))) { sent++; if (sent === 1) await shot(page, '03-first-caravan'); }
        await sleep(900);
        saw = (await page.locator('#demo-goal .dg-eco [role="status"]').innerText().catch(() => '')) || saw;
      }
    }
  }
  sitesSeen = Math.max(sitesSeen, await page.locator('#demo-castles .demo-site').count());
  caravansSeen = Math.max(caravansSeen, await page.locator('#demo-castles .demo-caravan').count());
  if (opt.reload && !reloadedAt && sent >= 2) {
    // (the save, #308: a reload mid-game replays the caravans — the same work, caravans on the road and fates)
    const pick = x => JSON.stringify({ d: x.delivered, s: x.sites.map(y => y.share), c: x.caravans.map(y => [y.id, y.nation, y.load]), r: x.onRoad });
    const before = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return live.goal().economy; });
    await page.evaluate(() => { globalThis.__wyllsDemo.save(); });
    await page.reload(); reloadedAt = Date.now();
    await page.locator('#demo-goal .dg-eco').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const after = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return live.goal().economy; });
    check(pick(after) === pick(before), `reload mid-game: the great work and its caravans came back (${pick(after)} vs ${pick(before)}, restore ${await page.evaluate(() => globalThis.__wyllsDemo.save().restore)})`);
  }
  await wait(2);
  const r = await W();
  if (r.g.result) result = r.g.result;
  if (!result && (Date.now() / 1000 | 0) % 20 === 0) say(`  turn ${r.g.turn}: work ${JSON.stringify(r.g.economy.delivered)} lack ${JSON.stringify(r.g.economy.lack)} on road ${r.g.economy.onRoad}`);
}
check(built === 4 && sent >= 3, `the page built ${built} buildings and sent ${sent} caravans (cleared the road ${cleared} times)`);
check(JA ? /隊商を出しました/.test(saw) : /Caravan sent with/.test(saw), `the card said what a caravan carries: "${saw}"`);
check(sitesSeen >= 1 && caravansSeen >= 1, `the map drew great-work sites (${sitesSeen}) and caravans (${caravansSeen})`);
if (cleared) check(clearSeen === 1 && raidSeen >= 1, `while a march was composed the card offered "clear the road" (${clearSeen}) and "raid" (${raidSeen})`);
check(!!result, `the game ended: ${JSON.stringify(result)}`);
check(result?.state === 'won' && result?.paths?.some(p => p.path === 'economy' && p.nations.includes(Number(opt.nation))), `a win by economy (${JSON.stringify(result?.paths)})`);
const PN = JA ? { territory: '旗の城', science: '科学', economy: '経済' } : { territory: 'Flag castles', science: 'Science', economy: 'Economy' };
const wantPaths = (result?.paths ?? []).filter(p => p.nations.includes(Number(opt.nation))).map(p => p.path);
const box = page.locator('#demo-result');
check(await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false), 'the result screen is shown');
const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
check((JA ? /勝利/ : /Victory/).test(txt) && txt.includes((JA ? '勝った道：' : 'Win path: ') + wantPaths.map(p => PN[p]).join(' + ')) && txt.includes(JA ? '大建造物を完成させました' : 'complete its great work'), `the result screen names the path (${wantPaths}): "${txt}"`);
check(await box.getAttribute('data-path') === wantPaths.join('+'), `data-path="${await box.getAttribute('data-path')}"`);
check(!/season|シーズン/i.test(txt), 'the result screen never says "season"');
await shot(page, '07-result');
await page.locator('#demo-result [data-demo-reset="now"]').click();
await page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => check(true, 'Play again: the nation picker again'), () => check(false, 'Play again: the nation picker again'));
const again = await W();
check(again.g.posted === null && again.g.result === null && again.g.economy?.start === null && again.g.economy.caravans.length === 0, 'Play again cleared the game and its great works');
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked);
const errors = await page.evaluate(() => globalThis.__wyllsDemo.log.errors);
check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(blocked.length === 0 && errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors / dialogs${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const out = { path: 'economy', lang: opt.lang, nation: Number(opt.nation), lever: opt.lever || null, result, turns: result ? result.bell - start.g.posted : null, built, sent, cleared, sitesSeen, caravansSeen, wallMs: Date.now() - t0, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-result.json`, JSON.stringify(out, null, 1));
say(JSON.stringify(out));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
