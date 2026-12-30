#!/usr/bin/env node
// item ㉑ — the walletless demo's SCIENCE win path, played to its end in headless Chromium (playwright-core): the built
// dist/ AT the Pages host name (routed in the browser, as smoke-goal.mjs), a fresh profile, no wallet extension.
//
//   node smoke-science.mjs --path science|lose [--nation 0] [--lang en|ja] [--fast 6] [--shots DIR] [--libraries 3]
//
// science  the page's own controls only: build Libraries (village drawer → Build → Library), then press the goal card's
//          "Contribute N" on the open tech with the least left, every look — until the result screen says Victory with
//          "Win path: Science".
// lose     join and do nothing: the AI nations that favour science (screens/demowin.mjs NATION_PATHS) learn 3 techs first
//          — until the result screen says Defeat with "Win path: Science".
//
// The WAR (a build whose bare address plays it; the page says which game it is) has another end since 2026-12-29 (r0ze): the
// third tech ANNOUNCES the win, and the nation has won when it then held its own flag castle for 10 turns. There `science`
// also asks for the warning and the button's words before that tech, and for the count after it — the card's head, its own
// line, the next-step button —; the castle's guard is the test's own hand (testPlay.standHost: whether a player's own troops
// hold is the rule's tests' and the measured matches'). The world is fixed there (--seed), one in which no other nation wins
// before the end against an idle Aster: `--path science --nation 0`. `lose` may end there with the last turn, the winner by rank.
// Always: the goal card names both paths, no wallet prompt, no request leaves the host, no console / page / HTTP error,
// "Play again" starts a new world.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, path: { type: 'string', default: 'science' }, nation: { type: 'string', default: '1' },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '4' }, shots: { type: 'string' }, reload: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' }, url: { type: 'string' },
  minutes: { type: 'string', default: '60' }, headed: { type: 'boolean', default: false }, mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '390x844' }, libraries: { type: 'string', default: '3' }, seed: { type: 'string', default: '1' },
} });
const JA = opt.lang === 'ja', FAST = Math.max(1, Number(opt.fast) || 1), WIN = opt.path === 'science';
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
  for (let i = 0; i < turns; i++) { await sleep(12_000 / FAST); if (FAST > 1) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); }
}
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', { timeout: 4_000 }); await sleep(400); } };

say(`demo science smoke (${opt.path}, ${opt.lang}, nation ${opt.nation}, fast x${FAST}): ${base}`);
const t0 = Date.now();
await page.goto(base + `?lang=${opt.lang}&war-seed=${opt.seed}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
const WAR = await page.evaluate(() => globalThis.__wyllsDemo.war === true);
say(WAR ? `the War, seed ${opt.seed}: the third tech announces, the castle is held after it` : 'the classic demo: the third tech wins');
await noWalletPrompt('the nation picker');
// (the card stands folded over the picker, on a desktop too since fix-opening: its title is what is read there, the paths are in it once it is opened)
const flat = s => (s ?? '').replace(/\s+/g, ' '), preCard = flat(await page.locator('#demo-goal').innerText().catch(() => '')), inCard = flat(await page.locator('#demo-goal').textContent().catch(() => ''));
check(JA ? /どれか一つの道/.test(preCard) && /科学/.test(inCard) : /any one path/.test(preCard) && /science/i.test(inCard), `the picker's goal card names the paths (folded: its title): "${preCard.slice(0, 160)}"`);
await shot(page, '01-picker');
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let start = null;
for (let i = 0; i < 120 && !(start?.g.posted); i++) { await sleep(250); start = await W(); }
check(start?.g.posted !== null && start?.g.science?.start === start?.g.posted, `joined: castles and research start at turn ${start?.g.posted}`);
await sleep(2500);
await noWalletPrompt('the village');
await showGoal();
const card = (await page.locator('#demo-goal').textContent()).replace(/\s+/g, ' ');
check((await page.locator('#demo-goal .dg-sci li[data-dg-tech]').count()) === 4, 'the card lists the 4 era-1 techs');
check((await page.locator('#demo-goal li[data-castle]').count()) === 6, 'and the six flag castles');
const GOAL = WAR ? (JA ? '科学：技術を3つ覚えて発表し、旗の城を守る' : 'Science: learn 3 techs, hold your castle') : JA ? '技術を3つ、世界で最初に覚える' : 'be the first to learn 3 techs';
check(card.includes(GOAL), `the science part states its goal: "${card.slice(0, 200)}"`);
await shot(page, '02-village');

const deadline = Date.now() + Number(opt.minutes) * 60_000;
let result = null, built = 0, tries = 0, gave = 0, saw = '', reloadedAt = 0;
let warned = null, asked = null, announced = null, count = null;   // (the War: the line above the techs and the button's words before the third tech; the announcement; what the page says while it is held)
const LIBS = Number(opt.libraries ?? 3);
while (!result && Date.now() < deadline) {
  if (WIN) {
    if (built < LIBS && tries++ < 40) { if (await order('build a Library', 'Build', async () => { await tab('holding'); await unfold('v-build'); return pressBuild('#hp-build [data-act="build"][data-item="5"]:not([disabled])', 2_000); })) built++; await escKey(); }
    await showGoal();
    const btns = await page.locator('#demo-goal [data-dg="sci"]:not([disabled])').evaluateAll(bs => bs.map(b => ({ tech: Number(b.dataset.tech), amount: Number(b.dataset.amount) })));
    const g = (await W()).g, left = id => { const t = g.science.techs.find(x => x.id === id); return t.cost - t.pledged; };
    const pick = btns.sort((a, b) => left(a.tech) - left(b.tech) || a.tech - b.tech)[0];
    if (WAR && !announced && g.science.known[Number(opt.nation)] === 2 && pick && pick.amount >= left(pick.tech)) {
      warned = await page.locator('#demo-goal [data-dg-sci-next]').innerText().catch(() => null);
      asked = await page.locator(`#demo-goal [data-dg="sci"][data-tech="${pick.tech}"]`).innerText().catch(() => null);
      await shot(page, '04-before-the-third');
    }
    if (pick && pick.amount >= Math.min(5, left(pick.tech))) {
      if (await order(`contribute ${pick.amount} to tech ${pick.tech} from the goal card`, 'ResearchPledge', () => press(`#demo-goal [data-dg="sci"][data-tech="${pick.tech}"]:not([disabled])`, { timeout: 3_000 }))) gave++;
      await sleep(900);
      saw = (await page.locator('#demo-goal .dg-sci [role="status"]').innerText().catch(() => '')) || saw;
    }
  }
  if (WAR && WIN && !announced) {
    const g = (await W()).g, a = g.science.announced.find(x => x.nation === Number(opt.nation)) ?? null;
    if (a) {
      announced = { turn: a.at - g.posted, winAt: a.winAt === null ? null : a.winAt - g.posted };
      const put = await page.evaluate(async n => { const w = await globalThis.__wyllsDemo.world(), c = w.goal().castles.find(x => x.nation === n); return w.testPlay.standHost({ faction: n, troops: 9_000, p: c.p, q: c.q, tile: c.tile }).ok; }, Number(opt.nation));
      say(`  announced on turn ${announced.turn}; the test's hand puts 9,000 troops on the castle: ${put}`);
      await shot(page, '05-announced');
      // (an idle nation's castle is another's by then: the page counts once the world says that it is the player's again, and hears of it at its next look)
      for (let i = 0; i < 4; i++) { await wait(1); if ((await W()).g.castles.find(c => c.nation === Number(opt.nation)).holder === Number(opt.nation)) break; }
      await sleep(4_000);
      count = await page.evaluate(() => ({ head: document.querySelector('#demo-goal [data-dg-hold]')?.textContent ?? null, line: document.querySelector('#demo-goal [data-dg-sci-own]')?.textContent ?? null, next: document.getElementById('war-next')?.textContent ?? null }));
      await shot(page, '06-held');
    }
  }
  if (opt.reload && !reloadedAt && gave >= 4) {
    // (the save, #308: a reload mid-research replays the contributions — the same techs, totals and village science)
    const before = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return JSON.stringify(live.goal().science); });
    await page.evaluate(() => { globalThis.__wyllsDemo.save(); });
    await page.reload(); reloadedAt = Date.now();
    await page.locator('#demo-goal .dg-sci').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const after = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return JSON.stringify(live.goal().science); });
    const b0 = JSON.parse(before), a0 = JSON.parse(after);
    check(JSON.stringify(a0.techs.map(t => [t.id, t.pledged, t.known, t.first])) === JSON.stringify(b0.techs.map(t => [t.id, t.pledged, t.known, t.first])) && JSON.stringify(a0.known) === JSON.stringify(b0.known),
      `reload mid-research: the contributions came back (${JSON.stringify(a0.techs.map(t => t.pledged))} vs ${JSON.stringify(b0.techs.map(t => t.pledged))}, restore ${await page.evaluate(() => globalThis.__wyllsDemo.save().restore)})`);
  }
  await wait(2);
  const r = await W();
  if (r.g.result) result = r.g.result;
  if (!result && (Date.now() / 1000 | 0) % 30 === 0) say(`  turn ${r.g.turn}: techs ${JSON.stringify(r.g.science.known)}, village science ${r.g.science.village}`);
}
if (WIN) {
  check(built >= 1 && gave >= 3, `the page built ${built} Libraries and sent ${gave} contributions`);
  check(JA ? /差し出しました/.test(saw) : /You contributed/.test(saw), `the card said what a contribution did: "${saw}"`);
  if (WAR) {
    check(JA ? /次の技術で発表/.test(warned ?? '') && /発表$/.test((asked ?? '').trim()) : /With the next tech you announce your science/.test(warned ?? '') && /and announce$/.test((asked ?? '').trim()), `before the third tech the card warns and the button says so: "${warned}" / "${asked}"`);
    check(!!announced && (JA ? /城/.test(count?.head ?? '') && /発表ずみ/.test(count?.line ?? '') && /旗の城/.test(count?.next ?? '') : /castle/i.test(count?.head ?? '') && /Announced/.test(count?.line ?? '') && /flag castle/.test(count?.next ?? '')), `announced (turn ${announced?.turn}): the count in the card's head, its line and the next-step button: ${JSON.stringify(count)}`);
  }
}
check(!!result, `the game ended: ${JSON.stringify(result)}`);
// (lose: whichever path an AI reaches first — science AIs, or the castle leader: an idle Ember or Cinder loses on castles first)
// (the War's own end: its last turn, when nobody won before — the winner is told by the ranking, without a path)
const byRank = WAR && !WIN && result?.timeout === true;
check(result?.state === (WIN ? 'won' : 'lost') && (!WIN || result?.paths?.some(p => p.path === 'science')), `the ${opt.path} path ends in ${WIN ? 'a win by science' : 'a loss'} (${JSON.stringify(result?.paths)})`);
const PN = JA ? { territory: '旗の城', science: '科学' } : { territory: 'Flag castles', science: 'Science' };
const wantPaths = (result?.paths ?? []).filter(p => !WIN || p.nations.includes(Number(opt.nation))).map(p => p.path);
const box = page.locator('#demo-result');
check(await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false), 'the result screen is shown');
const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
const want = WIN ? (JA ? /勝利/ : /Victory/) : (JA ? /敗北/ : /Defeat/);
if (byRank) say(`  the war ended with its last turn: ${JSON.stringify(result)}`);
check(want.test(txt) && (byRank || txt.includes((JA ? '勝った道：' : 'Win path: ') + wantPaths.map(p => PN[p]).join(' + '))), `the result screen names the path (${wantPaths}): "${txt}"`);
check(byRank || await box.getAttribute('data-path') === wantPaths.join('+'), `data-path="${await box.getAttribute('data-path')}"`);
check(!/season|シーズン/i.test(txt), 'the result screen never says "season"');
await shot(page, '07-result');
// (the War's result offers two: the same war once more, and a new one)
await page.locator(WAR ? '#demo-result [data-war-new="1"]' : '#demo-result [data-demo-reset="now"]').click();
await page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => check(true, 'Play again: the nation picker again'), () => check(false, 'Play again: the nation picker again'));
const again = await W();
check(again.g.posted === null && again.g.result === null && again.g.science?.start === null, 'Play again cleared the game and its research');
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked);
const errors = await page.evaluate(() => globalThis.__wyllsDemo.log.errors);
check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(blocked.length === 0 && errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors / dialogs${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const out = { path: opt.path, lang: opt.lang, nation: Number(opt.nation), war: WAR, announced, result, turns: result ? result.bell - start.g.posted : null, built, gave, wallMs: Date.now() - t0, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-result.json`, JSON.stringify(out, null, 1));
say(JSON.stringify(out));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
